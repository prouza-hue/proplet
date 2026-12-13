'use strict';
const assert = require('node:assert/strict');
const {create, CONSENT_KEY, EVENTS_KEY} = require('../../public/app/marketing.js');
function fixture(saved, enabled = true) {
  const values = new Map(saved ? [[CONSENT_KEY, JSON.stringify(saved)]] : []);
  const calls = [];
  let time = 1000000000000;
  const storage = {getItem: k => values.get(k), setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k)};
  const controller = create({storage, now: () => time, enabled: () => enabled,
    load: () => calls.push(['load']), send: (...args) => calls.push(args), revoke: () => calls.push(['revoke'])});
  return {controller, values, calls, advance: ms => time += ms};
}
const game = {mode: 'free', puzzle: {id: 'board-1'}, finished: false};
const f = fixture();
f.controller.start(); f.controller.event('GameStarted', game);
assert.deepEqual(f.calls, [], 'No SDK or events before consent');
f.controller.choose('denied'); f.controller.event('GameCompleted', {...game, finished: true});
assert.deepEqual(f.calls, [['revoke']], 'Denial never loads the SDK');
f.controller.choose('granted');
assert.equal(f.calls.filter(x => x[0] === 'PageView').length, 1);
assert.ok(!f.calls.some(x => x[0] === 'GameStarted'), 'No retrospective pre-consent events');
f.controller.event('GameStarted', game); f.controller.event('GameStarted', game);
assert.equal(f.calls.filter(x => x[0] === 'GameStarted').length, 1, 'Resume is deduplicated');
f.controller.event('GameCompleted', game);
assert.ok(!f.calls.some(x => x[0] === 'GameCompleted'), 'An unfinished board is not a conversion');
f.controller.event('GameCompleted', {...game, finished: true, isReplay: true});
assert.ok(!f.calls.some(x => x[0] === 'GameCompleted'), 'A replay is not a conversion');
f.controller.event('GameCompleted', {...game, finished: true});
f.controller.event('GameCompleted', {...game, finished: true});
assert.equal(f.calls.filter(x => x[0] === 'GameCompleted').length, 1);
assert.deepEqual(f.calls.find(x => x[0] === 'GameCompleted')[1], {game_mode: 'free'});
f.controller.event('GameCompleted', {...game, mode: 'starter', finished: true});
assert.equal(f.calls.filter(x => x[0] === 'CompleteTutorial').length, 1);
f.controller.choose('denied'); const revokedCount = f.calls.length;
f.controller.event('GameStarted', {...game, puzzle: {id: 'board-2'}});
assert.equal(f.calls.length, revokedCount, 'Revocation stops all further events');
assert.equal(f.values.has(EVENTS_KEY), false);
f.controller.choose('granted');
assert.equal(f.calls.filter(x => x[0] === 'PageView').length, 1, 'No duplicate PageView on re-grant');
f.advance(181 * 86400000); const expiredCount = f.calls.length;
f.controller.event('GameStarted', game);
assert.equal(f.controller.status(), null, 'A long-lived tab no longer displays expired consent');
assert.deepEqual(f.calls.slice(expiredCount), [['revoke']], 'Expiry revokes the SDK once and stops events');
assert.equal(f.values.has(CONSENT_KEY), false);
assert.equal(f.values.has(EVENTS_KEY), false);
assert.equal(fixture({value: 'granted', at: 0}).controller.status(), null);
assert.equal(fixture({value: 'granted'}).controller.status(), null);
const preview = fixture(null, false); preview.controller.choose('granted'); preview.controller.event('GameStarted', game);
assert.deepEqual(preview.calls, [], 'Preview never loads or sends to Meta');
const corrupt = fixture(); corrupt.controller.choose('granted'); corrupt.values.set(EVENTS_KEY, '{}');
assert.doesNotThrow(() => corrupt.controller.event('GameStarted', game));
const failure = create({storage: {getItem(){throw Error();},setItem(){throw Error();}}, enabled: () => true, load(){throw Error('blocked');},send(){throw Error();},revoke(){throw Error();}});
assert.doesNotThrow(() => {failure.choose('granted'); failure.event('GameStarted', game); failure.choose('denied');});
console.log('PASS marketing consent, event semantics, deduplication, expiry, revocation and blocked SDK');

