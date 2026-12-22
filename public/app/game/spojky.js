import { boardScore, forgetScoreReceipts } from './spojky-score.js?v=spojky-result1';
import { resultAward, transferAwards } from './spojky-award.js';
import { accountProgress, mergeAccountProgress, getProgress, launchSubtitle, difficultyLabel, mountGame, transferProgress } from '../../design/spojky/game.js?v=spojky4141r1';

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' });
const prettyDate = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'long' });
const pragueHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', hourCycle: 'h23' });
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const requestedDay = new URLSearchParams(location.search).get('spojkyReview');
const review = window.PROPLET_RUNTIME_META?.environment === 'preview' && isoDate(requestedDay);
const today = () => review ? requestedDay : dateFormat.format(new Date());
const cacheKey = 'proplet.spojky.edition.v1.' + (review ? 'review' : 'live');
const scopeFor = id => (review ? 'review.' : 'live.') + encodeURIComponent(id).replaceAll('.', '%2E');
const scope = () => scopeFor(window.playerScope?.() || 'guest');
const entry = document.getElementById('spojkyWeeklyBtn');
const screen = document.getElementById('screen-spojky');
let edition = null;
let checked = '';
let pending;
let pendingDay = '';
let settledDay = '';
let playing;
let mountedScore;
let sampleTicket = 0;
let previewActive = false;
let mountedScope;
let mountedBoard;
let midnight;

function validEdition(data, day) {
  if (!data?.available || !isoDate(data.start) || !isoDate(data.end) || day < data.start || day > data.end) return false;
  const board = data.board;
  return Number.isInteger(data.week) && data.week > 0 && typeof board?.id === 'string' &&
    Array.isArray(board.rows) && board.rows.length > 0 && board.rows.every(row => typeof row === 'string' && row.length === board.rows[0].length && row.length > 0) &&
    Array.isArray(board.chain) && board.chain.length === 4 && Array.isArray(board.shuffle) && board.shuffle.length === 4 &&
    Array.isArray(board.answers) && board.answers.length === 3 &&
    board.answers.every(answer => typeof answer?.word === 'string' && Array.isArray(answer.path));
}
function available() { return validEdition(edition, today()); }
function nextLabel() {
  return isoDate(edition?.nextStart) ? 'Další deska vyjde ' + prettyDate.format(new Date(edition.nextStart + 'T12:00:00Z')) : '';
}
function nextCardLabel(nextStart, day) {
  if (!isoDate(nextStart)) return '';
  // Compare Prague calendar dates at a common UTC midnight, including across DST.
  const days = (Date.parse(nextStart) - Date.parse(day)) / 86400000;
  if (!(days > 0)) return '';
  if (days === 1) return 'Příští již zítra';
  return `Příští již za ${days} ${days <= 4 ? 'dny' : 'dní'}`;
}
function updateCard() {
  entry.hidden = !available();
  if (entry.hidden) return;
  const { status, found } = getProgress(edition.board, scope());
  const detail = entry.querySelector('.os-spojky-detail');
  const action = entry.querySelector('.os-spojky-action-text');
  const reward = entry.querySelector('.os-reward');
  const complete = status === 'complete';
  entry.dataset.state = status;
  const newBoardDetail = edition.week === 1 ? launchSubtitle(today(), edition.start) : difficultyLabel(edition.board);
  detail.textContent = complete ? nextCardLabel(edition.nextStart, today()) : status === 'started' ? `${found} ze 3` : newBoardDetail;
  entry.querySelector('.os-spojky-done').hidden = !complete;
  if (reward) reward.hidden = complete || review;
  action.textContent = complete ? 'Výsledek' : status === 'started' ? 'Pokračovat' : 'Hrát';
  const label = complete ? ['Spojky. Hotovo. Prohlédnout výsledek', detail.textContent]
    : status === 'started' ? ['Pokračovat ve Spojkách', 'Nalezeno ' + detail.textContent] : ['Hrát Spojky', newBoardDetail];
  if (reward && !reward.hidden) label.push(reward.textContent);
  entry.setAttribute('aria-label', label.filter(Boolean).join('. '));
}

function readSaved(day) {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey));
    return validEdition(saved, day) ? saved : null;
  } catch { return null; }
}
let syncTimer;
let syncing = false;
let queued = false;
let retryMs = 15000;
let lastSync;
let syncGeneration = 0;
let refusedGeneration;

