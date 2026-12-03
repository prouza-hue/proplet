'use strict';
const assert = require('node:assert/strict');

(async () => {
  const { boards } = await import('../../public/design/spojky/boards.js');
  const nativeDate = Date;
  let now = '2026-12-03T22:59:00Z'; // Last minute of the seventh Prague calendar day.
  global.Date = class extends nativeDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return nativeDate.parse(now); }
  };
  const nativeTimeout = setTimeout;
  global.setTimeout = (...args) => nativeTimeout(...args).unref();
  const saved = new Map();
  global.localStorage = {
    get length() { return saved.size; }, key: i => [...saved.keys()][i],
    getItem: k => saved.get(k) ?? null, setItem: (k,v) => saved.set(k,v), removeItem: k => saved.delete(k),
  };
  const nodes = new Map();
  class Node extends EventTarget {
    constructor() { super(); this.dataset = {}; this.classList = {contains: () => false}; }
    querySelector(key) { if (!nodes.has(key)) nodes.set(key, new Node()); return nodes.get(key); }
    setAttribute() {}
  }
  const card = new Node();
  global.document = Object.assign(new EventTarget(), {getElementById: () => card});
  let owner = 'guest';
  global.window = Object.assign(new EventTarget(), {playerScope: () => owner, PROPLET_RUNTIME_META: {environment: 'production'}});
  global.location = {search: '?spojkyReview=2027-01-18'};
  Object.defineProperty(global, 'navigator', {configurable: true, value: {onLine: true}});
  let reply = {available: true, date: '2026-12-03', week: 1, start: '2026-11-27', end: '2026-12-06', nextStart: '2026-12-07', board: boards[0]};
  const requests = [];
  global.fetch = async url => { requests.push(url); return {ok: true, json: async () => reply}; };
  const ready = () => new Promise(resolve => document.addEventListener('proplet:spojky-ready', resolve, {once: true}));
  const loaded = ready();
  await import('../../public/app/game/spojky.js');
  await loaded;
  const play = window.PropletSpojky;
  assert.deepEqual(requests, ['/api/spojky'], 'the production app must never request a future review date');
  assert.equal(play.available(), true);
  assert.equal(card.dataset.state, 'new');

  const detail = card.querySelector('.os-spojky-detail');
  assert.equal(detail.textContent, 'Nový herní mód');
  navigator.onLine = false;
  now = '2026-12-03T23:00:00Z';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(detail.textContent, '', 'the launch message expires offline while the first board is still current');

  const { getProgress, accountProgress, mergeAccountProgress } = await import('../../public/design/spojky/game.js');
  const board = boards[0];
  // Two real finds on the same board, one before sign-in and one from an existing account.
  const signature = [board.rows.join('/'), ...board.chain, ...board.answers.map(a => a.word)].join('|');
  for (const [scope, i] of [['live.guest', 0], ['live.alena', 1], ['review.guest', 2]]) {
    localStorage.setItem('proplet.spojky.crossings.v1.'+scope+'.'+board.id+'.answer.'+i, JSON.stringify({signature,path:board.answers[i].path}));
  }
  play.adoptGuest('alena'); owner = 'alena'; document.dispatchEvent(new Event('proplet:account-changed'));
  assert.deepEqual(getProgress(board, 'live.alena'), {status:'started', found:2});
  assert.match(card.querySelector('.os-spojky-detail').textContent, /2 ze 3/);
  assert.equal(getProgress(board, 'live.guest').found, 0);
  assert.equal(getProgress(board, 'review.guest').found, 1);
  localStorage.setItem('proplet.spojky.crossings.v1.live.alena.'+board.id+'.answer.2', JSON.stringify({signature,path:board.answers[2].path}));
  for (const [instant, label] of [
    ['2026-12-01T23:00:00Z', 'Příští již za 5 dní'],
    ['2026-12-03T23:00:00Z', 'Příští již za 3 dny'],
    ['2026-12-05T23:00:00Z', 'Příští již zítra'],
  ]) {
    now = instant;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(detail.textContent, label);
  }
  play.removeAccount(owner);
  assert.equal(getProgress(board, 'live.alena').found, 0);

  navigator.onLine = false;
  now = '2026-12-06T23:00:00Z'; // Midnight on Monday, new edition not cached.
  assert.equal(play.available(), false);
  assert.equal(play.open(), false, 'an old card must not open a retired edition');
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(card.hidden, true);
  assert.equal(play.settled(), true);
  assert.equal(requests.length, 1, 'offline rollover never fetches');
  navigator.onLine = true;
  reply = {available:true,date:'2026-12-07',week:2,start:'2026-12-07',end:'2026-12-13',nextStart:'2026-12-14',board:boards[1]};
  const refreshed = ready(); window.dispatchEvent(new Event('online')); await refreshed;
  assert.equal(card.hidden, false);
  assert.equal(card.dataset.state, 'new');
  assert.equal(play.available(), true);
  assert.equal(requests.length, 2);

  // A second device has no receipts. Restore the completed card before opening the game.
  const current = reply.board;
  const paths = current.answers.map(a => a.path);
  const complete = {boardId: current.id, started: true, paths, hints: [0,0,0], rewardSynced: true};
  const syncs = [];
  let remote = complete;
  window.getProfile = () => ({id: owner, token: 'fixture'});
  window.api = async (url, options) => {
    syncs.push({url, user: options.authProfile.id, progress: JSON.parse(options.body)});
    return remote;
  };
  const signIn = async id => {
    owner = id;
    document.dispatchEvent(new Event('proplet:account-changed'));
    await new Promise(resolve => nativeTimeout(resolve, 5));
  };
  await signIn('pavel');
  assert.equal(card.dataset.state, 'complete');
  assert.deepEqual(accountProgress(current, 'live.pavel').paths, paths);
  assert.equal(syncs[0].url, '/api/spojky/progress');
  assert.equal(syncs[0].user, 'pavel');
  assert.equal(syncs[0].progress.boardId, current.id);

  // Keep offline finds and higher hint levels even when the incoming snapshot is older.
  const local = {boardId: current.id, started: true, paths: [paths[0],[],[]], hints: [0,0,2]};
  mergeAccountProgress(current, 'live.alena', local);
  remote = {boardId: current.id, started: true, paths: [[],paths[1],[]], hints: [0,1,1]};
  await signIn('alena');
  assert.deepEqual(syncs.find(s => s.user === 'alena').progress.paths, local.paths);
  assert.match(detail.textContent, /2 ze 3/);
  assert.deepEqual(accountProgress(current, 'live.alena').hints, [0,1,2]);
  assert.equal(getProgress(current, 'live.pavel').status, 'complete');
  console.log('PASS Spojky restore completed cards, merge account finds and respect the Prague release boundary.');
})().catch(error => { console.error(error); process.exitCode = 1; });
