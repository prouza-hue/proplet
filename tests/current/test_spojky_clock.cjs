'use strict';
const assert = require('node:assert/strict');

(async () => {
  const { boardClock } = await import('../../public/design/spojky/clock.js');
  let now = 0, receipt = null;
  const events = [];
  const mount = (owner, callback = () => {}) => boardClock({ owner, newId: () => 'attempt', now: () => now,
    read: () => receipt && structuredClone(receipt), write: data => { receipt = structuredClone(data); },
    onEvent(action, stats) { events.push([action, stats.elapsedMs]); return callback(action); },
  });
  const first = mount('tab1');
  first.open(false, false);
  now = 3290; first.move(); first.pause();
  now += 60000;
  const second = mount('tab2');
  second.open(true, false);
  now += 2400; second.checkpoint();
  now += 810; second.move(); second.finish();
  now += 3600000;
  const reopened = mount('tab3').readResult();
  assert.equal(reopened.elapsedMs, 6500);
  assert.equal(reopened.moves, 2);
  assert.deepEqual(events.map(x => x[0]), ['start', 'pause', 'resume', 'finish']);

  // Another tab takes ownership while this one is still visible. The old tab
  // must neither overwrite its time nor send a pause for the new server run.
  receipt = null; events.length = 0;
  const left = mount('left'), right = mount('right');
  left.open(false, false);
  now += 5000; left.checkpoint();
  right.open(true, false);
  now += 1500; left.pause();
  assert.equal(receipt.owner, 'right');
  assert.equal(events.at(-1)[0], 'resume');
  right.finish();
  assert.equal(right.readResult().elapsedMs, 6500);

  receipt = null;
  let settle;
  const delayed = new Promise(resolve => { settle = resolve; });
  const offline = mount('offline', () => delayed);
  offline.open(true, false);
  now += 4000; offline.finish();
  settle({ elapsedMs: 2000, serverMeasured: true });
  await delayed;
  // A historical/remote board has no invented time, even with a late acknowledgement.
  assert.equal(offline.readResult().elapsedMs, null);
  receipt = null;
  const remote = mount('other-device', () => Promise.resolve({ elapsedMs: 18000, moves: 2, serverMeasured: true }));
  remote.open(true, false);
  await Promise.resolve();
  now += 2000; remote.move(); remote.finish();
  assert.equal(remote.readResult().elapsedMs, 20000);
  assert.equal(remote.readResult().moves, 3);
  console.log('PASS Spojky clock excludes pauses, preserves finished metrics and restores only measured runs.');
})().catch(error => { console.error(error); process.exitCode = 1; });