// Keep only outstanding progress, never a board, score, award or credential.
// Four editions cover one publishing week. Normal per-word receipts are untouched.
const progressKey = owner => 'proplet.spojky.unsent.v1:' + owner;
const volatileProgress = new Map();
function unsent(owner) {
  try {
    const raw = volatileProgress.get(owner) ?? localStorage.getItem(progressKey(owner));
    if (!raw || raw.length > 8192) return [];
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    return rows.slice(-4).filter(row => typeof row?.boardId === 'string' && row.boardId.length <= 80
      && Array.isArray(row.paths) && row.paths.length === 3 && row.paths.every(Array.isArray)
      && Array.isArray(row.hints) && row.hints.length === 3)
      .map(({boardId, started, hints, paths}) => ({boardId, started, hints, paths}));
  } catch { return []; }
}
function storeUnsent(owner, rows) {
  const raw = JSON.stringify(rows.slice(-4));
  try {
    if (rows.length) localStorage.setItem(progressKey(owner), raw);
    else localStorage.removeItem(progressKey(owner));
    volatileProgress.delete(owner);
  } catch { volatileProgress.set(owner, raw); }
}
function acknowledge(owner, saved, remote) {
  // The server merges finds across devices. A response must include each find
  // and at least the submitted hint levels before its local marker can go.
  if ((saved.started && !remote.started) ||
      saved.paths.some((path, i) => path.length && !remote.paths[i]?.length) ||
      saved.hints.some((level, i) => level > (remote.hints?.[i] ?? 0))) {
    throw new Error('Server nepotvrdil celý postup Spojek');
  }
  const rows = unsent(owner);
  const index = rows.findIndex(row => row.boardId === saved.boardId);
  if (index < 0) return;
  if (JSON.stringify(rows[index]) !== JSON.stringify(saved)) { queued = true; return; }
  rows.splice(index, 1);
  storeUnsent(owner, rows);
}
function progressSaved(board, owner) {
  const profile = window.getProfile?.();
  if (review || !profile?.token || !profile.id || scopeFor(profile.id) !== owner || scope() !== owner) return;
  const rows = unsent(owner).filter(row => row.boardId !== board.id);
  rows.push({boardId:board.id, ...accountProgress(board, owner)});
  storeUnsent(owner, rows);
  scheduleSync(200);
}

function scheduleSync(delay = 0) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncProgress, delay);
}

async function syncProgress() {
  const profile = window.getProfile?.();
  if (review || !profile?.token || !profile.id || navigator.onLine === false || refusedGeneration === syncGeneration) return;
  const owner = scopeFor(profile.id);
  if (scope() !== owner) return;
  if (syncing) { queued = true; return; }
  const generation = syncGeneration;
  const current = () => generation === syncGeneration && scope() === owner && window.getProfile?.()?.token === profile.token;
  let retry = false;
  syncing = true;
  try {
    if (mountedScore?.opening) await mountedScore.opening;
    if (!current()) return;
    // The open game and Today's card can refer to different editions after midnight.
    const todayBoard = available() ? edition.board : null;
    const jobs = new Map(unsent(owner).map(row => [row.boardId, row]));
    if (todayBoard && !jobs.has(todayBoard.id)) jobs.set(todayBoard.id, null);
    for (const [boardId, saved] of jobs) {
      if (!current() || navigator.onLine === false) return;
      const board = todayBoard?.id === boardId ? todayBoard :
        mountedScope === owner && mountedBoard?.id === boardId ? mountedBoard : null;
      const snapshot = () => JSON.stringify(board ? {boardId, ...accountProgress(board, owner)} : saved);
      const body = snapshot();
      if (!saved && lastSync?.owner === owner && lastSync.body === body && Date.now() - lastSync.at < 1500) continue;
      try {
        const remote = await window.api('/api/spojky/progress', { method: 'POST', authProfile: profile, body });
        if (!current()) return;
        if (!Array.isArray(remote?.paths) || (remote.boardId != null && remote.boardId !== boardId)) throw new Error('Chybí postup Spojek');
        if (saved) acknowledge(owner, saved, remote);
        if (!board) continue;
        const localChanged = snapshot() !== body;
        if (mergeAccountProgress(board, owner, remote)) {
          if (mountedScope === owner && mountedBoard?.id === boardId) playing?.refreshProgress();
          updateCard();
        }
        if (localChanged) queued = true;
        else lastSync = { owner, body: snapshot(), at: Date.now() };
      } catch (error) {
        if (!current()) return;
        if (error.status === 401 || error.status === 403) { refusedGeneration = generation; return; }
        if (!error.status || error.status === 429 || error.status >= 500) retry = true;
      }
    }
    if (!retry) retryMs = 15000;
    else if (!document.hidden && retryMs <= 60000) {
      scheduleSync(retryMs);
      retryMs *= 2;
    }
  } finally {
    syncing = false;
    if (queued) { queued = false; scheduleSync(); }
  }
}

