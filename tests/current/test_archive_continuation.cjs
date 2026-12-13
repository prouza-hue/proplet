'use strict';
// The catalogue, solution validation, guest transfer and session state are real.
// Only the DOM, game boundary and network are replaced. Each tab gets its own VM.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {create: scopedStorage} = require('../../public/app/core/storage.js');
const {create: accountSession} = require('../../public/app/account/session.js');
const {editionId, completeCovers, boards} = require('../../public/app/archive/boards.json');
const catalogue = {
  editionId, completeCovers, solutionPolicyRevision: boards[0].solutions.solutionPolicyRevision,
  boards: boards.map(({puzzle, difficulty, level, rewardXp, rewardSlotKey}) =>
    ({puzzleId:puzzle.id, difficulty, level, rewardXp, rewardSlotKey}))
};
const alice = {id:'alice', token:'test-a'}, bob = {id:'bob', token:'test-b'};
const ledger = (...ids) => ({editionId, claims:{}, completedPuzzleIds:ids});
const first = 'g3-e-001', second = 'g3-e-002', third = 'g3-e-003';
const entry = id => ({editionId, ...structuredClone(boards.find(row => row.puzzle.id === id))});
const completed = puzzleId => ({puzzleId, mode:'free', challengeKey:'free:'+puzzleId});
function deferred(){
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}
const storage = () => {
  const data = new Map();
  return {getItem:k=>data.get(k) ?? null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k)};
};
function device(server, localStorage=storage()) {
  const document = new EventTarget(), starts = [], calls = [], notices = [];
  const node = () => ({dataset:{}, classList:{contains:()=>true,add(){},remove(){}},
    setAttribute(){}, append(){}, after(){}, insertAdjacentHTML(){}});
  const free = node();
  Object.assign(document, {documentElement:node(), body:node(), createElement:node,
    querySelector:selector=>selector==='#screen-free'?free:null, querySelectorAll:()=>[]});
  const getScope = () => session.get()?.id || 'guest';
  const store = scopedStorage({storage:localStorage,getScope});
  const session = accountSession({storage:localStorage,
    adoptGuestData(profileId) {
      assert.ok(store.adoptGuest({profileId,stateKey:'state',queueKey:'queue'}));
      context.PropletArchiveExperience.adoptGuest(profileId);
    },
    onChange:()=>document.dispatchEvent(new Event('proplet:account-changed'))
  });
  let hooks;
  const context = vm.createContext({
    console, structuredClone, URLSearchParams, CustomEvent:globalThis.CustomEvent||Event, document, localStorage,
    addEventListener(){},
    navigator:{onLine:true}, location:{search:''}, currentGame:null, currentScreen:'free',
    ROUTE_SCREENS:new Set(), DIFF:Object.fromEntries(['easy','medium','hard','hardcore'].map(d=>[d,{label:d}])),
    getProfile:session.get, playerScope:getScope, accountProfileMatches:session.matches,
    getState:scope=>store.readState('state',scope), saveState:(s,scope)=>store.writeState('state',s,scope),
    samePath:(a,b)=>a.join()===b.join(), showToast:message=>notices.push(message),
    registerGameCompletionHook(){}, registerGameSessionHook:h=>{hooks=h;},
    async startGame(puzzle,mode,date,options) {starts.push({puzzle,mode,options});return true;},
    async api(url,options={}) {
      calls.push({url,owner:options.authProfile?.id});
      if(url==='/api/config')return {archiveEnabled:server.enabled!==false};
      if(url==='/api/archive')return catalogue;
      if(url==='/api/archive/claims')return server.claims(options.authProfile.id);
      if(url.startsWith('/api/archive/puzzle?'))return (server.entry||entry)(url.split('=')[1]);
      throw Error('Unexpected request '+url);
    }
  });
  context.window = context;
  for (const file of ['solution-contract.js','experience.js']) {
    vm.runInContext(fs.readFileSync(require.resolve('../../public/app/archive/'+file),'utf8'),context,{filename:file});
  }
  const archive = context.PropletArchiveExperience;
  return {archive,context,session,starts,calls,notices,store,
    persist:game=>hooks.afterPersist({game,saved:true}),
    async boot(){assert.ok(await archive.install());assert.ok(await archive.prepareContinuation());}
  };
}

