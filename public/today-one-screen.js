/* Domů projects the current native controls. A game still owns its state,
   availability, action and account recovery. */
(()=>{
 'use strict';
 const q=s=>document.querySelector(s),visible=e=>!!e&&!e.hidden&&!e.classList.contains('hidden');
 const text=e=>(e?.textContent||'').replace(/\s+/g,' ').trim();
 const separatedText=e=>e?.children.length?[...e.children].map(text).filter(Boolean).join(' '):text(e);
 const icon=e=>e?.querySelector('img')?.getAttribute('src')||'';
 const make=(tag,cls,copy)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(copy)e.textContent=copy;return e;};
 const unavailable=(control,needsProgress=false)=>!control||!!control.disabled||!!control.closest('[inert],[aria-busy="true"]')||(needsProgress&&document.body.classList.contains('account-progress-pending'));
 const run=(selector,needsProgress=false)=>{const control=q(selector);if(!unavailable(control,needsProgress))control.click();};
 let ready=false,raf=0,root=null,featureSlot,dailySlot,weekButton,shorts,shelves,notices;
 const buttons=new Map();
 function mount(){
  const screen=q('#screen-daily');if(!screen)return false;
  if(root?.isConnected)return true;
  root=make('div','os-today');root.id='oneScreenToday';
  root.append(make('h1','os-sr','Domů'));
  const main=make('div','os-main');
  featureSlot=make('div','os-feature-slot');dailySlot=make('div','os-daily');main.append(featureSlot);
  weekButton=make('button','os-week');weekButton.type='button';
  weekButton.setAttribute('aria-label','Týdenní rozvrh výzev');
  weekButton.setAttribute('aria-haspopup','dialog');
  weekButton.setAttribute('aria-controls','dailyWeekDialog');
  weekButton.title='Týdenní rozvrh výzev';
  weekButton.onclick=()=>{
   const control=q('#dailyWeekRhythm [role="button"]');
   if(unavailable(weekButton)||(control&&unavailable(control)))return;
   const ui=typeof dailySpecialUI==='function'?dailySpecialUI():null;
   if(ui?.openWeek)ui.openWeek(weekButton);
   else run('#dailyWeekRhythm [role="button"]');
  };
  const grid=make('div','os-grid');
  shorts=make('section','os-shorts');shorts.setAttribute('aria-label','Slovní hry');
  shelves=make('section','os-longs');shelves.setAttribute('aria-label','Další hraní');
  grid.append(shorts,shelves);
  notices=make('div','os-notices');
  const recovery=q('#tajenkaRecoveryNotice');if(recovery)root.append(recovery);
  root.append(main,grid,notices);screen.append(root);return true;
 }
 // An unavailable or stale optional bundle must never prevent the regular games from rendering.
 function zapletka(){
  try{
   const api=window.PropletZapletka;
   if(typeof api?.open!=='function')return null;
   const state=api.snapshot?.();
   if(!state?.available)return null;
   const detail=state.detail||(state.state==='done'?'✓ Hotovo':state.state==='started'?'Pokračovat':'Dárek pro všechny');
   return {key:'zapletka',title:'Zápletka',detail,art:'/zapletka/kocka.svg?v=zap4140r1',kind:'zapletka',state:state.state};
  }catch{return null;}
 }
 // Announce the December scoring change once per player on this device.
 const announcementKey='proplet.monthly.december-editions.announcement.v1';
 const dismissedAnnouncements=new Set();
 let monthlyNotice=null;
 function updateMonthlyNotice(){
  const today=typeof pragueDateISO==='function'?pragueDateISO():'';
  const inWindow=today>='2026-12-11'&&today<='2026-12-20';
  if(!inWindow||typeof window.PropletMonthlyCompetition?.open!=='function'){
   monthlyNotice?.remove();monthlyNotice=null;return;
  }
  const key=scopedStorageKey(announcementKey);
  let dismissed=dismissedAnnouncements.has(key);
  if(!dismissed){
   try{dismissed=localStorage.getItem(key)==='1';}catch{/* Storage is optional. */}
  }
  if(dismissed){monthlyNotice?.remove();monthlyNotice=null;return;}
  const phase=today<'2026-12-14'?'upcoming':'active';
  if(monthlyNotice?.parentElement===root&&monthlyNotice.dataset.scope===key&&monthlyNotice.dataset.phase===phase)return;
  monthlyNotice?.remove();
  const card=make('aside','monthly-announcement');
  card.id='monthlyDecemberNotice';card.dataset.scope=key;card.dataset.phase=phase;
  card.setAttribute('aria-labelledby','monthlyDecemberNoticeTitle');
  const art=image('/rewards/monthly/2026-12/king-v1.webp','mc-art');
  const title=make('h2','mc-title','Prosincová soutěž');title.id='monthlyDecemberNoticeTitle';
  const close=make('button','mc-dismiss');
  close.type='button';close.setAttribute('aria-label','Zavřít oznámení o měsíční soutěži');
  close.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const copy=make('p','mc-copy');
  const lead=phase==='upcoming'?'Od pondělí 14. prosince ti každá nová Tajenka přidá':'Každá nová Tajenka ti přidá';
  copy.innerHTML=lead+' <b>20 bodů</b>, <span>Spojky&nbsp;<b>35</b></span> a <span>Extra&nbsp;<b>45</b></span>. Dosavadní body ti zůstávají.';
  const action=make('button','mc-action','Prohlédnout soutěž');action.type='button';
  function dismiss(){
   dismissedAnnouncements.add(key);
   try{localStorage.setItem(key,'1');}catch{/* Keep the dismissal for this visit. */}
   card.remove();monthlyNotice=null;
  }
  close.onclick=()=>{dismiss();q('.bottom-nav [data-nav="leaderboard"]')?.focus({preventScroll:true});};
  action.onclick=()=>{window.PropletMonthlyCompetition.open('2026-12','standings');dismiss();};
  card.append(art,title,close,copy,action);root.append(card);monthlyNotice=card;
 }
 function reward(e){return text(e?.querySelector('.studio-xp,.tajenka-entry-reward'));}
 const newsTarget='#todayNewContentBanner #playTodayNewContentBtn';
 function weeklyTile(){
  const action=q(newsTarget);
  if(!visible(action)||!visible(q('#todayNewContentBanner')))return null;
  let done=Number(action.dataset.weeklyDone),total=Number(action.dataset.weeklyTotal);
  if(!Number.isInteger(total)||!Number.isInteger(done)){
   // An older cached shell only supplied a progress label for large batches.
   const label=action.dataset.weeklyProgress||'';
   const match=/^(?:Hotovo (\d+) z )?(\d+)(?: desek)?$/.exec(label);
   if(match){done=Number(match[1]||0);total=Number(match[2]);}
   else if(typeof latestContentBatch==='function'&&typeof latestContentUnplayed==='function'){
    const batch=latestContentBatch();
    total=batch?.levels?.length||batch?.count;
    done=total-latestContentUnplayed().length;
   }
  }
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(done)||total<=0||done<0||done>=total)return null;
  const choose=total>5;
  return {key:'monday-five',title:'Pondělní novinky',detail:done+' / '+total,kind:'weekly',choose,
   label:'Pondělní novinky. '+(choose?'Vybrat obtížnost. ':'Hrát novinky. ')+'Hotovo '+done+' z '+total+'.',
   art:'/assets/navigation/monday-five-v1.webp',target:newsTarget};
 }
 function read(){
  const hero=q('#screen-daily .daily-hero'),play=q('#playDailyBtn');if(!hero||!play)return null;
  const daily=q('#studioDailyResult'),hasDaily=visible(daily),special=hero.classList.contains('daily-special-selected');
  const complete=!special&&(hasDaily||hero.dataset.studioState==='complete');
  const mainAction=complete&&hasDaily?'#studioDailyResult button':'#playDailyBtn';
  const shortAction=complete||/výsledek/i.test(text(play))?'Výsledek':/pokračovat/i.test(text(play))?'Pokračovat':/načíst|zkusit/i.test(text(play))?'Zkusit znovu':'Hrát';
  const metrics=text(daily?.querySelector('.studio-result-metrics')).replace(/\s+·\s+/g,' - ');
  const meta=q('#dailyMeta'),metaDetails=meta?.children.length?[...meta.children].filter(e=>!e.classList.contains('studio-xp')).map(text).filter(Boolean).join(' - '):text(meta);
  const feature={key:'feature',title:special?'Extra':text(q('#dailyHeroTitle'))||'Denní výzva',art:q('#studioDailyArt')?.getAttribute('src'),
   detail:complete?'✓ Hotovo':metaDetails,metrics:complete?metrics:'',
   reward:complete?'':reward(meta),action:shortAction,target:mainAction,complete,special};
  if(feature.detail==='Dnešní výzvu se zatím nepodařilo načíst.')feature.brief='Nelze načíst';
  feature.label=[feature.title,feature.detail,feature.metrics,feature.reward,complete?'Zobrazit výsledek':text(play)].filter(Boolean).join('. ');
  // Extra can own the native play button after a selection or a completed Daily.
  // Keep the visual order stable while forwarding to the correct native action.
  let primary=feature,bonus=null;
  const extra=q('#studioExtraCard'),tajenka=q('#tajenkaPreviewCard');
  if(special){
   bonus=feature;
   const art='/rewards/printshop/symbol-daily.svg';
   if(hasDaily)primary={key:'daily-result',title:'Denní výzva',art,action:'Výsledek',complete:true,detail:'✓ Hotovo',metrics,
    target:'#studioDailyResult button',label:'Zobrazit výsledek Denní výzvy. '+metrics};
   else{
    let base=null,progress=false,xp=0;
    try{
     if(typeof dailyResultState==='function'){
      const date=pragueDateISO();
      base=dailyResultState(date);
      if(base?.puzzle){
       progress=!!savedProgressFor(base.puzzle,'daily',date);
       if(!base.legacy)xp=pointsFor('daily',base.puzzle.difficulty,base.puzzle);
      }
     }
    }catch{/* The board is still loading. */}
    const difficulty=base?.puzzle?.difficulty;
    primary={key:'daily-base',title:'Denní výzva',art,action:progress?'Pokračovat':'Hrát',reward:xp?'+'+xp+' XP':'',
     detail:difficulty&&typeof DIFF!=='undefined'?DIFF[difficulty]?.label:'Základní výzva',
     target:'#playDailyBtn',label:progress?'Pokračovat v Denní výzvě':'Otevřít základní Denní výzvu'};
   }
  }else if(visible(extra)){
   const description=extra.querySelector('p'),action=text(extra.querySelector('button'));
   const state=text(description?.lastElementChild);
   const detail=/^(?:✓\s*)?(?:Hotovo|Dokončeno)$/i.test(state)?'✓ Hotovo':/pokračovat/i.test(action)?'Pokračovat':
     reward(extra)?text(description?.firstElementChild):state;
   bonus={key:'extra',title:'Extra',detail,reward:reward(extra),art:icon(extra),
    target:'#studioExtraCard>button',label:'Extra. '+separatedText(description)+'. '+action,kind:'extra'};
  }
  let phrase=null;
  if(visible(tajenka)){
   const done=tajenka.classList.contains('completed'),archiveOnly=tajenka.classList.contains('tajenka-archive-only');
   const target=done?'#tajenkaPreviewCard [data-tajenka-recap]':'#tajenkaPreviewBtn';
   phrase={key:'tajenka',title:archiveOnly?'Tajenky':'Tajenka',editions:!archiveOnly&&!!q('#tajenkaPreviewCard [data-tajenka-editions]'),detail:archiveOnly?'Poslední vydání':done?'✓ Hotovo':/pokračovat/i.test(text(q(target)))?'Rozehráno':'',reward:done?'':reward(tajenka),art:icon(tajenka)||'/tajenka.svg',target,label:'Tajenka. '+text(q(target)),kind:'tajenka'};
   if(archiveOnly)phrase.brief='Kalendář';
  }
  const archiveResume=q('#axArchiveResume'),freeResume=q('#homeResumeCard');
  // The legacy adapter hides the free resume when it has room only for Archive.
  // Domů has two independent slots and can retain both original handlers.
  const resume=visible(freeResume)||(visible(archiveResume)&&freeResume?.dataset.diff&&!freeResume.hidden);
  const difficultyCount=document.querySelectorAll('#difficultyCards [data-play-free]').length;
  const free={key:'free',title:'Volná hra',detail:resume?'Rozehráno':difficultyCount?difficultyCount+' obtížností':'',
   art:resume&&icon(freeResume)||'/difficulty/printshop/easy.webp',
   target:resume?'#homeResumeCard':q('#axHomeFree .ax-card-action')?'#axHomeFree .ax-card-action':'.bottom-nav [data-nav="free"]',
   label:resume?'Volná hra. '+separatedText(freeResume):'Volná hra. Vybrat obtížnost.',kind:'free'};
  const library=[free],news=weeklyTile();
  const archiveTarget='#axPlayArchive [data-archive-action="open"]',continued=visible(archiveResume);
  if(news)library.push(news);
  else if(continued||q(archiveTarget))library.push({key:'archive',title:'Archiv',detail:continued?'Rozehráno':'800 desek',
   art:'/assets/archive/archive-letterpress-v2.webp',target:continued?'#axArchiveResume':archiveTarget,
   label:continued?separatedText(archiveResume):'Archiv Propletu. Vybrat z 800 desek.',kind:'archive'});
  const pending=[];
  for(const s of ['#dailySyncStatus','#studioDailyResult .studio-result-sync']){
   const e=q(s);if(visible(e)&&!e.classList.contains('home-sync-benign')&&text(e)&&!/bezpečně v cloudu|je v cloudu/.test(text(e)))pending.push({key:'sync-'+s,text:text(e)});
  }
  const referral=q('#referralHome');
  if(visible(referral)){
   const progress=text(referral.querySelector('.ref-progress-caption strong'));
   const accept=referral.querySelector('[data-ref-accept]');
   pending.push({key:'referral',title:referral.classList.contains('ref-paid')?'Bonus +1 000 XP':progress?'Pozvánka: '+progress:text(referral.querySelector('h2')),target:accept?'#referralHome [data-ref-accept]':referral.querySelector('[data-ref-play]')?'#referralHome [data-ref-play]':'.bottom-nav [data-nav="profile"]'});
  }
  if(visible(q('#rescueCard')))pending.push({key:'rescue',title:text(q('#rescueTitle'))||'Zachránit sérii',target:'#rescueBtn'});
  if(visible(q('#mozkokalypsaInvite')))pending.push({key:'playtest',title:text(q('#mkInviteTitle')),target:'#mkInviteButton'});
  // Keep the canonical recovery notice and its retry/login listeners. Hydration
  // readiness is separate from whether a game button itself has disabled set.
  return {primary,bonus,phrase,library,pending,accountNotice:q('#screen-daily .account-progress-status')};
 }
 function image(src,cls){const img=make('img',cls);img.src=src;img.alt='';img.draggable=false;img.width=72;img.height=72;return img;}
 function button(model,cls){
  const isZapletka=model.key==='zapletka';
  const needsProgress=['feature','extra','tajenka','daily-result','daily-base','monday-five','zapletka'].includes(model.key)||/^#(?:homeResumeCard|axArchiveResume)$/.test(model.target);
  const blocked=()=>unavailable(isZapletka?root:q(model.target),needsProgress);
  model={...model,disabled:!!model.disabled||blocked()};
  let e=buttons.get(model.key);if(!e){e=make('button');e.type='button';e.dataset.osKey=model.key;buttons.set(model.key,e);}
  const signature=JSON.stringify(model);
  if(e.dataset.signature!==signature){
   e.className=cls+(model.kind?' os-'+model.kind.replace(/ /g,' os-'):'');e.disabled=!!model.disabled;
   let label=model.label||model.title;
   if(model.key==='monday-five')e.setAttribute('aria-haspopup',model.choose?'dialog':'false');
   else for(const detail of [model.detail,model.reward])if(detail&&!label.includes(detail))label+='. '+detail;
   e.setAttribute('aria-label',label);
   e.onclick=()=>{
    if(blocked())return;
    if(isZapletka){if(zapletka())window.PropletZapletka.open();return}
    if(model.key==='monday-five'){
     const current=weeklyTile();
     if(!current||!e.isConnected)return;
     run(newsTarget,true);
     // Account sync can finish the batch while the native picker is open.
     q('#weeklyDifficultyDialog[open]')?.addEventListener('close',()=>requestAnimationFrame(()=>{
      if(q('#screen-daily.active')&&document.activeElement===document.body)focusSecondTile();
     }),{once:true});
     return;
    }
    if(model.key==='daily-base'){const ui=typeof dailySpecialUI==='function'?dailySpecialUI():null;if(!ui)return;ui.select('base');}
    run(model.target,needsProgress);
   };
   const copy=make('span','os-copy');copy.append(make('strong','os-title',model.title));
   if(isZapletka&&model.detail==='Dárek pro všechny'){
    const gift=make('span','os-detail os-gift');
    gift.append(make('span','','Dárek'),make('span','os-gift-rest',' pro všechny'));copy.append(gift);
   }else if(model.brief){
    copy.append(make('span','os-detail os-full',model.detail),make('span','os-detail os-brief',model.brief));
   }else if(model.detail)copy.append(make('span','os-detail',model.detail));
   const dailyHero = cls==='os-feature';
   if(model.reward && !dailyHero)copy.append(make('span','os-reward',model.reward));
   const children=[copy];if(model.art)children.push(image(model.art,'os-art'));
   const arrow=make('span','os-arrow',model.action?model.action+' →':'→');arrow.setAttribute('aria-hidden','true');
   if (dailyHero) {
    const footer = make('span','os-feature-footer');
    footer.append(arrow);
    if (model.reward) footer.append(make('span','os-reward',model.reward));
    if (model.metrics) footer.append(make('span','os-metrics',model.metrics));
    children.push(footer);
   } else children.push(arrow);
   e.replaceChildren(...children);
   if(isZapletka)e.dataset.state=model.state;
   e.classList.toggle('os-complete',!!model.complete);e.classList.toggle('os-special',!!model.special);e.dataset.signature=signature;
  }
  return e;
 }
 let tajenkaGroup=null,calendar=null;
 function tile(model){
  const primary=button(model,'os-tile');
  if(model.key!=='tajenka'||!model.editions)return primary;
  if(!tajenkaGroup){
   tajenkaGroup=make('div','os-taj-combo');
   calendar=make('button','os-taj-calendar');calendar.type='button';
   calendar.setAttribute('aria-label','Posledních sedm Tajenek');calendar.title='Posledních sedm Tajenek';
   calendar.setAttribute('aria-haspopup','dialog');calendar.setAttribute('aria-controls','tajenkaEditionsDialog');
   const mark=make('span','','7');mark.setAttribute('aria-hidden','true');calendar.append(mark);
   calendar.onclick=()=>{if(!unavailable(q('#tajenkaPreviewCard [data-tajenka-editions]'),true))window.PropletDailyTajenka?.open(calendar)};
  }
  calendar.disabled=unavailable(q('#tajenkaPreviewCard [data-tajenka-editions]'),true);
  if(tajenkaGroup.firstElementChild!==primary)tajenkaGroup.replaceChildren(primary,calendar);
  return tajenkaGroup;
 }
 function reconcile(parent,items){
  for(const child of [...parent.children])if(!items.includes(child))child.remove();
  items.forEach((child,index)=>{if(parent.children[index]!==child)parent.insertBefore(child,parent.children[index]||null);});
 }
 function focusSecondTile(){
  const second=shelves.children[1],fallback=shelves.children[0];
  (!unavailable(second)?second:fallback)?.focus({preventScroll:true});
 }
 // Mirror the native calendar without copying focus targets or calculating
 // another schedule. The whole preview opens the original weekly dialog.
 function weekPreview(){
  const days=Array.from(document.querySelectorAll('#dailyWeekRhythm .daily-week-day'),cell=>({
   label:text(cell.querySelector('b')),today:cell.getAttribute('aria-current')==='date',
   base:cell.querySelector('.daily-week-icon')?.getAttribute('src'),
   extra:cell.querySelector('.daily-week-special-mark')?.getAttribute('src'),
   title:cell.getAttribute('title')
  }));
  return days.length===7&&days.every(day=>day.label&&day.base)?days:[];
 }
 function dailyControls(primary){
  const control=q('#dailyWeekRhythm [role="button"]');
  const hasWeek=!!control||!!(typeof dailySpecialUI==='function'&&dailySpecialUI()?.openWeek);
  if(!hasWeek){reconcile(dailySlot,[button(primary,'os-feature')]);return dailySlot;}
  const {art,...action}=primary;
  const days=weekPreview(),signature=JSON.stringify([art,days]);
  if(weekButton.dataset.signature!==signature){
   const label=make('span','os-week-label','Týden');
   weekButton.replaceChildren(...(art?[image(art,'os-art'),label]:[label]));
   if(days.length){
    const strip=make('span','os-week-days');
    strip.setAttribute('aria-hidden','true');
    for(const day of days){
     const cell=make('span',day.today?'os-day is-today':'os-day');
     cell.title=day.title||day.label;
     cell.append(make('b','',day.label),image(day.base,'os-day-icon'));
     if(day.extra)cell.append(image(day.extra,'os-day-icon'));
     strip.append(cell);
    }
    weekButton.append(strip);
   }
   weekButton.dataset.signature=signature;
  }
  weekButton.disabled=control?unavailable(control):false;
  reconcile(dailySlot,[button(action,'os-feature'),weekButton]);
  return dailySlot;
 }
 function update(){
  raf=0;if(!ready)return;
  const model=read();if(!model||!mount())return;
  const games=[dailyControls(model.primary)];
  if(model.bonus)games.push(button(model.bonus,'os-tile os-bonus'));
  reconcile(featureSlot,games);
  const wordGames=[],entry=q('#spojkyWeeklyBtn'),story=zapletka();
  if(model.phrase)wordGames.push(tile(model.phrase));
  // Move the original Spojky button only once. Its listener, completion status
  // and focus remain attached to the same node even when the game is finished.
  if(entry)wordGames.push(entry);
  if(story)wordGames.push(tile(story));
  reconcile(shorts,wordGames);
  const focused=document.activeElement,wasSecond=!!focused&&shelves.children[1]===focused;
  reconcile(shelves,model.library.map(tile));
  if(wasSecond&&focused!==shelves.children[1]&&q('#screen-daily.active'))focusSecondTile();
  updateMonthlyNotice();
  const alerts=model.pending.map(n=>{if(n.target)return button(n,'os-notice');let e=buttons.get(n.key);if(!e){e=make('p','os-sync');e.setAttribute('role','status');buttons.set(n.key,e);}if(e.textContent!==n.text)e.textContent=n.text;return e;});
  if(model.accountNotice){if(model.accountNotice.style.getPropertyValue('display'))model.accountNotice.style.removeProperty('display');alerts.unshift(model.accountNotice);}
  reconcile(notices,alerts);notices.hidden=!alerts.some(visible);
  // Keep the native nodes and listeners available as canonical action targets.
  // Availability is still owned by their hidden attributes and .hidden classes.
  for(const el of q('#screen-daily').children){if(el!==root&&(el.style.getPropertyValue('display')!=='none'||el.style.getPropertyPriority('display')!=='important'))el.style.setProperty('display','none','important');}
  if(!document.body.classList.contains('one-screen-ready'))document.body.classList.add('one-screen-ready');
 }
 function schedule(){if(!raf)raf=requestAnimationFrame(update);}
 function start(){ready=true;schedule();}
 const observed=new MutationObserver(records=>{if(records.some(r=>{const e=r.target.nodeType===3?r.target.parentElement:r.target;return (e.id==='spojkyWeeklyBtn'&&r.attributeName==='data-state')||!e.closest?.('#oneScreenToday')||!!e.closest?.('.account-progress-status');}))schedule();});
 const screen=q('#screen-daily');if(screen)observed.observe(screen,{subtree:true,childList:true,attributes:true,characterData:true});
 new MutationObserver(()=>{if(document.documentElement.dataset.archiveReady==='1')ready=true;schedule();}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-archive-ready']});
 const stateObserver=new MutationObserver(schedule);
 stateObserver.observe(document.body,{attributes:true,attributeFilter:['class','inert','aria-busy']});
 if(q('.app-shell'))stateObserver.observe(q('.app-shell'),{attributes:true,attributeFilter:['inert','aria-busy']});
 document.addEventListener('proplet:ready',start,{once:true});
 window.addEventListener('proplet-ui-ready',start,{once:true});
 document.addEventListener('proplet:screen-changed',schedule);
 document.addEventListener('proplet:account-changed',schedule);
 document.addEventListener('proplet:zapletka-changed',schedule);
 document.addEventListener('proplet:content-ready',schedule);
 window.addEventListener('pageshow',schedule);
 window.addEventListener('storage',event=>{if(event.key?.startsWith(announcementKey+':'))schedule();});
 window.addEventListener('resize',schedule,{passive:true});
 window.addEventListener('load',()=>{if(!ready&&typeof q('#playDailyBtn')?.onclick==='function')start();},{once:true});
 if(window.__PROPLET_CURRENT_UI_READY||document.documentElement.dataset.archiveReady==='1'||(document.readyState==='complete'&&typeof q('#playDailyBtn')?.onclick==='function'))start();
})();
