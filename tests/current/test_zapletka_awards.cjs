'use strict';
// Synthetic claims only. Separate VM contexts model tabs with the same local
// store, different clocks and credentials, and controlled delivery of responses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../../public/app/game/zapletka-award.js'), 'utf8');
const a = { id: 'fixture:a', token: 'session-one', stats: { points: 37 } };
const b = { id: 'fixture:b', token: 'session-two', stats: { points: 11 } };
const proof = boardId => ({ boardId, finds: [[0, 3, 7], [2, 1, 4]], solution: 'Fiktivní heslo' });
const receipt = (boardId, patch = {}) => ({
  boardId, newlyGranted: true, points: 150, monthlyEditionPoints: 20,
  grantedAt: '2026-12-24T11:50:52.484297+01:00', ...patch
});
const failure = (status, retryAfterMs = 0) => Object.assign(new Error('synthetic'), { status, retryAfterMs });
const tick = () => new Promise(resolve => setImmediate(resolve));
const plain = value => JSON.parse(JSON.stringify(value));
const check = (v, expected) => assert.deepEqual(plain(v), expected);

function tab(shared = new Map(), user = null, locks) {
  const requests = [], changes = [], refreshed = [], timers = new Map();
  const navigator = { onLine: true, locks };
  const document = new EventTarget(), events = new EventTarget();
  let now = Date.parse('2026-12-24T10:00:00Z'), counter = 0;
  const storage = {
    full: false,
    get length() { return shared.size; },
    key(i) { return [...shared.keys()][i]; },
    getItem: key => shared.get(key) ?? null,
    setItem(key, value) { if (this.full) throw Error('quota'); shared.set(key, value); },
    removeItem: key => shared.delete(key)
  };
  const window = {
    addEventListener: events.addEventListener.bind(events),
    getProfile: () => user,
    playerScope: () => user?.id || 'guest',
    refreshRemoteProfile: async () => { refreshed.push(user?.id); },
    async api(route, options) {
      const body = JSON.parse(options.body);
      requests.push({ route, method: options.method, auth: plain(options.authProfile), body });
      return window.reply(body);
    },
    reply: data => receipt(data.boardId)
  };
  document.addEventListener('proplet:zapletka-award', e => changes.push(plain(e.detail)));
  const sandbox = {
    window, navigator, document, localStorage: storage, queueMicrotask,
    CustomEvent: class extends Event { constructor(type, options) { super(type); this.detail = options.detail; } },
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, delay) { timers.set(++counter, { fn, at: now + delay }); return counter; },
    clearTimeout(id) { timers.delete(id); }
  };
  vm.runInNewContext(source, sandbox);
  return {
    q: window.PropletZapletkaAwards, window, storage, requests, changes, refreshed, navigator, timers,
    set activeSnapshot(value) { sandbox.accountProgressRequest = value; },
    account(next) { user = next; document.dispatchEvent(new Event('proplet:account-changed')); },
    ready() { document.dispatchEvent(new Event('proplet:ready')); },
    signal(type, fields = {}) { events.dispatchEvent(Object.assign(new Event(type), fields)); },
    async advance(ms) {
      now += ms;
      for (const [id, timer] of timers) if (timer.at <= now) { timers.delete(id); timer.fn(); }
      await tick();
    }
  };
}

