(()=>{
  'use strict';
  if(window.__PROPLET_CHALLENGE_CTA_V3333__)return;
  window.__PROPLET_CHALLENGE_CTA_V3333__=true;

  const $=s=>document.querySelector(s);
  const primaryHandlers=new WeakMap();
  const referralReminderInterval=7*24*60*60*1000;
  let referralReminderResult=null;

  function setText(el,value){
    if(el.textContent!==value)el.textContent=value;
  }

  function setClass(el,name,enabled){
    if(el.classList.contains(name)!==enabled)el.classList.toggle(name,enabled);
  }

  function setAriaLabel(el,value){
    if(value){
      if(el.getAttribute('aria-label')!==value)el.setAttribute('aria-label',value);
    }else if(el.hasAttribute('aria-label')){
      el.removeAttribute('aria-label');
    }
  }

  function rewardPresentation(source){
    const strong=source?.querySelector('strong'),small=source?.querySelector('small');
    const headline=(strong?.textContent||source?.textContent||'').trim();
    const detail=(small?.textContent||'').trim().replace(/\s*·\s*/g, ', ').replace(/(\+\s*\d+) bonus(?:ová slova)?$/,'$1 za slova navíc');
    const numeric=headline.match(/^(\+\s*[0-9][0-9\s\u00a0,.]*\s*XP)(?:\s+\((.+)\)|\s*[·–—-]\s*(.+))?$/i);
    if(numeric)return {value:numeric[1].trim(),detail:[numeric[2]||numeric[3],detail].filter(Boolean).join(', '),status:''};
    if(headline==='XP'&&detail==='Ověřujeme')return {value:'',status:'Odměnu ověřujeme.'};
    return {value:'',status:[headline.replace(/\s*·\s*/g, ', '),detail].filter(Boolean).join(', ')};
  }

  function syncRewardPresentation(){
    const source=$('#winXp'),value=$('#winRewardValue'),status=$('#winRewardStatus');
    if(!source||!value||!status)return;
    const presentation=rewardPresentation(source);
    let amount=value.querySelector('strong'),detail=value.querySelector('small');
    if(!amount||!detail){amount=document.createElement('strong');detail=document.createElement('small');value.replaceChildren(amount,detail)}
    setText(amount,presentation.value);setText(detail,presentation.detail||'');detail.hidden=!presentation.detail;
    setText(status,presentation.status);
    value.hidden=!presentation.value;status.hidden=!presentation.status;
  }

  function ownRowRepresentsResult(box,game){
    const context=box?.resultContext,record=context?.record;
    if(context?.kind==='tajenka'){
      // A saved Tajenka recap does not replace currentGame. Bind to the explicit
      // presentation identity instead of accidentally reading a previous Daily.
      if(context!==box.tajenkaResultView||context!==box.postWinRequest||!record||record.mode!=='tajenka'
        ||context.puzzleId!==record.puzzleId||!$('#winModal')?.classList.contains('tajenka-daily-result'))return false;
      if(context.recap){if(typeof tajenkaRecapOpen==='undefined'||!tajenkaRecapOpen)return false;}
      else if(context.game!==game||game?.mode!=='tajenka'||!game.finished||game.isReplay||game.puzzle?.id!==record.puzzleId)return false;
    }else{
      const savedRecap=game?.isReplay&&!game.attemptId&&!!record&&game.resultRecord===record;
      if(!game?.finished||(game.isReplay&&!savedRecap)||!['daily','daily_special','free'].includes(game.mode)
        ||context?.game!==game||!record||record.puzzleId!==game.puzzle?.id||record.mode!==game.mode)return false;
    }
    if(typeof navigator!=='undefined'&&navigator.onLine===false)return false;
    const profile=typeof getProfile==='function'?getProfile():null;
    if(!profile?.id||profile.id!==context.profileId)return false;
    if(context?.kind!=='tajenka'&&record.attemptId&&game.attemptId&&record.attemptId!==game.attemptId)return false;
    if(!Number.isFinite(record.elapsedMs)||record.elapsedMs<0||!Number.isInteger(record.moves)
      ||!Number.isInteger(record.hintsUsed)||typeof record.cleanSolve!=='boolean')return false;
    // Own rows display whole seconds. Server millisecond normalization must not
    // leave two visually identical result summaries; replays stay conservative.
    return [...box.querySelectorAll('.result-player-row.me')].some(row=>{
      if(!row.getClientRects().length||row.closest('.hidden,[hidden],[aria-busy="true"]'))return false;
      const {resultElapsed:elapsed,resultMoves:moves,resultHints:hints,resultClean:clean}=row.dataset;
      return elapsed!==undefined&&elapsed!==''&&moves!==undefined&&moves!==''&&hints!==undefined&&hints!==''
        &&Number.isFinite(Number(elapsed))&&Math.floor(Number(elapsed)/1000)===Math.floor(record.elapsedMs/1000)
        &&Number(moves)===record.moves&&Number(hints)===record.hintsUsed&&clean===String(record.cleanSolve);
    });
  }

  function syncResultMetrics(){
    const modal=$('#winModal');if(!modal)return;
    const game=typeof currentGame==='undefined'?null:currentGame;
    const box=$('#levelLeaderboardBox'),tajenkaRecap=box?.resultContext?.kind==='tajenka'&&box.resultContext.recap;
    const protectedFlow=modal.classList.contains('starter-win')||modal.classList.contains('first-steps-win')||(!tajenkaRecap&&game?.postStarterWarmup);
    setClass(modal,'result-metrics-in-ranking',!protectedFlow&&ownRowRepresentsResult(box,game));
  }

  // Time and moves stay above the actions even when the ranking loads.
  // Only the optional breakdown belongs inside the disclosure.
  function syncPerformanceDetails(modal,summary){
    const game=typeof currentGame==='undefined'?null:currentGame;
    const recap=modal.classList.contains('tajenka-daily-result');
    const protectedFlow=modal.classList.contains('starter-win')||modal.classList.contains('first-steps-win')||(!recap&&game?.postStarterWarmup);
    const standard=!protectedFlow&&(recap||['daily','daily_special','free','tajenka'].includes(game?.mode));
    const details=$('#winDetails'),text=$('#winText'),clean=$('#winClean'),chips=summary.querySelector('.win-summary-chips');
    let performance=modal.querySelector('.win-performance-detail');
    if(text&&text.parentElement!==summary)summary.prepend(text);
    if(!standard||!details){
      if(clean&&chips&&clean.parentElement!==chips)chips.append(clean);
      performance?.remove();return;
    }
    if(!performance){
      performance=document.createElement('div');performance.className='win-performance-detail';
      const heading=details.querySelector('summary');if(heading)heading.after(performance);else details.prepend(performance);
    }
    if(clean&&clean.parentElement!==performance)performance.append(clean);
    // Tajenka's source and exceptional timing/reward notices are not result metrics.
    const source=modal.querySelector('.tajenka-result-source');
    if(source&&source.parentElement!==summary)summary.prepend(source);
    if(text?.textContent)details.classList.remove('hidden');
  }

  function referralChoiceAvailable(){
    const referral=typeof window==='undefined'?null:window.PropletReferrals,model=referral?.model;
    return !!model?.ready&&!!referral.profile?.()?.id&&(!model.incoming||model.paid);
  }

  function claimReferralReminder(account,game,button){
    if(referralReminderResult?.account===account&&referralReminderResult.game===game)return true;
    if(document.hidden)return false;
    const key='proplet:daily-result-referral:v1:'+account;
    try{
      const now=Date.now(),previous=Number(localStorage.getItem(key));
      if(previous&&now-previous<referralReminderInterval)return false;
    }catch{return false;}
    const offer={account,game,consumed:false};
    referralReminderResult=offer;
    button.confirmExposure=()=>{
      if(offer.consumed||referralReminderResult!==offer||button.hidden||document.hidden
        ||window.PropletReferrals.profile()?.id!==account||currentGame!==game)return;
      offer.consumed=true;
      try{localStorage.setItem(key,String(Date.now()))}catch{}
    };
    return true;
  }

  // One invitation to the same board per local day. Do not spend the
  // separate seven-day XP reminder or interfere with first steps.
  let friendResult=null;
  function friendOffer(modal,game,button){
    const referrals=window.PropletReferrals,account=referrals?.profile?.()?.id||'guest';
    const eligible=window.PropletSharing?.friendMessage&&window.PropletGrowth&&modal
      &&game?.justCompleted===true&&game.finished&&!game.isReplay&&!game.postStarterWarmup
      &&!game.firstStepsTelemetry&&!game.puzzle?.meta?.archiveExperience
      &&game.puzzle?.difficulty==='easy'&&game.puzzle.id&&(game.mode==='free'||game.mode==='daily'&&!!game.dailyDate)
      &&(!referrals?.model?.incoming||referrals.model.paid)
      &&(account==='guest'||referrals.model.ready)&&navigator.onLine!==false
      &&!['hidden','starter-win','first-steps-win','tajenka-daily-result'].some(c=>modal.classList.contains(c));
    if(!eligible){friendResult=null;return false}
    if(friendResult?.game===game&&friendResult.account===account)return true;
    const day=pragueDateISO(),key='proplet:friend-result:v1:'+account;
    try{if(!game.friendRematch&&localStorage.getItem(key)===day)return false}catch{return false}
    window.PropletFriendRound?.preload(game);
    const offer=friendResult={game,account};
    button.confirmExposure=()=>{
      if(friendResult!==offer||currentGame!==game||button.hidden||document.hidden||offer.consumed
        ||(referrals.profile()?.id||'guest')!==account)return;
      offer.consumed=true;
      try{localStorage.setItem(key,pragueDateISO())}catch{}
    };
    return true;
  }

  function syncReferralReminder(modal,game,canInvite){
    const button=$('#winReferralBonusBtn');
    if(!button)return false;
    const board=friendOffer(modal,game,button);
    if(modal?.hasAttribute&&modal.hasAttribute('data-board-invite')!==board){
      modal.toggleAttribute('data-board-invite',board);
      setText(button.querySelector('span'),board?'Vyzvat kamaráda':'Pozvi kamaráda');
      setText(button.querySelector('small'),board?'Začne stejným slovem?':'1 000 XP pro každého');
      if(!board)button.confirmExposure=null;
      referralReminderResult=null;
    }
    if(board){
      button.hidden=false;
      window.PropletGrowth.scan();
      return true;
    }
    const freshDaily=game?.mode==='daily'&&game.finished&&game.justCompleted===true&&!game.isReplay;
    const openResult=freshDaily&&modal
      &&!['hidden','starter-win','first-steps-win','tajenka-daily-result'].some(name=>modal.classList.contains(name));
    if(!openResult)referralReminderResult=null;
    const visible=!!openResult&&canInvite&&navigator.onLine!==false
      &&claimReferralReminder(window.PropletReferrals.profile()?.id,game,button);
    button.hidden=!visible;
    window.PropletGrowth?.scan();
    return visible;
  }

  function restorePrimaryHandler(primary){
    const previous=primaryHandlers.get(primary);if(!previous)return;
    if(primary.onclick===previous.assigned)primary.onclick=previous.original;
    primaryHandlers.delete(primary);
  }

  function syncResultAction(primary,extra,secondary,actions,modal){
    const game=typeof currentGame==='undefined'?null:currentGame;
    const recap=typeof tajenkaRecapOpen!=='undefined'&&tajenkaRecapOpen;
    const protectedFlow=modal.classList.contains('starter-win')||modal.classList.contains('first-steps-win')||game?.postStarterWarmup;
    const menu=$('#winMenuBtn');if(menu)menu.hidden=false;
    setClass(primary,'result-secondary-action',false);
    if(protectedFlow){restorePrimaryHandler(primary);return;}
    const daily=game?.mode==='daily',special=game?.mode==='daily_special',tajenka=game?.mode==='tajenka'||recap;
    const offerExtra=daily&&extra&&!extra.classList.contains('hidden')&&!extra.hidden;
    const offerFree=daily&&game.justCompleted&&!game.isReplay&&!offerExtra&&!recap;
    if(daily&&!recap&&!offerFree){
      setText(primary,'Zpět na Dnes');
      if(typeof closeWinToMenu==='function'){
        const previous=primaryHandlers.get(primary);
        if(!previous||primary.onclick!==previous.assigned)primaryHandlers.set(primary,{original:primary.onclick,assigned:closeWinToMenu});
        primary.onclick=closeWinToMenu;
      }
    }else{
      restorePrimaryHandler(primary);
      if(offerFree){setText(primary,'Přejít do Volné hry');if(menu)setText(menu,'Zpět na Dnes')}
      if((special||tajenka)&&!recap)setText(primary,'Zpět na Dnes');
    }
    if(menu&&(daily||special||tajenka))menu.hidden=!offerFree;
    if(offerExtra){
      setClass(primary,'result-secondary-action',true);
      if(primary.parentElement!==secondary||secondary.firstElementChild!==primary)secondary.prepend(primary);
    }else if(primary.parentElement!==actions)actions.append(primary);
  }

  function syncWinLayout(win){
    const modal=$('#winModal'),primary=$('#winPrimaryBtn'),summary=modal?.querySelector('.win-summary'),secondary=modal?.querySelector('.win-secondary-actions');
    if(!primary||!summary||!secondary)return;
    if(typeof renderWinExtraAction==='function')renderWinExtraAction();
    const extra=$('#winExtraBtn');
    const card=modal.querySelector('.win-card'),starter=modal.classList.contains('starter-win')||modal.classList.contains('first-steps-win');
    const scroll=card.querySelector(':scope > .win-result-scroll'),footer=card.querySelector(':scope > .win-result-footer');
    // Keep canonical nodes and every earned award; only their presentation moves.
    if(scroll){for(const child of [...scroll.childNodes])card.insertBefore(child,scroll);scroll.remove()}
    if(footer){for(const child of [...footer.childNodes])card.insertBefore(child,footer);footer.remove()}
    setClass(modal,'result-action-docked',false);
    setClass(modal,'result-compact',!starter);
    if(modal.getAttribute('aria-labelledby')!=='winTitle')modal.setAttribute('aria-labelledby','winTitle');
    const title=$('#winTitle'),xp=$('#winXp'),menu=$('#winMenuBtn');
    if(starter){
      const oldHeader=card.querySelector('.win-result-heading');
      if(oldHeader){oldHeader.before(title);oldHeader.remove()}
      const originalChips=summary.querySelector('.win-summary-chips');
      if(originalChips&&(xp.parentElement!==originalChips||originalChips.firstElementChild!==xp))originalChips.prepend(xp);
      setClass(xp,'xp-sticker',false);
      restorePrimaryHandler(primary);setClass(primary,'result-secondary-action',false);if(menu)menu.hidden=false;
      $('#winRewardStatus')?.remove();
      syncPerformanceDetails(modal,summary);
      if(summary.nextElementSibling!==primary)summary.after(primary);
      if(win.parentElement!==secondary)secondary.prepend(win);
      const oldActions=$('#winResultActions');if(oldActions){for(const child of [...oldActions.children])oldActions.before(child);oldActions.remove()}
      return;
    }
    let header=card.querySelector('.win-result-heading');
    if(!header){header=document.createElement('div');header.className='win-result-heading';title.before(header)}
    if(title.parentElement!==header)header.append(title);
    const chips=summary.querySelector('.win-summary-chips');if(chips&&xp.parentElement!==chips)chips.prepend(xp);
    setClass(xp,'xp-sticker',false);
    let reward=$('#winRewardValue');
    if(!reward){reward=document.createElement('span');reward.id='winRewardValue';reward.className='xp-sticker';header.append(reward)}
    let status=$('#winRewardStatus');
    if(!status){status=document.createElement('p');status.id='winRewardStatus';status.className='win-reward-status';status.setAttribute('role','status')}
    if(header.nextElementSibling!==summary)header.after(summary);
    const phrase=$('#tajenkaWinPhrase'),anchor=phrase&&!phrase.classList.contains('hidden')?phrase:summary;
    if(anchor===phrase&&summary.nextElementSibling!==phrase)summary.after(phrase);
    if(anchor.nextElementSibling!==status)anchor.after(status);
    let actions=$('#winResultActions');
    if(!actions){actions=document.createElement('div');actions.id='winResultActions';actions.className='win-result-actions'}
    const comparison=$('#sharedChallengeResult:not(.hidden)');
    if(comparison&&status.nextElementSibling!==comparison)status.after(comparison);
    const beforeActions=comparison||status;
    if(beforeActions.nextElementSibling!==actions)beforeActions.after(actions);
    if(extra&&extra.parentElement!==actions)actions.prepend(extra);
    if(win.parentElement!==secondary)secondary.prepend(win);
    syncResultAction(primary,extra,secondary,actions,modal);
    const referral=$('#winReferralBonusBtn');
    if(referral&&actions.nextElementSibling!==referral)actions.after(referral);
    const utilityAnchor=referral||actions;
    if(utilityAnchor.nextElementSibling!==secondary)utilityAnchor.after(secondary);
    if(typeof positionWinBadges==='function')positionWinBadges();
    const awards=$('#newBadgeBox'),ranking=$('#levelLeaderboardBox'),rankingAnchor=awards&&!awards.classList.contains('hidden')&&awards.parentElement===card?awards:secondary;
    if(ranking&&rankingAnchor.nextElementSibling!==ranking)rankingAnchor.after(ranking);
    modal.querySelector('.win-main-actions')?.remove();
    syncRewardPresentation();
    syncPerformanceDetails(modal,summary);
  }

  function setChallengeContent(el){
    delete el.dataset.plainInvite;
    setText(el,'Sdílet výsledek');
    setClass(el,'painted-action-control',false);
  }

  function syncDailyLayout(daily){
    const hero=daily?.closest('.daily-hero');
    const play=$('#playDailyBtn');
    let row=hero?.querySelector('.daily-main-actions');
    if(!hero||!play||!daily)return;

    const pair=!daily.classList.contains('hidden');
    if(pair){
      if(!row){
        row=document.createElement('div');
        row.className='daily-main-actions';
        play.before(row);
      }
      if(play.parentElement!==row)row.appendChild(play);
      if(daily.parentElement!==row)row.appendChild(daily);
    }else if(row){
      row.before(play);
      row.before(daily);
      row.remove();
    }
  }

  function syncShareCtas(){
    const win=$('#winShareBtn');
    const detail=$('#levelDetailShareBtn');
    const daily=$('#shareDailyBtn');
    const modal=$('#winModal');
    let game=null;
    try{game=typeof currentGame!=='undefined'?currentGame:null}catch{}
    const mode=game?.mode;
    const available=referralChoiceAvailable();
    const referralReminder=syncReferralReminder(modal,game,available);
    const free=mode==='free';
    const dailyGame=mode==='daily';
    const extraGame=mode==='daily_special';
    const challengeMode=free||dailyGame||extraGame||mode==='tajenka'||$('#winModal')?.classList.contains('tajenka-daily-result');

    if(win){
      if(challengeMode){
        const invite=available&&!referralReminder;
        setText(win,invite?'Pozvat kamaráda':'Sdílet výsledek');
        setClass(win,'challenge-share-cta',invite);
        delete win.dataset.plainInvite;
        setAriaLabel(win,invite?'Pozvat kamaráda':$('#winModal')?.classList.contains('tajenka-daily-result')||mode==='tajenka'?'Sdílet výsledek Tajenky':extraGame?'Sdílet výsledek Extra výzvy':dailyGame?'Sdílet výsledek Denní výzvy':'Sdílet výsledek této desky');
      }else{
        if(win.classList.contains('challenge-share-cta'))setText(win,'↗ Sdílet');
        setClass(win,'challenge-share-cta',false);
        setAriaLabel(win,'');
      }
      syncWinLayout(win);
      syncResultMetrics();
    }

    if(daily){
      setChallengeContent(daily);
      setClass(daily,'daily-challenge-cta',true);
      setAriaLabel(daily,'Sdílet výsledek dnešní výzvy');
      syncDailyLayout(daily);
    }

    if(detail){
      setChallengeContent(detail);
      setClass(detail,'challenge-share-cta',true);
      setClass(detail,'challenge-share-detail-cta',true);
      setAriaLabel(detail,'Sdílet výsledek této úrovně');
    }
  }

  function boot(){
    syncShareCtas();
    const observer=new MutationObserver(syncShareCtas);
    const winModal=$('#winModal');
    const detailModal=$('#levelDetailModal');
    const daily=$('#shareDailyBtn');
    if(winModal)observer.observe(winModal,{attributes:true,attributeFilter:['class']});
    const rewardSource=$('#winXp');
    if(rewardSource)observer.observe(rewardSource,{childList:true,subtree:true,characterData:true});
    if(detailModal)observer.observe(detailModal,{attributes:true,attributeFilter:['class']});
    if(daily)observer.observe(daily,{attributes:true,attributeFilter:['class']});
    let metricsFrame=0;
    const scheduleMetrics=()=>{if(metricsFrame)return;metricsFrame=requestAnimationFrame(()=>{metricsFrame=0;syncResultMetrics()})};
    const ranking=$('#levelLeaderboardBox');
    if(ranking)new MutationObserver(scheduleMetrics).observe(ranking,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','open','aria-busy']});
    document.addEventListener('proplet:referrals-updated',syncShareCtas);
    const syncConnection=()=>{syncShareCtas();scheduleMetrics();};
    window.addEventListener('online',syncConnection);window.addEventListener('offline',syncConnection);window.addEventListener('resize',scheduleMetrics,{passive:true});
    document.addEventListener('visibilitychange',syncShareCtas);
    window.addEventListener('pageshow',syncShareCtas);
    window.matchMedia('(max-width:999px)').addEventListener('change',syncShareCtas);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
