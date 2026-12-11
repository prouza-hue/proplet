/* Weekly competition: lazy, read-only API integration. Scoped styles; no observers. */
(()=>{'use strict';

const host=document.createElement('section');host.id='screen-weekly';host.className='screen';host.setAttribute('aria-label','Týdenní soutěž');document.querySelector('.app-footer').before(host);
const root=host.attachShadow({mode:'open'});
root.innerHTML=`
<link rel="stylesheet" href="/weekly-competition.css?v=weekly-press1">
<main class="wrap" id="competition">
  <header class="week-cover">
    <div class="cover-copy">
      <h1><span id="weekLabel"></span><span id="coverTitle" hidden></span></h1>
      <p id="coverSub">Týdenní soutěž týmů</p>
      <div id="coverStats" class="cover-stats"></div>
    </div>
    <div class="cover-art" aria-hidden="true"><img src="/assets/navigation/competitions-v1.webp" alt="" width="512" height="512" loading="lazy"></div>
  </header>
  <div class="toolbar">
    <nav class="tabs" role="tablist" aria-label="Týdenní soutěž">
      <button role="tab" aria-selected="true" aria-controls="week" id="weekTab">Pořadí</button>
      <button role="tab" aria-selected="false" aria-controls="medals" id="medalsTab">Celková zlata</button>
      <button role="tab" aria-selected="false" aria-controls="cabinet" id="cabinetTab">Trofeje</button>
    </nav>
    <div class="period"><div class="week-nav">
      <button type="button" id="previousWeek" aria-label="Předchozí týden">‹</button>
      <button type="button" id="nextWeek" aria-label="Následující týden">›</button>
    </div></div>
  </div>
  <section class="panel" role="tabpanel" id="week" aria-labelledby="weekTab">
    <div class="week-layout">
      <section class="sheet standings"><div class="section-head"><h2>Pořadí týmů</h2><small>Týmové XP</small></div><ol class="rank-list"></ol></section>
      <div id="teamCard"></div>
    </div>
    <details class="rules"><summary>Jak se soutěží</summary>
      <p>Rozhoduje součet týmových XP od pondělí do neděle podle českého času. Počítají se XP získané během členství v týmu. Bonus za pozvání kamaráda do soutěže nevstupuje.</p>
      <p>Zlato získá první tým. Při shodě na prvním místě ho získají všechny vítězné týmy. Za druhé a třetí místo se trofej neuděluje.</p>
      <p>Soutěží veřejné týmy. Odměna se připíše automaticky po uzavření týdne a nepřidává další XP.</p>
    </details>
  </section>
  <section class="panel sheet" role="tabpanel" id="medals" aria-labelledby="medalsTab" hidden>
    <div class="section-head"><h2>Pořadí týmů</h2><small>Vyhrané týdny</small></div>
    <ol id="medalList" class="rank-list"></ol>
  </section>
  <section class="panel" role="tabpanel" id="cabinet" aria-labelledby="cabinetTab" hidden>
    <div class="shelf-sheet"><div id="cabinetIntro"></div><div class="shelf" id="shelf"></div></div>
    <div class="cabinet-notes"><div id="goal"></div><div id="history"></div></div>
  </section>
</main>
<dialog id="detail" aria-labelledby="weeklyDetailTitle"><button class="close" aria-label="Zavřít detail">×</button><div id="detailBody"></div></dialog>`;

const $=s=>root.querySelector(s),assets=['/rewards/team-victories/first-imprint.webp','/rewards/team-victories/golden-party.webp','/rewards/team-victories/workshop-masters.webp','/rewards/team-victories/proplet-legend.webp'],names=['První otisk','Zlatá parta','Mistři dílny','Legendy Propletu'],thresholds=[1,3,10,25];let active='week';
function tab(id){active=id;$('.period').hidden=id!=='week';for(const x of ['week','medals','cabinet']){$('#'+x).hidden=x!==id;$('#'+x+'Tab').setAttribute('aria-selected',String(x===id));$('#'+x+'Tab').tabIndex=x===id?0:-1;}}
$('#weekTab').onclick=()=>{tab('week');load();};$('#medalsTab').onclick=()=>{tab('medals');load();};$('#cabinetTab').onclick=()=>{tab('cabinet');load();};
root.querySelector('.tabs').onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?'week':e.key==='End'?'cabinet':['week','medals','cabinet'][(['week','medals','cabinet'].indexOf(active)+(e.key==='ArrowLeft'?2:1))%3];tab(next);load();$('#'+next+'Tab').focus();};
function show(html){$('#detailBody').innerHTML=html;$('#detail').showModal();$('#detail .close').focus();}
$('#detail .close').onclick=()=>$('#detail').close();$('#detail').onclick=e=>{if(e.target===$('#detail')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Math.max(0,Number(v)||0),fmt=v=>num(v).toLocaleString('cs-CZ');
const profile=()=>{const p=getProfile();return p?.id&&p?.token?{...p}:null;};
const identity=p=>JSON.stringify([p?.id,p?.token,p?.familyCode]);
let selectedWeek=null,availableWeeks=[];
let data=null,sequence=0,inflight=null,loadedIdentity='';
const resourceTtl=30000,resourceCache=new Map(),resourceInflight=new Map();
let resourceEpoch=0;
function clearResources(){resourceEpoch++;resourceCache.clear();resourceInflight.clear();}
function cachedResource(key){const entry=resourceCache.get(key);return entry&&Date.now()-entry.at<resourceTtl?entry.value:null;}
function readResource(url,p,{force=false}={}){
 for(const [key,entry] of resourceCache)if(Date.now()-entry.at>=resourceTtl)resourceCache.delete(key);
 const key=identity(p)+':'+round().start+':'+url,entry=resourceCache.get(key);
 if(!force&&entry&&Date.now()-entry.at<resourceTtl)return Promise.resolve(entry.value);
 if(resourceInflight.has(key))return resourceInflight.get(key);
 if(force)resourceCache.delete(key);
 const epoch=resourceEpoch;
 const pending=api(url,{authProfile:p}).then(value=>{
  if(epoch===resourceEpoch&&identity(profile())===identity(p))resourceCache.set(key,{value,at:Date.now()});
  return value;
 }).finally(()=>{if(resourceInflight.get(key)===pending)resourceInflight.delete(key);});
 resourceInflight.set(key,pending);return pending;
}
function dayString(d){return d.toISOString().slice(0,10);}
function pragueMidnight(day){const wall=Date.parse(day+'T00:00:00Z');let t=wall;for(let i=0;i<3;i++){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(t));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));const local=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);t+=wall-local;}return t;}
function round(now=Date.now()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));const d=new Date(Date.UTC(+p.year,+p.month-1,+p.day));d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);const start=dayString(d);d.setUTCDate(d.getUTCDate()+7);return {start,end:dayString(d)};}
function weekLabel(w){
 const start=new Date(w.start+'T12:00:00Z'),end=new Date(w.end+'T12:00:00Z');
 end.setUTCDate(end.getUTCDate()-1);
 const crossesYear=start.getUTCFullYear()!==end.getUTCFullYear();
 const includeYear=crossesYear||end.getUTCFullYear()!==Number(round().start.slice(0,4));
 const monthDay=new Intl.DateTimeFormat('cs-CZ',{day:'numeric',month:'long',timeZone:'Europe/Prague'});
 const fullDate=includeYear?new Intl.DateTimeFormat('cs-CZ',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Prague'}):monthDay;
 if(!crossesYear&&start.getUTCMonth()===end.getUTCMonth())return start.getUTCDate()+'.–'+fullDate.format(end);
 return (crossesYear?fullDate:monthDay).format(start)+' – '+fullDate.format(end);
}
function updateCountdown(){
 const w=selectedWeek||round();
 $('#weekLabel').textContent=weekLabel(w);
 $('#weekLabel').hidden=active!=='week';
 $('#coverTitle').hidden=active==='week';
 $('#coverTitle').textContent=active==='medals'?'Celková zlata':'Týmová vitrína';
 $('#coverSub').textContent=active==='week'?(selectedWeek?'Konečné pořadí týmů':'Týdenní soutěž týmů'):active==='medals'?'Vítězství napříč týdny':'Trofeje za vyhrané týdny';
 const weeks=[round(),...availableWeeks.filter(w=>w.start<round().start)];
 const index=weeks.findIndex(item=>item.start===w.start);
 $('#previousWeek').disabled=index<0||index>=weeks.length-1;$('#nextWeek').disabled=index<=0;
 $('.week-nav').hidden=weeks.length<2;
 const {rankings,victories,competition}=data||{};
 const team=victories?.enabled?victories.team:null;
 const teamRanking=active==='medals'?competition?.goldTeams:rankings?.teams;
 const myResult=teamRanking?.find(row=>row.isMine);
 let stats='';
 if(active==='cabinet' && team){
   const gold=num(team.totalGold);
   $('#coverSub').textContent=team.name;
   stats=`<span><b>${fmt(gold)}</b> ${wonWeeksLabel(gold)}</span>`;
 }else if(active!=='cabinet' && myResult){
   $('#coverSub').textContent=selectedWeek&&active==='week'?myResult.name+' (konečné pořadí)':myResult.name;
   const score=active==='medals'?num(myResult.gold):num(myResult.xp);
   const unit=active==='medals'?wonWeeksLabel(score):'XP';
   stats=`<span><b>${fmt(myResult.rank)}.</b> místo</span><span><b>${fmt(score)}</b> ${unit}</span>`;
 }
 $('#coverStats').innerHTML=stats;
}
function wonWeeksLabel(count){
 if(count===1)return 'vyhraný týden';
 return count>=2&&count<=4?'vyhrané týdny':'vyhraných týdnů';
}
function selectWeek(delta){const weeks=[round(),...availableWeeks.filter(w=>w.start<round().start)],index=weeks.findIndex(w=>w.start===(selectedWeek||round()).start),next=weeks[index+delta];if(!next)return;selectedWeek=next.start===round().start?null:next;load();}
$('#previousWeek').onclick=()=>selectWeek(1);$('#nextWeek').onclick=()=>selectWeek(-1);
const retry='<button class="btn" data-retry>Zkusit znovu</button>';
function loading(){updateCountdown();$('#medalList').innerHTML='<li role="status">Načítám získaná zlata…</li>';for(const id of ['teamCard','cabinetIntro'])$('#'+id).innerHTML='<p role="status">Načítám soutěž…</p>';for(const id of ['shelf','goal','history'])$('#'+id).innerHTML='';$('.rank-list').innerHTML='';}
async function load(force=false){
 const p=profile(),owner=identity(p),week=selectedWeek?.start||'',key=owner+':'+(week||round().start)+':'+active;
 loadedIdentity=owner;
 if(!force&&inflight?.key===key)return inflight.promise;
 // Resource TTL is checked even when changing internal tabs or revisiting a week.
 const request=++sequence;data=null;loading();
 const summaryUrl='/api/team-victories/competition',victoryUrl='/api/team-victories';
 const resourceKey=url=>owner+':'+round().start+':'+url;
 const promise=(async()=>{
  const [r,v,c,h]=await Promise.allSettled([
   !week?readResource('/api/rankings/xp?period=week',p,{force}):Promise.resolve(null),
   p&&(!week||active==='cabinet')?readResource(victoryUrl,p,{force}):Promise.resolve(cachedResource(resourceKey(victoryUrl))),
   readResource(summaryUrl,p,{force:force&&(!week||active==='medals')}),
   week?readResource(summaryUrl+'?week='+encodeURIComponent(week)+'&includeSummary=false',p,{force}):Promise.resolve(null)
  ]);
  if(request!==sequence||owner!==identity(profile())||week!==(selectedWeek?.start||''))return;
  const summary=c.status==='fulfilled'&&c.value?.enabled?c.value:null;
  const history=h.status==='fulfilled'&&h.value?.enabled?h.value:null;
  data={competition:summary,profile:p,
   rankings:week?(history&&Array.isArray(history.teams)?{teams:history.teams}:null):r.status==='fulfilled'&&Array.isArray(r.value?.teams)?r.value:null,
   victories:v.status==='fulfilled'?v.value:null};
  if(summary?.weeks)availableWeeks=summary.weeks;
  render();
 })().finally(()=>{if(inflight?.request===request)inflight=null;});
 inflight={key,request,promise};return promise;
}
function render(){if(!data)return;updateCountdown();const {profile:p,rankings:r,victories:v}=data,team=v?.enabled?v.team:null,mine=r?.teams.find(t=>t.isMine),gold=num(team?.totalGold),privateTeam=team?.competitionEligible===false;
$('#cabinetTab').textContent=team?'Vitrína týmu':'Trofeje';
const goldRows=data.competition?.goldTeams;
$('.rank-list').innerHTML=r?(r.teams.length?rankRows(r.teams,false):'<li class="message">Zatím nejsou žádné týmové výsledky.</li>'):`<li class="message">Pořadí se nepodařilo načíst. ${retry}</li>`;
if(team){
 const description=privateTeam?'Tým je soukromý. Do veřejné soutěže se zatím nezapojuje.':!mine?(r?'Tým zatím nemá v tomto kole zaznamenané skóre.':'Týmové skóre se teď nepodařilo načíst.'):'';
 $('#teamCard').innerHTML=`<article class="card team member"><h2>${esc(team.name)}</h2><p class="team-gold"><img src="/rewards/team-victories/weekly-gold.svg" alt=""> Získaná zlata <b>${fmt(gold)}</b></p>${description?`<p>${description}</p>`:''}<div class="actions"><button class="btn primary" ${privateTeam?'data-settings':'data-play'}>${privateTeam?'Nastavení týmu':'Hrát za tým'} →</button></div></article>`;
}else if(p&&v?.enabled!==true){
 $('#teamCard').innerHTML=`<article class="card team"><h2>Týmová vitrína není dostupná</h2><p>${v?.reason==='non-production'?'V tomto náhledu se skutečné týmové trofeje nenačítají.':'Údaje týmu se nepodařilo načíst. Zkus to prosím znovu.'}</p>${retry}</article>`;
}else{
 $('#teamCard').innerHTML=`<article class="card team join"><div><h2>Hrát za tým</h2><p>Za vítězný týden získá tým zlato.</p></div><button class="btn primary" ${p?'data-join':'data-account'}>${p?'Přidat se k týmu':'Vytvořit účet'} →</button></article>`;
}
$('#teamCard').hidden=!!selectedWeek;
$('#medalList').innerHTML=goldRows?(goldRows.length?rankRows(goldRows,true):'<li class="message">Zatím nebylo uděleno žádné zlato.</li>'):`<li class="message">Celkové pořadí se nepodařilo načíst. ${retry}</li>`;
$('#cabinetIntro').innerHTML=team?`<h2 class="visually-hidden">Trofeje týmu ${esc(team.name)}</h2>`:p&&v?.enabled!==true?`<p>Týmovou vitrínu se nepodařilo načíst. Získané trofeje se teď nezobrazují.</p>${retry}`:'';
$('#shelf').innerHTML=p&&v?.enabled!==true?'':names.map((n,i)=>`<button class="trophy ${team&&gold<thresholds[i]?'locked':''}" data-trophy="${i}"><img src="${assets[i]}" alt=""><strong>${n}</strong><small class="${gold>=thresholds[i]?'earned':''}">${gold>=thresholds[i]?'✓ Získáno':thresholds[i]+' vítězství'}</small></button>`).join('');
const goal=team?.nextMilestone;
$('#goal').innerHTML=goal?`<article class="card goal"><img src="${assets[thresholds.indexOf(num(goal.threshold))]||assets[3]}" alt=""><div><h3>Další trofej: ${esc(goal.name)}</h3><p>Máte ${fmt(gold)} z ${fmt(goal.threshold)} týmových vítězství.</p><div class="track" role="progressbar" aria-label="${esc(goal.name)}" aria-valuenow="${gold}" aria-valuemin="0" aria-valuemax="${num(goal.threshold)}"><i style="width:${Math.min(100,gold/Math.max(1,num(goal.threshold))*100)}%"></i></div></div></article>`:'';
$('#history').innerHTML=team?'<div class="section-head"><h2>Vyhrané týdny</h2></div>'+(v.history?.length?'<ul class="history">'+v.history.map(a=>`<li><span>${esc(weekLabel({start:a.weekStart,end:a.weekEnd}))}<br><small>${fmt(a.xp)} týmových XP</small></span><b>${a.sharedFirst?'Sdílené ':''}1. místo</b></li>`).join('')+'</ul>':'<p>První vítězný týden teprve přijde.</p>'):'';
}
function rankRows(teams,medals){
 const top=teams.reduce((max,t)=>Math.max(max,num(medals?t.gold:t.xp)),0);
 return teams.map(t=>{
   const value=num(medals?t.gold:t.xp),first=num(t.rank)===1;
   const place=first&&!medals?'<img src="/rewards/team-victories/weekly-gold.svg" alt="1. místo">':fmt(t.rank)+'.';
   const members=!medals&&Number.isFinite(t.memberCount)?`<small>${window.PropletRankings.teamMemberCount(t.memberCount)}</small>`:'';
   const measure=medals?`<img class="gold-icon" src="/rewards/team-victories/weekly-gold.svg" alt="Zlata"> ${fmt(value)}`:`${fmt(value)} <small>XP</small>`;
   return `<li class="${t.isMine?'mine':''}" data-rank="${num(t.rank)}"><span class="pos">${place}</span><div class="team-name"><strong>${esc(t.name)}</strong>${t.isMine?'<span class="mine-label">váš tým</span>':''}${members}</div><span class="xp">${measure}<span class="score-rule" aria-hidden="true"><i style="width:${top?100*value/top:0}%"></i></span></span></li>`;
 }).join('');
}

root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-close'))$('#detail').close();if(b.dataset.tab)tab(b.dataset.tab);if(b.hasAttribute('data-retry'))load(true);if(b.hasAttribute('data-trophy')){const i=Number(b.dataset.trophy),earned=num(data?.victories?.team?.totalGold)>=thresholds[i];show(`<img class="art" src="${assets[i]}" alt=""><h2 id="weeklyDetailTitle">${names[i]}</h2><p>${['První společná výhra zanechá stopu.','Třikrát první. To už se parta nezapře.','Deset vítězných týdnů. V dílně to šlape.','Pětadvacetkrát na vrcholu. Tohle už se jen tak nezapomene.'][i]}</p><p><strong>${earned?'✓ Získáno. ':''}Za ${thresholds[i]===1?'první týmové vítězství':thresholds[i]===3?'tři týmová vítězství':thresholds[i]+' týmových vítězství'}.</strong></p><button class="btn" data-close>Zpět do vitríny</button>`);}if(b.hasAttribute('data-play'))show('<h2 id="weeklyDetailTitle">Na co máš chuť?</h2><p>XP z odehraných desek pomáhají týmu.</p><button class="btn primary" data-route="daily">Denní výzva →</button><button class="btn" style="margin-top:10px" data-route="free">Volná hra →</button>');if(b.dataset.route){$('#detail').close();nav(b.dataset.route);}if(b.hasAttribute('data-account'))openProfileModal('create');if(b.hasAttribute('data-join'))openTeamMembershipModal();if(b.hasAttribute('data-settings'))openFamilyLeagueModal();});
tab('week');ROUTE_SCREENS.add('weekly');
function openWeekly(panel='week'){tab(['week','cabinet','medals'].includes(panel)?panel:'week');nav('weekly');}
// Same four-view navigation as Pořadí; the weekly data/render owner stays here.
const navigationCss=document.createElement('link');navigationCss.rel='stylesheet';navigationCss.href='/ranking-navigation.css?v=competition-ui1';root.prepend(navigationCss);
function mountRankingNavigation(){window.PropletRankings?.mountViewNavigation($('#competition'),{selected:'weekly',onSelect:view=>{if(view==='weekly'){if(active!=='week'){tab('week');load();}return;}rankingsOrchestration().openView(view);}});}
mountRankingNavigation();

document.addEventListener('proplet:screen-changed',e=>{if(e.detail.screen==='weekly'){document.querySelector('.bottom-nav [data-nav="leaderboard"]')?.classList.add('active');mountRankingNavigation();updateCountdown();load();}else if($('#detail').open)$('#detail').close();});
function accountChanged(){sequence++;clearResources();selectedWeek=null;availableWeeks=[];data=null;loadedIdentity=identity(profile());inflight=null;if($('#detail').open)$('#detail').close();loading();if(currentScreen==='weekly')load(true);}
document.addEventListener('proplet:account-changed',accountChanged);
document.addEventListener('proplet:profile-refreshed',()=>{if(loadedIdentity&&loadedIdentity!==identity(profile()))accountChanged();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&currentScreen==='weekly'){updateCountdown();load();}});
window.PropletWeeklyCompetition={open:openWeekly};
document.addEventListener('proplet:ready',()=>{if(new URLSearchParams(location.search).get('open')==='weekly')openWeekly();},{once:true});
})();