async function guestAndReload() {
  const disk = new Map(), first = tab(disk);
  const submitted = { ...proof('sample-1'), typedGuess: 'private draft', user: 'extra', points: 200 };
  check(first.q.record('guest', submitted), { state: 'pending' });
  submitted.finds[0][1] = 100;
  await first.q.flush();
  assert.equal(first.requests.length, 0);
  assert(!JSON.stringify([...disk]).includes('private draft'));
  const t = tab(disk);
  t.navigator.onLine = false;
  t.q.adoptGuest(a.id);
  assert.equal(t.q.read('guest', 'sample-1'), null);
  t.account(a);
  t.q.record(a.id, proof('sample-2'));
  assert.equal(t.q.record(b.id, proof('wrong-owner')), null);
  check(t.q.read(a.id, 'sample-1'), { state: 'pending' });
  await tick();
  assert.equal(t.requests.length, 0);

  const resumed = tab(disk, a);
  resumed.window.reply = body => receipt(body.boardId, body.boardId === 'sample-1' ?
    { newlyGranted: false, points: 100, monthlyEditionPoints: 0 } : { points: 200 });
  resumed.ready();
  resumed.signal('online');
  await Promise.all([resumed.q.flush(), resumed.q.flush()]);
  assert.equal(resumed.requests.length, 2);
  for (const request of resumed.requests) {
    assert.equal(request.route, '/api/zapletka/result');
    assert.equal(request.method, 'POST');
    assert.equal(request.auth.id, a.id);
    assert.equal(request.auth.token, a.token);
    assert.deepEqual(request.body, proof(request.body.boardId));
    check(resumed.q.read(a.id, request.body.boardId),
      { state: 'confirmed', receipt: resumed.window.reply(request.body) });
  }
  assert.deepEqual(resumed.refreshed, [a.id]);
  assert.deepEqual(resumed.changes.map(e => e.boardId).sort(), ['sample-1', 'sample-2']);
  assert(!JSON.stringify([...disk]).includes(a.token));
  assert(!JSON.stringify([...disk]).includes('Fiktivní heslo'), 'a receipt replaces the proof');
  assert.equal(a.stats.points, 37, 'only a server profile refresh may change XP');
  resumed.account(null);
  resumed.q.record('guest', proof('sample-1'));
  resumed.q.adoptGuest(a.id);
  resumed.account(a);
  resumed.q.record(a.id, proof('sample-1'));
  await resumed.q.flush();
  assert.equal(resumed.requests.length, 2, 'revisit and guest re-adoption keep the original receipt');
}

async function failuresAndRetry() {
  const disk = new Map(), t = tab(disk, a);
  t.window.reply = () => { throw failure(429, 45000); };
  t.q.record(a.id, proof('backoff'));
  await t.q.flush();
  const retry = tab(disk, a);
  retry.window.reply = () => { throw failure(503); };
  retry.ready();
  await tick();
  await retry.advance(44999);
  assert.equal(retry.requests.length, 0, 'reload must not bypass Retry-After');
  await retry.advance(1);
  assert.equal(retry.requests.length, 1);
  retry.window.reply = () => receipt('different-board');
  await retry.advance(30000);
  check(retry.q.read(a.id, 'backoff'), { state: 'pending' });
  assert.equal(retry.refreshed.length, 0, 'a mismatched receipt cannot refresh or grant');
  retry.window.reply = () => receipt('backoff', { newlyGranted: false });
  await retry.advance(60000);
  check(retry.q.read(a.id, 'backoff'), { state: 'confirmed', receipt: retry.window.reply() });

  const auth = tab(new Map(), a);
  auth.window.reply = () => { throw failure(401); };
  auth.q.record(a.id, proof('auth'));
  await auth.q.flush();
  auth.signal('online');
  await auth.q.flush();
  check(auth.q.read(a.id, 'auth'), { state: 'pending' });
  assert.equal(auth.requests.length, 1);
  assert.equal(auth.timers.size, 0);
  auth.window.reply = () => receipt('auth');
  auth.account({ ...a, token: 'renewed' });
  await auth.q.flush();
  assert.equal(auth.requests[1].auth.token, 'renewed');
  assert.equal(auth.q.read(a.id, 'auth').state, 'confirmed');

  const refused = tab(new Map(), b);
  refused.window.reply = item => { if (item.boardId === 'rejected') throw failure(422); return receipt(item.boardId); };
  refused.q.record(b.id, proof('rejected'));
  refused.q.record(b.id, proof('other'));
  await refused.q.flush();
  refused.signal('pageshow');
  await tick();
  assert.equal(refused.requests.length, 2, 'a permanent refusal never loops or blocks another win');
  check(refused.q.read(b.id, 'rejected'), { state: 'failed' });
  assert.equal(refused.q.read(b.id, 'other').state, 'confirmed');
  refused.window.reply = item => receipt(item.boardId);
  refused.q.record(b.id, { ...proof('rejected'), finds: [[1, 0, 5]] });
  await refused.q.flush();
  assert.equal(refused.q.read(b.id, 'rejected').state, 'confirmed');
  assert.equal(refused.requests.length, 3);
}

