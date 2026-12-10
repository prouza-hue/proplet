// The result time is measured by the server. Never replay a delayed finish or
// pause after reconnecting: the wait would be counted as playing time.
const prefix = 'proplet.spojky.unranked.v1.';
const localOnly = new Set();
const commands = new Map();
const keyPrefix = id => prefix + encodeURIComponent(id) + ':';
const online = () => navigator.onLine !== false;
const signedIn = () => { const p = window.getProfile?.(); return p?.id && p.token ? p : null; };
const emptyStandings = status => ({status, rows: [], total: 0, mine: null, nextOffset: null, moreStatus: null});
function isLocal(key) {
  try { return localOnly.has(key) || localStorage.getItem(key) === '1'; }
  catch { return localOnly.has(key); }
}
function keepLocal(key) {
  localOnly.add(key);
  try { localStorage.setItem(key, '1'); } catch { /* Memory still covers this visit. */ }
}
export function forgetScoreReceipts(id) {
  const keys = new Set(localOnly);
  try { for (let i = 0; i < localStorage.length; i++) keys.add(localStorage.key(i)); } catch { /* Memory only. */ }
  for (const key of keys) if (key?.startsWith(keyPrefix(id))) {
    localOnly.delete(key);
    try { localStorage.removeItem(key); } catch { /* Memory only. */ }
  }
}
function ordered(key, run) {
  const previous = commands.get(key);
  const task = previous ? previous.then(run, run) : Promise.resolve().then(run);
  commands.set(key, task);
  const clear = () => { if (commands.get(key) === task) commands.delete(key); };
  task.then(clear, clear);
  return task;
}

export function boardScore(edition, {editorial = false} = {}) {
  const boardId = edition.board.id;
  const profile = signedIn();
  const key = profile ? keyPrefix(profile.id) + encodeURIComponent(boardId) : null;
  const ownerId = globalThis.crypto?.randomUUID?.();
  let sequence = 0;
  let active = true;
  let started = false;
  let anchored = false;
  let eligible = !isLocal(key);
  let anchor;
  let generation = 0;
  let notify;
  let stats;
  let standings = emptyStandings('loading');
  const samePlayer = () => (signedIn()?.id || null) === (profile?.id || null);
  function interrupted() {
    eligible = false;
    if (key && samePlayer()) keepLocal(key);
  }
  function onTiming(action, snapshot, paths) {
    if (editorial || !profile || !ownerId || !samePlayer() || snapshot.calmMode || !eligible) return;
    const opening = action === 'start' || action === 'resume';
    if (!opening && !started) return;
    if (!online()) { interrupted(); return; }
    if (action === 'finish' && (!Array.isArray(paths) || paths.length !== 3 || !paths.every(p => p?.length))) return;
    // Older, offline and guest-adopted boards can only restore an existing run.
    const verb = opening ? (action === 'start' && !snapshot.legacy ? 'open' : 'resume') : action;
    if (opening) started = true;
    const issued = Date.now();
    const cmd = {boardId, ownerId, sequence: ++sequence, action: verb, hintsUsed: snapshot.hints || 0};
    if (Number.isInteger(snapshot.moves)) cmd.moves = snapshot.moves;
    if (verb === 'finish') cmd.paths = paths;
    const operation = ordered(key, async () => {
      if (!eligible || !samePlayer() || (!opening && !anchored)) return;
      if (!online() || Date.now() - issued > 2500) { interrupted(); return; }
      try {
        const result = await window.api('/api/spojky/attempt', {method: 'POST', authProfile: signedIn(), body: JSON.stringify(cmd),
          ...(verb === 'pause' ? {keepalive: true} : {})});
        if (result?.status === 'ineligible') eligible = false;
        if (opening && result?.status === 'running') {
          anchored = true;
          return {...result, attemptId: snapshot.attemptId, serverMeasured: true};
        }
        return result;
      } catch (error) {
        if (error.status === 409) eligible = false; // Another tab owns this run now.
        else interrupted();
        // A lost finish response is reconciled by reading myResult. Never send
        // finish a second time minutes later just to find out if it arrived.
      }
    });
    if (opening) {
      anchor = operation;
      operation.finally(() => { if (anchor === operation) anchor = null; });
    }
    return operation;
  }
  function rankNote() {
    if (standings.mine || editorial) return '';
    if (stats?.legacy) return 'U tohoto dohrání nemáme ověřený čas.';
    if (stats?.calmMode) return 'V klidném režimu hraješ mimo pořadí.';
    if (!profile) return 'O místo v pořadí můžeš hrát po přihlášení na nové desce.';
    if (standings.status === 'ready') return 'Pro tuto desku nemáš ověřený soutěžní čas.';
    return '';
  }
  const view = () => ({standings, rankNote: rankNote()});
  async function loadStandings(more = false) {
    if (!active || !notify || !samePlayer() || editorial) return;
    if (more && (standings.status !== 'ready' || !Number.isInteger(standings.nextOffset) || standings.moreStatus === 'loading')) return;
    const offset = more ? standings.nextOffset : 0;
    const ticket = ++generation;
    const current = () => active && generation === ticket && samePlayer();
    if (!online()) {
      standings = more ? {...standings, moreStatus: 'error'} : emptyStandings('offline');
      notify(view()); return;
    }
    if (more) { standings = {...standings, moreStatus: 'loading'}; notify(view()); }
    else if (standings.status !== 'loading') { standings = emptyStandings('loading'); notify(view()); }
    try {
      // A fresh third link finishes first; a reopened result is a pure read.
      if (key) await commands.get(key);
      if (!current()) return;
      const query = new URLSearchParams({boardId});
      if (more) query.set('offset', String(offset));
      const data = await window.api('/api/rankings/spojky?' + query, {authProfile: signedIn()});
      if (!current()) return;
      if (data?.boardId !== boardId || !Array.isArray(data.rows) || !Number.isInteger(data.total)) throw new Error('Neplatné pořadí');
      const rows = data.rows.map(row => ({...row, isMe: row.isMine === true}));
      standings = {status: 'ready', total: data.total, rows: more ? [...standings.rows, ...rows] : rows,
        mine: data.myResult ? {...data.myResult, name: 'Ty', isMe: true} : null,
        nextOffset: Number.isInteger(data.nextOffset) && data.nextOffset > offset ? data.nextOffset : null, moreStatus: null};
    } catch {
      if (!current()) return;
      standings = more ? {...standings, moreStatus: 'error'} : emptyStandings(online() ? 'error' : 'offline');
    }
    notify(view());
  }
  return {
    onTiming, get opening() { return anchor; }, reload: () => loadStandings(), loadMore: () => loadStandings(true),
    result(snapshot, update) {
      stats = snapshot; notify = update;
      if (editorial) return {standings: emptyStandings('ready'), rankNote: 'Redakční dohrání se do pořadí nezapisuje.'};
      standings = emptyStandings(online() ? 'loading' : 'offline');
      queueMicrotask(() => loadStandings());
      return view();
    },
    destroy() { active = false; generation++; notify = null; },
  };
}