async function guestTransfer() {
  const browser = storage(), remote = ledger(second);
  // An old XP slot alone does not mean the actual Gen3 puzzle has been played.
  remote.claims['legacy-free:easy:3']={sourcePuzzleId:'g2-e-003',points:15};
  const server = {claims:()=>structuredClone(remote)};
  const guest = device(server,browser);
  await guest.boot();
  const saved = guest.context.getState();
  saved.completed['free:g4-e-001']=completed('g4-e-001');
  saved.completed['free:'+first]=completed(first);
  guest.store.writeQueue('queue',[completed(first)]);
  const id = 'g3-e-009', board = entry(id);
  const found = {...board.solutions.solutionSets[1][1],answerIndex:1};
  saved.inProgress['free:'+id]={puzzleId:id, mode:'free', difficulty:'easy', found:[found],savedAt:50};
  guest.context.saveState(saved);
  assert.equal(guest.archive.remaining(),799);
  assert.equal(guest.archive.remaining('easy'),199);
  assert.equal(guest.archive.remaining('hardcore'),200);
  assert.equal(guest.archive.remaining('mozkomor'),0);
  assert.equal(await guest.archive.startNext('mozkokalypsa'),null);
  assert.equal(guest.starts.length,0);
  assert.equal(guest.calls.some(c=>c.url==='/api/archive/claims'),false);

  await guest.archive.start(id);
  guest.persist({puzzle:guest.starts[0].puzzle,found:[found]});
  guest.session.accept(alice);
  await guest.archive.prepareContinuation();
  assert.equal(guest.archive.remaining('easy'),198,'local pending and server completions both count');
  assert.deepEqual(guest.store.readQueue('queue'),[completed(first)]);
  assert.deepEqual(guest.context.getState('guest').completed,{});
  remote.completedPuzzleIds.push(first);
  const reloaded = device(server,browser);
  await reloaded.boot();
  assert.equal(reloaded.archive.remaining(),798,'claim acknowledgement cannot count a puzzle twice');
  assert.equal(await reloaded.archive.startNext('easy'),id,'resume the transferred game before a new one');
  const [start] = reloaded.starts;
  assert.equal(start.mode,'free');
  assert.equal(start.options.archive,true);
  assert.equal(start.puzzle.answers[1].word,found.word,'the alternate solution survives login and reload');
  remote.completedPuzzleIds.push(id);
  assert.equal(await reloaded.archive.startNext('easy'),third,'remote completion overrides stale local resume');
  assert.equal(reloaded.archive.remaining('easy'),197);
  reloaded.session.clear();
  await reloaded.archive.prepareContinuation();
  assert.equal(reloaded.archive.remaining(),800,'signed-out view does not retain player or transferred guest history');
}

async function twoDevices() {
  const remote = ledger();
  const server = {claims:()=>structuredClone(remote)};
  const phone = device(server), laptop = device(server);
  for(const client of [phone,laptop]){client.session.accept(alice);await client.boot();}
  assert.equal(await phone.archive.startNext('easy',{source:'result'}),first);
  assert.equal(phone.starts[0].options.archiveSource,'result');
  remote.completedPuzzleIds.push(first);
  assert.equal(await laptop.archive.startNext('easy'),second,'check again on click even after the offer was shown');
  assert.ok(laptop.calls.filter(c=>c.url==='/api/archive/claims').every(c=>c.owner===alice.id));
  remote.completedPuzzleIds=catalogue.boards.filter(b=>b.difficulty==='easy').map(b=>b.puzzleId);
  assert.equal(await phone.archive.startNext('easy'),null);
  assert.equal(phone.archive.remaining('easy'),0);
  assert.equal(phone.archive.remaining(),600);
  assert.equal(phone.starts.length,1,'no implicit replay or different difficulty');
  remote.completedPuzzleIds=catalogue.boards.map(b=>b.puzzleId);
  assert.equal(await phone.archive.startNext('hardcore'),null);
  assert.equal(phone.archive.remaining(),0);
}

