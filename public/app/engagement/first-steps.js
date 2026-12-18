(function(global){
  'use strict';
  const VERSION='board-v3-short',KEY='proplet-first-steps-v1',RETURN='proplet-first-steps-auth-v1',QUIET='proplet-first-steps-quiet-v1';
  const FIRST_BOARD_EXPERIMENT={key:'first-board-v1',variants:{control_e001:'g4-e-001',challenger_e009:'g4-e-009'}};
  const TRAINING={id:'starter-v1',difficulty:'easy',rows:3,cols:3,mask:[0,1,2,3,4,5,6,7,8],letters:['P','E','S','L','Č','A','E','S','J'],lengths:[3,3,3],answers:[{word:'PES',path:[0,1,2],turns:0},{word:'LES',path:[3,6,7],turns:1},{word:'ČAJ',path:[4,5,8],turns:1}],meta:{cells:9,starterVersion:3,pathStyle:'curated-starter',rewardXp:10,contentGeneration:1}};
  // The starter reward keeps its existing once-per-player identity. Free puzzle IDs/content never change.
  const enabled=()=>global.PROPLET_FIRST_STEPS_ENABLED!==false&&!global.PROPLET_RUNTIME_META?.gen4CandidatePreview&&!global.PROPLET_RUNTIME_META?.gen5CandidatePreview;
  const $=s=>document.querySelector(s),game=()=>typeof currentGame==='undefined'?null:currentGame;
  const profile=()=>typeof getProfile==='function'?getProfile():null;
  const read=(storage,key)=>{try{return JSON.parse(storage.getItem(key)||'null')}catch{return null}};
  const write=(storage,key,value)=>{try{storage.setItem(key,JSON.stringify(value));return true}catch{return false}};
  const stateKey=()=>KEY+':'+(typeof getAnonymousId==='function'?getAnonymousId():'guest');
  const intent=()=>{const r=read(sessionStorage,RETURN);return r?.at>Date.now()-30*60*1000&&(!r.owner||r.owner===profile()?.id)?r:null};
  const state=()=>{
    const r=intent();if(r?.flow)return r.flow;
    const stored=read(localStorage,stateKey());return stored&&(!stored.owner||stored.owner===profile()?.id)?stored:{};
  };
  const update=patch=>{
    const next={...state(),...patch},r=intent();
    if(r)write(sessionStorage,RETURN,{...r,flow:next});
    return write(localStorage,stateKey(),next);
  };
  const event=(name,properties={})=>{try{trackProductEvent(name,properties)}catch{}};
  function once(name,properties={}){
    if(state().events?.includes(name))return;
    update({events:[...(state().events||[]),name]});event(name,properties);
  }
  function ensureFlow(){
    if(state().firstStepsRunId)return;
    update({firstStepsRunId:typeof newAttemptId==='function'?newAttemptId():global.crypto.randomUUID(),clientRelease:typeof APP_PREVIEW_RELEASE==='string'?APP_PREVIEW_RELEASE:'legacy',onboardingVersion:VERSION,isTest:new URLSearchParams(location.search).get('tutorial')==='1'});
  }
  let newDirectFlow=null;
  const ENTRY_KEY='new-player-entry-v1';
  function ordinaryEntry(){
    const params=new URLSearchParams(location.search);
    return !location.hash&&!['open','play','invite','auth','via','review','tutorial','ref'].some(key=>params.has(key));
  }
  function gesturePending(flow=state()){
    return flow.gesturePending===true&&!localStorage.getItem(HELPER_ONBOARD_KEY);
  }
  function entryHeaders(flow=state()){
    const entry=flow.entryAssignment;
    if(!entry||entry.key!==ENTRY_KEY)return {};
    return {'X-Proplet-Entry-Variant':entry.variant,'X-Proplet-First-Steps-Run':flow.firstStepsRunId,...(flow.isTest?{'X-Proplet-Test':'1'}:{})};
  }
  async function prepareEntry(active,isTest){
    const flow=state();
    if(!enabled()||profile()?.token||intent())return;
    if(flow.entryAssignment)return;
    if(!active&&!flow.entryRequest)return;
    if(!freshStarterVisit()||flow.enrolled||flow.firstBoardId||flow.events?.length)return;
    // Persist the request ID first. A lost reply is retried against the same server row.
    const run=flow.entryRequest||newAttemptId();
    if(!update({entryRequest:run}))throw Error('entry-storage');
    const assigned=await api('/api/entry-experiment/assignment',{method:'POST',
      headers:{'X-Proplet-First-Steps-Run':run,...(isTest?{'X-Proplet-Test':'1'}:{})},
      body:JSON.stringify({first_steps_run_id:run})});
    if(assigned?.variant===null){update({entryRequest:null});return}
    if(assigned?.key!==ENTRY_KEY||!['A','B'].includes(assigned.variant)||assigned.boardId!=='g4-e-009'||!assigned.firstStepsRunId)throw Error('entry-contract');
    if(!flow.entryRequest&&assigned.firstStepsRunId===run)newDirectFlow=run;
    const gesturePending=assigned.variant==='B'&&ordinaryEntry()&&!localStorage.getItem(HELPER_ONBOARD_KEY);
    if(!update({entryRequest:null,entryAssignment:assigned,firstStepsRunId:assigned.firstStepsRunId,clientRelease:APP_PREVIEW_RELEASE,onboardingVersion:VERSION,isTest,gesturePending}))throw Error('entry-storage');
  }
  function directEntryPending(){
    const flow=state();
    if(!enabled()||!flow.entryAssignment||flow.summary||flow.finished||intent()||profile()?.token)return false;
    const params=new URLSearchParams(location.search);
    if(flow.firstBoardId&&['open','play','invite','auth'].some(key=>params.has(key)))return false;
    const progress=getState(),boardKey='free:'+flow.entryAssignment.boardId;
    if(Object.keys(progress.inProgress||{}).some(key=>key!==boardKey))return false;
    if(Object.keys(progress.completed||{}).some(key=>!key.startsWith('starter:')))return false;
    // A can also return after finishing training or refreshing its real board.
    return flow.entryAssignment.variant==='B'||!!progress.completed?.['starter:starter-v1'];
  }
  function openDirectEntry(){
    if(!directEntryPending())return false;
    write(sessionStorage,QUIET,true);
    update({enrolled:true});
    if(!localSupportMode()&&!validSupportMode(profile()?.supportMode))rememberSupportMode('younger');
    localStorage.setItem(ONBOARD_KEY,'done');
    const pending=gesturePending();
    if(!pending)localStorage.setItem(HELPER_ONBOARD_KEY,'done');
    localStorage.setItem('proplet-v3-32-8-rule-principle-seen','1');
    startFirst(pending&&ordinaryEntry());
    return true;
  }
  function recordEntryLoadFailure(){
    const flow=state();
    if(flow.entryAssignment)event('entry_board_load_failed',{puzzleId:flow.entryAssignment.boardId,attemptId:''});
  }
  function experimentBucket(identity){
    let hash=2166136261;
    for(const char of `${FIRST_BOARD_EXPERIMENT.key}:${identity}`){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619)}
    return (hash>>>0)%100;
  }
  function validAssignment(value){return value?.key===FIRST_BOARD_EXPERIMENT.key&&Object.hasOwn(FIRST_BOARD_EXPERIMENT.variants,value.variant)&&FIRST_BOARD_EXPERIMENT.variants[value.variant]===value.boardId&&Number.isInteger(value.bucket)&&value.bucket>=0&&value.bucket<100&&(value.bucket<50)===(value.variant==='control_e001')}
  async function firstBoardAssignment(){
    const existing=state().firstBoardExperiment;if(validAssignment(existing))return existing;
    // Existing accounts and already-started historical first games stay outside this experiment.
    if(profile()?.token||state().firstBoardId)return null;
    beforeAttempt('requested',state().entryAssignment?.boardId);
    const assignment=await api('/api/first-board/assignment',{method:'POST',headers:eventHeaders(),body:JSON.stringify({first_steps_run_id:state().firstStepsRunId})});
    if(!validAssignment(assignment)||!assignment.assignmentRecorded||!assignment.firstStepsRunId)throw Error('První hru se nepodařilo přiřadit. Zkus to znovu.');
    // Server allocation and assigned telemetry are atomic. Do not double-send assigned on the client.
    if(!update({firstStepsRunId:assignment.firstStepsRunId,firstBoardExperiment:assignment,firstBoardId:assignment.boardId,events:[...(state().events||[]),'first_board_experiment_assigned']}))throw Error('První hru se nepodařilo uložit na zařízení. Zkus to znovu.');return assignment;
  }
  function experimentProperties(assignment=state().firstBoardExperiment){return validAssignment(assignment)?{experimentKey:assignment.key,experimentVariant:assignment.variant,experimentBucket:assignment.bucket,puzzleId:assignment.boardId,experimentAllocationPolicy:assignment.allocationPolicy||'hash50_v1',experimentIdentityBucket:assignment.identityBucket??assignment.bucket}:{} }
  function captureFirstGame(puzzle,options={}){
    const s=state();
    if(!enabled()||!s.enrolled||s.finished||puzzle?.id!==s.firstBoardId||!validAssignment(s.firstBoardExperiment)||!s.firstStepsRunId)return null;
    // Bind provenance to this actual game, not mutable storage/profile state.
    // Resuming the same pending, enrolled assignment retains its once-only
    // markers. Ordinary games outside that assignment never acquire context.
return {provenance:Object.freeze({firstStepsRunId:s.firstStepsRunId,onboardingVersion:s.onboardingVersion,clientRelease:typeof APP_PREVIEW_RELEASE==='string'?APP_PREVIEW_RELEASE:s.clientRelease,isTest:!!s.isTest,entryAssignment:s.entryAssignment?Object.freeze({...s.entryAssignment}):null,assignment:Object.freeze({...s.firstBoardExperiment})}),events:[...(s.events||[])]};
  }
  function gameProperties(g){
    const trace=g?.firstStepsTelemetry;
    if(trace)return {...experimentProperties(trace.provenance.assignment),firstStepsProvenance:trace.provenance,attemptId:g.attemptId};
  }
  function gameEvent(g,name,extra={},marker=name){
    const trace=g?.firstStepsTelemetry;if(!trace||trace.events.includes(marker))return;
    const flow=state();
    if(flow.firstStepsRunId===trace.provenance.firstStepsRunId&&flow.events?.includes(marker))return;
    try{trackProductEvent(name,{...gameProperties(g),...extra})}catch{return;}
    trace.events.push(marker);
    if(flow.firstStepsRunId===trace.provenance.firstStepsRunId)update({events:[...new Set([...(flow.events||[]),marker])]});
  }

  const DIRECT='first_steps_v1_direct_';
  const clock=()=>Math.round(performance.timeOrigin+performance.now());
  function directGame(g){
    const p=g?.firstStepsTelemetry?.provenance;
    return p?.entryAssignment?.variant==='B'&&p.entryAssignment.firstStepsRunId===p.firstStepsRunId&&
      p.entryAssignment.boardId===g.puzzle.id&&g.mode==='free'&&!g.isReplay&&!g.puzzle.meta?.archiveExperience;
  }
  function beforeAttempt(phase,puzzleId){
    const flow=state();
    if(!puzzleId||flow.entryAssignment?.variant!=='B'||flow.entryAssignment.boardId!==puzzleId)return;
    // The attempt does not exist yet. Keep an empty run even if an offline
    // request is delivered later, while another board is already open.
    once(DIRECT+phase,{puzzleId,attemptId:''});
  }
  function sinceAvailable(g){
    const at=g?.firstStepsTelemetry?.availableAt;
    return at?{sinceAvailableMs:(g.firstStepsTelemetry.completedAt??clock())-at}:{};
  }
  function milestone(g,phase,extra={}){
    if(directGame(g))gameEvent(g,DIRECT+phase,extra);
  }
  function touch(g){
    if(!directGame(g))return;
    const trace=g.firstStepsTelemetry;
    trace.demo?.stop(true);
    if(trace.events.includes(DIRECT+'touch'))return;
    if(!trace.availableAt)try{trace.checkBoard?.()}catch{}
    if(trace.availableAt)clearTimeout(trace.checkTimer);
    milestone(g,'touch',sinceAvailable(g));
  }
  function submitted(g,length){
    if(!directGame(g)||!length)return;
    if(length===1){
      if(++g.firstStepsTelemetry.singleTaps===2)milestone(g,'repeat_tap');
      return;
    }
    milestone(g,'move',sinceAvailable(g));
    if(length<4)milestone(g,'short');
  }
  function interrupt(g,reason){
    if(!directGame(g)||g.finished)return;
    const trace=g.firstStepsTelemetry;
    if(reason!=='attempt_failed')trace.demo?.stop();
    trace.idleStart=null;
    const cause=reason==='menu'||reason==='switch'?'navigation':
      ['hidden','pagehide','blur','obscured','not_visible','input_missing','attempt_failed'].includes(reason)?reason:'paused';
    const name=DIRECT+'interrupted';
    gameEvent(g,name,{directReason:cause},name+':'+cause);
  }
  function boardState(g){
    if(game()!==g||!$('#screen-game.active'))return 'menu';
    if(document.hidden)return 'hidden';
    if(g.pausedAt!=null)return 'paused';
    const boot=$('#propletBootScreen');
    if(boot&&getComputedStyle(boot).pointerEvents!=='none')return 'not_visible';
    if(typeof gameInput!=='function'||!gameInput()?.pointerDown)return 'input_missing';
    const board=$('#board'),cells=board?.querySelectorAll('.cell[data-index]');
    if(!cells?.length||cells.length!==g.puzzle.mask.length)return 'not_visible';
    if(board.checkVisibility&&!board.checkVisibility({opacityProperty:true,visibilityProperty:true}))return 'not_visible';
    for(const cell of cells){
      const r=cell.getBoundingClientRect();
      if(!r.width||!r.height||cell.disabled||r.left< -1||r.top< -1||
         r.right>global.innerWidth+1||r.bottom>global.innerHeight+1)return 'not_visible';
      if(!cell.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))return 'obscured';
    }
    return 'available';
  }
  function observeBoard(g){
    if(!directGame(g))return;
    const trace=g.firstStepsTelemetry,flow=state();
    trace.singleTaps=0;
    if(flow.availableAttempt===g.attemptId)trace.availableAt=flow.availableAt;
    const check=()=>{
      clearTimeout(trace.checkTimer);
      if(g!==game()||g.finished||!$('#screen-game.active'))return;
      const cells=$('#board')?.querySelectorAll('.cell[data-index]');
      if(cells?.length===g.puzzle.mask.length)milestone(g,'rendered');
      const status=boardState(g);
      if(status==='available'){
        trace.blockedAt=null;
        trace.demo?.arm();
        if(!trace.availableAt){
          trace.availableAt=clock();
          if(state().firstStepsRunId===trace.provenance.firstStepsRunId)
            update({availableAttempt:g.attemptId,availableAt:trace.availableAt});
          milestone(g,'available',{openMs:Math.round(performance.now())});
        }
        if(trace.events.includes(DIRECT+'touch')||trace.events.includes(DIRECT+'idle_15'))return;
        const now=performance.now();
        trace.idleStart??=now;
        if(now-trace.idleStart>=5000)milestone(g,'idle_5');
        if(now-trace.idleStart>=15000){milestone(g,'idle_15');return}
      }else if(status!=='not_visible'||!$('#propletBootScreen')){
        interrupt(g,status);
      }
      if(document.hidden||trace.availableAt&&trace.events.includes(DIRECT+'touch'))return;
      if(status!=='available')trace.blockedAt??=performance.now();
      const blockedFor=trace.blockedAt==null?0:performance.now()-trace.blockedAt;
      if(blockedFor<60000)trace.checkTimer=global.setTimeout(check,blockedFor>5000?2000:status==='available'?500:250);
    };
    trace.checkBoard=check;
    global.requestAnimationFrame(()=>global.requestAnimationFrame(check));
  }
  function recordStarted(g){if(isFirstGame(g))gameEvent(g,'first_board_experiment_started');}
  function recordCompleted(g){if(isFirstGame(g))gameEvent(g,'first_board_experiment_completed',sinceAvailable(g));}
  function restoreGameFlow(g){
    const p=g?.firstStepsTelemetry?.provenance;
    if(!p||g!==game())return;
    const s=state();if(s.firstStepsRunId===p.firstStepsRunId&&s.clientRelease===p.clientRelease)return;
    update({enrolled:true,firstStepsRunId:p.firstStepsRunId,onboardingVersion:p.onboardingVersion,clientRelease:p.clientRelease,isTest:p.isTest,entryAssignment:p.entryAssignment,firstBoardId:p.assignment.boardId,firstBoardExperiment:p.assignment,events:[...g.firstStepsTelemetry.events]});
  }
  function eventHeaders(properties={}){
    const snapshot=properties.firstStepsProvenance;
    const s=snapshot?.firstStepsRunId&&validAssignment(snapshot.assignment)?{...snapshot,firstBoardExperiment:snapshot.assignment}:state();if(!s.firstStepsRunId)return {};
    const experiment=experimentProperties(s.firstBoardExperiment);
    const timing={};
    for(const [key,header] of [['openMs','Open-Ms'],['sinceAvailableMs','Since-Available-Ms']]){
      const ms=properties[key];
      if(Number.isInteger(ms)&&ms>=0&&ms<=86400000)timing['X-Proplet-'+header]=String(ms);
    }
    if(properties.directReason)timing['X-Proplet-Direct-Reason']=properties.directReason;
    return {...timing,...entryHeaders(s),'X-Proplet-First-Steps-Run':s.firstStepsRunId,'X-Proplet-Onboarding':s.onboardingVersion,'X-Proplet-Client-Release':snapshot?.clientRelease||(typeof APP_PREVIEW_RELEASE==='string'?APP_PREVIEW_RELEASE:s.clientRelease),...(s.isTest?{'X-Proplet-Test':'1'}:{}),...(experiment.experimentKey?{'X-Proplet-Experiment':experiment.experimentKey,'X-Proplet-Experiment-Variant':experiment.experimentVariant,'X-Proplet-Experiment-Bucket':String(experiment.experimentBucket),'X-Proplet-Experiment-Policy':experiment.experimentAllocationPolicy,'X-Proplet-Experiment-Identity-Bucket':String(experiment.experimentIdentityBucket)}:{}),...(properties.reason?{'X-Proplet-First-Steps-Reason':properties.reason}:{}),...(properties.outcome?{'X-Proplet-First-Steps-Outcome':properties.outcome}:{})};
  }
  function authHeaders(){return intent()?{...eventHeaders(),'X-Proplet-Creation-Source':'first_steps_v1'}:{}}
  function captureAccount(owner){
    const r=intent();if(!r)return;
    // Pin the complete flow before profile adoption rotates the guest identity.
    write(sessionStorage,RETURN,{...r,owner,flow:{...r.flow,owner}});
  }
  function authOutcome(outcome,reason){if(intent())once('first_steps_v1_auth_'+outcome,{outcome,reason});}
  const short=g=>enabled()&&g?.mode==='starter'&&g.puzzle?.meta?.starterVersion===3;
  let appReady=false,resolveReady,authBusy=false,firstLaunch=false;
  const ready=new Promise(resolve=>{resolveReady=resolve});
  function trainingPuzzle(fallback){
    if(!enabled())return fallback;
    write(sessionStorage,QUIET,true);update({enrolled:true});
    return JSON.parse(JSON.stringify(TRAINING));
  }
  function nextAnswer(g){return g.puzzle.answers.findIndex((_,i)=>!g.found.some(f=>f.answerIndex===i))}
  function guidance(g){
    if(!short(g))return false;
    const n=nextAnswer(g);if(n<0)return true;
    if(g.firstStepsWord!==n){g.firstStepsWord=n;g.firstStepsWrongBaseline=g.wrongAttempts;}
    const helped=g.firstStepsHelp?.includes(n);
    g.starterGuidePath=helped||n===0?[...g.puzzle.answers[n].path]:n===1?g.puzzle.answers[n].path.slice(0,2):[];
    const titles=['Najdi PES','Slova můžou zatáčet','Teď najdi ČAJ'];
    const copy=['Táhni z P přes E až na S. Můžeš i postupně klepat.','Najdi LES. Začni na L a zahni za roh.','Poslední tři písmena spoj sám. Zaplníš celou desku.'];
    renderStarterCoach(n+1,titles[n],helped?'Zkus zvýrazněnou cestu. Pomoc je v pořádku.':copy[n]);
    $('#starterCoachStep').textContent=`${n+1} / 3`;
    $('#screen-game').classList.add('first-steps-training');
    $('#gameDifficulty').textContent='Trénink 3×3';
    hideStarterHintNudge();renderGameBoard();renderGameHUD();updateGameFeel();return true;
  }
  function assist(g,force=false){
    if(!short(g)||g.finished||g.dragging||g.pausedAt!=null||document.hidden||openTransientModal())return false;
    const n=nextAnswer(g);if(n<0)return false;
    if(g.firstStepsHelp?.includes(n))return true;
    const wrong=g.wrongAttempts-(g.firstStepsWrongBaseline||0);
    if(!force&&wrong<2&&performance.now()-(g.lastProgressAt||g.start)<8000)return true;
    g.firstStepsHelp=[...(g.firstStepsHelp||[]),n];g.starterHintUsed=true;
    event('first_steps_v1_assisted');guidance(g);return true;
  }
  function firstPending(){const s=state();return enabled()&&s.enrolled&&!s.finished&&!profile()?.token}
  function cleanSummary(){
    $('#winModal').classList.add('first-steps-win');
    ['#levelLeaderboardBox','#winAccountBtn','#winFeedback','#newBadgeBox','#winDetails','#winShareBtn','#winReplayBtn','#winMenuBtn','#starterHardActions','#winPraise'].forEach(s=>$(s)?.classList.add('hidden'));
    $('#winTimingNotice').hidden=true;
  }
  async function startFirst(showGesture=false){
    if(firstLaunch)return;firstLaunch=true;
    const button=$('#winPrimaryBtn');button.disabled=true;button.textContent='Načítám první hru…';
    try{
      if(!state().entryAssignment&&global.PropletSharing?.resumeInvitation?.())return;
      ensureFlow();const assignment=await firstBoardAssignment();
      const boardId=assignment?.boardId||state().firstBoardId||'g4-e-001';
      if(state().entryAssignment&&boardId!==state().entryAssignment.boardId)throw Error('První hra neodpovídá přiřazení. Zkus to znovu.');
      const p=puzzleDB?.free?.easy?.find(p=>p.id===boardId);
      if(!p)throw Error('První hru se nepodařilo načíst. Zkus to znovu.');
      update({firstBoardId:p.id});
      if(assignment)once('first_board_experiment_assigned',experimentProperties(assignment));
      const started=await startGame(p,'free',null,{firstSteps:true,directEntryCoach:showGesture===true});
      if(started===false)throw Error('První hru se nepodařilo otevřít. Zkus to znovu.');
      if(game()?.mode==='free'&&game()?.puzzle.id===p.id)$('#winModal').classList.add('hidden');
    }catch(e){recordEntryLoadFailure();if(directEntryPending())showPuzzleBootError();else showToast(e.message)}finally{firstLaunch=false;button.disabled=false;button.textContent='Hrát dál';}
  }
  function trainingWin(g){
    if(!short(g))return;
    cleanSummary();$('#firstStepsAccount')?.classList.add('hidden');
    $('#winTitle').textContent='Trénink v kapse, odznak čeká!';$('#winBadge').textContent='✓';
    if(!$('#firstStepsTrainingReward')){
      const reward=document.createElement('figure');reward.id='firstStepsTrainingReward';
      reward.innerHTML='<img src="/rewards/printshop/prvni-proplet.svg?v=3" width="168" height="168" alt="" aria-hidden="true"><figcaption><strong>První Proplet</strong><p>Vyřeš první Proplet a odznak je tvůj.</p></figcaption>';
      $('#winTitle').insertAdjacentElement('afterend',reward);
    }
    $('#winText').textContent='';
    $('#winPrimaryBtn').classList.remove('hidden');$('#winPrimaryBtn').textContent='Hrát dál';
    $('#winPrimaryBtn').onclick=startFirst;
  }
  function ensureAccount(){
    if($('#firstStepsAccount'))return;
    const section=document.createElement('section');section.id='firstStepsAccount';section.className='first-steps-account hidden';
    section.innerHTML='<p id="firstStepsSaveCopy">Vytvoř si účet a pokračuj se svým postupem i na jiném zařízení.</p><button id="firstStepsGoogle" class="google-auth-btn first-steps-google" type="button"><img src="/google-g.svg" alt="" aria-hidden="true"><strong>Pokračovat přes Google</strong></button><button id="firstStepsManual" class="text-btn first-steps-manual" type="button">Jiný způsob vytvoření účtu</button><p id="firstStepsSyncStatus" class="first-steps-note" role="status" aria-live="polite"></p><button id="firstStepsRetry" type="button" class="secondary-btn hidden">Zkusit uložit znovu</button><button id="firstStepsContinue" class="text-btn first-steps-continue" type="button">Hrát dál bez účtu</button><small id="firstStepsLocalNote" class="first-steps-note">Zatím máš postup uložený na tomto zařízení.</small>';
    $('#winModal .win-summary').insertAdjacentElement('afterend',section);
    $('#firstStepsGoogle').onclick=()=>beginAuth('google');$('#firstStepsManual').onclick=()=>beginAuth('manual');
    $('#firstStepsContinue').onclick=continuePlaying;$('#firstStepsRetry').onclick=()=>resumeAfterAuth();
  }
  function accountWin(){
    ensureAccount();cleanSummary();$('#winModal').classList.remove('starter-win','hidden');$('#winPrimaryBtn').classList.add('hidden');
    $('#winBadge').textContent='✦';$('#winTitle').textContent='První výhra je tvoje.';$('#winClean').classList.add('hidden');
    const summary=state().summary;
    if(summary){$('#winText').textContent=`${summary.words} nalezených slov`;$('#winXp').textContent=`+${summary.xp} XP`;}
    $('#firstStepsAccount').classList.remove('hidden');
    const signed=!!profile()?.token;
    $('#firstStepsGoogle').classList.toggle('hidden',signed);$('#firstStepsManual').classList.toggle('hidden',signed);
    $('#firstStepsContinue').textContent=signed?'Hrát další Proplet':'Hrát dál bez účtu';
    $('#firstStepsContinue').classList.toggle('primary-btn',signed);
    $('#firstStepsContinue').classList.toggle('big',signed);
    global.PropletInAppBrowserHelp?.mount($('#firstStepsGoogle'),{id:'firstStepsBrowserNote',hidden:signed});
    $('#firstStepsLocalNote').classList.toggle('hidden',signed);
    $('#firstStepsRetry').classList.add('hidden');$('#firstStepsSyncStatus').textContent='';
    const invite=global.PropletReferrals;
    const invited=!signed&&invite?.model?.ready&&invite.model.incoming&&!invite.model.accepted
      &&invite.model.inviterCode===invite.pendingCode?.();
    $('#firstStepsSaveCopy').textContent=signed?'Účet je připravený. Kontroluji uložení výsledku…':
      invited?`${invite.model.inviterName} tě zve. Založením účtu přijmeš pozvánku. Po 5 různých deskách získáte oba 1\u00a0000\u00a0XP.`:
      'Vytvoř si účet a pokračuj se svým postupem i na jiném zařízení.';
  }
  function returnIntent(){const r=intent();return r?.boardId===r?.flow?.firstBoardId?r:null}
  async function beginAuth(method){
    if(authBusy)return;
    restoreGameFlow(game());
    ensureFlow();const intent={at:Date.now(),boardId:state().firstBoardId,method,flow:state()};
    if(!write(sessionStorage,RETURN,intent)){showToast('Pro návrat k výsledku potřebujeme úložiště prohlížeče. Zkus jiný způsob přihlášení.');return;}
    once(method==='google'?'first_steps_v1_google':'first_steps_v1_manual');
    if(method==='google'){
      authBusy=true;$('#firstStepsGoogle').disabled=true;
      // Use the existing same-origin OAuth route. Never transfer tokens or progress through the URL.
      if(typeof productAnalytics==='function')await productAnalytics()?.flush();
      location.assign('/api/auth/google/start');return;
    }
    $('#winModal').classList.add('hidden');openProfileModal('create');
    $('#profileModal').classList.add('first-steps-auth');
  }
  function dismissAuth(){
    if(!enabled()||returnIntent()?.method!=='manual'||profile()?.token)return;
    authOutcome('cancelled','dismissed');$('#profileModal').classList.remove('first-steps-auth');sessionStorage.removeItem(RETURN);authBusy=false;accountWin();
  }
  function resumeAfterAuth(){
    if(!enabled()||!returnIntent()||!profile()?.token)return false;
    if(authBusy)return true;
    write(sessionStorage,RETURN,{...returnIntent(),owner:profile().id});
    authBusy=true;
    (async()=>{
      if(!appReady)await ready;
      accountWin();$('#profileModal').classList.add('hidden');$('#profileModal').classList.remove('first-steps-auth');
      const owner=profile()?.id;let result;
      try{result=await syncQueue({announce:false})}catch(e){result={ok:false,error:e.message}}
      if(profile()?.id!==owner)return;
      update({owner});
      const preview=!!result?.preview;
      let confirmed=false;
      if(result?.ok&&!preview){try{const remote=await api('/api/progress');const keys=new Set((remote.completed||[]).map(r=>r.challengeKey));confirmed=(state().entryAssignment?.variant==='B'||keys.has('starter:starter-v1'))&&keys.has(`free:${state().firstBoardId}`)}catch{}}
      if(profile()?.id!==owner)return;
      const saved=confirmed&&!!result?.ok&&!preview&&!result?.left&&!result?.quarantined&&!getQueue().length;
      if(!saved&&!preview)once('first_steps_v1_save_failed',{outcome:'failed',reason:!navigator.onLine?'offline':result?.quarantined?'quarantined':'sync'});
      $('#firstStepsSaveCopy').textContent=preview?'Přihlášeno. V náhledu zůstává hraní na tomto zařízení.':saved?'Postup je uložený v účtu. Můžeš hrát dál.':'Účet je připravený. Výsledek ještě čeká na uložení.';
      $('#firstStepsSyncStatus').textContent=preview?'Výsledky z preview se do ostré hry neposílají.':saved?'✓ Uloženo':result?.deferred?'Další pokus bude možný za chvíli. Místní výsledek zůstává zachovaný.':navigator.onLine?'Zkus to znovu. Místní výsledek zůstává zachovaný.':'Jsi offline. Místní výsledek zůstává zachovaný.';
      $('#firstStepsRetry').classList.toggle('hidden',preview||saved);
      if(saved&&!state().savedRecorded){update({savedRecorded:true});once('first_steps_v1_saved');}
      if(saved||preview){const flow=state();write(localStorage,stateKey(),flow);sessionStorage.removeItem(RETURN);}
    })().finally(()=>{authBusy=false});
    return true;
  }
  function continuePlaying(){
    if(game()?.firstStepsTelemetry)gameEvent(game(),'first_steps_v1_continue');else once('first_steps_v1_continue');
    update({finished:true});sessionStorage.removeItem(RETURN);$('#winModal').classList.add('hidden');
    $('#winModal').classList.remove('first-steps-win');$('#firstStepsAccount')?.classList.add('hidden');
    startFree('easy');
  }
  function isFirstGame(g){
    if(!enabled()||g?.mode!=='free'||g.isReplay)return false;
    const trace=g.firstStepsTelemetry;
    if(trace)return validAssignment(trace.provenance.assignment)&&g.puzzle?.id===trace.provenance.assignment.boardId;
    return state().enrolled&&!state().finished&&g.puzzle?.id===state().firstBoardId;
  }
  function hideGesture(g){
    g.directEntryCoach=false;
    $('#directEntryCoach')?.remove();
    g.firstStepsTelemetry?.demo?.stop();
  }
  function syncGesture(){
    const g=game();
    const trace=g?.firstStepsTelemetry,flow=state();
    if(trace&&flow.firstStepsRunId===trace.provenance.firstStepsRunId){
      trace.events=[...new Set([...trace.events,...(flow.events||[])])];
      if(trace.events.includes(DIRECT+'touch')){clearTimeout(trace.checkTimer);trace.demo?.stop()}
    }
    if(g?.directEntryCoach&&!gesturePending(flow))hideGesture(g);
  }
  function completeGesture(g){
    if(!g.directEntryCoach){
      if(directGame(g)&&!g.firstStepsTelemetry.events.includes(DIRECT+'drag')&&!state().events?.includes(DIRECT+'drag'))milestone(g,'link');
      return;
    }
    hideGesture(g);
    if(!gesturePending()||state().firstStepsRunId!==g.firstStepsTelemetry?.provenance.firstStepsRunId){
      if(!state().events?.includes(DIRECT+'drag'))milestone(g,'link');return;
    }
    update({gesturePending:false});
    try{localStorage.setItem(HELPER_ONBOARD_KEY,'done')}catch{}
    gameEvent(g,'first_steps_v1_direct_drag');
    if(typeof productAnalytics==='function')productAnalytics()?.flush();
  }
  // A short, straight prefix leaves at least the last letter to the player.
  // Prefer a familiar word when present, never a fixed position in the grid.
  function demoPath(puzzle){
    const choices=[];
    for(const {word,path} of puzzle.answers){
      if(path.length<3||path.map(i=>puzzle.letters[i]).join('')!==word)continue;
      const step=path[1]-path[0];
      if(![1,-1,puzzle.cols,-puzzle.cols].includes(step))continue;
      if(Math.abs(step)===1&&Math.floor(path[0]/puzzle.cols)!==Math.floor(path[1]/puzzle.cols))continue;
      const count=path.length>3&&path[2]-path[1]===step?3:2;
      const score=(count===3?8:0)+(step===1?4:step===puzzle.cols?2:0)+(word==='BOBR'?1:0);
      choices.push({score,path:path.slice(0,count)});
    }
    return choices.sort((a,b)=>b.score-a.score)[0]?.path;
  }
  function drawDemo(cells){
    const wrap=$('#boardWrap'),box=wrap.getBoundingClientRect();
    const rects=cells.map(cell=>cell.getBoundingClientRect());
    const size=rects[0].width,vertical=Math.abs(rects[0].top-rects[1].top)>size/2;
    const point=r=>[r.left-box.left+r.width*(vertical ? .20:.50),r.top-box.top+r.height*(vertical ? .50:.80)];
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const attr=(node,values)=>{for(const [key,value] of Object.entries(values))node.setAttribute(key,value)};
    attr(svg,{id:'directTrace','aria-hidden':'true',focusable:'false',viewBox:`0 0 ${box.width} ${box.height}`});
    function shape(tag,attributes){
      const el=document.createElementNS(svg.namespaceURI,tag);
      attr(el,attributes);svg.append(el);return el;
    }
    const marks=rects.map(r=>shape('rect',{x:r.left-box.left+2,y:r.top-box.top+2,
      width:r.width-4,height:r.height-4,rx:size*.09,'stroke-width':Math.max(1.6,size*.04)}));
    const [x,y]=point(rects[0]),[endX,endY]=point(rects.at(-1));
    const line=shape('line',{x1:x,y1:y,x2:endX,y2:endY,'stroke-linecap':'round','stroke-width':size*.072});
    const dot=shape('circle',{cx:x,cy:y,r:size*.082});
    // One non-interactive layer, independent from #pathLayer and game.path.
    function frame(ms){
      const t=Math.max(0,Math.min(1,(ms-290)/990)),u=t*t*(3-2*t);
      svg.style.opacity=String(Math.min(1,.2+ms/230,Math.max(0,(2050-ms)/460)));
      marks.forEach((mark,i)=>mark.style.opacity=String(i?Math.min(1,Math.max(0,(u*(marks.length-1)-i+.36)/.36)):1));
      const px=x+(endX-x)*u,py=y+(endY-y)*u;
      attr(line,{x2:px,y2:py});attr(dot,{cx:px,cy:py});
    }
    frame(0);wrap.append(svg);
    return {svg,frame};
  }
  function prepareDemo(g,options){
    const trace=g.firstStepsTelemetry,flow=state(),motion=global.matchMedia?.('(prefers-reduced-motion: reduce)');
    if(!g.directEntryCoach||!options.directEntryCoach||!directGame(g)||motion?.matches||g.calmMode||
       g.hints||g.moves||g.found.length||profile()?.token||flow.entryAssignment?.allocationPolicy!=='direct_entry_v1'||
       flow.firstStepsRunId!==newDirectFlow||trace.events.includes(DIRECT+'touch')||trace.events.includes('first_steps_v1_demo_eligible'))return;
    newDirectFlow=null;
    const path=demoPath(g.puzzle);
    if(!path)return;
    const board=$('#board'),cells=path.map(i=>board.querySelector('.cell[data-index="'+i+'"]'));
    if(!cells.every(Boolean))return;
    let timer,raf,drawing,observer,layout,shown=false,stopped=false,armed=false;
    const report=phase=>gameEvent(g,'first_steps_v1_demo_'+phase);
    function stop(interaction=false){
      if(stopped)return;
      stopped=true;clearTimeout(timer);global.cancelAnimationFrame(raf);
      observer?.disconnect();layout?.disconnect();
      motion?.removeEventListener?.('change',cancel);
      global.removeEventListener('resize',cancel);
      document.removeEventListener('proplet:account-changed',cancel);
      document.removeEventListener('pointerdown',outside,true);
      drawing?.svg.remove();
      trace.demo=null;
      if(interaction&&shown)report('interrupted');
    }
    const cancel=()=>stop();
    const outside=e=>{
      if(e.isTrusted&&!board.contains(e.target)&&!e.target.closest?.('.marketing-consent'))stop();
    };
    function play(repeat=false){
      if(stopped||game()!==g||g.finished||g.hints||g.calmMode||g.dragging||g.pausedAt!=null||
         !g.directEntryCoach||profile()?.token||motion?.matches||boardState(g)!=='available'||
         !cells.every(cell=>board.contains(cell)))return stop();
      drawing=drawDemo(cells);
      // A stale or missing stylesheet must not place the drawing in layout.
      const style=getComputedStyle(drawing.svg);
      if(style.position!=='absolute'||style.pointerEvents!=='none'||style.display==='none')return stop();
      if(global.ResizeObserver){
        const {width,height}=board.getBoundingClientRect();
        layout=new global.ResizeObserver(()=>{
          const rect=board.getBoundingClientRect();
          if(Math.abs(rect.width-width)>1||Math.abs(rect.height-height)>1)stop();
        });
        layout.observe(board);
      }
      const start=performance.now();
      shown=false;
      function frame(now){
        if(stopped||g!==game()||g.finished||g.pausedAt!=null||document.hidden||!drawing.svg.isConnected)return stop();
        const ms=now-start;
        if(!shown&&ms>0){
          if(boardState(g)!=='available'||!drawing.svg.getBoundingClientRect().width)return stop();
          shown=true;report(repeat?'repeated':'shown');
        }
        if(ms<2050){drawing.frame(Math.max(0,ms));raf=global.requestAnimationFrame(frame);return}
        layout?.disconnect();drawing.svg.remove();drawing=null;shown=false;
        report('ended');
        if(repeat)stop();else timer=global.setTimeout(()=>play(true),3300);
      }
      raf=global.requestAnimationFrame(frame);
    }
    trace.demo={stop,arm(){
      if(armed||stopped)return;
      armed=true;
      timer=global.setTimeout(()=>play(),1750);
    }};
    observer=new MutationObserver(()=>{if(!cells.every(cell=>board.contains(cell)))stop()});
    observer.observe(board,{childList:true});
    motion?.addEventListener?.('change',cancel);
    global.addEventListener('resize',cancel);
    document.addEventListener('proplet:account-changed',cancel);
    document.addEventListener('pointerdown',outside,true);
    report('eligible');
  }
  function showGesture(g,options){
    if(g.firstStepsTelemetry?.provenance.entryAssignment?.variant!=='B'||g.found.length||g.isReplay||options.sharedChallenge||g.puzzle.meta?.archiveExperience||!ordinaryEntry())return;
    const flow=state();
    if(!gesturePending(flow))return;
    if(flow.gestureAttemptId!==g.attemptId){
      if(flow.gestureAttemptId||!options.directEntryCoach)return;
      update({gestureAttemptId:g.attemptId});
    }
    g.directEntryCoach=true;
    message('');
    try{prepareDemo(g,options)}catch{g.firstStepsTelemetry?.demo?.stop()}
    // Count the text separately, only when reachable.
    global.__PROPLET_REVEAL_CURRENT_UI?.();
    let remaining=80;
    const present=()=>{
      if(g!==game()||!g.directEntryCoach||!$('#screen-game.active'))return;
      const coach=$('#directEntryCoach'),cell=$('#board .cell[data-index]');
      function visible(el){
        if(!el)return false;
        const r=el.getBoundingClientRect();
        return r.width>0&&r.height>0&&el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      }
      if(document.visibilityState==='hidden'||$('#propletBootScreen')||!visible(coach)||!visible(cell)){
        if(--remaining>0)global.setTimeout(present,125);
        return;
      }
      gameEvent(g,'first_steps_v1_direct_coach');
      if(typeof productAnalytics==='function')productAnalytics()?.flush();
    };
    global.requestAnimationFrame(present);
  }
  function afterStart(g,options={}){
    // Legacy presentation wrappers may not return startGame's promise. Close
    // the training result only when the requested board actually starts.
    if(isFirstGame(g)){$('#winModal').classList.add('hidden');if(g.firstStepsTelemetry)recordStarted(g);else once('first_board_experiment_started',experimentProperties());showGesture(g,options);observeBoard(g)}
    $('#screen-game').classList.toggle('first-steps-training',short(g));
    $('#winModal').classList.remove('first-steps-win');$('#firstStepsAccount')?.classList.add('hidden');
    $('#winPrimaryBtn').onclick=closeWinAndContinue;
    if(short(g))guidance(g);
  }
  function finish(g){
    if(short(g)){trainingWin(g);return;}
    if(!isFirstGame(g))return;
    if(g.firstStepsTelemetry){recordCompleted(g);if(g!==game())return;restoreGameFlow(g);}
    ensureFlow();update({summary:{words:Array.isArray(g.found)?g.found.length:0,xp:g.winBaseXpAwarded||0}});
    if(g.firstStepsTelemetry)recordCompleted(g);else once('first_board_experiment_completed',experimentProperties());
    accountWin();if(g.firstStepsTelemetry)gameEvent(g,'first_steps_v1_offer');else once('first_steps_v1_offer');
  }
  function cancelledAuthReturn(outcome='cancelled'){
    if(!enabled()||!returnIntent()||profile()?.token)return false;
    authOutcome(outcome,outcome==='cancelled'?'provider_cancel':'request');const flow=state();write(localStorage,stateKey(),flow);sessionStorage.removeItem(RETURN);authBusy=false;
    (async()=>{if(!appReady)await ready;accountWin();$('#firstStepsSyncStatus').textContent='Přihlášení se nedokončilo. Zkus to znovu nebo hraj dál.';})();
    return true;
  }
  function install(){
    if(!enabled())return;
    registerGameCompletionHook({id:'first-steps-v1',replace:true,priority:1000,after:({game:g})=>finish(g)});
    ['#closeProfileModal','#skipProfileBtn'].forEach(s=>$(s)?.addEventListener('click',()=>queueMicrotask(dismissAuth)));
    $('#profileModal')?.addEventListener('click',e=>{if(e.target===$('#profileModal'))queueMicrotask(dismissAuth)});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')queueMicrotask(dismissAuth)});
    document.addEventListener('proplet:ready',()=>{
      appReady=true;resolveReady();
      if(returnIntent()&&!new URLSearchParams(location.search).has('auth')){
        if(profile()?.token)resumeAfterAuth();else{authBusy=false;accountWin();}
      }
    },{once:true});
    const recheck=()=>{
      const trace=game()?.firstStepsTelemetry;
      if(document.hidden||!trace?.checkBoard||trace.events.includes(DIRECT+'touch'))return;
      trace.blockedAt=null;
      global.requestAnimationFrame(trace.checkBoard);
    };
    document.addEventListener('visibilitychange',recheck);
    global.addEventListener('focus',recheck);
    global.addEventListener('resize',recheck);
    global.addEventListener('storage',e=>{if(e.key===HELPER_ONBOARD_KEY||e.key?.startsWith(KEY+':'))syncGesture()});
    global.addEventListener('pageshow',e=>{if(!e.persisted)return;syncGesture();authBusy=false;const button=$('#firstStepsGoogle');if(button)button.disabled=false;if(returnIntent()?.method==='google'&&!profile()?.token)cancelledAuthReturn();});
  }
  const facade={contractVersion:3,prepareEntry,directEntryPending,openDirectEntry,entryHeaders,recordEntryLoadFailure,eventHeaders,authHeaders,captureAccount,authOutcome,enabled,trainingPuzzle,guidance,assist,afterStart,completeGesture,resumeAfterAuth,cancelledAuthReturn,firstPending,isFirstGame,captureFirstGame,recordStarted,recordCompleted,
    gameProperties,touch,submitted,interrupt,
    dataReady:puzzle=>beforeAttempt('data_ready',puzzle.id),
    correct:g=>milestone(g,'correct',sinceAvailable(g)),
    invalid:g=>milestone(g,'invalid'),
    firstBoardExperiment:()=>state().firstBoardExperiment||null,
    quiet:()=>enabled()&&read(sessionStorage,QUIET)===true,
    analyticsVersion:()=>enabled()&&(state().enrolled||(typeof freshStarterVisit==='function'&&freshStarterVisit()))?VERSION:null,
    };
  global.PropletFirstSteps=facade;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})(window);
