'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {randomUUID,webcrypto}=require('node:crypto');
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const FairPlay=require('../../public/app/game/fair-play.js');
const app=fs.readFileSync('public/app.js','utf8');
const source=app.slice(app.indexOf('const attemptStarts='),app.indexOf('// Diagnostic phases'))+
  app.slice(app.indexOf('async function startGame('),app.indexOf('function tajenkaRulesKey('));
const tick=()=>new Promise(resolve=>setImmediate(resolve));

// The session has already been opened, but its analytics row can be much slower.
// Exercise the real game launch and the fair-play response with a deferred /start.
function fixture(){
 const starts=[],checkpoints=[],messages=[],noop=()=>{};
 const key=(mode,puzzle)=>mode+':'+puzzle.id;
 const c={
  currentScreen:'free',gameLaunchSequence:0,currentGame:null,profile:null,guest:'guest-1',
  online:true,saved:null,remote:null,elapsed:0,ignore:false,DIFF:{easy:{label:'Snadná'}},
  CONTENT_PREVIEW_DATE:null,GEN4_CANDIDATE_PREVIEW:false,GEN5_CANDIDATE_PREVIEW:false,
  getProfile:()=>c.profile,getAnonymousId:()=>c.guest,playerScope:()=>c.profile?.id||'guest',
  savedProgressFor:()=>c.saved,gameElapsed:()=>c.elapsed,challengeKey:key,newAttemptId:randomUUID,
  isMozkomorQaDifficulty:()=>false,canPlayStoredFree:()=>false,allowAccountGameStart:()=>true,
  getState:()=>({completed:{}}),performance:{now:()=>0},message:value=>messages.push(value),
  $:()=>({classList:{toggle:noop},remove:noop}),window:{PropletFirstSteps:{
   captureFirstGame:p=>p.id==='first'?{provenance:{entryAssignment:{variant:'B'}}}:null,
   isFirstGame:g=>!!g.firstStepsTelemetry,recordStarted:noop,afterStart:noop
  }},
  async api(path,opts){
   if(path==='/api/play-session/config')return {enabled:true};
   const body=JSON.parse(opts.body);
   if(path==='/api/play-session')return {attempt_id:c.remote||body.attempt_id,progress:body.progress,verified:true};
   if(path==='/api/attempt/start')return new Promise(resolve=>starts.push({body,resolve,keepalive:opts.keepalive}));
   if(path==='/api/attempt/checkpoint'){
    checkpoints.push({...body,keepalive:opts.keepalive});
    return {ok:true,ignored:c.ignore};
   }
   throw Error('Unexpected request '+path);
  }
 };
 for(const name of ('ensureFirstStepsRuntime trackStarterPhase pauseGameClock hideTouchMagnifier stopTimer hideGameUndo '+
    'claimTelemetryAfterAuth runGameSessionHooks difficultyIconMarkup esc fmtTime nav renderGameBoard renderGameHUD '+
    'updateGameFeel syncGameWakeLock startTimer saveGameProgress observeStarterPresentation').split(' '))c[name]=noop;
 const play=FairPlay.create({owner:'synthetic',api:c.api,profile:c.getProfile,key,elapsed:c.gameElapsed,isOnline:()=>c.online});
 c.fairPlay=()=>play;
 vm.runInNewContext(source,c);
 const open=async(id='first')=>{
  assert.equal(await c.startGame({id,difficulty:'easy',answers:[{},{}]},'free',null),true);
  return c.currentGame;
 };
 return {c,open,starts,checkpoints,messages};
}

(async()=>{
 const {c,open,starts,checkpoints,messages}=fixture();
 const first=await open();
 assert.ok(first.serverTimingAnchored);
 assert.doesNotMatch(messages[0],/Pokračuješ/);
 assert.equal(starts[0].keepalive,true);
 c.elapsed=235;first.found.push({});
 const word=c.sendAttemptCheckpoint('correct');
 c.elapsed=4000;first.found.push({});
 assert.equal(checkpoints.length,0);
 const next=await open('next');
 starts[1].resolve({ok:true});await tick();
 assert.equal(checkpoints.length,0,'fresh timing envelopes are not resumptions');
 starts[0].resolve({ok:true});await word;
 assert.deepEqual(checkpoints,[{attempt_id:first.attemptId,event_type:'correct',elapsed_ms:235,found_words:1,keepalive:true}]);
 assert.notEqual(first.attemptId,next.attemptId);
 for(const type of ['local','server','offline','offline-saved']){
  const f=fixture();
  if(type.startsWith('offline'))f.c.online=false;
  if(type==='local'||type==='offline-saved')f.c.saved={attemptId:'local-attempt',found:[],elapsedMs:100};
  if(type==='server')f.c.remote='other-device-attempt';
  const game=await f.open();
  f.c.saved=null;f.c.remote=null;
  await f.open('other');
  f.starts[0].resolve({ok:true});await tick();
  const resumed=type!=='offline';
  assert.equal(f.messages[0].includes('Pokračuješ'),resumed,type);
  assert.deepEqual(f.checkpoints.map(x=>[x.event_type,x.attempt_id]),resumed?[['resume',game.attemptId]]:[],type);
 }
 for(const change of [f=>{f.c.guest='guest-2'},f=>{f.c.profile={id:'someone',token:'fake'}}]){
  const f=fixture(),game=await f.open();
  game.found.push({});
  const pending=f.c.sendAttemptCheckpoint('correct');
  change(f);f.starts[0].resolve({ok:true});await pending;
  assert.equal(f.checkpoints.length,0,'never send under a new identity');
 }
 const f=fixture(),game=await f.open();
 f.c.ignore=true;game.found.push({});
 f.starts[0].resolve({ok:true});
 await f.c.sendAttemptCheckpoint('correct');
 await f.c.sendAttemptCheckpoint('reset');
 assert.deepEqual(f.checkpoints.map(x=>x.event_type),['correct','correct','reset']);
 console.log('PASS delayed analytics start, first word, real resumes, identity isolation and bounded retry');
})().catch(error=>{console.error(error);process.exitCode=1});