async function failedRefresh() {
  const server = {claims:()=>ledger(first)};
  const d = device(server);
  d.session.accept(alice);await d.boot();
  assert.equal(d.archive.remaining('easy'),199);
  server.claims=()=>{throw Error('offline');};
  assert.equal(await d.archive.startNext('easy'),null);
  assert.equal(d.archive.remaining('easy'),null,'unknown is neither empty nor a fresh catalogue');
  server.claims=()=>({editionId,claims:{}});
  assert.equal(await d.archive.startNext('easy'),null);
  assert.equal(d.starts.length,0);
  server.claims=()=>ledger(first,second);
  assert.equal(await d.archive.startNext('easy'),third,'a transient failure must be retryable');
}

async function offlineGate() {
  const d=device({});
  d.context.navigator.onLine=false;
  d.context.PropletOffline={getPublicConfig:async()=>({archiveEnabled:true}),
    getArchiveCatalogue:async()=>catalogue, getArchiveEntry:async id=>entry(id)};
  await d.boot();
  assert.equal(await d.archive.startNext('easy'),first,'offline guest can use the installed catalogue');
  d.session.accept(alice);
  assert.equal(await d.archive.startNext('easy'),null,'no unplayed promise without private history');
  assert.equal(d.starts.length,1);
  assert.equal(d.calls.length,0);
  const closed=device({enabled:false});
  assert.equal(await closed.archive.install(),false);
  assert.equal(await closed.archive.startNext('easy'),null);
  assert.equal(closed.starts.length,0,'a disabled archive must not open from the continuation shortcut');
}

async function staleLaunch() {
  for(const race of ['double click','switch account','leave']) {
    const pending=deferred(), requested=deferred();
    const d=device({claims:owner=>owner===alice.id?ledger(first):ledger(),
      entry:id=>{requested.resolve(id);return pending.promise;}});
    d.session.accept(alice);await d.boot();
    let active=true;
    const launch=()=>d.archive.startNext('easy',{isCurrent:()=>active});
    const firstClick=launch();
    assert.equal(await Promise.race([requested.promise,firstClick]),second);
    const secondClick=race==='double click'?launch():null;
    if(race==='switch account')d.session.accept(bob);
    if(race==='leave')active=false;
    pending.resolve(entry(second));
    await Promise.all([firstClick,secondClick]);
    assert.equal(d.starts.length,race==='double click'?1:0,race);
    if(race==='switch account'){
      await d.archive.prepareContinuation();
      assert.equal(d.archive.remaining('easy'),200);
    }
  }
}

