const assert = require('node:assert/strict');

(async () => {
  const {boardScore} = await import('../../public/app/game/spojky-score.js');
  const saved = new Map();
  global.localStorage = {getItem: k => saved.get(k) || null, setItem: (k,v) => saved.set(k,v), removeItem: k => saved.delete(k)};
  Object.defineProperty(global, 'navigator', {configurable: true, value: {onLine: true}});
  let profile = {id: 'pavel', token: 'test'};
  const paths = [[0], [1], [2]];
  const stats = {attemptId:'abc',elapsedMs:5000,moves:3,hints:0,calmMode:false,legacy:false};
  const commands = [];
  let finishAmbiguous = false;
  global.window = {getProfile: () => profile, api: async (url, opts) => {
    if (url.startsWith('/api/rankings/spojky?')) {
      const q = new URL(url, 'https://test.invalid').searchParams;
      const count = q.has('offset') ? [4,5] : [1,2,3];
      return {boardId:q.get('boardId'), rows:count.map(rank => ({rank,name:'Hráč '+rank,elapsedMs:rank*1000,isMine:rank===5})),
        myResult:{rank:5,elapsedMs:5000,hintsUsed:0,moves:3},total:5,nextOffset:q.has('offset')?null:3};
    }
    const cmd = JSON.parse(opts.body);
    commands.push(cmd);
    if (cmd.action === 'finish' && finishAmbiguous) throw Object.assign(new Error('Reply lost after commit'), {networkUnavailable:true});
    return {status:cmd.action === 'finish'?'finished':cmd.action === 'pause'?'paused':'running',elapsedMs:2000};
  }};
  const game = id => boardScore({board:{id}});
  const a = game('board-a');
  const opened = await a.onTiming('start', stats);
  assert.equal(opened.serverMeasured, true);
  await a.onTiming('pause', stats); await a.onTiming('resume', stats);
  finishAmbiguous = true;
  await a.onTiming('finish', stats, paths);
  const tick = () => new Promise(resolve => setImmediate(resolve));
  let patch;
  a.result(stats, p => { patch=p; }); await tick();
  assert.equal(patch.standings.mine.rank, 5);
  assert.equal(patch.rankNote,'');
  await a.loadMore();
  assert.equal(patch.standings.nextOffset,null);
  assert.equal(patch.standings.rows.length,5);
  assert.equal(patch.standings.rows.at(-1).isMe,true);
  assert.deepEqual(commands.map(c=>c.action), ['open','pause','resume','finish']);
  assert.equal(new Set(commands.map(c=>c.ownerId)).size,1);
  assert.deepEqual(commands.map(c=>c.sequence), [1,2,3,4]);
  assert(!commands.some(c => 'elapsedMs' in c));
  a.destroy();

  const b = game('board-b'); await b.onTiming('start',stats);
  navigator.onLine=false; await b.onTiming('finish',stats,paths);
  b.destroy();navigator.onLine=true;
  const restored = game('board-b');
  await restored.onTiming('resume',stats); await restored.onTiming('finish',stats,paths);
  assert.deepEqual(commands.filter(c=>c.boardId==='board-b').map(c=>c.action),['open'],'offline finish must not turn a later reconnect into the finish time');
  const legacy = game('board-c'); await legacy.onTiming('start',{...stats,legacy:true});
  assert.equal(commands.at(-1).action,'resume','existing progress must not create an official start');

  profile=null;
  const guest=game('board-d');await guest.onTiming('start',stats);await guest.onTiming('finish',stats,paths);
  assert(!commands.some(c=>c.boardId==='board-d'));
  console.log('PASS Spojky client ordering, offline finishes, ambiguous replies, paged standings and guest timing');
})().catch(err=>{console.error(err);process.exitCode=1;});
