'use strict';
const assert=require('node:assert/strict');
const {create,createSync}=require('../../public/app/account/tajenka-storage.js');
const fairPlay=require('../../public/app/game/fair-play.js');
const puzzle={id:'tajenka-v2-week-49',difficulty:'medium'};
const first={answerIndex:0,word:'MOST',path:[0,1,2,3],colorIndex:0};
const other={answerIndex:1,word:'KNIHA',path:[4,5,6,7,8],colorIndex:1};
const partial={puzzleId:puzzle.id,mode:'tajenka',attemptId:'night-phone',found:[first],hints:1,moves:1,elapsedMs:5000};
const phone={id:'player',token:'phone'},desktop={id:'player',token:'desktop'};
function device(profile,api){
 const data=new Map(),storage=create({storage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}});
 const matches=p=>p.id===profile.id&&p.token===profile.token;
 const sync=createSync({profile:()=>profile,matches,api,storage,enabled:()=>true,activeId:()=>null,render(){}});
 return {storage,sync,change:p=>profile=p,get:()=>storage.read(profile.id)};
}
(async()=>{
 // A phone upgraded from the old single-slot format while the same player
 // already discovered another word on the desktop.
 const server={inProgress:[{...partial,found:[first,other],hints:2,moves:2}],completed:[]};
 const a=device(phone,async(_,options)=>{
  const {saves}=JSON.parse(options.body);
  assert.equal(options.authProfile.token,phone.token);
  assert.deepEqual(saves[0].progress.found,[{answerIndex:0,path:first.path}]);
  return server;
 });
 a.storage.write({inProgress:partial},phone.id);
 await a.sync();
 const b=device(desktop,async(_,options)=>{
  assert.deepEqual(JSON.parse(options.body).saves,[],'reading an empty device cannot reset the board');
  return server;
 });
 await b.sync();
 assert.deepEqual(b.get().progressByPuzzle[puzzle.id].found,[first,other]);
 assert.equal(a.get().inProgress.hints,2);
 assert.equal(a.get().inProgress.attemptId,b.get().progressByPuzzle[puzzle.id].attemptId);
 assert.equal(a.storage.recoveries(phone.id).length,0,'a confirmed save does not upload again');
 assert.equal(a.storage.recoveries('guest').length,0);

 // Returning online can happen inside the normal focus deduplication window.
 let recovered=false;
 const reconnect=device(phone,async(_,options)=>{
  const {saves}=JSON.parse(options.body);
  recovered=!!saves.length;
  return {completed:[],inProgress:recovered?[partial]:[]};
 });
 await reconnect.sync();
 reconnect.storage.write({inProgress:partial},phone.id);
 await reconnect.sync({reconnect:true});
 assert.equal(recovered,true,'a fast reconnection must flush the device even right after a refresh');

 let reply,requests=0;
 const c=device(phone,()=>new Promise(resolve=>{requests++;reply=resolve}));
 const pending=c.sync(),again=c.sync();assert.equal(requests,1);
 c.change({id:'another',token:'other'});reply(server);await Promise.all([pending,again]);
 assert.deepEqual(c.get(),{},'a late response cannot follow the player across sign-out');
 assert.deepEqual(c.storage.read(phone.id),{});

 const d=device(desktop,()=>new Promise(resolve=>{reply=resolve}));
 const old=d.sync();
 d.storage.write({inProgress:{...partial,found:[other],hints:3,elapsedMs:17000}},desktop.id);
 reply({inProgress:[partial],completed:[]});await old;
 assert.equal(d.get().inProgress.found.length,2,'a newer local word survived a late read');
 assert.equal(d.get().inProgress.elapsedMs,17000);
 assert.equal(d.storage.recoveries(desktop.id)[0].progress.hints,3);
 d.storage.mergeSessions({...server,completed:[{mode:'tajenka',puzzleId:puzzle.id,points:200}]},desktop.id);
 assert.equal(d.get().progressByPuzzle[puzzle.id],undefined);
 assert.equal(d.get().completions[puzzle.id].rewardXp,200);
 assert.equal(d.storage.recoveries(desktop.id).length,0);

 // One malformed legacy row must not leave the second edition stranded.
 const bad={...partial,puzzleId:'tajenka-v2-week-48',attemptId:'broken-legacy'};
 const rescued=device(phone,async(_,options)=>{
  const {saves}=JSON.parse(options.body);
  if(saves.some(row=>row.puzzleId===bad.puzzleId))throw Object.assign(Error('bad path'),{status:400});
  return {completed:[],inProgress:saves.length?[partial]:[]};
 });
 rescued.storage.write({progressByPuzzle:{[bad.puzzleId]:bad,[puzzle.id]:partial}},phone.id);
 await rescued.sync();
 assert.deepEqual(rescued.storage.recoveries(phone.id).map(x=>x.puzzleId),[bad.puzzleId]);
 assert.equal(rescued.get().progressByPuzzle[bad.puzzleId].found.length,1);

 // Exercise the real discovery and hint handlers before any 25s timer or blur.
 const source=require('node:fs').readFileSync('public/app.js','utf8');
 const game={mode:'tajenka',puzzle:{...puzzle,answers:[first,other]},tajenkaScope:phone.id,attemptId:partial.attemptId,
  found:[],used:new Map(),moves:0,hints:0,path:[...first.path],fairPlay:true,serverTimingAnchored:true};
 const sent=[];
 const transport=fairPlay.create({owner:'phone',profile:()=>phone,key:()=> 'tajenka:'+puzzle.id,
  elapsed:()=>1000,isOnline:()=>true,api:async(_url,options)=>{
   assert.equal(options.keepalive,true);
   const body=JSON.parse(options.body);sent.push(body);
   return {attempt_id:body.attempt_id,progress:body.progress,verified:true};
  }});
 const hints=require('../../public/app/game/hints.js').create({getGame:()=>game});
 const page={currentGame:game,currentWord:()=>first.word,performance,COLORS:['a','b'],
  samePath:(a,b)=>a.join()===b.join(),message(){},trackStarterInput(){},trackProductEvent(){},
  renderGameBoard(){},renderGameHUD(){},fx(){},$:()=>({}),saveGameProgress(){},fairPlay:()=>transport,
  gameHints:()=>hints,closeHintModal(){},setTajenkaHintBanner(){},setTimeout(){},clearHintTrace(){}};
 const between=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
 require('node:vm').runInNewContext(between('function submitPath(){','function resetGame(){')+
  between('function applySmartHint(','function message('),page);
 page.submitPath();await transport.drain();
 page.applySmartHint(1);await transport.drain();
 assert.deepEqual(sent.map(r=>[r.action,r.progress.found.length,r.progress.hints]),[['pulse',1,0],['pulse',1,1]]);

 // First open timed out. The next discovery must establish the session, not
 // pulse a missing lease, and incorporate a word the other device had saved.
 let current=desktop,actions=[],attempts=0;
 const session=fairPlay.create({owner:'synthetic-device',profile:()=>current,key:()=> 'tajenka:'+puzzle.id,
  elapsed:()=>3000,now:()=>4000,setInterval:()=>1,clearInterval(){},isOnline:()=>true,
  api:async(path,options)=>{
   if(path.endsWith('/config'))return {enabled:true};
   const body=JSON.parse(options.body);actions.push(body.action);
   if(++attempts===1)throw Error('offline');
   if(body.action==='finish')return {finished:true,attempt_id:partial.attemptId,
    progress:{...partial,found:[first,other],hints:3,moves:5},verified:false,elapsed_ms:11000};
   assert.equal(options.keepalive,true);
   return {attempt_id:partial.attemptId,progress:{...partial,found:[first,other]},verified:false,elapsed_ms:5000};
  }});
 const start=await session.prepare(puzzle,'tajenka',null,null);
 const g={...start.restored,mode:'tajenka',puzzle,tajenkaScope:current.id,fairPlay:start.fairPlay,found:[other],pausedAt:null};
 session.start(g);await session.checkpointTajenka(g);
 assert.deepEqual(actions,['open','open']);
 assert.equal(g.attemptId,partial.attemptId);
 assert.equal(g.found.length,2);assert.equal(g.used.size,9);assert.equal(g.pausedAt,null);
 assert.equal(g.timingUnverified,true);
 g.hints=2;await session.checkpointTajenka(g);
 assert.equal(actions.at(-1),'pulse');
 const finishing={...g,attemptId:'pending-desktop',finishing:true,pausedAt:4000};
 await session.finish(finishing);
 assert.equal(finishing.attemptId,partial.attemptId,'the result keeps the server proof');
 assert.equal(finishing.hints,3);assert.equal(finishing.moves,5);assert.equal(finishing.baseElapsedMs,11000);
 current={id:'changed',token:'changed'};
 await session.checkpointTajenka(g);await session.pause(g);
 assert.equal(actions.length,4,'no phone data can be bound to the new account');
 console.log('PASS Tajenka recovery, two devices, delayed responses, result priority, lease retry and identity');
})().catch(error=>{console.error(error);process.exitCode=1});