// Exercise the real continuation adapter with a controllable visibility boundary.
function continuationUI(){
  const c=device({}).context, nodes=new Map(), events=[], launches=[], visits=[];
  const element=()=>({dataset:{},isConnected:true,classList:{contains:()=>false,add(){},remove(){}},
    getAttribute:k=>'Original '+k,setAttribute(k,v){this[k]=v;},
    append(child){child.key=child.id?'#'+child.id:'.'+child.className;nodes.set(child.key,child);},
    remove(){this.isConnected=false;nodes.delete(this.key);}});
  const $=key=>nodes.get(key);
  for(const key of ['#winModal','#winTitle','#winText','#winPrimaryBtn','#winMenuBtn','#axPlayArchive button',
    '[data-play-free]','.play-tile-action'])nodes.set(key,element());
  const tile=Object.assign(element(),{dataset:{diff:'easy'},querySelector:$});
  const stock={easy:2,medium:0,mozkomor:0}, date='2026-12-13';
  const status={asOf:date,availableFreeCounts:{easy:2,medium:2}};
  let visible=[];
  c.document.createElement=element;c.document.body=element();
  Object.assign(c,{$,$$:()=>[tile],currentScreen:'game',pragueDateISO:()=>date,accountProgressAvailable:()=>true,
    puzzleDB:{contentStatus:status,free:{easy:[1,2]}},freeProgress:()=>({done:2,total:2}),
    countCz:n=>String(n),nav:name=>visits.push(name),trackProductEvent:(event,props)=>events.push([event,props.archiveSource,props.archiveDifficulty]),
    IntersectionObserver:class{
      constructor(callback){this.callback=callback;}
      observe(target){visible.push(ratio=>this.callback([{target,intersectionRatio:ratio}]));}
      disconnect(){}
    },
    PropletArchiveExperience:{isEnabled:()=>true,remaining:d=>stock[d],prepareContinuation:async()=>true,
      startNext:(d,options)=>{assert.ok(options.isCurrent());launches.push([d,options.source]);}}
  });
  vm.runInContext(fs.readFileSync(require.resolve('../../public/app/archive/continuation.js'),'utf8'),c);
  const ui=c.PropletArchiveContinuation;
  const win=(difficulty='easy',archiveExperience=false)=>{
    c.currentGame={mode:'free',puzzle:{difficulty,meta:{archiveExperience}}};ui.win(c.currentGame);
  };
  const expose=()=>{for(const observer of visible)observer(1);visible=[];};
  const refresh=()=>c.document.dispatchEvent(new Event('proplet:archive-progress'));
  c.puzzleDB.bootstrapSchema=1;win();
  delete c.puzzleDB.bootstrapSchema;status.asOf='2026-12-12';win();
  status.asOf=date;status.availableFreeCounts.easy=3;win();
  assert.equal(events.length,0,'a partial, stale or mismatched bank cannot prove exhaustion');
  assert.equal(ui.continueWin(),false);
  status.availableFreeCounts.easy=2;win();
  for(const watcher of visible)watcher(0.2);
  assert.deepEqual(events,[['free_exhausted','result','easy']],'off-screen offers are not impressions');
  expose();stock.easy=1;refresh();expose();
  assert.match($('#axContinuation').textContent,/1/);
  assert.equal(events.length,2,'a fresh count does not duplicate impressions');
  assert.equal(ui.continueWin(),true);
  win('easy',true);expose();ui.continueWin();
  stock.easy=0;refresh();ui.continueWin();
  win('mozkomor');ui.continueWin();
  assert.deepEqual(visits,['free','free'],'empty and unsupported archives offer a different difficulty');

  stock.easy=12;c.currentScreen='free';ui.screen('free','game');
  ui.tiles(c.getState());expose();refresh();expose();
  assert.match($('.play-tile-action').innerHTML,/12/);
  $('[data-play-free]').onclick();
  assert.deepEqual(launches,[['easy','result'],['easy','next'],['easy','return']]);
  stock.easy=0;refresh();
  assert.equal($('.ax-replay'),undefined,'remote exhaustion restores one replay control');
  ui.screen('archive','free');
  assert.deepEqual(events.map(([event,source])=>[event,source]),[
    ['free_exhausted','result'],['archive_offer_shown','result'],['archive_offer_shown','next'],
    ['free_exhausted','result'],['free_exhausted','return'],['archive_offer_shown','free'],
    ['archive_offer_shown','return'],['archive_opened','free']
  ]);
}

// A dangling flight must fail the test rather than let Node exit successfully.
const timeout=setTimeout(()=>assert.fail('Unresolved archive continuation'),10000);
(async()=>{
  await guestTransfer();
  await twoDevices();
  await failedRefresh();
  await offlineGate();
  await staleLaunch();
  continuationUI();
  console.log('PASS Archive direct continuation, guest transfer, reload, cross-device completion, failures and navigation races');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>clearTimeout(timeout));
