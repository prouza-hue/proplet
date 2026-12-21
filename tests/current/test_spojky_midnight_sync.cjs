'use strict';
// Real Spojky client, progress receipts and award logic. Fake DOM, clock and HTTP only.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const adapter = fs.readFileSync(path.join(root, 'public/app/game/spojky.js'), 'utf8').replace(/^import .*$/gm, '');
const awards = fs.readFileSync(path.join(root, 'public/app/game/spojky-award.js'), 'utf8').replace(/^export /gm, '');
const { pathToFileURL } = require('node:url');
const old = { id: 'fixture-a', rows: ['ABC','DEF','GHI'], chain:['1','2','3','4'], shuffle:[0,1,2,3],
  answers: [{word:'ABC',path:[0,1,2]}, {word:'DEF',path:[3,4,5]}, {word:'GHI',path:[6,7,8]}] };
const next = { ...old, id:'fixture-b', rows:['XYZ','TUV','QRS'],
  answers: [{word:'ZYX',path:[2,1,0]}, {word:'VUT',path:[5,4,3]}, {word:'SRQ',path:[8,7,6]}] };
const boundary = Date.parse('2026-12-23T23:00:00Z');
const local = new Map(), storage = {
  get length(){return local.size;}, key:i=>[...local.keys()][i], getItem:k=>local.get(k)??null,
  setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k),
};
Object.defineProperty(globalThis, 'localStorage', {value:storage,configurable:true});
const settle = () => new Promise(resolve=>setImmediate(resolve));
let progress;
async function fixture({restart=false,owner='one'}={}) {
  if(!restart)local.clear();
  let now=boundary+(restart?1000:-3000), serial=0, screen='daily', mounted, hold, failure;
  const timers = new Map(), sent = [];
  function later(fn,ms=0){timers.set(++serial,{fn,time:now+ms});return serial}
  async function advance(ms) {
    const stop=now+ms;
    await settle();
    for(let i=0;i<100;i++){
      const step=[...timers].filter(([,t])=>t.time<=stop).sort((a,b)=>a[1].time-b[1].time)[0];
      if(!step){now=stop;return}
      timers.delete(step[0]);now=step[1].time;step[1].fn();await settle();
    }
    assert.fail('Unexpected retry loop');
  }
  const date = class extends Date {
    constructor(...args){ super(...(args.length?args:[now])); }
    static now(){return now;}
  };
  const nav = target => {screen=target;document.dispatchEvent(new CustomEvent('proplet:screen-changed',{detail:{screen}}));};
  const card = Object.assign(new EventTarget(),{dataset:{},setAttribute(){},querySelector(){return {};},focus(){}});
  const document = Object.assign(new EventTarget(),{hidden:false,getElementById:id=>id==='spojkyWeeklyBtn'?card:
     {classList:{contains:()=>id==='screen-'+screen}}});
  const navigator={onLine:true};
  const window=Object.assign(new EventTarget(),{nav,playerScope:()=>owner,getProfile:()=>owner==='guest'?null:{id:owner,token:'synthetic-'+owner},
    api:async(url,{authProfile,body})=>{
      const row={url,owner:authProfile.id,...JSON.parse(body)};
      sent.push(row);
      if(url==='/api/spojky/result')return {points:200,newlyGranted:true};
      assert.equal(url,'/api/spojky/progress');
      if(failure && row.boardId===old.id)throw Object.assign(new Error('synthetic failure'),{status:failure});
      if(hold){const response=hold;hold=null;return response;}
      return JSON.parse(body);
    }});
  const fetch=async url=>{
    assert.equal(url,'/api/spojky');
    const data=now<boundary?
      {date:'2026-12-23',start:'2026-12-22',end:'2026-12-23',nextStart:'2026-12-24',week:2,board:old}:
      {date:'2026-12-24',start:'2026-12-24',end:'2026-12-25',nextStart:'2026-12-26',week:3,board:next};
    return {ok:true,json:async()=>({available:true,...data})};
  };
  const env={window,document,navigator,Date:date,URL,URLSearchParams,CustomEvent,AbortController,queueMicrotask,
    setTimeout:later,clearTimeout:i=>timers.delete(i),localStorage:storage,location:{search:''},fetch,
    requestAnimationFrame:cb=>cb(),...progress,
    forgetScoreReceipts:()=>{},boardScore:()=>({result:()=>({}),destroy(){},reload(){}}),
    mountGame:(_,options)=>{mounted=options;return {destroy(){mounted=null;},refreshProgress(){}}}};
  vm.runInNewContext('(()=>{'+awards+';Object.assign(globalThis,{resultAward,transferAwards})})();'+adapter,env);
  await advance(0);
  if(!restart){
    assert(window.PropletSpojky.open());await advance(0);
    assert.equal(mounted.board.id,old.id);
    sent.length=0;
  }
  const find = count=>{
    assert.equal(mounted.board.id,old.id);
    const paths=old.answers.map((a,i)=>i<count?a.path:[]);
    progress.mergeAccountProgress(old,mounted.storageScope,{paths,hints:[1,0,0],started:true});
    mounted.onSave();
    if(count===3)mounted.resultActions.onResult(true,()=>{},paths,{});
  };
  return {advance,find,close:()=>nav('daily'),card,sent,
    connect:online=>{navigator.onLine=online;window.dispatchEvent(new Event(online?'online':'offline'));},
    change:id=>{owner=id;document.dispatchEvent(new Event('proplet:account-changed'));},
    fail:status=>{failure=status;},remove:id=>window.PropletSpojky.removeAccount(id),
    hold:()=>{let release;hold=new Promise(resolve=>{release=resolve;});return release;}};
}

