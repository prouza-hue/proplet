const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../../public/app.js'),'utf8');
function extract(start,end){const from=source.indexOf(start),to=source.indexOf(end,from);assert.ok(from>=0&&to>from);return source.slice(from,to);}
function screenEvents() {
  const events = [];
  const noop = () => {};
  const node = {classList: {add: noop, toggle: noop}};
  const context = {
    currentScreen: 'daily', currentGame: null, $: () => node, $$: () => [],
    document: {body: node, dispatchEvent: noop}, window: {scrollTo: noop}, CustomEvent: class {},
    renderDaily: noop, refreshRescueStatus: noop, renderFree: noop, refreshFreeOrder: noop,
    renderLeaderboard: noop, renderProfile: noop, requestAnimationFrame: noop, fitGameBoard: noop,
    trackProductEvent: event => events.push(event),
  };
  vm.createContext(context);
  vm.runInContext(extract('const ROUTE_SCREENS=', 'function nav('), context);
  for (const screen of ['daily','free','free','leaderboard','profile','daily','spojky','daily','game','game']) {
    context.applyScreen(screen);
  }
  assert.deepEqual(events, [
    'screen_free_viewed', 'screen_leaderboard_viewed', 'screen_profile_viewed',
    'screen_daily_viewed', 'screen_daily_viewed',
  ], 'each menu entry is counted once; game screens do not send product view events');
}
async function navigation(modalId,owner){
  const handlers={},background={inert:true},body={style:{overflow:'hidden'}};
  let closed=null,hidden=false,pushed=0;
  const close=key=>()=>{closed=key;hidden=true;background.inert=false;body.style.overflow='';};
  const context={window:{addEventListener:(event,fn)=>handlers[event]=fn,PropletContentRelease:{close:close('content')},PropletRefreshRelease:{close:close('refresh')}},
    ROUTE_SCREENS:new Set(['daily','free','game']),history:{state:{proplet:true,screen:'daily'},replaceState(){},pushState(){pushed++;}},
    location:{href:'https://hrajproplet.cz/'},applyScreen(){},currentScreen:'daily',openTransientModal:()=>({id:modalId,classList:{add(){hidden=true}}})};
  vm.createContext(context);vm.runInContext(extract('function initNavigation(){','function transientModals(){')+'\ninitNavigation();',context);
  await handlers.popstate({state:{proplet:true,screen:'free'}});
  assert.equal(closed,owner,modalId+' must use its owner close handler');assert.equal(hidden,true);assert.equal(background.inert,false);assert.equal(body.style.overflow,'');assert.equal(pushed,1);
}
async function pwaBack(){
  const handlers={},watchers=[];let mutation,observed,modal=null,nativeDialog=false,dismissed=0,mandatory=false;
  class CloseWatcher{
    constructor(){this.destroyed=false;watchers.push(this);}
    addEventListener(event,fn){assert.equal(event,'close');this.close=fn;}
    destroy(){this.destroyed=true;}
  }
  const context={window:{CloseWatcher,close(){assert.fail('web content must leave root exit to Android');}},
    document:{body:{},visibilityState:'visible',querySelector:()=>nativeDialog?{}:null,addEventListener:(event,fn)=>handlers[event]=fn},
    MutationObserver:class{constructor(fn){mutation=fn;}observe(target,options){observed=options;}},
    currentScreen:'daily',openTransientModal:()=>modal};
  vm.createContext(context);
  vm.runInContext(extract('function bindPwaBack(', 'function transientModals(){'),context);
  context.bindPwaBack(async()=>{dismissed++;if(!mandatory)modal=null;});
  const live=()=>watchers.filter(w=>!w.destroyed);
  assert.equal(live().length,0,'root without an overlay must leave native Back unhandled');
  assert.ok(observed.attributeFilter.includes('class'),'custom modal visibility changes must resync Back');
  assert.ok(observed.attributeFilter.includes('open'),'native dialog visibility changes must resync Back');
  assert.equal(observed.childList,true,'dynamically added overlays must resync Back');
  modal={id:'profileModal'};mutation();assert.equal(live().length,1);
  let watcher=live()[0];watcher.destroyed=true;await watcher.close();
  assert.equal(dismissed,1);assert.equal(live().length,0,'closing the last overlay must restore native exit');
  modal={id:'onboardingModal'};mandatory=true;mutation();watcher=live()[0];watcher.destroyed=true;await watcher.close();
  assert.equal(dismissed,2);assert.equal(live().length,1,'a mandatory overlay remaining open must keep Back protection');
  nativeDialog=true;mutation();assert.equal(live().length,0,'native dialogs own their close signal');
  nativeDialog=false;mutation();assert.equal(live().length,1);
  context.currentScreen='game';handlers['proplet:screen-changed']();assert.equal(live().length,0,'game navigation must not be intercepted by root modal handling');
  context.currentScreen='daily';handlers['proplet:screen-changed']();assert.equal(live().length,1);
  context.document.visibilityState='hidden';handlers.visibilitychange();assert.equal(live().length,0);
  modal=null;context.document.visibilityState='visible';handlers.visibilitychange();assert.equal(live().length,0,'returning to an unobstructed root must preserve native exit');
}
async function resume(){
  const target={id:'g6-refresh-hard-019',difficulty:'hard',meta:{level:319}},other={id:'g6-refresh-hard-001',difficulty:'hard',meta:{level:301}};
  const saved={completed:{},inProgress:{['free:'+target.id]:{puzzleId:target.id,mode:'free',difficulty:'hard',savedAt:200,elapsedMs:12345,found:[{word:'TEST',answerIndex:0}]},'free:missing':{puzzleId:'missing',mode:'free',difficulty:'hard',savedAt:300}}};
  const before=JSON.stringify(saved);let started=null,syncCalls=0;
  const context={getState:()=>saved,allowAccountGameStart:()=>true,freeOrder:()=>({enabled:()=>true,ready:()=>true,sync:async()=>{syncCalls++;}}),getProfile:()=>({token:'fixture'}),navigator:{onLine:true},showToast:message=>{throw new Error(message)},startGame:(puzzle,mode,date)=>{started={puzzle,mode,date}}};
  vm.createContext(context);
  vm.runInContext(extract('function resumableFreePuzzle(','async function archivedFreePuzzle(')+extract('async function startFree(','function showStarterDailyNudge(){'),context);
  assert.equal(context.resumableFreePuzzle('hard',[other,target]).id,target.id);
  context.freeProgress=diff=>({resume:context.resumableFreePuzzle(diff,[other,target]),nextUnsolved:other,list:[other,target]});
  await context.startFree('hard');assert.equal(syncCalls,1);assert.equal(started.puzzle.id,target.id);assert.equal(started.puzzle.meta.level,319);assert.equal(started.mode,'free');assert.equal(started.date,null);assert.equal(JSON.stringify(saved),before,'resume selection must preserve saved words and elapsed time');
  // A completed saved board must no longer override the next candidate.
  saved.completed['free:'+target.id]={puzzleId:target.id};assert.equal(context.resumableFreePuzzle('hard',[other,target]),null);
  // A sync between viewing the result and continuing may finish the last board.
  started=null;let destination;
  context.freeProgress=()=>({resume:null,nextUnsolved:null,list:[other,target]});
  context.nav=screen=>{destination=screen};
  await context.startFree('hard',{nextOnly:true});
  assert.equal(destination,'free');assert.equal(started,null);
  await context.startFree('hard');assert.equal(started.puzzle.id,other.id,'explicit replay remains available');
}
function startup(){
 for(const screen of ['daily','free','leaderboard','monthly','weekly','profile','archive','game']){
  const context={window:{addEventListener(){}},history:{state:{proplet:true,screen},replaceState(state){this.state=state;}},location:{href:'https://hrajproplet.cz/'},applyScreen(value){context.screen=value;}};
  vm.createContext(context);vm.runInContext(extract('function initNavigation(){','function transientModals(){')+'\ninitNavigation();',context);
  assert.equal(context.screen,'daily','refresh from '+screen);assert.equal(context.history.state.screen,'daily');
 }
 for(const type of ['navigate','reload','back_forward']){
  const href='https://hrajproplet.cz/?open=monthly&panel=awards&collection=2026-12&play=board&utm_source=test#anchor';
  const context={URL,location:{href},performance:{getEntriesByType:()=>[{type}]},history:{state:{proplet:true,screen:'monthly'},replaceState(state,title,url){context.result=url;}}};
  vm.createContext(context);vm.runInContext(extract('function resetReloadEntry(){','resetReloadEntry();')+'resetReloadEntry();',context);
  assert.equal(context.result,type==='reload'?'/?utm_source=test#anchor':undefined,'only reload consumes launch parameters');
 }
 // A hosting reload may precede the very first boot, with no history state yet.
 for(const [marker,view] of [['spojkySample','sample'],['spojkyPlaytest','playtest']]){
  const href=`https://example.vercel.app/?open=spojky&${marker}=1`;
  for(const environment of ['preview','production']){
   const context={URL,location:{href},PROPLET_RUNTIME_META:{environment},performance:{getEntriesByType:()=>[{type:'reload'}]},
    history:{state:null,replaceState(state,title,url){context.result=new URL(url,href);}}};
   vm.createContext(context);vm.runInContext(extract('function resetReloadEntry(){','resetReloadEntry();')+'resetReloadEntry();',context);
   assert.equal(context.result.searchParams.get('open'),environment==='preview'?'spojky':null);
   const markerOnly=new URL(`https://example.vercel.app/?${marker}=1`);
   assert.equal(context.spojkyScorePreviewRoute(markerOnly.searchParams),environment==='preview'?view:null,'an already shortened preview link still has a destination');
   markerOnly.searchParams.set('open','free');
   assert.equal(context.spojkyScorePreviewRoute(markerOnly.searchParams),null,'other explicit destinations retain priority');
  }
 }
}
(async()=>{screenEvents();startup();await navigation('mk100LaunchPreview','content');await navigation('freeRefreshAnnouncement','refresh');await pwaBack();await resume();console.log('PASS: menu views, native Android Back, overlay ownership and saved game navigation.');})().catch(error=>{console.error(error);process.exitCode=1;});