function announce() {
  scheduleSync();
  settledDay = today();
  updateCard();
  document.dispatchEvent(new CustomEvent('proplet:spojky-ready'));
}
function refresh(force = false) {
  const day = today();
  if (!force && checked === day) return pending || Promise.resolve();
  if (pending && pendingDay === day) return pending;
  if (!validEdition(edition, day)) edition = readSaved(day);
  if (edition) announce();
  else updateCard();
  if (navigator.onLine === false) {
    if (settledDay !== day) announce();
    return Promise.resolve();
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  const request = Promise.resolve().then(async () => {
    try {
      const url = '/api/spojky' + (review ? '?review=' + encodeURIComponent(day) : '');
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      if (day !== today() || typeof data?.available !== 'boolean' || !isoDate(data.date)) return;
      if (data.available && !validEdition(data, day)) return;
      edition = data.available ? data : null;
      checked = day;
      try {
        if (edition) localStorage.setItem(cacheKey, JSON.stringify(edition));
        else localStorage.removeItem(cacheKey);
      } catch { /* The active game also works in memory. */ }
    } catch { /* Keep a published board only through its stated end date. */ }
  }).finally(() => {
    clearTimeout(timeout);
    if (pending === request) pending = null;
    if (day === today()) announce();
  });
  pending = request;
  pendingDay = day;
  return request;
}
function scheduleMidnight() {
  clearTimeout(midnight);
  if (review) return;
  const utc = Date.parse(today() + 'T00:00:00Z') + 86400000;
  const boundary = utc - Number(pragueHour.format(utc)) * 3600000;
  midnight = setTimeout(() => { lastSync = null; refresh(); scheduleSync(); scheduleMidnight(); }, Math.max(500, boundary - Date.now() + 100));
}

function previewRoute() { return window.spojkyScorePreviewRoute?.(new URLSearchParams(location.search)); }
function clearPreviewRoute() {
  const url = new URL(location.href);
  if (url.searchParams.get('open') === 'spojky') url.searchParams.delete('open');
  url.searchParams.delete('spojkySample');
  url.searchParams.delete('spojkyPlaytest');
  history.replaceState(history.state, '', url);
}
function open(replace = false) {
  if (!available() && previewRoute() !== 'sample') return false;
  if (!screen.classList.contains('active')) {
    if (!document.getElementById('screen-daily').classList.contains('active')) window.nav('daily', { replace: true });
    window.nav('spojky', { replace: replace === true });
  }
  return true;
}
async function openEntry(restore) {
  const route = previewRoute();
  if (route === 'playtest' && window.PROPLET_SPOJKY_SCORE_PREVIEW === true) {
    const { prepareScorePlaytest } = await import('./spojky-playtest.js');
    if (!(await prepareScorePlaytest())) { clearPreviewRoute(); return; }
  }
  const url = new URL(location.href);
  if (!route && url.searchParams.get('open') === 'spojky') {
    url.searchParams.delete('open');
    history.replaceState(history.state, '', url);
  }
  if (route !== 'sample') await refresh();
  if (document.getElementById('screen-daily').classList.contains('active') && !open(restore)) {
    window.showToast?.('Aktuální Spojky se nepodařilo otevřít. Zkus to znovu za chvíli.');
  }
}
function dailyStatus() {
  const day = today();
  try {
    const daily = window.dailyResultState(day);
    if (daily.active) return 'done';
    if (window.savedProgressFor(daily.puzzle, 'daily', day)) return 'started';
  } catch { /* The daily bank may still be loading on an offline start. */ }
  return 'new';
}
function shareResult(boardEdition, stats, standings) {
  const clock = standings?.mine?.elapsedMs ?? stats?.elapsedMs;
  const seconds = Number.isFinite(clock) ? Math.max(1, Math.floor(clock / 1000)) : null;
  const duration = seconds === null ? '' : ` za ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const date = prettyDate.format(new Date(boardEdition.start + 'T12:00:00Z'));
  const rank = standings?.mine?.rank;
  const place = Number.isInteger(rank) && rank > 0 ? ` V pořadí mám ${rank}. místo.` : '';
  return window.shareProplet(`Spojky z ${date} mám hotové${duration}.${place}\n\nZahraj si taky: https://hrajproplet.cz/?open=spojky&via=share-spojky`);
}
function resultActions(boardEdition, score) {
  return {
    onResult(firstFinish, updateReward, paths, stats) {
      const status = dailyStatus();
      const award = review ? {} : resultAward(boardEdition, firstFinish, updateReward, paths);
      return { ...award, ...score.result(stats, updateReward), primaryLabel: status === 'done' ? 'Zpět domů' : status === 'started' ? 'Pokračovat v denní výzvě' : 'Hrát dnešní výzvu' };
    },
    onPrimary() {
      const done = dailyStatus() === 'done';
      window.nav('daily', { replace: true });
      if (!done) window.startDaily();
    },
    onShare: (stats, standings) => shareResult(boardEdition, stats, standings),
    onRetryStandings: score.reload, onMoreStandings: score.loadMore,
  };
}
function syncScreen(name) {
  if (name !== 'spojky') {
    sampleTicket++;
    if (previewActive) { clearPreviewRoute(); previewActive = false; }
  } else {
    previewActive = Boolean(previewRoute());
  }
  if (name === 'spojky' && !playing && previewRoute() === 'sample') {
    const ticket = ++sampleTicket;
    import('./spojky-result-example.js?v=spojky4141r1').then(({ mountSample }) => {
      if (ticket !== sampleTicket || playing || !screen.classList.contains('active')) return;
      const playUrl = window.PROPLET_SPOJKY_SCORE_PREVIEW === true ? '/?open=spojky&spojkyPlaytest=1' : '/?open=spojky';
      playing = mountSample(screen, { onPlay: () => location.assign(playUrl), onBack: () => window.nav('daily', { replace: true }) });
    }).catch(() => {
      if (ticket !== sampleTicket) return;
      window.nav('daily', {replace: true});
      window.showToast?.('Ukázku výsledku se nepodařilo načíst. Otevři odkaz znovu.');
    });
    return;
  }
  if (name === 'spojky' && available() && !playing) {
    mountedScope = scope();
    mountedBoard = edition.board;
    scheduleSync();
    const boardEdition = edition;
    const boardOwner = mountedScope;
    mountedScore = boardScore(boardEdition, {editorial: review});
    screen.scrollTop = 0;
    playing = mountGame(screen, { board: boardEdition.board, week: boardEdition.week, storageScope: mountedScope,
      onTiming: mountedScore.onTiming, resultActions: resultActions(boardEdition, mountedScore), hintImage: '/assets/hints/printshop/gentle-v1.webp', nextLabel: nextLabel(),
      onFind: complete => {
        if (!review) window.PropletGrowth?.spojky?.('played');
        if (!document.documentElement.classList.contains('calm-preference-v334')) window.fx?.(complete ? 'win' : 'correct');
      },
      onBack: () => history.back(), onProgress: updateCard, onSave: () => progressSaved(boardEdition.board, boardOwner),
      onMilestone: phase => {
        if (!review) {
          window.trackProductEvent?.(`spojky_${phase}`, { puzzleId: boardEdition.board.id });
          window.PropletGrowth?.spojky?.(phase);
        }
      } });
  } else if (name !== 'spojky' && playing) {
    playing.destroy();
    mountedScore?.destroy();
    mountedScore = null;
    playing = null;
    mountedScope = null;
    updateCard();
    if (name === 'daily' && !entry.hidden) requestAnimationFrame(() => entry.focus({ preventScroll: true }));
  }
}
function accountChanged() {
  syncGeneration++;
  lastSync = null;
  retryMs = 15000;
  scheduleSync();
  if (playing && mountedScope && mountedScope !== scope()) window.nav('daily', { replace: true });
  updateCard();
}

window.PropletSpojky = {
  available, settled: () => settledDay === today(), open: () => open(), openEntry,
  adoptGuest: id => {
    scheduleSync();
    if (!review) transferAwards('guest', id);
    return transferProgress(scopeFor('guest'), scopeFor(id));
  },
  removeAccount: id => {
    syncGeneration++;
    lastSync = null;
    storeUnsent(scopeFor(id), []);
    forgetScoreReceipts(id);
    if (!review) transferAwards(id, null);
    return transferProgress(scopeFor(id), null);
  },
};
entry.addEventListener('click', () => open());
document.addEventListener('proplet:screen-changed', event => syncScreen(event.detail.screen));
document.addEventListener('proplet:account-changed', accountChanged);
window.addEventListener('storage', event => {
  if (event.key === 'proplet-v2-profile' || event.key === null) accountChanged();
  if (event.key?.startsWith('proplet.spojky.crossings.v1.')) updateCard();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { lastSync = null; refresh(); scheduleSync(); scheduleMidnight(); }
});
window.addEventListener('online', () => { lastSync = null; mountedScore?.reload(); refresh(true); scheduleSync(); });
window.addEventListener('pageshow', event => { if (event.persisted) { lastSync = null; refresh(); scheduleSync(); scheduleMidnight(); } });
refresh();
scheduleMidnight();