(async()=>{
  progress=await import(pathToFileURL(path.join(root,'public/design/spojky/game.js')).href);
  const saves=f=>f.sent.filter(r=>r.url==='/api/spojky/progress'&&r.boardId===old.id);
  const oldResults=f=>f.sent.filter(r=>r.url==='/api/spojky/result');
  const found=row=>row.paths.filter(p=>p.length).length;
  const remote={boardId:old.id,started:true,paths:old.answers.map(a=>a.path),hints:[2,2,2],rewardSynced:true};
  for(const plan of ['before','after','offline']){
    const f=await fixture();
    await f.advance(2970);
    if(plan==='before')f.find(1);
    if(plan==='offline')f.connect(false);
    await f.advance(330);
    if(plan!=='before')f.find(1);
    f.close();
    await f.advance(300);
    if(plan==='offline'){f.connect(true);await f.advance(500);}
    const sync=f.sent.filter(row=>row.url==='/api/spojky/progress');
    assert.deepEqual(saves(f).map(found),[1],plan);
    assert.deepEqual(saves(f)[0].hints,[1,0,0]);
    assert.deepEqual(saves(f)[0].paths[0],old.answers[0].path);
    assert.deepEqual(oldResults(f),[]);
    assert(sync.some(r=>r.boardId===next.id&&r.paths.every(p=>!p.length)));
    assert.equal(f.card.dataset.state,'new');
  }
  // Terminate the first client without ever running its delayed save.
  {
    const f=await fixture();await f.advance(2970);f.connect(false);f.find(2);
    const reopened=await fixture({restart:true});
    assert.deepEqual(saves(reopened).map(found),[2],'cold restart must preserve an unacknowledged prior edition');
    assert.equal(reopened.card.dataset.state,'new');
    reopened.connect(true);await reopened.advance(1000);
    assert.equal(saves(reopened).length,1,'acknowledged old progress must not be replayed');
    assert.deepEqual(oldResults(reopened),[]);
  }
  // A partial response is not a receipt for the outstanding move.
  {
    const f=await fixture();await f.advance(3500);
    const release=f.hold();f.find(1);f.close();await f.advance(250);
    release({started:true,paths:[[],[],[]],hints:[0,0,0]});await f.advance(10);
    const reopened=await fixture({restart:true});
    assert.deepEqual(saves(reopened).map(found),[1]);
  }
  // An older reply must not erase a newer find or apply its reward to a new board.
  {
    const f=await fixture();await f.advance(3500);
    const release=f.hold();f.find(1);await f.advance(250);
    f.find(2);f.close();release(saves(f)[0]);await f.advance(500);
    assert.deepEqual(saves(f).map(found),[1,2]);
    assert.equal(progress.getProgress(next,'live.one').found,0);
    assert.deepEqual(oldResults(f),[]);
  }
  {
    const f=await fixture();await f.advance(3500);f.find(3);f.close();await f.advance(500);
    assert.deepEqual(saves(f).map(found),[3]);
    assert.deepEqual(oldResults(f).map(r=>[r.owner,r.boardId]),[['one',old.id]]);
    assert.equal(f.card.dataset.state,'new');
  }
  // Old profile data and delayed remote completions must never follow an account change.
  {
    const f=await fixture();await f.advance(3500);
    const release=f.hold();f.find(1);await f.advance(250);
    f.change('two');await f.advance(50);release(remote);await f.advance(500);
    assert.equal(progress.getProgress(old,'live.one').found,1,'late reply ignored');
    assert.equal(progress.getProgress(old,'live.two').found,0);
    assert(f.sent.some(r=>r.owner==='two'&&r.boardId===next.id));
    assert(!f.sent.some(r=>r.owner==='two'&&(r.boardId===old.id||found(r))));
    f.change('one');await f.advance(100);
    assert.deepEqual(saves(f).map(r=>r.owner),['one','one']);
    assert.deepEqual(oldResults(f),[]);
  }
  {
    const f=await fixture({owner:'guest'});f.find(1);f.change('two');await f.advance(3500);
    assert(!f.sent.some(r=>found(r)),'guest progress requires explicit adoption');
    assert.equal(progress.getProgress(old,'live.guest').found,1);
  }
  {
    const f=await fixture();f.connect(false);f.find(1);f.close();f.remove('one');
    const reopened=await fixture({restart:true});
    assert.equal(saves(reopened).length,0,'deleted account must not leave a pending upload');
    assert.equal(progress.getProgress(old,'live.one').found,0);
  }
  for(const status of [401,503]){
    const f=await fixture();await f.advance(3500);f.fail(status);f.find(1);f.close();
    await f.advance(600000);
    const attempts=saves(f).length;
    if(status===401){
      assert.equal(attempts,1);
      f.connect(true);await f.advance(1000);assert.equal(saves(f).length,1);
      f.fail(0);f.change('one');
    }else{
      assert(attempts>1&&attempts<=4,'temporary failures get bounded retries');
      f.fail(0);f.connect(true);
    }
    await f.advance(500);
    assert.equal(saves(f).length,attempts+1,'resume on a fresh authentication or network signal');
    assert.deepEqual(oldResults(f),[]);
  }
  console.log('PASS Spojky across Prague midnight, rapid close, cold restart, offline, late replies, accounts and bounded retries');
})().catch(err=>{console.error(err);process.exitCode=1;});
