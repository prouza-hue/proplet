(()=>{
  'use strict';
  if(window.__PROPLET_COMPETITIVE_SHARING_V3331__)return;

  const SESSION_KEY='proplet-v3-33-1-shared-challenge';
  const DAILY_SESSION_KEY='proplet-v4-01-14-shared-daily';
  const PARAMS=['play','t','h','m','kind','date','open','via'];
  let installed=false;
  let activeChallenge=null;
  let incomingRaw=null;
  let pendingResolved=null;
  let pendingResolvePromise=null;
  let baseStartGame=null;
  let baseFinishGame=null;
  let basePerformPostWinAction=null;
  let baseStartStarter=null;
  let baseStartDaily=null;
  let baseShareDaily=null;

  const intParam=(value,min,max)=>{
    if(value===null||value===undefined||!/^\d+$/.test(String(value)))return null;
    const n=Number(value);
    return Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;
  };

  const parseIncoming=()=>{
    try{
      const q=new URLSearchParams(location.search),puzzleId=String(q.get('play')||'').trim();
      if(!puzzleId)return null;
      if(q.has('kind')&&!['daily','tajenka','free'].includes(q.get('kind')))return null;
      return {
        puzzleId:puzzleId.slice(0,100),
        kind:['daily','tajenka'].includes(q.get('kind'))?q.get('kind'):'free',
        dailyDate:q.get('date')||null,
        elapsedMs:intParam(q.get('t'),1000,24*60*60*1000),
        hintsUsed:intParam(q.get('h'),0,99),
        moves:intParam(q.get('m'),1,9999),
        openedAt:new Date().toISOString(),
        envelope:['friend-word','friend-reply'].includes(q.get('via'))&&/^#spolu=[A-Za-z0-9_-]{48,300}$/.test(location.hash)?location.hash.slice(7):null,
        friendLink:['friend-word','friend-reply'].includes(q.get('via')),
        reply:q.get('via')==='friend-reply',
        source:'share'
      };
    }catch{return null}
  };

  const loadDailySession=()=>{
    try{
      const value=JSON.parse(sessionStorage.getItem(DAILY_SESSION_KEY)||'null');
      return value?.completedTracked?null:value;
    }catch{return null}
  };
  const saveDailySession=value=>{
    try{if(value)sessionStorage.setItem(DAILY_SESSION_KEY,JSON.stringify(value));else sessionStorage.removeItem(DAILY_SESSION_KEY)}catch{}
  };
  const parseIncomingDaily=()=>{
    try{
      const q=new URLSearchParams(location.search);
      if(q.has('play'))return null;
      if(q.get('via')!=='share-daily')return loadDailySession();
      const value={openedTracked:true,startedTracked:false,completedTracked:false,openedAt:new Date().toISOString()};
      saveDailySession(value);
      track('shared_daily_opened');
      const u=new URL(location.href);u.searchParams.delete('via');history.replaceState(history.state,'',`${u.pathname}${u.search}${u.hash}`);
      return value;
    }catch{return loadDailySession()}
  };

  const saveSession=ctx=>{
    try{sessionStorage.setItem(SESSION_KEY,JSON.stringify(ctx||null))}catch{}
  };
  const loadSession=()=>{
    try{
      const v=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');
      if(v?.completedTracked){sessionStorage.removeItem(SESSION_KEY);return null}
      return v?.puzzleId?v:null;
    }catch{return null}
  };
  const clearSession=()=>{
    activeChallenge=null;
    pendingResolved=null;
    try{sessionStorage.removeItem(SESSION_KEY)}catch{}
    document.body.classList.remove('game-shared-challenge');
    document.querySelector('#sharedChallengeTarget')?.remove();
  };

  const stripChallengeQuery=()=>{
    try{
      const u=new URL(location.href);
      PARAMS.forEach(k=>u.searchParams.delete(k));
      if(u.hash.startsWith('#spolu='))u.hash='';
      const qs=u.searchParams.toString();
      const clean=`${u.pathname}${qs?`?${qs}`:''}${u.hash||''}`;
      history.replaceState(history.state,'',clean||'/');
    }catch{}
  };

  const track=(event,growth)=>{
    if(typeof productAnalytics==='function'&&productAnalytics()?.trackChallenge){productAnalytics().trackChallenge(event,{growth,puzzleId:activeChallenge?.puzzleId||incomingRaw?.puzzleId});return;}
    try{api('/api/challenge-event',{method:'POST',headers:{'X-Proplet-Puzzle':activeChallenge?.puzzleId||incomingRaw?.puzzleId||''},body:JSON.stringify({event_type:event})}).catch(()=>{})}catch{}
  };
  const challengeEvents={
    daily:{opened:'shared_daily_opened',started:'shared_daily_started',completed:'shared_daily_completed',beaten:'shared_daily_beaten'},
    tajenka:{opened:'shared_tajenka_opened',started:'shared_tajenka_started',completed:'shared_tajenka_completed'},
    free:{opened:'shared_level_opened',started:'shared_level_started',completed:'shared_level_completed',beaten:'shared_level_beaten'},
  };
  const challengeEvent=(ctx,suffix)=>challengeEvents[ctx?.kind||'free'][suffix];
  const diffLabel=diff=>DIFF?.[diff]?.label||diff||'Proplet';
  const cleanLabel=hints=>{
    const n=Number(hints||0);
    return n===0?'bez nápovědy':countCz(n,'nápověda','nápovědy','nápověd');
  };
  const formatDelta=ms=>{
    const total=Math.max(1,Math.round(Number(ms||0)/1000));
    if(total<60)return `${total} s`;
    const min=Math.floor(total/60),sec=total%60;
    return sec?`${min} min ${sec} s`:`${min} min`;
  };

  const activePuzzleById=id=>{
    try{
      for(const diff of Object.keys(DIFF||{})){
        const puzzle=sortedFreeBank(diff).find(p=>p.id===id);
        if(puzzle)return puzzle;
      }
    }catch{}
    return null;
  };

  const resolvePuzzle=async (id,ctx={})=>{
    if(ctx.kind==='daily'||ctx.kind==='tajenka'){
      try{
        const q=new URLSearchParams({kind:ctx.kind,puzzle_id:id});
        if(ctx.dailyDate)q.set('daily_date',ctx.dailyDate);
        const result=await api('/api/shared-puzzle?'+q);
        return result?.puzzle?.id===id?result.puzzle:null;
      }catch{return null}
    }
    try{if(window.__PROPLET_ENSURE_FULL_PUZZLE_DB)await window.__PROPLET_ENSURE_FULL_PUZZLE_DB()}catch{return null}
    const active=activePuzzleById(id);
    if(active)return active;
    try{
      const archived=await archivedFreePuzzle(id);
      if(archived?.id===id&&archived?.difficulty&&DIFF?.[archived.difficulty])return archived;
    }catch{}
    return null;
  };

  const hasBenchmark=ctx=>Number.isFinite(ctx?.elapsedMs)&&Number.isFinite(ctx?.hintsUsed)&&Number.isFinite(ctx?.moves);
  const benchmarkShort=ctx=>{
    if(!hasBenchmark(ctx)||currentGame?.calmMode||currentGame?.isReplay)return 'Sdílená výzva';
    return `Kamarád ${fmtTime(ctx.elapsedMs)} ${Number(ctx.hintsUsed||0)===0?'bez nápovědy':countCz(ctx.hintsUsed,'nápověda','nápovědy','nápověd')}`;
  };

  const attachGameChallengeUi=ctx=>{
    if(!ctx||!['free','daily','tajenka'].includes(currentGame?.mode))return;
    document.body.classList.add('game-shared-challenge');
    currentGame.sharedChallenge=ctx;
    const label=document.querySelector('#gameModeLabel');
    if(label){label.textContent=ctx.kind==='daily'?`Výzva od kamaráda na ${formatDateCZ(ctx.dailyDate)}`:ctx.kind==='tajenka'?'Tajenka od kamaráda':'Výzva od kamaráda';label.classList.remove('hidden')}
    const title=document.querySelector('.game-title');
    if(title){
      let target=document.querySelector('#sharedChallengeTarget');
      if(!target){target=document.createElement('span');target.id='sharedChallengeTarget';target.className='shared-challenge-target';title.appendChild(target)}
      target.textContent=ctx.envelope?'Které slovo najdeš jako první?':ctx.kind==='tajenka'?'Odhalíš ji taky?':benchmarkShort(ctx);
    }
    if(!ctx.startedTracked){ctx.startedTracked=true;saveSession(ctx);track(challengeEvent(ctx,'started'))}
  };

  const contextForPuzzle=id=>{
    if(!id)return null;
    if(activeChallenge&&activeChallenge.puzzleId===id&&!activeChallenge.completedTracked)return activeChallenge;
    const saved=loadSession();
    if(saved?.puzzleId===id){activeChallenge=saved;return saved}
    return null;
  };

  const startSharedChallenge=async(puzzle,ctx)=>{
    if(!puzzle||!ctx)return;
    activeChallenge={...ctx,kind:ctx.kind||'free',puzzleId:puzzle.id,difficulty:puzzle.difficulty,level:Number(puzzle.meta?.level)||null};
    saveSession(activeChallenge);
    stripChallengeQuery();
    const request=activeChallenge;
    const launch=baseStartGame(puzzle,request.kind,ctx.dailyDate||null,{sharedChallenge:true});
    const ok=launch?.then?await launch:launch;
    if(activeChallenge!==request)return;
    if(ok===false||currentGame?.puzzle?.id!==puzzle.id||currentGame.mode!==request.kind){clearSession();return}
    // Normally the session hook already attached the benchmark. A cached
    // facade can still need this fallback, after the correct game exists.
    if(!request.startedTracked)attachGameChallengeUi(request);
  };

  const challengeResult=(attempt,bench)=>{
    if(!hasBenchmark(bench))return {outcome:'complete',title:'Výzva dokončena',copy:'Teď můžeš poslat svůj výsledek dál.'};
    const aHints=Number(attempt.hintsUsed||0),bHints=Number(bench.hintsUsed||0),aClean=aHints===0,bClean=bHints===0;
    if(aClean!==bClean)return aClean
      ?{outcome:'win',title:'Výzva překonána!',copy:'Máš hotovo bez nápovědy.'}
      :{outcome:'loss',title:'Máte hotovo oba!',copy:'Kamarád má hotovo bez nápovědy.'};
    if(aHints!==bHints)return aHints<bHints
      ?{outcome:'win',title:'Výzva překonána!',copy:`Máš o ${countCz(bHints-aHints,'nápovědu','nápovědy','nápověd')} méně.`}
      :{outcome:'loss',title:'Máte hotovo oba!',copy:`Soupeř použil o ${countCz(aHints-bHints,'nápovědu','nápovědy','nápověd')} méně.`};
    // Compare the whole seconds shown to both players; invisible milliseconds
    // must not decide a result that looks like a tie.
    const dt=(Math.floor(Number(attempt.elapsedMs||0)/1000)-Math.floor(Number(bench.elapsedMs||0)/1000))*1000;
    if(dt!==0){
      const delta=Math.abs(dt);
      return dt<0
        ?{outcome:'win',title:'Výzva překonána!',copy:`Máš náskok ${formatDelta(delta)}.`}
        :{outcome:'loss',title:'Máte hotovo oba!',copy:`Chybělo ${formatDelta(delta)}.`};
    }
    const dm=Number(attempt.moves||0)-Number(bench.moves||0);
    if(dm!==0)return dm<0
      ?{outcome:'win',title:'Výzva překonána!',copy:`Stejný čas, ale o ${countCz(Math.abs(dm),'tah','tahy','tahů')} méně.`}
      :{outcome:'loss',title:'Máte hotovo oba!',copy:`Stejný čas, soupeř měl o ${countCz(Math.abs(dm),'tah','tahy','tahů')} méně.`};
    return {outcome:'tie',title:'Plichta.',copy:'Stejný výkon. Tohle si říká o odvetu.'};
  };

  const ensureResultCard=()=>{
    let card=document.querySelector('#sharedChallengeResult');
    if(card)return card;
    const leaderboard=document.querySelector('#levelLeaderboardBox');
    if(!leaderboard?.parentNode)return null;
    card=document.createElement('div');
    card.id='sharedChallengeResult';
    card.className='shared-challenge-result hidden';
    leaderboard.parentNode.insertBefore(card,leaderboard);
    return card;
  };

  const renderChallengeResult=ctx=>{
    const g=currentGame;if(!ctx||!g?.finished||!['free','daily'].includes(g.mode))return;
    const attempt={elapsedMs:Math.max(1000,Math.round(g.elapsedMs||0)),hintsUsed:Number(g.hints||0),moves:Number(g.moves||0)};
    const practice=g.calmMode||g.isReplay;
    const verdict=practice?{outcome:'complete',title:'Máte hotovo oba!',copy:g.isReplay?'Opakování se do porovnání nepočítá.':'V klidném režimu hrajete bez porovnání času.'}:challengeResult(attempt,ctx),card=ensureResultCard();
    if(card){
      const benchmark=!practice&&hasBenchmark(ctx)?`Kamarád ${fmtTime(ctx.elapsedMs)}, ${countCz(ctx.moves,'tah','tahy','tahů')}, ${cleanLabel(ctx.hintsUsed)}`:'';
      const actions=document.querySelector('#winResultActions');
      if(actions)actions.before(card);
      card.className=`shared-challenge-result ${verdict.outcome}`;
      card.innerHTML=`<div class="shared-challenge-result-icon">${verdict.outcome==='win'?'🏆':verdict.outcome==='tie'?'🤝':'🎯'}</div><div><strong>${verdict.title}</strong><p>${verdict.copy}</p>${benchmark?'<small>'+benchmark+'</small>':''}</div>`;
    }
    if(g.mode==='free'){$('#winPrimaryBtn').textContent='Pokračovat v mém postupu';$('#winMenuBtn').textContent='← Volná hra'}
    if(!ctx.completedTracked){ctx.completedTracked=true;saveSession(ctx);track(challengeEvent(ctx,'completed'));if(verdict.outcome==='win')track(challengeEvent(ctx,'beaten'))}
  };

  const buildChallengeUrl=(puzzle,rec)=>{
    const u=new URL(SHARE_URL||`${location.origin}/`);
    u.searchParams.set('play',puzzle.id);
    if(rec.calmMode||rec.isReplay)return u.href;
    u.searchParams.set('t',String(Math.max(1000,Math.round(Number(rec.elapsedMs)||1000))));
    u.searchParams.set('h',String(Math.max(0,Math.round(Number(rec.hintsUsed)||0))));
    u.searchParams.set('m',String(Math.max(1,Math.round(Number(rec.moves)||1))));
    return u.href;
  };

  const buildDailyUrl=(puzzle,rec,date)=>{
    const u=new URL(buildChallengeUrl(puzzle,rec));
    u.searchParams.set('kind','daily');u.searchParams.set('date',date);
    u.searchParams.set('open','daily');u.searchParams.set('via','share-daily');
    return u.href;
  };
  const performanceLine=rec=>`⏱ ${fmtTime(rec.elapsedMs)} - ${cleanLabel(rec.hintsUsed??rec.hints)}`;
  const shareEvents={
    daily:['daily_share_clicked','daily_share_native_completed','daily_share_clipboard_completed','daily_share_created','daily_share_cancelled','daily_share_failed'],
    level:['level_share_clicked','level_share_native_completed','level_share_clipboard_completed','level_share_created','level_share_cancelled','level_share_failed'],
    tajenka:['tajenka_share_clicked','tajenka_share_native_completed','tajenka_share_clipboard_completed','tajenka_share_created','tajenka_share_cancelled','tajenka_share_failed'],
  };
  const sendShare=async(title,text,url,event)=>{
    const [clicked,native,clipboard,created,cancelled,failed]=shareEvents[event];
    const growth=window.PropletGrowth?.boardContext(event==='level'?'free':event);
    const owner=typeof getProfile==='function'?getProfile()?.id:null;
    const record=name=>{if(typeof getProfile!=='function'||getProfile()?.id===owner)track(name,growth)};
    record(clicked);
    try{
      window.PropletGrowth?.emit(navigator.share?'growth_native_requested':'growth_copy_requested',growth);
      if(navigator.share){await navigator.share({title,text,url});record(native)}
      else{await navigator.clipboard.writeText(text+'\n'+url);record(clipboard);showToast('Výzva i odkaz jsou ve schránce ✓')}
      record(created);
    }catch(e){if(e?.name==='AbortError')record(cancelled);else{record(failed);showToast('Sdílení se nepovedlo. Zkus to znovu.')}}
  };
  const shareDailyChallenge=async(fromResult=false)=>{
    const g=fromResult&&currentGame?.mode==='daily'?currentGame:null;
    const date=g?.dailyDate||pragueDateISO();
    let daily=null;try{daily=dailyResultState(date)}catch{}
    const puzzle=g?.puzzle||daily?.puzzle,stored=daily?.active||null;
    const rec=g?.finished?{elapsedMs:g.elapsedMs,moves:g.moves,hintsUsed:g.hints??stored?.hintsUsed??0}:stored;
    if(!puzzle||!rec){showToast('Nejdřív dokonči Denní výzvu.');return}
    const title='Proplet - Denní výzva';
    const plain=g?.calmMode||g?.isReplay||rec.calmMode;
    const text=plain?'Moje deska z Propletu. Zkusíš ji taky?':`☀️ Proplet - ${formatDateCZ(date)}\n${performanceLine(rec)}\nPřekonáš mě?`;
    await sendShare(title,text,buildDailyUrl(puzzle,plain?{calmMode:true}:rec,date),'daily');
  };
  const shareCompetitive=async(puzzle,rec)=>{
    if(!puzzle||!rec)return;
    const title=`Proplet: ${diffLabel(puzzle.difficulty)} - úroveň ${Number(puzzle.meta?.level)||'?'}`;
    const text=rec.calmMode||rec.isReplay?'Zkusíš si stejnou desku v Propletu?':`🧩 ${title}\n${performanceLine(rec)}\nPřekonáš mě?`;
    await sendShare(title,text,buildChallengeUrl(puzzle,rec),'level');
  };
  const shareTajenka=async(puzzle,rec)=>{
    if(!puzzle||!rec)return;
    const u=new URL(SHARE_URL);u.searchParams.set('play',puzzle.id);u.searchParams.set('kind','tajenka');u.searchParams.set('open','tajenka');
    await sendShare('Proplet - Tajenka',`✦ Proplet: Tajenku mám odhalenou!\n${performanceLine(rec)}\nOdhalíš ji taky?`,u.href,'tajenka');
  };
  function resumeInvitation(){
    if(pendingResolved){const {puzzle,ctx}=pendingResolved;pendingResolved=null;startSharedChallenge(puzzle,ctx);return true}
    if(pendingResolvePromise){pendingResolvePromise.then(()=>resumeInvitation());return true}
    return false;
  }
  // Only public puzzle coordinates and score are sent. The answer remains
  // on the player's device. Sharing a result alone never includes a URL.
  function friendMessage(g){
    if(!g?.finished||g.isReplay||!g.puzzle?.id||!['daily','free'].includes(g.mode))return null;
    const daily=g.mode==='daily',today=daily&&g.dailyDate===pragueDateISO();
    if(daily&&!g.dailyDate)return null;
    const record={elapsedMs:g.elapsedMs,moves:g.moves,hintsUsed:g.hints||0,calmMode:!!g.calmMode};
    const url=new URL(daily?buildDailyUrl(g.puzzle,record,g.dailyDate):buildChallengeUrl(g.puzzle,record));
    url.searchParams.set('via','friend-word');
    const headline=today?'Dnešní Proplet':'Desku v Propletu';
    const score=fmtTime(g.elapsedMs).replace(/^0(?=\d:)/,'');
    const result=g.calmMode?'Mám hotovo! Další deska v Propletu je moje.':headline+' mám za '+score+'.';
    return {title:'Proplet',text:result+' Začneš stejným slovem jako já?',url:url.href,result};
  }
  async function sendFriend(message,game,onlyResult){
    const native=typeof navigator.share==='function';
    const owner=typeof getProfile==='function'?getProfile()?.id:null;
    const props={placement:'friend_result',mode:game.mode,channel:onlyResult?'result_only':'board',variant:'first_word_v1'};
    const [clicked,shared,copied,created,cancelled,failed]=shareEvents[game.mode==='daily'?'daily':'level'];
    const same=()=>typeof getProfile!=='function'||getProfile()?.id===owner;
    const emit=name=>{if(same())window.PropletGrowth?.emit(name,props)};
    const record=name=>{if(!onlyResult&&same())track(name,props)};
    const data=onlyResult?{title:message.title,text:message.result}:{title:message.title,text:message.text,url:message.url};
    const plain=data.text+(data.url?'\n'+data.url:'');
    if(onlyResult)emit('growth_content_clicked');
    record(clicked);
    if(native){
      emit('growth_native_requested');
      try{
        await navigator.share(data);
        if(onlyResult)emit('growth_content_native_resolved');
        record(shared);record(created);return {status:'native'};
      }catch(error){
        if(error?.name==='AbortError'){
          record(cancelled);if(onlyResult)emit('growth_content_cancelled');
          return {status:'cancelled'};
        }
        record(failed);if(onlyResult)emit('growth_content_failed');
        if(!same()||currentGame!==game)return {status:'cancelled'};
      }
    }
    emit('growth_copy_requested');
    try{
      await navigator.clipboard.writeText(plain);
      if(onlyResult)emit('growth_content_copied');
      record(copied);record(created);return {status:'copied'};
    }catch{
      if(!native)record(failed);
      emit('growth_content_failed');return {status:'manual',plain};
    }
  }
  window.PropletSharing={shareTajenka,resumeInvitation,friendMessage,sendFriend};

  const shareCurrent=async()=>{
    const g=currentGame;
    if(g?.mode==='daily')return shareDailyChallenge(true);
    if(g?.mode==='tajenka')return shareTajenka(g.puzzle,g);
    if(g?.mode!=='free'||!g?.puzzle){return baseShareDaily?.()}
    const stored=getState().completed?.[`free:${g.puzzle.id}`];
    const rec=g.finished?{elapsedMs:g.elapsedMs,moves:g.moves,hintsUsed:g.hints||0,calmMode:g.calmMode,isReplay:g.isReplay,cleanSolve:(g.hints||0)===0}:(stored||g);
    await shareCompetitive(g.puzzle,rec);
  };

  const shareDetail=async()=>{
    const c=levelDetailContext;if(!c)return;
    const puzzle=activePuzzleById(c.puzzleId);const rec=localLevelResult(c.puzzleId)||c.result;
    if(!puzzle||!rec)return;
    await shareCompetitive(puzzle,rec);
  };

  const bindShareHandlers=()=>{
    const win=document.querySelector('#winShareBtn'),detail=document.querySelector('#levelDetailShareBtn'),daily=document.querySelector('#shareDailyBtn'),playDaily=document.querySelector('#playDailyBtn');
    if(win)win.onclick=shareCurrent;
    if(detail)detail.onclick=shareDetail;
    if(daily)daily.onclick=()=>typeof isSpecialDailySelected==='function'&&isSpecialDailySelected()?shareSelectedDaily():shareDailyChallenge(false);
    if(playDaily)playDaily.onclick=typeof startSelectedDaily==='function'?startSelectedDaily:startDaily;
  };

  const resolveIncoming=async()=>{
    if(!incomingRaw)return null;
    const entry=window.PropletBoardEntry;
    if(entry&&!entry.isCurrent())return null;
    const puzzle=await resolvePuzzle(incomingRaw.puzzleId,incomingRaw);
    if(entry&&!entry.isCurrent())return null;
    if(!puzzle){track('shared_level_invalid');stripChallengeQuery();showToast('Tahle sdílená úloha už není dostupná. Vyber si jinou výzvu.');nav(incomingRaw.kind==='free'?'free':'daily',{replace:true});incomingRaw=null;return null}
    const ctx={...incomingRaw,puzzleId:puzzle.id,difficulty:puzzle.difficulty,level:Number(puzzle.meta?.level)||null};
    track(challengeEvent(ctx,'opened'));
    if(ctx.friendLink&&window.PropletFriendRound){
      const ready=()=>!entry||entry.isCurrent();
      if(await window.PropletFriendRound.reopen(puzzle,ctx,ready)){
        if(ready())stripChallengeQuery();
        incomingRaw=null;return null;
      }
      if(!ready())return null;
      if(!ctx.envelope)showToast('Odkaz je zkrácený. Desku si můžeš zahrát bez porovnání slov.');
    }
    pendingResolved={puzzle,ctx};
    let onboarded=false;try{onboarded=!!localStorage.getItem(ONBOARD_KEY)}catch{}
    if(onboarded||entry?.pending){pendingResolved=null;await startSharedChallenge(puzzle,ctx)}
    return {puzzle,ctx};
  };

  const install=()=>{
    if(installed)return true;
    try{
      if(typeof startGame!=='function'||typeof finishGame!=='function'||typeof performPostWinAction!=='function'||typeof startStarter!=='function'||typeof startDaily!=='function'||typeof shareDaily!=='function')return false;
      baseStartGame=startGame;basePerformPostWinAction=performPostWinAction;baseStartStarter=startStarter;baseStartDaily=startDaily;baseShareDaily=shareDaily;

      const sharingSessionHook={
        id:'competitive-sharing-session-v3331',
        priority:30,
        afterStart(event){
          const {puzzle,mode}=event;
          document.querySelector('#sharedChallengeResult')?.classList.add('hidden');
          if(['free','daily','tajenka'].includes(mode)){
            const ctx=contextForPuzzle(puzzle?.id);
            if(ctx)attachGameChallengeUi(ctx);else{document.body.classList.remove('game-shared-challenge');document.querySelector('#sharedChallengeTarget')?.remove()}
          }else{document.body.classList.remove('game-shared-challenge');document.querySelector('#sharedChallengeTarget')?.remove()}
        },
      };
      if(typeof registerGameSessionHook==='function')registerGameSessionHook(sharingSessionHook);

      const sharingCompletionHook={
        id:'competitive-sharing-v3331',
        priority:30,
        before(event){
          const game=event.game;
          event.data.competitiveSharing={
            challenge:['free','daily','tajenka'].includes(game?.mode)?contextForPuzzle(game?.puzzle?.id):null,
            daily:game?.mode==='daily'?loadDailySession():null,
          };
        },
        after(event){
          const state=event.data.competitiveSharing||{},game=event.game;
          if(state.challenge?.envelope&&window.PropletFriendRound&&['free','daily'].includes(game?.mode)){
            const ctx=state.challenge;
            if(!ctx.completedTracked){ctx.completedTracked=true;saveSession(ctx);track(challengeEvent(ctx,'completed'))}
            // A missing or unreadable fragment must never prevent normal completion.
            window.PropletFriendRound.finished(game,ctx).then(shown=>{
              if(!shown&&currentGame===game&&game.finished)renderChallengeResult(ctx);
            }).catch(()=>{});
          }else if(state.challenge){renderChallengeResult(state.challenge);if(game?.mode==='tajenka'){track(challengeEvent(state.challenge,'completed'));clearSession()}}
          if(state.daily&&game?.mode==='daily'&&game?.finished&&!state.daily.completedTracked){state.daily.completedTracked=true;track('shared_daily_completed');saveDailySession(null)}
        },
      };
      const sharingCompletionHookInstalled=typeof registerGameCompletionHook==='function'&&registerGameCompletionHook(sharingCompletionHook)!==false;
      if(!sharingCompletionHookInstalled){
        baseFinishGame=finishGame;
        finishGame=async function(){
          const ctx=['free','daily','tajenka'].includes(currentGame?.mode)?contextForPuzzle(currentGame?.puzzle?.id):null;
          const dailyCtx=currentGame?.mode==='daily'?loadDailySession():null;
          const out=await baseFinishGame.apply(this,arguments);
          if(ctx)renderChallengeResult(ctx);
          if(dailyCtx&&currentGame?.mode==='daily'&&currentGame?.finished&&!dailyCtx.completedTracked){dailyCtx.completedTracked=true;track('shared_daily_completed');saveDailySession(null)}
          return out;
        };
      }

      startDaily=function(){
        const out=baseStartDaily.apply(this,arguments),dailyCtx=loadDailySession();
        if(dailyCtx&&currentGame?.mode==='daily'&&!currentGame?.finished&&!dailyCtx.startedTracked){dailyCtx.startedTracked=true;saveDailySession(dailyCtx);track('shared_daily_started')}
        return out;
      };

      performPostWinAction=function(action){
        const ctx=currentGame?.sharedChallenge||contextForPuzzle(currentGame?.puzzle?.id);
        if(ctx&&currentGame?.finished&&currentGame?.mode!=='free')clearSession();
        if(ctx&&currentGame?.finished&&currentGame?.mode==='free'){
          const diff=currentGame.puzzle.difficulty;
          document.querySelector('#sharedChallengeResult')?.classList.add('hidden');
          if(action==='continue'){track('shared_level_returned_to_progress');clearSession();startFree(diff);return}
          clearSession();nav('free',{replace:currentScreen==='game'});return;
        }
        return basePerformPostWinAction.apply(this,arguments);
      };

      startStarter=function(){
        if(pendingResolved){const {puzzle,ctx}=pendingResolved;pendingResolved=null;startSharedChallenge(puzzle,ctx);return}
        if(pendingResolvePromise){pendingResolvePromise.then(res=>{if(res&&pendingResolved){const {puzzle,ctx}=pendingResolved;pendingResolved=null;startSharedChallenge(puzzle,ctx)}else baseStartStarter()});return}
        return baseStartStarter.apply(this,arguments);
      };

      installed=true;window.__PROPLET_COMPETITIVE_SHARING_V3331__=true;
      incomingRaw=parseIncoming();
      parseIncomingDaily();
      activeChallenge=loadSession();
      // Completing the mini tutorial calls startStarter; "Skip intro" and
      // returning-player sign-in close the modal without calling that facade.
      const intro=document.querySelector('#onboardingModal');
      if(intro&&typeof MutationObserver!=='undefined'){
        new MutationObserver(()=>{
          if(!pendingResolved||!intro.classList.contains('hidden'))return;
          let known=false;try{known=!!localStorage.getItem(ONBOARD_KEY)}catch{}
          if(!known)return;
          const {puzzle,ctx}=pendingResolved;pendingResolved=null;
          startSharedChallenge(puzzle,ctx);
        }).observe(intro,{attributes:true,attributeFilter:['class']});
      }
      const waitForBoot=()=>{
        const entry=window.PropletBoardEntry;
        if(entry&&!entry.ready){document.addEventListener('proplet:ready',waitForBoot,{once:true});return}
        if(typeof puzzleDB!=='undefined'&&puzzleDB){
          bindShareHandlers();
          if(incomingRaw&&!pendingResolvePromise)pendingResolvePromise=resolveIncoming()
            .catch(()=>{if(entry?.isCurrent())showToast('Desku se nepodařilo otevřít. Zkus odkaz znovu.')})
            .finally(()=>{pendingResolvePromise=null;if(entry)entry.pending=false});
          return;
        }
        setTimeout(waitForBoot,60);
      };
      waitForBoot();
      [300,800,1600].forEach(ms=>setTimeout(bindShareHandlers,ms));
      return true;
    }catch{return false}
  };

  let tries=0;
  const boot=()=>{if(install()||++tries>=100)return;setTimeout(boot,40)};
  boot();
})();