// Exercise the browser adapter and real hook registration with a synthetic
// pixel identifier; unit tests never download or contact Meta.
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../../public/app/marketing.js'), 'utf8').replace(/const PIXEL_ID = '[^']*';/, "const PIXEL_ID = '12345';");
function browserFixture(url) {
  const scripts = [], hooks = {};
  const win = {location: new URL(url), localStorage: {getItem: key => key === CONSENT_KEY ? JSON.stringify({value: 'granted', at: Date.now()}) : null, setItem(){}},
    document: {head: {appendChild: s => scripts.push(s)}, createElement: () => ({}), querySelectorAll: () => []},
    registerGameSessionHook: h => hooks.start = h, registerGameCompletionHook: h => hooks.complete = h, addEventListener(){}};
  vm.runInNewContext(source, {window: win, URL, Date});
  return {win, scripts, hooks};
}
for (const url of ['http://localhost/', 'https://preview.vercel.app/', 'https://hrajproplet.cz/?token=secret', 'https://hrajproplet.cz/#auth-secret', 'https://hrajproplet.cz/privacy.html']) {
  assert.equal(browserFixture(url).scripts.length, 0, `No SDK for ${url}`);
}
const production = browserFixture('https://hrajproplet.cz/index.html?utm_source=facebook&fbclid=example');
assert.equal(production.scripts.length, 1);
production.hooks.start.afterStart({game});
production.hooks.complete.after({game: {...game, finished: true}});
const queue = production.win.fbq.queue.map(args => Array.from(args));
assert.equal(queue.filter(args => args[0] === 'init').length, 1);
assert.ok(queue.some(args => args[0] === 'trackSingleCustom' && args[2] === 'GameCompleted'));
assert.ok(queue.some(args => args[0] === 'set' && args[1] === 'autoConfig' && args[2] === false));
assert.equal(production.win.fbq.disablePushState, true);
console.log('PASS production URL gating, SDK configuration and actual game hook wiring');

// Withdrawal while the SDK is loading must not play the old events on load.
production.win.PropletMarketing.choose('denied');
const waiting = production.win.fbq.queue.map(args => Array.from(args));
assert.deepEqual(waiting[0], ['consent', 'revoke']);
assert(!waiting.some(args => args[0].startsWith('track') || args[1] === 'grant'));
assert.equal(waiting.filter(args => args[0] === 'init').length, 1, 'Keep a single setup for an eventual new opt-in');

// Queued account and guest events survive revocation without advertising headers.
const memory = new Map(), store = {
  get length(){return memory.size;}, key:i=>Array.from(memory.keys())[i],
  getItem:k=>memory.get(k), setItem:(k,v)=>memory.set(k,v), removeItem:k=>memory.delete(k)
};
const regular = {id:'one',event:'app_open',at:10,headers:{'X-Proplet-Auth-At-Event':'anonymous'}};
const next = {id:'two',event:'first_board_experiment_started',at:20,headers:{}};
const pending = [{...regular,headers:{...regular.headers,'x-proplet-acquisition-source':'ig','X-Proplet-Acquisition-ad':'12345'}},
  {id:'diagnostic',event:'marketing_sdk_loaded',at:15},next];
for(const key of ['proplet-events-v2:a:guest','proplet-events-v2:p:account','different-storage'])store.setItem(key,JSON.stringify(pending));
store.setItem('proplet-events-v2:a:broken','[marketing_');
store.setItem(EVENTS_KEY,'[]');
const offline = create({storage:store,revoke(){throw Error('SDK denied');}});
offline.choose('denied');
assert.equal(offline.status(),'denied');
assert.equal(memory.has(EVENTS_KEY),false);
for(const key of ['proplet-events-v2:a:guest','proplet-events-v2:p:account'])assert.deepEqual(JSON.parse(store.getItem(key)),[regular,next]);
assert.equal(store.getItem('different-storage'),JSON.stringify(pending));
assert.equal(store.getItem('proplet-events-v2:a:broken'),'[marketing_');
store.setItem(CONSENT_KEY,JSON.stringify({value:'granted',at:1}));
store.setItem('proplet-events-v2:a:guest',JSON.stringify(pending));
const old = create({storage:store,now:()=>1+180*86400000,revoke(){}});
assert.equal(old.status(),null);
assert.deepEqual(JSON.parse(store.getItem('proplet-events-v2:a:guest')),[regular,next],'Startup expiry also clears stale campaigns');
console.log('PASS expired consent and offline queue cleanup across profiles, blocked SDK and pending Pixel requests');
