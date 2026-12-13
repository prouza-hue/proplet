'use strict';
const assert=require('node:assert/strict');
const {create,receiptKey}=require('../../public/app/engagement/announcements.js');
const release=require('../../public/app/content/free-expansion-release.js');
const store=map=>({getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value)});
function validBank(){
 const newLevelCounts={hardcore:140,mozkomor:160,mozkokalypsa:140},free={};
 for(const [difficulty,n] of Object.entries(newLevelCounts)){
  free[difficulty]=Array.from({length:n},(_,i)=>({id:'g6-winter-'+difficulty+'-'+String(i+1).padStart(3,'0')}));
  free[difficulty].push({id:'g6-weekly-2026-w52-4'});
 }
 return {free,freeWinterRelease:{batchId:'winter-20261213',availableFrom:'2026-12-13',totalNewLevels:440,newLevelCounts}};
}
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
function setup(options={}){
 const local=options.local||new Map(),session=options.session||new Map(),listeners=new Map(),nodes=new Map(),events=[];
 const context={ready:true,account:'a',authenticated:true,completed:12,onboarded:true,quiet:false,blocked:false,hidden:false,incoming:false,screen:'daily',...options.context};
 let playing=false,externalModal=false;
 function control(){return {isConnected:true,focusCount:0,getClientRects:()=>[{}],focus(){this.focusCount++},events:new Map(),addEventListener(name,fn){this.events.set(name,fn)}}}
 const opener=control(),choice=control();
 const doc={hidden:false,activeElement:opener,addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn)},body:{classList:{contains:()=>playing},append(node){nodes.set(node.id,node)}},
  createElement(){const node=control();node.attrs={};node.setAttribute=(key,value)=>{node.attrs[key]=value};node.open=false;node.showModal=()=>{node.open=true;events.push('expansion')};node.close=()=>{node.open=false};node.controls={title:control(),play:control(),close:[control(),control()]};node.querySelector=selector=>selector==='h2'?node.controls.title:node.controls.play;node.querySelectorAll=()=>node.controls.close;return node},
  querySelector(selector){if(selector.startsWith('dialog[open]'))return externalModal||[...nodes.values()].find(node=>node.open)||null;if(selector.startsWith('#difficultyCards'))return choice;return null}};
 const queue=create({context:()=>context,storage:store(local),sessionStorage:store(session)});
 if(options.beforeInstall)options.beforeInstall(queue,context,events);
 const root={document:doc,PropletAnnouncements:queue,puzzleDB:options.bank||validBank(),currentScreen:'daily',nav(screen){events.push('nav:'+screen);root.currentScreen=screen;context.screen=screen},PropletPatrons:{refresh:options.refresh||(()=>Promise.resolve())}};
 root.pragueDateISO=()=>options.day||'2026-12-13';
 root.addDaysISO=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
 root.getState=()=>options.state;
 const api=release.install(root);
 function emit(name){for(const fn of listeners.get(name)||[])fn()}
 return {api,queue,context,root,doc,nodes,events,local,session,opener,choice,emit,
  async boot(){emit('proplet:ready');await flush()},
  setPlaying(value){playing=value;context.screen=value?'game':'daily';root.currentScreen=context.screen},
  setModal(value){externalModal=value;context.blocked=value}};
}
(async()=>{
 const first=setup({local:new Map([[receiptKey('free-expansion-600-20261102','a'),'1']])});await first.boot();assert.deepEqual(first.events,['expansion']);
 const dialog=first.nodes.get('freeExpansionRelease');assert(dialog.open);assert.equal(dialog.attrs['aria-labelledby'],'freeExpansionTitle');
 assert.equal(first.local.get(receiptKey(release.id,'a')),'1');assert.equal(first.queue.sessionUsed(),true);
 assert.equal((dialog.innerHTML.match(/class="expansion-series-card/g)||[]).length,3);
 for(const text of ['440 nových desek','Mozkožrout','Mozkomor','Mozkokalypsa','+140','+160','Všechny obtížnosti','Teď ne'])assert(dialog.innerHTML.includes(text));
 dialog.controls.close[1].events.get('click')();assert.equal(dialog.open,false);assert.equal(first.opener.focusCount,1);
 await first.queue.kick();assert.deepEqual(first.events,['expansion'],'closing does not chain another automatic offer');
 const reload=setup({local:first.local,session:first.session});await reload.boot();assert.equal(reload.events.length,0,'same tab reload retains session budget');
 const seen=setup({local:first.local});await seen.boot();assert.equal(seen.events.length,0,'same account already read this release');
 const other=setup({local:first.local,context:{account:'b'}});await other.boot();assert.deepEqual(other.events,['expansion'],'receipt is scoped to account');
 const launched=[];
 other.root.startFree=d=>launched.push(d);
 const choice={target:{closest:()=>({dataset:{expansionChoice:'mozkomor'}})}};
 const choose=other.nodes.get('freeExpansionRelease').events.get('click');
 choose(choice);choose(choice);
 assert.deepEqual(launched,['mozkomor'],'only the first tap delegates to the existing free game flow');
 assert.equal(other.nodes.get('freeExpansionRelease').open,false);

 // Actual bank metadata is required; an old cached bank cannot announce missing levels.
 for(const mutate of [b=>delete b.freeWinterRelease,b=>b.freeWinterRelease.batchId='old',b=>b.freeWinterRelease.totalNewLevels=300,b=>b.freeWinterRelease.newLevelCounts.mozkokalypsa=0,b=>b.free.mozkomor.shift(),b=>b.free.mozkomor[0]=b.free.mozkomor[1],b=>b.free.hardcore[0].id='g6-winter-hardcore-150']){
  const bank=validBank();mutate(bank);const stale=setup({bank});await stale.boot();assert.equal(stale.events.length,0);assert.equal(stale.local.size,0);
 }
 for(const day of ['2026-12-12','2027-01-12']){
  const outside=setup({day});await outside.boot();assert.equal(outside.events.length,0);assert.equal(outside.local.size,0);
 }
 const partial=setup({bank:{}});await partial.boot();assert.equal(partial.events.length,0);
 const bank=validBank();bank.free.mozkomor.splice(-2,1);
 bank.freeWinterRelease.newLevelCounts.mozkomor=159;bank.freeWinterRelease.totalNewLevels=439;
 Object.assign(partial.root.puzzleDB,bank);partial.emit('proplet:content-ready');await flush();
 assert(partial.nodes.get('freeExpansionRelease').innerHTML.includes('439 nových desek'),'use actual counts once the matching bank is installed');
 for(const kind of ['completed','inProgress']){
  const state={[kind]:{'free:g6-winter-mozkomor-021':{mode:'free'}}};
  const synced=setup({state});await synced.boot();
  assert.equal(synced.events.length,0);assert(synced.queue.seen(release.id));assert(!synced.queue.sessionUsed());
 }
 const guest=setup({context:{account:'',authenticated:false}});await guest.boot();assert.equal(guest.events.length,0);
 const deferred=setup();deferred.setPlaying(true);await deferred.boot();assert.equal(deferred.events.length,0);
 deferred.setPlaying(false);deferred.setModal(true);await deferred.queue.kick();assert.equal(deferred.events.length,0);
 deferred.setModal(false);await deferred.queue.kick();assert.deepEqual(deferred.events,['expansion']);

 // The Patron refresh can discover a higher-priority offer after preparation began.
 for(const [id,priority] of [['patron-thanks-v1',-10],['patron-support-v1',-20]]){
  let ready=false,finish;const promise=new Promise(resolve=>finish=resolve);
  const pending=setup({beforeInstall(queue,context,events){queue.register({id,priority,repeatable:true,eligible:()=>ready,show:()=>{events.push(id);return true}})},refresh:async()=>{await promise;ready=true;void pending.queue.kick()}});
  const boot=pending.boot();await flush();assert.equal(pending.events.length,0);finish();await boot;await flush();
  assert.deepEqual(pending.events,[id]);assert.equal(pending.local.get(receiptKey(release.id,'a')),undefined,'deferred release keeps its own receipt pending');
 }
 const news=setup({beforeInstall(queue,context,events){queue.register({id:'november-2026-release-v1',priority:120,eligible:()=>true,show:()=>{events.push('november');return true}})}});
 await news.boot();assert.deepEqual(news.events,['november'],'existing November announcement keeps priority');

 // Account/navigation changes during preparation invalidate the old display ticket.
 for(const change of [x=>{x.context.account='b'},x=>{x.context.screen='game';x.root.currentScreen='game'}]){
  let finish;const pending=setup({refresh:()=>new Promise(resolve=>finish=resolve)});const boot=pending.boot();await flush();change(pending);finish();await boot;
  assert.equal(pending.events.length,0);assert.equal(pending.local.size,0);assert.equal(pending.queue.sessionUsed(),false);
 }

 // Explicitly opening the release acknowledges only this item, without spending the automatic budget.
 const manual=setup({context:{completed:4}});await manual.boot();assert.equal(manual.api.open(),true);
 assert.equal(manual.local.get(receiptKey(release.id,'a')),'1');assert.equal(manual.queue.sessionUsed(),false);
 manual.nodes.get('freeExpansionRelease').controls.play.events.get('click')();assert(manual.events.includes('nav:free'));assert.equal(manual.choice.focusCount,1);
 assert.equal(manual.nodes.get('freeExpansionRelease').open,false);
 manual.queue.register({id:'other',priority:1,eligible:()=>true,show:()=>true});manual.context.completed=5;await manual.queue.kick();assert.equal(manual.queue.sessionUsed(),true);
 console.log('PASS: winter bank counts, old and new receipts, synced progress, Patron priority, navigation races, deferred display and manual entry');
})().catch(error=>{console.error(error);process.exit(1)});
