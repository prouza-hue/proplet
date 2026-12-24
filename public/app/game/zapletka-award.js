// A local win is a claim, never a source of XP. The server grants each
// (player, board) once, including a retry after a response was lost.
(() => {
  'use strict';
  const prefix = 'proplet.zapletka.award.v1:';
  const namespace = owner => prefix + encodeURIComponent(owner) + ':';
  const keyOf = (owner, boardId) => namespace(owner) + encodeURIComponent(boardId);
  const fallback = new Map();
  const validId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,79}$/.test(id);
  const online = () => navigator.onLine !== false;
  const same = (a, b) => !!a && !!b && a.id === b.id && a.token === b.token;
  let flight = null, rejectedAuth = null, retryTimer;

  function scope() {
    try { return window.playerScope?.(); } catch { return null; }
  }
  function profile() {
    let user;
    try { user = window.getProfile?.(); } catch { return null; }
    return user?.token && validId(user.id) && user.id !== 'guest' && user.id === scope()
      ? { id: user.id, token: user.token } : null;
  }
  // Only the canonical solution from the game and positional proof may cross
  // the storage/API boundary. Never persist an input field, guess log or token.
  function proofOf(value) {
    const { boardId, finds, solution } = value || {};
    if (!validId(boardId) || !Array.isArray(finds) || !finds.length || finds.length > 4 ||
        typeof solution !== 'string' || !solution.trim() || solution.length > 120) return null;
    const rows = new Set(), intervals = [];
    for (const interval of finds) {
      if (!Array.isArray(interval) || interval.length !== 3 || ![...interval].every(Number.isSafeInteger)) return null;
      const [row, start, end] = interval;
      if (row < 0 || row > 3 || rows.has(row) || start < 0 || end <= start) return null;
      rows.add(row);
      intervals.push([row, start, end]);
    }
    return { boardId, finds: intervals, solution };
  }
  function receiptOf(data, boardId) {
    if (data?.boardId !== boardId || typeof data.newlyGranted !== 'boolean' ||
        ![100, 150, 200].includes(data.points) || ![0, 20].includes(data.monthlyEditionPoints) ||
        typeof data.grantedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d\d:\d\d)$/.test(data.grantedAt) ||
        !Number.isFinite(Date.parse(data.grantedAt))) return null;
    const { newlyGranted, points, grantedAt, monthlyEditionPoints } = data;
    return { boardId, newlyGranted, points, grantedAt, monthlyEditionPoints };
  }
  function parse(raw, boardId) {
    let row;
    try { row = JSON.parse(raw); } catch { return null; }
    if (row?.state === 'confirmed') {
      const receipt = receiptOf(row.receipt, boardId);
      return receipt ? { state: 'confirmed', receipt } : null;
    }
    if (row?.state !== 'pending' && row?.state !== 'failed') return null;
    const proof = proofOf(row.proof);
    if (proof?.boardId !== boardId) return null;
    const attempts = Number.isSafeInteger(row.attempts) ? Math.min(5, Math.max(0, row.attempts)) : 0;
    const retryAt = Number.isSafeInteger(row.retryAt) ? row.retryAt : 0;
    return { state: row.state, proof, attempts, retryAt };
  }
  function load(owner, boardId) {
    const key = keyOf(owner, boardId);
    try { return parse(fallback.has(key) ? fallback.get(key) : localStorage.getItem(key), boardId); }
    catch { return null; }
  }
  function changed(owner, boardId) {
    document.dispatchEvent(new CustomEvent('proplet:zapletka-award', { detail: { owner, boardId } }));
  }
  function write(owner, boardId, row) {
    const key = keyOf(owner, boardId), previous = load(owner, boardId);
    const raw = row === null ? null : JSON.stringify(row);
    try {
      if (raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
      fallback.delete(key);
    } catch { fallback.set(key, raw); }
    if (previous?.state !== row?.state) changed(owner, boardId);
    return !fallback.has(key);
  }
  function boardIds(owner) {
    const start = namespace(owner), result = new Set();
    function collect(key) {
      if (!key?.startsWith(start)) return;
      try {
        const id = decodeURIComponent(key.slice(start.length));
        if (validId(id)) result.add(id);
      } catch { /* An unreadable key cannot identify an award. */ }
    }
    fallback.forEach((_, key) => collect(key));
    try { for (let i = 0; i < localStorage.length; i++) collect(localStorage.key(i)); } catch {}
    return result;
  }
  function read(owner, boardId) {
    if (!validId(owner) || owner !== scope() || !validId(boardId)) return null;
    const row = load(owner, boardId);
    return !row || row.state === 'confirmed' ? row : { state: row.state };
  }
  // Only a server receipt may mark a win from another device as paid.
  function restore(owner, value) {
    if (!validId(owner) || owner === 'guest' || owner !== scope() || !validId(value?.boardId)) return false;
    const receipt = receiptOf(value, value.boardId);
    if (!receipt || receipt.newlyGranted) return false;
    if (load(owner, receipt.boardId)?.state !== 'confirmed') {
      write(owner, receipt.boardId, { state:'confirmed', receipt });
    }
    return true;
  }
  function record(owner, value) {
    const proof = proofOf(value);
    if (!proof || !validId(owner) || owner !== scope()) return null;
    const row = load(owner, proof.boardId);
    if (!row || row.state === 'failed') write(owner, proof.boardId, { state: 'pending', proof });
    if (owner !== 'guest' && row?.state !== 'confirmed') queueMicrotask(flush);
    return read(owner, proof.boardId);
  }
  // Account acceptance calls this synchronously, before it stores the profile.
  function adoptGuest(owner) {
    if (!validId(owner) || owner === 'guest' || !['guest', owner].includes(scope())) return;
    for (const boardId of boardIds('guest')) {
      const guest = load('guest', boardId);
      if (guest?.state !== 'pending') continue;
      const target = load(owner, boardId);
      if (!target || target.state === 'failed') write(owner, boardId, guest);
      else if (fallback.has(keyOf(owner, boardId))) write(owner, boardId, target);
      // Do not discard the only durable copy if writing the account hit quota.
      if (!fallback.has(keyOf(owner, boardId)) || fallback.has(keyOf('guest', boardId))) {
        write('guest', boardId, null);
      }
    }
    queueMicrotask(flush);
  }
  function removeAccount(owner) {
    if (!validId(owner)) return;
    if (flight?.profile.id === owner) flight = null;
    if (rejectedAuth?.id === owner) rejectedAuth = null;
    for (const boardId of boardIds(owner)) write(owner, boardId, null);
  }

  const current = job => flight === job && same(job.profile, profile());
  async function refresh(user, job) {
    if (!same(user, profile())) return;
    // At sign-in an older snapshot may still be reading the pre-award balance.
    // The usual refresh helper would coalesce into that request and miss this grant.
    const prior = typeof accountProgressRequest === 'undefined' ? null : accountProgressRequest;
    if (same(prior?.profile, user)) {
      try { await prior.promise; } catch { /* The new snapshot can still succeed. */ }
      if (!same(user, profile()) || (job && !current(job))) return;
    }
    try { await window.refreshRemoteProfile?.(); } catch { /* Receipt is already durable. */ }
  }
  async function drain(job) {
    const user = job.profile, owner = user.id;
    let confirmed = false;
    while (current(job) && online() && !same(rejectedAuth, user)) {
      const pending = Array.from(boardIds(owner), id => load(owner, id)).filter(row => row?.state === 'pending');
      if (!pending.length) break;
      // A server cooldown also applies to newly queued boards and survives reload.
      const wait = Math.max(...pending.map(row => row.retryAt)) - Date.now();
      if (wait > 0) {
        retryTimer = setTimeout(flush, Math.min(wait, 2147483647));
        break;
      }
      const { proof, attempts } = pending[0], { boardId } = proof;
      let receipt = null, failure;
      try {
        const result = await window.api('/api/zapletka/result', {
          method: 'POST', authProfile: user, body: JSON.stringify(proof)
        });
        receipt = receiptOf(result, boardId);
      } catch (error) { failure = error; }
      // Deletion, sign-out or a different tab's confirmation wins over late responses.
      if (!current(job)) break;
      if (load(owner, boardId)?.state !== 'pending') continue;
      if (receipt) {
        write(owner, boardId, { state: 'confirmed', receipt });
        confirmed = true;
        continue;
      }
      const status = Number(failure?.status);
      if (status === 401) {
        rejectedAuth = user;
        break;
      }
      if (status >= 400 && status < 500 && ![408, 425, 429].includes(status)) {
        write(owner, boardId, { state: 'failed', proof });
        continue;
      }
      const retryAfter = Number(failure?.retryAfterMs), backoff = Math.min(300000, 15000 * 2 ** attempts);
      const delay = Number.isSafeInteger(retryAfter) && retryAfter > 0
        ? (status === 429 ? retryAfter : Math.max(backoff, retryAfter)) : backoff;
      write(owner, boardId, { state: 'pending', proof, attempts: attempts + 1, retryAt: Date.now() + Math.min(delay, 2147483647) });
    }
    if (confirmed && current(job)) await refresh(user, job);
  }
  async function run(job) {
    // Re-read storage inside the lock. On browsers without Web Locks the
    // server's unique player/board grant remains the authority.
    let entered = false;
    if (navigator.locks?.request) {
      try {
        return await navigator.locks.request(namespace(job.profile.id), () => {
          entered = true;
          return drain(job);
        });
      } catch (error) { if (entered) throw error; }
    }
    return drain(job);
  }
  function flush() {
    const user = profile();
    if (!same(rejectedAuth, user)) rejectedAuth = null;
    if (flight && !same(flight.profile, user)) flight = null;
    if (!user || rejectedAuth || !online() || typeof window.api !== 'function') {
      clearTimeout(retryTimer);
      return Promise.resolve();
    }
    if (flight) {
      flight.again = true;
      return flight.promise;
    }
    const job = flight = { profile: user, again: false };
    // A second record() can arrive even while the last profile is refreshing.
    // All callers joining this flight must await that work, too.
    job.promise = Promise.resolve().then(async () => {
      try {
        do {
          job.again = false;
          clearTimeout(retryTimer);
          await run(job);
        } while (job.again && current(job) && online() && !same(rejectedAuth, user));
      } finally {
        if (flight === job) flight = null;
      }
    });
    return job.promise;
  }

  window.PropletZapletkaAwards = { record, read, restore, adoptGuest, removeAccount, flush };
  for (const event of ['proplet:ready', 'proplet:account-changed']) document.addEventListener(event, flush);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
  window.addEventListener('online', flush);
  window.addEventListener('pageshow', flush);
  window.addEventListener('storage', event => {
    if (event.key === null) { fallback.clear(); flight = null; }
    if (event.key === null || event.key === 'proplet-v2-profile') { flush(); return; }
    const owner = scope();
    if (!owner || !event.key?.startsWith(namespace(owner))) return;
    let boardId;
    try { boardId = decodeURIComponent(event.key.slice(namespace(owner).length)); } catch { return; }
    if (!validId(boardId)) return;
    fallback.delete(event.key);
    const row = load(owner, boardId);
    if (row?.state === parse(event.oldValue, boardId)?.state) return;
    changed(owner, boardId);
    if (row?.state === 'confirmed') refresh(profile());
    if (row?.state === 'pending') flush();
  });
})();