async function identityRace() {
  const t = tab(new Map(), a);
  let release;
  t.window.reply = () => new Promise(resolve => { release = resolve; });
  t.q.record(a.id, proof('race'));
  await tick();
  t.account(null);
  t.window.reply = data => receipt(data.boardId);
  t.account(b);
  t.q.record(b.id, proof('race'));
  await t.q.flush();
  release(receipt('race'));
  await tick();
  assert.deepEqual(t.refreshed, [b.id], 'a late answer must not update a different profile');
  assert.equal(t.q.read(a.id, 'race'), null);
  t.account(a);
  check(t.q.read(a.id, 'race'), { state: 'pending' });
  await t.q.flush();
  assert.deepEqual(t.requests.map(r => r.auth.id), [a.id, b.id, a.id]);
  t.window.reply = () => new Promise(resolve => { release = resolve; });
  t.q.record(a.id, proof('deleted'));
  await tick();
  t.q.removeAccount(a.id);
  release(receipt('deleted'));
  await tick();
  assert.equal(t.q.read(a.id, 'deleted'), null);
  assert.equal(t.q.read(a.id, 'race'), null);
  t.account(b);
  assert.equal(t.q.read(b.id, 'race').state, 'confirmed', 'deletion is scoped');
}

async function profileRefreshRace() {
  for (const switchPlayer of [false, true]) {
    const t = tab(new Map(), a);
    let done;
    const snapshot = new Promise(resolve => { done = resolve; });
    t.activeSnapshot = { profile: a, promise: snapshot };
    t.q.record(a.id, proof('during-sign-in'));
    const claimed = t.q.flush();
    await tick();
    assert.equal(t.q.read(a.id, 'during-sign-in').state, 'confirmed');
    assert.equal(t.refreshed.length, 0, 'pre-award snapshot must finish before the new profile read');
    if (switchPlayer) t.account(b);
    t.activeSnapshot = null;
    done();
    await claimed;
    assert.deepEqual(t.refreshed, switchPlayer ? [] : [a.id]);
  }
  const t = tab(new Map(), a);
  let release, calls = 0;
  t.window.refreshRemoteProfile = () => ++calls === 1 ? new Promise(resolve => { release = resolve; }) : undefined;
  t.q.record(a.id, proof('first'));
  await tick();
  t.q.record(a.id, proof('second'));
  const joined = t.q.flush();
  release();
  await joined;
  assert.equal(t.q.read(a.id, 'second').state, 'confirmed', 'a joined flush waits for a new award during refresh');
  assert.equal(t.requests.length, 2);
}

async function concurrentTabs() {
  const disk = new Map();
  let prior = Promise.resolve();
  const locks = { request(_name, run) { prior = prior.then(run); return prior; } };
  const one = tab(disk, a, locks), two = tab(disk, a, locks);
  one.q.record(a.id, proof('shared'));
  const [[key, oldValue]] = disk.entries();
  await Promise.all([one.q.flush(), two.q.flush()]);
  assert.equal(one.requests.length + two.requests.length, 1, 'a waiting tab re-reads the durable receipt');
  two.signal('storage', { key, oldValue, newValue: disk.get(key) });
  check(two.changes, [{ owner: a.id, boardId: 'shared' }]);
  assert.deepEqual(two.refreshed, [a.id]);
  const late = tab(disk, a), winner = tab(disk, a);
  let reject;
  late.window.reply = () => new Promise((_, no) => { reject = no; });
  late.q.record(a.id, proof('no-lock'));
  await tick();
  await winner.q.flush();
  reject(failure(422));
  await tick();
  assert.equal(late.q.read(a.id, 'no-lock').state, 'confirmed', 'a racing refusal cannot undo a grant');
}

async function validationAndQuota() {
  const t = tab();
  for (const finds of [[], [[0, 4, 2]], [[4, 0, 3]], [[0, 0, 2], [0, 1, 3]], [[1, 2, 3, 4]]]) {
    assert.equal(t.q.record('guest', { ...proof('sample'), finds }), null);
  }
  t.q.record('guest', proof('persist'));
  t.storage.full = true;
  t.q.adoptGuest(a.id);
  assert.equal(t.q.read('guest', 'persist').state, 'pending', 'failed migration keeps the durable guest copy');
  t.storage.full = false;
  t.q.adoptGuest(a.id);
  t.account(a);
  await t.q.flush();
  assert.equal(t.requests.length, 1);
  t.storage.full = true;
  t.q.record(a.id, proof('memory-only'));
  await t.q.flush();
  assert.equal(t.q.read(a.id, 'memory-only').state, 'confirmed');
}

(async () => {
  await guestAndReload();
  await failuresAndRetry();
  await identityRace();
  await profileRefreshRace();
  await concurrentTabs();
  await validationAndQuota();
  console.log('PASS Zápletka guest claims, durable retry, account isolation, races and server-only awards');
})().catch(error => { console.error(error); process.exitCode = 1; });
