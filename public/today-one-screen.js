/* A separate presentation experiment. Every action delegates to its canonical
   Proplet control; this module never starts sessions or changes player data. */
(()=>{
 'use strict';
 const q=s=>document.querySelector(s),visible=e=>!!e&&!e.hidden&&!e.classList.contains('hidden');
 const text=e=>(e?.textContent||'').replace(/\s+/g,' ').trim();
 const separatedText=e=>e?.children.length?[...e.children].map(text).filter(Boolean).join(' '):text(e);
 const icon=e=>e?.querySelector('img')?.getAttribute('src')||'';
 const make=(tag,cls,copy)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(copy)e.textContent=copy;return e;};
 const unavailable=(control,needsProgress=false)=>!control||!!control.disabled||!!control.closest('[inert],[aria-busy="true"]')||(needsProgress&&document.body.classList.contains('account-progress-pending'));
 const run=(selector,needsProgress=false)=>{const control=q(selector);if(!unavailable(control,needsProgress))control.click();};
 let ready=false,raf=0,root=null,featureSlot,weekSlot,grid,notices;
 const buttons=new Map();
 function mount(){
  const screen=q('#screen-daily');if(!screen)return false;
  if(root?.isConnected)return true;
  root=make('div','os-today');root.id='oneScreenToday';
  root.append(make('h1','os-sr','Dnes'));
  const main=make('div','os-main');featureSlot=make('div','os-feature-slot');weekSlot=make('div','os-week-slot');
  main.append(featureSlot,weekSlot);grid=make('div','os-grid');grid.setAttribute('aria-label','Další hry');notices=make('div','os-notices');
  const recovery=q('#tajenkaRecoveryNotice');if(recovery)root.append(recovery);
  root.append(main,grid,notices);screen.append(root);return true;
 }
 // Move the existing button so visual, keyboard and screen-reader order agree.
 function placeSpojky(){
  const entry=q('#spojkyWeeklyBtn');if(!entry)return;
  const anchor=entry.dataset.state==='complete'?notices:grid;
  if(entry.nextElementSibling===anchor)return;
  const focused=document.activeElement===entry;
  root.insertBefore(entry,anchor);
  if(focused)entry.focus({preventScroll:true});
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
  close.onclick=()=>{dismiss();buttons.get('team')?.focus({preventScroll:true});};
  action.onclick=()=>{window.PropletMonthlyCompetition.open('2026-12','standings');dismiss();};
  card.append(art,title,close,copy,action);root.append(card);monthlyNotice=card;
 }
 function reward(e){return text(e?.querySelector('.studio-xp,.tajenka-entry-reward'));}
 function read(){
  const hero=q('#screen-daily .daily-hero'),play=q('#playDailyBtn');if(!hero||!play)return null;
  const complete=hero.dataset.studioState==='complete'&&!hero.classList.contains('daily-special-selected');
  const daily=q('#studioDailyResult'),hasDaily=visible(daily),special=hero.classList.contains('daily-special-selected');
  const mainAction=complete&&hasDaily?'#studioDailyResult button':'#playDailyBtn';
  const target=q(mainAction),style=getComputedStyle(hero);
  const shortAction=complete||/výsledek/i.test(text(play))?'Výsledek':/pokračovat/i.test(text(play))?'Pokračovat':/načíst|zkusit/i.test(text(play))?'Zkusit znovu':'Hrát';
  const metrics=text(daily?.querySelector('.studio-result-metrics')).replace(/\s+·\s+/g,' - ');
  const meta=q('#dailyMeta'),metaDetails=meta?.children.length?[...meta.children].filter(e=>!e.classList.contains('studio-xp')).map(text).filter(Boolean).join(' - '):text(meta);
  const feature={key:'feature',title:text(q('#dailyHeroTitle'))||'Denní výzva',art:q('#studioDailyArt')?.getAttribute('src'),
   detail:complete?'✓ Hotovo':metaDetails,metrics:complete?metrics:'',
   reward:complete?'':reward(q('#dailyMeta')),action:shortAction,target:mainAction,disabled:!target||!!target.disabled,
   label:complete?'Denní výzva. Zobrazit výsledek. '+metrics:text(play),complete,special,
   colors:['--feature','--feature-ink','--feature-muted','--feature-action'].map(k=>style.getPropertyValue(k).trim())};
  feature.label=[feature.title,feature.detail,feature.metrics,feature.reward,complete?'Zobrazit výsledek':text(play)].filter(Boolean).join('. ');
  const tiles=[];
  if(special&&hasDaily)tiles.push({key:'daily-result',title:'Denní',detail:'✓ '+(daily.dataset.primaryMetric||metrics.split(' - ')[0]||'Hotovo'),art:'/rewards/printshop/symbol-daily.svg',target:'#studioDailyResult button',label:'Zobrazit výsledek Denní výzvy. '+metrics,kind:'daily-done'});
  else if(special)tiles.push({key:'daily-base',title:'Denní',detail:'Základní výzva',art:'/rewards/printshop/symbol-daily.svg',target:'#playDailyBtn',label:'Otevřít základní Denní výzvu',kind:'daily-choice'});
  const extra=q('#studioExtraCard'),tajenka=q('#tajenkaPreviewCard');
  if(visible(extra)){const detail=reward(extra)?'':text(extra.querySelector('p')?.lastElementChild);tiles.push({key:'extra',title:'Extra',detail:/^(?:✓\s*)?(?:Hotovo|Dokončeno)$/i.test(detail)?'✓ Hotovo':detail,reward:reward(extra),art:icon(extra),target:'#studioExtraCard>button',label:'Extra. '+separatedText(extra.querySelector('p'))+'. '+text(extra.querySelector('button')),kind:'extra'});}
  if(visible(tajenka)){
   const done=tajenka.classList.contains('completed'),archiveOnly=tajenka.classList.contains('tajenka-archive-only');
   const target=done?'#tajenkaPreviewCard [data-tajenka-recap]':'#tajenkaPreviewBtn';
   tiles.push({key:'tajenka',title:archiveOnly?'Tajenky':'Tajenka',editions:!archiveOnly&&!!q('#tajenkaPreviewCard [data-tajenka-editions]'),detail:archiveOnly?'Poslední vydání':done?'✓ Hotovo':/pokračovat/i.test(text(q(target)))?'Rozehráno':'',reward:done?'':reward(tajenka),art:icon(tajenka)||'/tajenka.svg',target,label:'Tajenka. '+text(q(target)),kind:'tajenka'});
  }
  const archiveResume=q('#axArchiveResume'),freeResume=q('#homeResumeCard');
  const newsTarget='#todayNewContentBanner #playTodayNewContentBtn';
  const newsButton=q(newsTarget),hasNews=visible(q('#todayNewContentBanner'))&&!!newsButton;
  const ordinaryResume=visible(freeResume)||(visible(archiveResume)&&freeResume?.dataset.diff&&!freeResume.hidden);
  const resume=!hasNews&&visible(archiveResume)?archiveResume:ordinaryResume?freeResume:null;
  const difficultyCount=document.querySelectorAll('#difficultyCards [data-play-free]').length;
  const free={key:'free',title:resume?'Rozehráno':'Volná hra',detail:resume?text(resume.querySelector('strong')).replace(/^Rozehráno:\s*/,'').replace(/^Rozehráno v Archivu\s*[:·]?\s*/,'Archiv: '):difficultyCount?difficultyCount+' obtížností':'',art:resume?icon(resume):'/difficulty/printshop/easy.webp',target:resume?'#'+resume.id:q('#axHomeFree .ax-card-action')?'#axHomeFree .ax-card-action':'.bottom-nav [data-nav="free"]',label:resume?separatedText(resume):'Volná hra. Vybrat obtížnost.',kind:complete?'free next':'free'};
  complete?tiles.unshift(free):tiles.push(free);
  // Extra has its own card. On crowded days the bottom bar already opens competitions.
  const archiveTarget='#axPlayArchive [data-archive-action="open"]',archive=q(archiveTarget);
  if(tiles.length<3||(!hasNews&&!archive))tiles.push({key:'team',title:'Soutěže',detail:'Týdenní a měsíční',art:'/assets/navigation/competitions-v1.webp',target:'.bottom-nav [data-nav="leaderboard"]',label:'Otevřít soutěže. Týdenní a měsíční soutěž.',kind:'team'});
  if(hasNews){
   const progress=newsButton.dataset.weeklyProgress,done=Number(newsButton.dataset.weeklyDone),total=Number(newsButton.dataset.weeklyTotal);
   const count=Number.isInteger(done)&&done>=0&&Number.isInteger(total)&&total>done;
   const detail=count?done+' / '+total:progress||'Hrát novinky';
   const label='Pondělní novinky. '+(progress?'Vybrat obtížnost. ':'Hrát novinky. ')+(count?done+' z '+total:progress||'');
   tiles.push({key:'monday-five',title:'Pondělní novinky',detail,label,choose:total>5||!!progress,art:'/assets/navigation/monday-five-v1.webp',target:newsTarget,kind:'archive weekly'});
  }else if(archive)tiles.push({key:'archive',title:'Archiv',detail:'800 desek',art:'/assets/archive/archive-letterpress-v2.webp',target:archiveTarget,label:'Archiv Propletu. Vybrat z 800 desek.',kind:'archive'});
  const week=[...document.querySelectorAll('#dailyWeekRhythm .daily-week-day')].map(e=>({day:text(e.querySelector('b')),art:e.querySelector('.daily-week-icon')?.getAttribute('src'),extra:e.querySelector('.daily-week-special-mark')?.getAttribute('src'),active:e.classList.contains('active')}));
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
  return {feature,tiles,week,pending,accountNotice:q('#screen-daily .account-progress-status')};
 }
 function image(src,cls){const img=make('img',cls);img.src=src;img.alt='';img.draggable=false;img.width=72;img.height=72;return img;}
 function button(model,cls){
  const needsProgress=['feature','extra','tajenka','daily-result','daily-base','monday-five'].includes(model.key)||(model.key==='free'&&/^#(?:homeResumeCard|axArchiveResume)$/.test(model.target));
  model={...model,disabled:!!model.disabled||unavailable(q(model.target),needsProgress)};
  let e=buttons.get(model.key);if(!e){e=make('button');e.type='button';e.dataset.osKey=model.key;buttons.set(model.key,e);}
  const signature=JSON.stringify(model);
  if(e.dataset.signature!==signature){
   e.className=cls+(model.kind?' os-'+model.kind.replace(/ /g,' os-'):'');e.disabled=!!model.disabled;
   let label=model.label||model.title;for(const detail of [model.detail,model.reward])if(detail&&!label.includes(detail))label+='. '+detail;
   e.setAttribute('aria-label',model.key==='monday-five'?model.label:label);
   if(model.key==='monday-five')e.setAttribute('aria-haspopup',model.choose?'dialog':'false');
   e.onclick=()=>{if(unavailable(q(model.target),needsProgress))return;if(model.key==='daily-base'){const ui=typeof dailySpecialUI==='function'?dailySpecialUI():null;if(!ui)return;ui.select('base');}run(model.target,needsProgress);};
   const copy=make('span','os-copy');copy.append(make('strong','os-title',model.title));
   if(model.detail)copy.append(make('span','os-detail',model.detail));
   const dailyHero = model.key === 'feature' && !model.special;
   if(model.reward && !dailyHero)copy.append(make('span','os-reward',model.reward));
   const children=[copy];if(model.art)children.push(image(model.art,'os-art'));
   const arrow=make('span','os-arrow',model.action?model.action+' →':'→');arrow.setAttribute('aria-hidden','true');
   if (dailyHero) {
    const footer = make('span','os-feature-footer');
    if (model.reward) footer.append(make('span','os-reward',model.reward));
    if (model.metrics) footer.append(make('span','os-metrics',model.metrics));
    footer.append(arrow); children.push(footer);
   } else children.push(arrow);
   e.replaceChildren(...children);
   if(model.colors)model.colors.forEach((v,i)=>e.style.setProperty(['--os-feature','--os-ink','--os-muted','--os-action'][i],v));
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
 let weekSignature='';
 function update(){
  raf=0;if(!ready)return;
  const model=read();if(!model||!mount())return;
  placeSpojky();
  reconcile(featureSlot,[button(model.feature,'os-feature')]);
  const focused=document.activeElement,wasWeekly=focused===buttons.get('monday-five'),wasArchive=focused===buttons.get('archive');
  reconcile(grid,model.tiles.map(tile));
  if(focused&&!focused.isConnected&&(wasWeekly||wasArchive)){
   const replacement=buttons.get(wasWeekly?'archive':'monday-five');
   if(replacement?.isConnected)replacement.focus({preventScroll:true});
  }
  updateMonthlyNotice();
  const ws=JSON.stringify(model.week);
  if(ws!==weekSignature){
   weekSignature=ws;weekSlot.replaceChildren();
   if(model.week.length){const week=make('button','os-week');week.type='button';week.setAttribute('aria-label','Týdenní rozvrh výzev. Otevřít přehled.');week.onclick=()=>{if(unavailable(q('#dailyWeekRhythm [role="button"]')))return;const ui=typeof dailySpecialUI==='function'?dailySpecialUI():null;if(ui?.openWeek)ui.openWeek(week);else run('#dailyWeekRhythm [role="button"]');};week.disabled=!q('#dailyWeekRhythm [role="button"]');
    for(const d of model.week){const day=make('span','os-day'+(d.active?' current':''));if(d.active)day.setAttribute('aria-current','date');day.append(make('b','',d.day));const icons=make('span','os-day-icons');if(d.art)icons.append(image(d.art,''));if(d.extra)icons.append(image(d.extra,''));day.append(icons);week.append(day);}const active=model.week.find(d=>d.active);if(active)week.setAttribute('aria-label','Týdenní rozvrh výzev. Dnes '+active.day+'. Otevřít přehled.');weekSlot.append(week);
   }
  }
  const weekButton=weekSlot.querySelector('button');if(weekButton)weekButton.disabled=unavailable(q('#dailyWeekRhythm [role="button"]'));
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
 window.addEventListener('pageshow',schedule);
 window.addEventListener('storage',event=>{if(event.key?.startsWith(announcementKey+':'))schedule();});
 window.addEventListener('resize',schedule,{passive:true});
 window.addEventListener('load',()=>{if(!ready&&typeof q('#playDailyBtn')?.onclick==='function')start();},{once:true});
 if(window.__PROPLET_CURRENT_UI_READY||document.documentElement.dataset.archiveReady==='1'||(document.readyState==='complete'&&typeof q('#playDailyBtn')?.onclick==='function'))start();
})();
