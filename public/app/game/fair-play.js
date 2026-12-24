(function(global){
'use strict';
function create(deps){
 const owner=deps.owner||global.crypto.randomUUID();
 const online=()=>typeof deps.isOnline==='function'?deps.isOnline()!==false:global.navigator?.onLine!==false;
 let sequence=0,configPromise=null,active=null,chain=Promise.resolve(),timer=null,heartbeatMs=25000;
 const rememberConfig=value=>{const configured=Number(value?.heartbeatMs);if(configured>=10000&&configured<=30000)heartbeatMs=configured;return value};
 const config=()=>configPromise||(configPromise=deps.api('/api/play-session/config',{timeoutMs:2000}).then(value=>{global.PROPLET_ISOLATED_FAIR_PLAY_PREVIEW=value.isolatedPreview===true;try{global.localStorage?.setItem('proplet:fair-play-config',JSON.stringify(value))}catch{}return rememberConfig(value)}).catch(error=>{
   configPromise=null;
   let cached={enabled:false};
   try{cached=rememberConfig(JSON.parse(global.localStorage?.getItem('proplet:fair-play-config')||'{}'))}catch{}
   return {...cached,networkUnavailable:error?.networkUnavailable===true};
 }));
 function snapshot(g){return {found:g.found||[],elapsedMs:Math.round(deps.elapsed(g)),moves:g.moves||0,hints:g.hints||0,wrongAttempts:g.wrongAttempts||0,maxHintLevel:g.maxHintLevel||0,calmMode:!!g.calmMode,unverified:!!g.timingUnverified,mergedAttempts:!!g.mergedAttempts,disconnected:!!g.disconnected}}
 function command(g,action,progress){return {action,puzzle_id:g.puzzle.id,challenge_key:deps.key(g.mode,g.puzzle,g.dailyDate),mode:g.mode,difficulty:g.puzzle.difficulty,attempt_id:g.attemptId,owner_id:owner,sequence:++sequence,progress}}
 function stop(){if(timer!=null){deps.clearInterval(timer);timer=null}}
 function disconnected(g){g.disconnected=true;g.disconnectionVersion=(g.disconnectionVersion||0)+1;if(!g.serverTimingAnchored)g.timingUnverified=true;deps.status?.(g);deps.persist?.(g)}
 function sameTajenkaPlayer(g,profile){
   return !g.tajenkaScope || g.tajenkaScope===(profile?.id||'guest');
 }
 function send(g,action){
   if(!g?.fairPlay)return Promise.resolve(null);
   if(!online()){disconnected(g);return Promise.resolve(null)}
   const profile=deps.profile();let disconnectVersion;
   if(!sameTajenkaPlayer(g,profile))return Promise.resolve(null);
   const operation=()=>{
     disconnectVersion=g.disconnectionVersion||0;
     // A pulse cannot create a session or reclaim a lease after an offline start.
     const reopen=g.mode==='tajenka'&&action==='pulse'&&(!g.serverTimingAnchored||g.disconnected);
     if(g.mode==='tajenka'&&action==='pause'&&!g.serverTimingAnchored)return null;
     const body=command(g,reopen?'open':action,snapshot(g));
     return deps.api('/api/play-session',{method:'POST',body:JSON.stringify(body),authProfile:profile,
       keepalive:action==='pause'||(g.mode==='tajenka'&&action==='pulse')});
   };
   const work=chain.then(operation,operation);chain=work.catch(()=>{});
   return work.then(row=>{
     if(!row)return null;
     g.serverTimingAnchored=true;
     if((g.disconnectionVersion||0)===disconnectVersion)g.disconnected=false;
     if(row.verified===false)g.timingUnverified=true;
     if(g.mode==='tajenka'&&action==='pulse'&&!g.finished&&!g.finishing&&!row.finished&&sameTajenkaPlayer(g,deps.profile())){
       const progress=restoreProgress(g,row.progress);
       if(g.attemptId!==row.attempt_id||progress.found?.some(word=>!g.found.some(f=>f.answerIndex===word.answerIndex))||
          progress.hints>g.hints){
         mergeProgress(g,row,progress);
         deps.restored?.(g);
       }
     }
     deps.status?.(g);deps.persist?.(g);return row;
   }).catch(error=>{
     // Validation failures cannot recover by retrying the same command. Keep the saved board.
     if(error.status===422){g.fairPlayError=error.message;g.fairPlay=false;stop();deps.failure?.(g,error.message);deps.persist?.(g);return null}
     // Network gaps retain server timing; the next acknowledgement charges the full gap.
     disconnected(g);
     if(error.status===409){stop();deps.conflict?.(g,error.message)}
     return null;
   });
 }
 function restoreProgress(g,progress){
   if(g.mode!=='tajenka'||!progress||!deps.tajenkaFound)return progress||{};
   return {...progress,found:deps.tajenkaFound(g.puzzle,{...progress,puzzleId:g.puzzle.id})};
 }
 async function prepare(puzzle,mode,dailyDate,restored,offlineStart=false){
   if(!['daily','daily_special','free','tajenka'].includes(mode))return {restored};
   // A first offline launch may have no cached server policy at all. Keep the
   // local attempt playable, but never manufacture verified competitive time.
   const localFree=mode==='free'&&deps.canStartOffline?.()===true;
   const disconnectedStart=()=>({restored:{...restored,disconnected:true,timingUnverified:!!restored?.timingUnverified||!restored?.serverTimingAnchored},fairPlay:!!restored?.serverTimingAnchored,resumed:!!restored});
   if(!online()||(localFree&&offlineStart))return disconnectedStart();
   const openingProfile=deps.profile();
   const policy=await config();
   if(localFree&&policy.networkUnavailable)return disconnectedStart();
   if(policy.enabled!==true){
     if(mode==='tajenka'){configPromise=null;return disconnectedStart()}
     return {restored};
   }
   const g={puzzle,mode,dailyDate,...restored,found:restored?.found||[],attemptId:restored?.attemptId||global.crypto.randomUUID(),fairPlay:true,timingUnverified:restored?.timingUnverified};
   const progress={...snapshot(g),elapsedMs:restored?.elapsedMs||0};
   try{
     await chain;
     const profile=mode==='tajenka'?openingProfile:deps.profile();
     const row=await deps.api('/api/play-session',{method:'POST',body:JSON.stringify(command(g,'open',progress)),authProfile:profile,...(localFree?{timeoutMs:2000}:{})});
     const practice=mode==='daily_special'&&puzzle?.meta?.dailySpecialBinding?.rewardEligible===false;
     if(row.finished&&(practice||deps.completed?.(puzzle,mode,dailyDate)||await deps.completedAttempt?.(puzzle,mode,dailyDate,row.attempt_id,profile)))return {restored:null,fairPlay:false,replay:true};
     const serverProgress=restoreProgress(g,row.progress);
     // Every new game receives a timing envelope. A pre-existing server
     // session returns its own attempt ID instead of the fresh proposed ID.
     const resumed=!!restored||!!(row.attempt_id&&row.attempt_id!==g.attemptId);
     return {restored:{...restored,...serverProgress,puzzleId:puzzle.id,mode,dailyDate,attemptId:row.attempt_id,serverTimingAnchored:true,disconnected:false,timingUnverified:!!restored?.timingUnverified||row.verified===false},fairPlay:true,resumed};
   }catch(error){
     if(error.status===409||error.status===422)throw error;
     return {restored:{...restored,disconnected:true,timingUnverified:!!restored?.timingUnverified||!restored?.serverTimingAnchored,attemptId:g.attemptId},fairPlay:true,resumed:!!restored};
   }
 }
 function start(g){stop();active=g;if(!g?.fairPlay||g.finished||g.pausedAt!=null)return;timer=deps.setInterval(()=>{if(active===g&&!g.finished&&g.pausedAt==null)send(g,'pulse');else stop()},heartbeatMs)}
 function pause(g){stop();return send(g,'pause')}
 async function checkpointTajenka(g){
   if(g?.mode!=='tajenka'||g.tajenkaReview||g.isReplay||g.finished||g.finishing||g.fairPlayConflict||
      g.fairPlayError||g.pausedAt!=null||!sameTajenkaPlayer(g,deps.profile())||!online())return;
   if(!g.fairPlay){
     const policy=await config();
     if(!policy.enabled){configPromise=null;return}
     if(g!==active||g.finished||g.finishing||g.pausedAt!=null||!sameTajenkaPlayer(g,deps.profile()))return;
     g.fairPlay=true;start(g);
   }
   return send(g,'pulse');
 }
 function mergeProgress(g,row,progress){
   const found=new Map();
   for(const word of [...(g.found||[]),...(progress.found||[])])found.set(word.answerIndex,word);
   g.found=[...found.values()].map((word,index)=>({...word,colorIndex:index}));
   g.used=new Map();for(const word of g.found)for(const cell of word.path)g.used.set(cell,word.colorIndex);
   for(const key of ['moves','hints','wrongAttempts','maxHintLevel'])g[key]=Math.max(g[key]||0,progress[key]||0);
   g.calmMode=!!(g.calmMode||progress.calmMode);
   const paused=g.pausedAt!=null;
   g.baseElapsedMs=Math.max(deps.elapsed(g),Number(row.elapsed_ms)||0);g.start=deps.now();
   if(paused)g.pausedAt=g.start;
   g.attemptId=row.attempt_id;
 }
 async function resume(g){
   await deps.claim?.();
   const profile=deps.profile();
   const row=await send(g,'open');
   if(row){
     mergeProgress(g,row,restoreProgress(g,row.progress));
     g.pausedAt=g.start;
     if(row.finished){
       try{if(await deps.completedAttempt?.(g.puzzle,g.mode,g.dailyDate,row.attempt_id,profile)){g.remoteCommitted=true;g.fairPlay=false}}catch{/* A pending result must stay playable and queued until proof arrives. */}
     }
     deps.restored?.(g);
   }
   return row;
 }
 async function finish(g){
   stop();
   if(g.mode==='tajenka'&&!g.serverTimingAnchored&&online()){
     // A fast final word can overtake the response to a retrying open.
     await chain;
     if(!g.serverTimingAnchored&&!await send(g,'open'))return null;
   }
   const row=await send(g,'finish');
   if(row&&g.mode==='tajenka'){
     // Use the canonical attempt and all hints for the result, even if a
     // recovery was received between the last discovery and this receipt.
     mergeProgress(g,row,restoreProgress(g,row.progress));
   }else if(row){
     g.baseElapsedMs=Math.max(deps.elapsed(g),Number(row.elapsed_ms)||0);
     g.start=deps.now();if(g.pausedAt!=null)g.pausedAt=g.start;
   }
   return row;
 }
 return {prepare,start,pause,resume,finish,stop,send,config,disconnected,checkpointTajenka,drain:()=>chain};
}
const api={create};if(global)global.PropletFairPlay=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);


