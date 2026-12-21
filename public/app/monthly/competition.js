/* Monthly quality scores and eligible game XP are supplied by the server ledger, never local progress. */
(()=>{'use strict';
const host=document.createElement('section');host.id='screen-monthly';host.className='screen';host.setAttribute('aria-label','Měsíční soutěž');document.querySelector('.app-footer').before(host);
const root=host.attachShadow({mode:'open'});
root.innerHTML='<link rel="stylesheet" href="/ranking-navigation.css?v=press-ui4124r2"><link rel="stylesheet" href="/monthly-competition.css?v=weekly-press1"><div class="wrap"><div id="navigation"></div><p id="scenarioNotice" class="notice" hidden></p><div class="month-toolbar"><div class="month-head"><div class="month-cover"><div class="month-copy"><h2 id="monthLabel">Měsíční soutěž</h2><p class="edition-only season-name">Měsíční soutěž jednotlivců</p><div id="editionStats" class="edition-only"></div><span class="status" id="status"></span></div><button type="button" id="monthCrown" class="edition-only month-crown" data-award-rank="1"></button></div><div class="month-nav"><button type="button" id="previousMonth" aria-label="Předchozí měsíc">‹</button><button type="button" id="nextMonth" aria-label="Následující měsíc">›</button></div></div><nav class="monthly-panels" aria-label="Měsíční soutěž"><button type="button" data-monthly-panel="standings" aria-pressed="true">Pořadí</button><button type="button" class="edition-only jump-round" data-jump-round>Toto kolo</button><button type="button" data-monthly-panel="awards" aria-pressed="false">Odměny</button></nav></div><div id="content" aria-live="polite" aria-busy="false"></div></div><dialog id="awardDetail" aria-labelledby="awardDetailTitle"><button type="button" id="awardDetailClose" data-close-award aria-label="Zavřít detail odznaku">×</button><div id="awardDetailBody"></div></dialog>';
const $=s=>root.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Math.max(0,Number(v)||0),fmt=v=>num(v).toLocaleString('cs-CZ',{maximumFractionDigits:1});
const tieCopy={dailyPoints:'Rozhodly body z Denních výzev',cleanCount:'Rozhodl počet čistých řešení',hintCount:'Rozhodl nižší počet nápověd',verifiedTime:'Rozhodl ověřený čas',draw:'Rozhodl závěrečný los',pendingDraw:'Shoda, čeká na závěrečný los'};
const legacyScoring=()=>data?.scoringVersion===1||data?.rulesVersion==='monthly-basic-v1';
const qualityScoringV2=()=>data?.scoringVersion===2||data?.rulesVersion==='monthly-quality-v2';
const tieLabel=r=>r?.drawPending?tieCopy.pendingDraw:tieCopy[r?.tieBreakReason]||'';
const pointUnit=value=>{const n=num(value);return !Number.isInteger(n)?'bodu':n===1?'bod':n>=2&&n<=4?'body':'bodů';};
const pointLabel=value=>`${fmt(value)} ${pointUnit(value)}`;
const countedDaysLabel=value=>{const n=num(value);return `${fmt(n)} ${n===1?'započtený den':n>=2&&n<=4?'započtené dny':'započtených dnů'}`;};
const profile=()=>{const p=getProfile();return p?.id&&p?.token?{...p}:null;};
const identity=p=>JSON.stringify([p?.id,p?.token]);
const clockNow=()=>typeof monthlyPreviewNow==='function'?monthlyPreviewNow():new Date();
const pragueMonth=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit'});
const pragueHour=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Prague',hour:'2-digit',hourCycle:'h23'});
const currentMonth=()=>{const p=Object.fromEntries(pragueMonth.formatToParts(clockNow()).map(x=>[x.type,x.value]));return p.year+'-'+p.month;};
// The server also enforces the first season. October is an upcoming November view.
const latestMonth=()=>[currentMonth(),'2026-11'].sort().at(-1);
const requestedScenario=new URLSearchParams(location.search).get('monthlyScenario');
const isolatedScenario=['upcoming','empty','under20','over20','ties','provisional','closed'].includes(requestedScenario)?requestedScenario:null;
let month=latestMonth(),monthSelected=false,data=null,sequence=0,inflight=null,loadedAt=0,loadedKey='',expanded=false,showBreakdown=false;
const linkParams=new URLSearchParams(location.search);
const availableMonth=key=>/^\d{4}-(0[1-9]|1[0-2])$/.test(key) && key>='2026-11' && key<=latestMonth();
let panel=linkParams.get('panel')==='awards'?'awards':'standings';
let catalog=null,catalogState='idle',catalogPromise=null,awardOpener=null,detailRequest=0;
let calendarMonth=latestMonth(),catalogMonth=null,rolloverTimer;
function monthLabel(value){return new Date(value+'-15T12:00:00Z').toLocaleDateString('cs-CZ',{month:'long',year:'numeric',timeZone:'Europe/Prague'});}
function dateLabel(value){return new Date(String(value).slice(0,10)+'T12:00:00Z').toLocaleDateString('cs-CZ',{day:'numeric',month:'numeric',timeZone:'Europe/Prague'});}
function closeLabel(value){const d=new Date(value);return Number.isNaN(d.valueOf())?'':d.toLocaleString('cs-CZ',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Prague'});}
function shiftMonth(value,delta){const d=new Date(value+'-15T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,7);}
function mountNavigation(){window.PropletRankings?.mountViewNavigation($('#navigation'),{selected:'monthly',onSelect:view=>{if(view!=='monthly')rankingsOrchestration().openView(view);}});}
function isDecemberEditions(){
 return month==='2026-12' && data?.month==='2026-12' && data.enabled===true && (data.scoringVersion===4 || data.rulesVersion==='monthly-editions-v4');
}
function updateHeading(key=month){
 const label=monthLabel(key), title=label.charAt(0).toUpperCase()+label.slice(1);
 const [name,year]=title.split(' ');
 host.setAttribute('data-season',key);
 host.setAttribute('data-palette',catalog?.collections?.[key]?.palette||'');
 host.setAttribute('data-editions',String(isDecemberEditions() && key===month));
 host.setAttribute('data-panel',panel);
 $('#monthLabel').innerHTML=esc(name)+' <small>'+esc(year)+'</small>';
 const crown=$('#monthCrown'), king=awardFor(key,1);
 crown.hidden=!king;
 if(king){
   crown.setAttribute('data-award-month',key);
   crown.setAttribute('aria-label','Prohlédnout odznak '+king.title);
   const img=crown.firstElementChild;
   if(!img||img.getAttribute('src')!==king.asset)crown.innerHTML=`<img src="${esc(king.asset)}" alt="">`;
 }else{
   crown.innerHTML='';
   crown.setAttribute('data-award-month','');
   crown.setAttribute('aria-label','');
 }
 const sameMonth=data?.enabled && loadedKey===key+':'+identity(profile());
 const me=sameMonth && profile() && data.me;
 $('#editionStats').innerHTML=me && (num(me.rank)||data.status!=='closed')
   ? `<span>${num(me.rank)?`<strong>${fmt(me.rank)}.${me.drawPending?'*':''}</strong> místo`:'Zatím bez umístění'}</span><span><strong>${fmt(me.points)}</strong> ${pointUnit(me.points)}</span>`
   : '';
 $('#previousMonth').disabled=month<='2026-11';
 $('#nextMonth').disabled=month>=latestMonth();
 $('.month-nav').hidden=latestMonth()<='2026-11';
}
function loading(){if(panel==='awards'){renderAwards();return;}updateHeading();$('#status').textContent='';$('#content').setAttribute('aria-busy','true');$('#content').innerHTML='<p class="loading" role="status">Načítám měsíční pořadí…</p>';}
function failure(){data=null;updateHeading();refreshAwardOwnership();if(panel==='awards'){renderAwards();return;}$('#content').setAttribute('aria-busy','false');$('#status').textContent='';$('#content').innerHTML=`<div class="error"><h3>${navigator.onLine===false?'Jsi offline':'Pořadí se nepodařilo načíst'}</h3><p>${navigator.onLine===false?'Pořadí a potvrzené body načteme po připojení. Rozehranou výzvu můžeš dokončit i offline.':'Potvrzené body zůstávají na serveru. Zkus to prosím znovu.'}</p><button class="text-button" data-retry>Zkusit znovu</button></div>`;}
let staleScores=false;
const confirmedStoryAwards=new Set();
function refreshVisibleScores(){
 if(staleScores&&!inflight&&currentScreen==='monthly'&&panel==='standings'&&!document.hidden&&navigator.onLine!==false)load();
}
function invalidateScores(){
 if(!data&&!inflight)return;
 if(staleScores)return;
 staleScores=true;
 // Coalesce a batch of offline confirmations. Only refresh a visible table.
 Promise.resolve().then(refreshVisibleScores);
}
async function load(force=false){
 const p=profile(),key=month+':'+identity(p);
 if(!force&&inflight?.key===key)return inflight.promise;
 if(!force&&data&&loadedKey===key&&Date.now()-loadedAt<30000&&(!staleScores||panel!=='standings')){render();return;}
 staleScores=false;
 const request=++sequence;
 loading();
 const requestedMonth=month;
 const promise=(async()=>{
   try{
     const value=await api('/api/competition/monthly?month='+encodeURIComponent(requestedMonth)+(isolatedScenario?'&scenario='+encodeURIComponent(isolatedScenario):''),{authProfile:p});
     if(request!==sequence||key!==month+':'+identity(profile()))return;
     data=value;loadedAt=Date.now();loadedKey=key;render();
   }catch{if(request===sequence&&key===month+':'+identity(profile()))failure();}
 })().finally(()=>{
   if(inflight?.request===request){inflight=null;refreshVisibleScores();}
 });
 inflight={key,request,promise};
 return promise;
}
function publishedAwards(key){
 const items=catalog?.collections?.[key]?.awards;
 if(!availableMonth(key)||!Array.isArray(items))return [];
 return items.filter(item=>item&&[1,2,3].includes(item.rank)&&typeof item.title==='string'&&typeof item.asset==='string'&&item.asset.startsWith('/rewards/monthly/'));
}
function awardFor(key,rank){return publishedAwards(key).find(item=>item.rank===num(rank));}
function awardImageButton(key,rank,className='award-thumb'){const award=awardFor(key,rank);if(!award)return '';return `<button type="button" class="${className}" data-award-month="${key}" data-award-rank="${num(rank)}" aria-label="Zobrazit odznak ${esc(award.title)}"><img src="${esc(award.asset)}" alt="${esc(award.character||award.title)}"></button>`;}
function rowMeta(r){if(legacyScoring()||!Number.isFinite(r.dailyPoints)||!Number.isFinite(r.otherPoints))return esc(countedDaysLabel(r.countedDays));const days=Math.min(20,num(r.countedDays));return `<span class="row-daily">${num(r.dailyPoints)>0?`<span>Denní výzvy: ${pointLabel(r.dailyPoints)}</span><span class="row-days">${fmt(days)} z 20 dnů</span>`:'<span>Zatím bez Denní výzvy</span>'}</span><span class="row-other">Další hraní: ${pointLabel(r.otherPoints)}</span>`;}
function row(r,mine=false,key=month){
 if(isDecemberEditions() && key==='2026-12')return editionRow(r,mine);
 if(key===month)return editionRow(r,mine,true);
 const rank=num(r.rank),pending=r.drawPending===true,art=pending?'':awardImageButton(key,rank),reason=tieLabel(r);return `<li class="${mine?'mine':''}"><span class="rank"><span class="rank-number" aria-label="${pending?'Předběžně ':''}${fmt(rank)}. místo">${fmt(rank)}.${pending?'*':''}</span>${art}</span><div class="player-name">${esc(r.name||'Propletač')}${mine?'<small>ty</small>':''}</div><span class="points">${fmt(r.points)}<small>${pointUnit(r.points)}</small></span><div class="player-meta"${showBreakdown?'':' hidden'}>${rowMeta(r)}</div>${reason?`<span class="tie-reason">${esc(reason)}</span>`:''}</li>`;}

function loadCatalog(recheckMissing=false){
 if(catalogPromise)return catalogPromise;
 const season=latestMonth();
 if(catalogState==='ready' && catalogMonth===season && !(recheckMissing&&!publishedAwards(month).length))return Promise.resolve(catalog);
 if(!catalog)catalogState='loading';
 catalogPromise=(async()=>{
   try{
     const response=await fetch('/rewards/monthly/collections.json?v=weekly-press1',{cache:'no-cache'});
     if(!response.ok)throw new Error('catalog');
     const value=await response.json();
     if(!value?.collections||typeof value.collections!=='object'||Array.isArray(value.collections))throw new Error('catalog');
     catalog=value;catalogState='ready';catalogMonth=season;
   }catch{
     catalogState=catalog?'ready':'error';
   }finally{
     catalogPromise=null;
     if(currentScreen==='monthly'){
       if(panel==='awards')renderAwards();
       else if(data)render();
       else updateHeading();
     }
   }
   return catalog;
 })();
 return catalogPromise;
}
function ownedAward(key,rank){return data?.enabled===true&&data?.scenarioViewer!==true&&Array.isArray(data.badges)&&data.badges.some(b=>b.month===key&&num(b.rank)===num(rank));}
function refreshAwardOwnership(){if(!awardOpener||!$('#awardDetail').open)return;const label=$('#awardDetailOwnership'),text=ownedAward(awardOpener.key,awardOpener.rank)?'✓ Získáno':'Náhled odznaku';if(label&&label.textContent!==text)label.textContent=text;}
function syncPanels(){for(const button of root.querySelectorAll('[data-monthly-panel]'))button.setAttribute('aria-pressed',String(button.dataset.monthlyPanel===panel));}
function syncIsolationNotice(){const snapshot=data?.scenarioViewer===true&&typeof data?.isolatedScenario==='string',live=data?.isolated===true&&!snapshot;$('#scenarioNotice').hidden=!snapshot&&!live;$('#scenarioNotice').textContent=snapshot?'Izolovaný scénář · ukázkoví hráči. Body a odznaky se nikomu nepřipisují.'+(data.onlineBackend===false?' Online soutěžní databáze není připojená.':''):live?'Izolovaná testovací soutěž · skutečné výsledky z testovací databáze. Produkční pořadí ani odznaky se nemění.':'';}
function renderAwards(){syncPanels();updateHeading();const sameMonth=data?.enabled && loadedKey===month+':'+identity(profile());$('#status').textContent=sameMonth&&data.status==='closed'?'Konečné výsledky':'';$('#content').setAttribute('aria-busy',String(catalogState==='loading'));syncIsolationNotice();if(catalogState==='idle'){loadCatalog();return;}if(catalogState==='loading'){$('#content').innerHTML='<p class="loading" role="status">Načítám odznaky…</p>';return;}if(catalogState==='error'){$('#content').innerHTML='<div class="error"><h3>Odznaky se nepodařilo načíst</h3><p>Zkus to prosím znovu. Pořadí můžeš dál procházet.</p><button type="button" class="text-button" data-retry-catalog>Zkusit znovu</button></div>';return;}const items=publishedAwards(month);if(!items.length){$('#content').innerHTML='<p class="empty">Kolekci odměn pro tento měsíc připravujeme.</p>';return;}$('#content').innerHTML=`<div class="collection-grid">${items.map(award=>`<button type="button" class="collection-award" data-award-month="${month}" data-award-rank="${award.rank}" aria-label="Zobrazit odznak ${esc(award.title)}"><img src="${esc(award.asset)}" alt="${esc(award.character)}"><strong>${esc(award.title)}</strong><span>${award.rank}. místo</span><small class="${ownedAward(month,award.rank)?'owned':''}">${ownedAward(month,award.rank)?'✓ Získáno':'Náhled odznaku'}</small></button>`).join('')}</div><p class="collection-note">${sameMonth?(legacyScoring()?'Při shodě získá stejný odznak každý na daném místě. ':data.status==='closed'?'Odznaky získali hráči na 1., 2. a 3. místě. ':'Po uzávěrce získají odznak tři různí hráči na 1., 2. a 3. místě. '):''}Odznaky nepřidávají XP.</p>`;}
function selectPanel(next){if(!['standings','awards'].includes(next))return;panel=next;closeAward();syncPanels();if(panel==='awards'){renderAwards();loadCatalog();}else if(!staleScores&&data&&loadedKey===month+':'+identity(profile()))render();else{loading();load();}}
async function showAward(key,rank,opener){const request=++detailRequest,sourcePanel=panel;await loadCatalog();const award=awardFor(key,rank);if(!award||request!==detailRequest||currentScreen!=='monthly'||panel!==sourcePanel)return;awardOpener={element:opener,key,rank};$('#awardDetailBody').innerHTML=`<img class="detail-art" src="${esc(award.asset)}" alt="${esc(award.character)}"><h2 id="awardDetailTitle">${esc(award.title)}</h2><p class="award-quote">„${esc(award.quote)}“</p><p class="award-condition">Za ${award.rank}. místo v měsíční soutěži (${esc(monthLabel(key))})</p><p id="awardDetailOwnership" class="award-ownership" aria-live="polite">${ownedAward(key,rank)?'✓ Získáno':'Náhled odznaku'}</p>`;if(!$('#awardDetail').open)$('#awardDetail').showModal();$('#awardDetailClose').focus();}
function closeAward(){detailRequest++;if($('#awardDetail').open)$('#awardDetail').close();}
$('#awardDetail').addEventListener('close',()=>{if(awardOpener){const target=awardOpener.element?.isConnected?awardOpener.element:root.querySelector(`[data-award-month="${awardOpener.key}"][data-award-rank="${awardOpener.rank}"]`)||[...root.querySelectorAll('[data-monthly-panel]')].find(button=>button.dataset.monthlyPanel===panel);target?.focus({preventScroll:true});}awardOpener=null;});
$('#awardDetail').addEventListener('click',event=>{if(event.target!==$('#awardDetail'))return;const rect=event.target.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeAward();});
function personal(me,p,status){if(!p)return '<article class="personal"><p>Přihlas se pro svoje body a pořadí.</p><button class="primary" data-account>Uložit postup</button></article>';
const legacy=legacyScoring(),points=num(me?.points),days=Math.min(20,num(me?.countedDays)),valid=num(me?.validDays),rank=num(me?.rank),pending=!legacy&&me?.drawPending===true,hasBreakdown=!legacy&&Number.isFinite(me?.dailyPoints)&&Number.isFinite(me?.otherPoints),reason=legacy?'':tieLabel(me);
return `<article class="personal"><div class="personal-top"><div><h3>Tvoje body</h3><div class="personal-score"><strong>${fmt(points)}</strong><span>/ ${legacy?'2 400':'2 500'} bodů</span></div></div><div class="personal-rank">${rank?fmt(rank)+'.'+(pending?'*':'')+' místo':'—'}<small>${pending?'čeká na los':rank?(legacy&&me?.sharedRank?'společné umístění':''):status==='closed'?'bez výsledku':'zatím bez výsledku'}</small></div></div>${hasBreakdown?`<dl class="score-breakdown"><div><dt>Denní výzvy</dt><dd>${fmt(me.dailyPoints)} <small>/ 2 000</small></dd></div><div><dt>Další hraní</dt><dd>${fmt(me.otherPoints)} <small>/ 500</small></dd></div></dl>`:''}<div class="progress"><div class="progress-label"><span>Započtené dny <strong>${days} / 20</strong></span>${valid>20?`<small>z ${fmt(valid)} dnů</small>`:''}</div><div class="track" role="progressbar" aria-label="Započtené dny" aria-valuenow="${days}" aria-valuemin="0" aria-valuemax="20"><i style="width:${days/20*100}%"></i></div></div>${reason?`<p class="personal-tie">${esc(reason)}</p>`:''}</article>`;}
function daysDetail(me){if(legacyScoring()){const days=Array.isArray(me?.days)?me.days:[];return days.length?`<details class="details"><summary>Rozpis tvých dnů</summary><ul class="days">${days.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(d=>`<li class="${d.counted?'':'excluded'}"><span>${esc(dateLabel(d.date))}<small>${num(d.points)===120?'Bez nápovědy':'S nápovědou'}${d.counted?', započteno':', mimo nejlepší dvacítku'}</small></span><b>${fmt(d.points)} bodů</b></li>`).join('')}</ul></details>`:'';}const days=Array.isArray(me?.days)?me.days:[],hasOther=Number.isFinite(me?.otherEarnedXp);if(!days.length&&!hasOther)return '';return `<details class="details"><summary>Rozpis tvých bodů</summary>${days.length?`<p>Každý den: dokončení + samostatnost + ověřená rychlost. Tučný součet patří do nejlepší dvacítky.</p><ul class="days">${days.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(d=>{const independence=Number.isFinite(d.independencePoints)?d.independencePoints:Number.isFinite(d.cleanPoints)&&Number.isFinite(d.hintPoints)?d.cleanPoints+d.hintPoints:null,components=Number.isFinite(d.completionPoints)&&Number.isFinite(independence)&&Number.isFinite(d.speedPoints);return `<li class="${d.counted?'':'excluded'}"><span>${esc(dateLabel(d.date))}<small>${d.clean===true?'Čisté řešení':`${fmt(d.hints)} ${num(d.hints)===1?'nápověda':num(d.hints)>=2&&num(d.hints)<=4?'nápovědy':'nápověd'}`}${d.counted?', započteno':', mimo nejlepší dvacítku'}${d.provisional===true?' (předběžné)':''}</small>${components?`<small class="day-components">${fmt(d.completionPoints)} + ${fmt(independence)} + ${fmt(d.speedPoints)}${d.verifiedTimeMs==null?' (čas neověřen)':''}</small>`:''}</span><b>${fmt(d.points)} bodů</b></li>`;}).join('')}</ul>`:''}${hasOther?`<p class="other-detail"><strong>Další hraní: ${fmt(me.otherPoints)} bodů</strong><br>${fmt(me.otherEarnedXp)} získaných herních XP. Započítáme nejvýše 6 000 XP, 12 XP = 1 bod, zaokrouhleno na desetinu.</p>`:''}</details>`;}
// Zápletka has edition points in December only. The server date and the
// published rate must agree, including when a newer client reads old results.
function zapletkaRate(){
 return isDecemberEditions()&&data.competitionDate>='2026-12-24'&&data.scoring?.editionRates?.zapletka===20
   ? data.scoring.editionRates.zapletka : 0;
}
function editionLimits(){
 const published=!!zapletkaRate();
 return {
   editions:published?num(data.scoring.editionMax)||1240:1060,
   total:published?num(data.scoring.totalMax)||3830:3650
 };
}
function zapletkaRewards(){
 return '<p><strong>První výhra v Zápletce.</strong> Za každou partii získáš na účet odměnu jednou. V sadě Na pohodu je to 100 XP, v sadě Pro pokročilé 150 XP a v sadě Pro mistry 200 XP. Nápověda ani předčasná výhra odměnu nesníží. Doplnění slov po výhře už další XP nepřidá. Do Dalšího hraní se XP započtou v měsíci, kdy server výhru potvrdí.</p>';
}
function additionalPlayRules(){
 const includeStory=data?.enabled===true&&data.month===month&&month>='2027-01';
 const catalogue=includeStory?'Extra, Tajenky, Spojek, Zápletky a volné hry včetně nových desek z Archivu':'Extra, Tajenky a volné hry včetně nových desek z Archivu';
 return '<p><strong>Další hraní až za 500 bodů.</strong> Započítáme XP za první dohrání ostatních desek v daném měsíci. Patří sem odměny z '+catalogue+'. Klidný režim u těchto her nevadí. Nejvýše 6 000 XP dělíme 12 a zaokrouhlujeme na desetinu bodu. Základní Denní výzva, trénink, úvodní desky, opakování ani převedená odměna za již splněnou desku sem nepatří. Bonusová slova a odměny za záchranu série se také nepočítají. Celkem můžeš získat 2 500 bodů (80 % Denní výzvy, 20 % další hraní). Celoživotní XP, založení účtu, pozvánky, patronství ani jiné neherní odměny se nepočítají.</p>'+(includeStory?zapletkaRewards():'');
}
function rules(){if(legacyScoring())return '<details class="details"><summary>Pravidla a odznaky</summary><p>Pro tento měsíc platí původní pravidla: první platné dokončení základní Denní výzvy v den vydání přidá 100 soutěžních bodů a dalších 20 bez nápovědy. Počítá se nejlepších 20 dnů, nejvýše 2 400 bodů.</p><p>Rychlost ani XP nerozhodují. Extra, Tajenka, volná hra, Archiv, trénink a opakování soutěžní body nepřidávají.</p><p>Měsíc se řídí českým časem (Europe/Prague). Po konci měsíce následuje 48 hodin na kontrolu výsledků a reklamace. Do uzávěrky je pořadí předběžné a přijímáme platná offline dokončení z dne vydání. Po uzávěrce je možná pouze výslovná administrátorská oprava.</p><p>Při shodě platí společná místa, například 1–1–3. Každý na prvním, druhém a třetím místě získá měsíční odznak. Odznaky nepřidávají XP.</p></details>';const endDate=data?.endDate||shiftMonth(month,1)+'-01',end=data?.endsAt?closeLabel(data.endsAt):dateLabel(endDate)+' 00:00',close=data?.closesAt?closeLabel(data.closesAt):dateLabel(endDate.slice(0,8)+'03')+' 00:00';return `<details class="details"><summary>Pravidla a odznaky</summary><p><strong>Denní výzvy až za 2 000 bodů.</strong> Počítá se první platné dokončení základní Denní výzvy v soutěžním režimu v den vydání; klidný režim se nepočítá. Z měsíce vybereme 20 nejlepších výsledků, každý až za 100 bodů.</p><p>Za den: 55 za dokončení + až 25 za samostatnost + 0 až 20 za ověřenou rychlost. Samostatnost: ${qualityScoringV2()?'25 bodů bez nápovědy, 7 s jednou, 4 se dvěma, 1 se třemi a 0 se čtyřmi či více nápovědami.':'25 bodů bez nápovědy, 20 s jednou, 15 se dvěma, 10 se třemi, 5 se čtyřmi a 0 s pěti či více nápovědami. Každá nápověda ubere 5 bodů, nejméně získáš 0.'} Rychlost porovnáváme s ostatními ověřenými časy stejné výzvy. Bez ověřeného času je rychlostní složka 0. Během měsíce se rychlostní body i nejlepší dvacítka mohou měnit.</p>${additionalPlayRules()}<p><strong>Při shodě</strong> rozhoduje postupně vyšší součet z Denních výzev, více čistých řešení ve vybrané dvacítce, méně nápověd a nižší součet ověřených časů. Chybějící ověření času není výhoda. Úplnou shodu po uzávěrce rozhodne jediný uložený, zpětně ověřitelný los. Během měsíce je taková shoda označená jako čekající na los. Konečné pódium patří třem různým hráčům.</p><p>Měsíc se řídí českým časem (Europe/Prague). Měsíc končí ${esc(end)} a uzávěrka je ${esc(close)} českého času. Do uzávěrky je pořadí i skóre Denních výzev předběžné: přijímáme platná offline dokončení z uplynulého měsíce (u Denní výzvy z dne vydání), provádíme kontroly a vyřazujeme odmítnuté výsledky. Po uzávěrce je možná pouze výslovná administrátorská oprava.</p><p>Za 1., 2. a 3. místo získáš měsíční odznak. Odznaky nepřidávají XP.</p></details>`;}
const stampModes = {
 tajenka: {name:'Tajenka', points:20, icon:'/tajenka.svg'},
 spojky: {name:'Spojky', points:35, icon:'/design/spojky/spojky-print.svg'},
 daily_special: {name:'Extra', points:45, icon:'/difficulty/printshop/hardcore.webp'}
};
const decemberSchedule = [
 {round:1, start:'2026-12-14', end:'2026-12-20', dates:'14.–20. prosince', mode:'spojky'},
 {round:2, start:'2026-12-21', end:'2026-12-27', dates:'21.–27. prosince', mode:'daily_special'},
 {round:3, start:'2026-12-28', end:'2026-12-31', dates:'28.–31. prosince', mode:'tajenka'}
];
function editionRow(player,mine,archive=false){
 const reason=tieLabel(player), pending=player.drawPending===true;
 const avatar=window.PropletOrganic?.avatarNode(player.avatar)?.outerHTML||'';
 const rankLabel=(pending?'Předběžně ':'')+fmt(player.rank)+'. místo';
 const rankNumber=`<span class="rank-number" aria-label="${rankLabel}">${fmt(player.rank)}.${pending?'*':''}</span>`;
 const badge=archive&&!pending&&awardFor(month,player.rank);
 const place=badge?`<button type="button" class="award-thumb archive-place" data-award-month="${month}" data-award-rank="${num(player.rank)}" aria-label="${rankLabel}, zobrazit odznak">${rankNumber}<img src="${esc(badge.asset)}" alt=""></button>`:rankNumber;
 const detail=[['Denní výzvy',player.dailyPoints],['Další hraní',player.otherPoints],['Nová vydání',player.editionPoints],['Pečeti a Hra týdne',num(player.stampPoints)+num(player.featurePoints)]];
 return `<li class="edition-row${mine?' mine':''}">${place}<span class="edition-avatar" aria-hidden="true">${avatar}</span><span class="player-name">${esc(player.name||'Propletač')}${mine?'<small>Ty</small>':''}</span><span class="points" aria-label="${pointLabel(player.points)}">${fmt(player.points)}</span><div class="player-meta"${showBreakdown?'':' hidden'}>${archive?rowMeta(player):detail.map(([label,points])=>`<span>${label} <b>${pointLabel(points)}</b></span>`).join('')}</div>${reason?`<span class="tie-reason">${esc(reason)}</span>`:''}</li>`;
}
function roundProgress(me,round){
 return me?.decemberRounds?.find(entry=>entry.round===round);
}
function featureResult(progress){
 if(num(progress?.featurePoints))return `<strong>Potvrzeno +${pointLabel(progress.featurePoints)}</strong>`;
 if(num(progress?.pendingFeaturePoints))return `<strong>Předběžně +${pointLabel(progress.pendingFeaturePoints)}</strong><small>Do pořadí se bonus přičte po uzávěrce kola.</small>`;
 return '';
}
function roundList(me){
 return `<details class="details edition-schedule"><summary>Prosincová kola</summary><ol>${decemberSchedule.map(week=>{
   const progress=roundProgress(me,week.round);
   const names=(progress?.stampedModes||[]).map(key=>stampModes[key]?.name).filter(Boolean);
   const seals=names.length?`<small>Pečeti +${fmt(progress.stampPoints)} (${names.join(', ')})</small>`:'';
   const result=seals+featureResult(progress);
   return `<li><span>${week.dates}</span><b>${stampModes[week.mode].name}</b>${result?`<div class="feature-result">${result}</div>`:''}</li>`;
 }).join('')}</ol></details>`;
}
function editionRound(me){
 const today=data.competitionDate;
 const week=decemberSchedule.find(entry=>today<=entry.end)||decemberSchedule[2];
 const upcoming=today<week.start, past=today>week.end, progress=roundProgress(me,week.round);
 const stamps=(progress?.stampedModes||[]).filter(key=>Object.hasOwn(stampModes,key));
 const hint=upcoming?'Od 14. prosince získáš první dvě pečeti za dva různé režimy. Každá přidá 10 bodů.':
   past?'Prosincová kola skončila. Níže najdeš jejich výsledky.':
   stamps.length>=2?'Obě pečeti máš doma. Každé další vydání dál přináší plný počet bodů.':
   stamps.length===1?'První pečeť máš. Zkus jinou hru z této trojice a získej dalších 10 bodů.':
   'Dohraj dvě různé hry z této trojice. Za každý režim získáš pečeť a 10 bodů navíc.';
 const stampsHtml=Object.entries(stampModes).map(([key,mode])=>{
   const stamped=stamps.includes(key);
   const detail=stamped?'✓ Pečeť +10':'Za vydání';
   return `<div class="edition-stamp${stamped?' stamped':''}"><img src="${mode.icon}" alt=""><b>${mode.name} +${mode.points}</b><small>${detail}</small></div>`;
 }).join('');
 const feature=week.mode==='tajenka'?'Dvě různé Tajenky vydané a dohrané v tomto kole přinesou dalších 10 bodů. Čas nerozhoduje.':
   'Rozhodne tvoje nejlepší umístění na jedné z desek tohoto kola. Za první tři místa získáš 10, 6 nebo 3 body, pokud na desce soutěží alespoň pět hráčů.';
 const ranked=week.mode!=='tajenka' && num(progress?.bestRank) && num(progress?.fieldSize)
   ? `<span>Tvoje nejlepší umístění: ${fmt(progress.bestRank)}. z ${fmt(progress.fieldSize)}.</span>` : '';
 return `<section class="edition-sheet edition-round" id="editionRound" tabindex="-1" aria-labelledby="roundTitle"><h3 id="roundTitle">Dvě ze tří</h3><span class="round-dates">${week.dates}</span><p>${hint}</p><div class="edition-stamps">${stampsHtml}</div>${!upcoming&&!past?'<button type="button" class="edition-play" data-open-today>Vybrat dnešní hru <span aria-hidden="true">→</span></button>':''}<div class="edition-feature"><h4>Hra týdne <strong>${stampModes[week.mode].name}</strong></h4><p>${feature}</p><div class="feature-result">${ranked}${featureResult(progress)}</div></div>${roundList(me)}</section>`;
}
function editionReceipts(me){
 const rounds=me?.decemberRounds;
 if(!num(me?.editionPoints)||!Array.isArray(rounds))return '';
 const modes=Object.entries(stampModes);
 const rate=zapletkaRate();
 if(rate)modes.push(['zapletka',{name:'Zápletka',points:rate}]);
 const counts=modes.map(([key,mode])=>{
   const count=rounds.reduce((sum,week)=>sum+num(week.editionCounts?.[key]),0);
   if(!count)return '';
   const dates=key==='zapletka'?decemberSchedule.map(week=>{
     const n=num(roundProgress(me,week.round)?.editionCounts?.zapletka);
     return n?`<small>Vydáno ${week.dates} · ${fmt(n)} × ${mode.points}</small>`:'';
   }).join(''):'';
   return `<li><span>${mode.name} (${fmt(count)} × ${mode.points})${dates}</span><b>${pointLabel(count*mode.points)}</b></li>`;
 }).join('');
 return counts?`<details class="details"><summary>Moje dohraná vydání</summary><ul class="days">${counts}</ul></details>`:'';
}
function editionSummary(me,p){
 if(!p)return personal(null,null,data.status);
 if(!me)return '<section class="edition-sheet edition-summary"><h3>Tvoje body</h3><p>Po prvním započteném výsledku tu najdeš svoje body.</p></section>';
 const parts=[
   {label:'Denní výzvy',value:me.dailyPoints,max:2000},
   {label:'Další hraní',value:me.otherPoints,max:500},
   {label:'Nová vydání',value:me.editionPoints,max:editionLimits().editions},
   {label:'Pečeti a Hra týdne',value:num(me.stampPoints)+num(me.featurePoints),max:90}
 ];
 return `<section class="edition-sheet edition-summary"><h3>Tvoje body</h3><dl class="edition-meters">${parts.map(({label,value,max})=>
   `<div><dt>${label}</dt><dd>${fmt(value)} <small>/ ${fmt(max)}</small></dd><div class="track" aria-hidden="true"><i style="width:${Math.min(100,100*num(value)/max)}%"></i></div></div>`
 ).join('')}</dl>${editionReceipts(me)}${daysDetail(me)}</section>`;
}
function decemberRules(){
 const rate=zapletkaRate(),limits=editionLimits();
 const story=rate?`<p><strong>Zápletka od 24. prosince.</strong> Každá z devíti prosincových partií přidá ${pointLabel(rate)}, celkem až ${pointLabel(9*rate)}. Server musí první výhru potvrdit do konce prosince českého času. Platí i výhra s nápovědou nebo před nalezením všech slov. Zápletka se do pečetí ani Hry týdne nepočítá.</p>
  <p>Hraješ bez připojení? Když server výhru potvrdí až v lednu, získáš XP do lednového Dalšího hraní. ${fmt(rate)} prosincových bodů už nepřibude.</p>`:'';
 return `<details class="details edition-rules"><summary>Pravidla prosincové soutěže</summary>
  <p><strong>Nová vydání.</strong> Za Tajenku získáš 20 bodů, za Spojky 35 a za Extra 45. Počítají se desky vydané od 14. do 31. prosince, které poprvé platně dohraješ do konce měsíce. Platí i dohrání s nápovědou nebo v klidném režimu. Každá deska může přispět jednou.</p>
  ${story}
  <p><strong>Dvě ze tří.</strong> V každém kole si vyber dvě různé hry z trojice Tajenka, Spojky a Extra. Za dohrání každé z nich získáš pečeť a 10 bodů navíc. Další vydání dál přinášejí plný počet bodů.</p>
  <p><strong>Hra týdne.</strong> V prvním kole soutěží Spojky, ve druhém Extra. Rozhoduje nejlepší umístění na jedné desce s alespoň pěti soutěžícími. První místo má 10 bodů, druhé 6 a třetí 3 podle pořadí dané desky. V posledním kole získáš 10 bodů za dvě různé Tajenky.</p>
  <p>U pečetí a Hry týdne musí vydání i první dohrání spadat do stejného kola podle českého času. Na synchronizaci výsledků pro tyto bonusy čekáme 48 hodin. Předběžné umístění ve Spojkách a Extra uvidíš u sebe, do pořadí se bonus přičte po uzávěrce kola. Bonus za dvě Tajenky získáš po druhém platném dohrání.</p>
  <p><strong>Denní výzvy až za 2 000 bodů.</strong> Do soutěže se počítá 20 nejlepších základních Denních výzev platně dohraných v soutěžním režimu v den vydání. Každá dá 55 bodů za dokončení, až 25 za samostatnost a až 20 za ověřenou rychlost. Každá nápověda ubírá 5 bodů ze samostatnosti až k nule. Rychlost se porovnává s ověřenými časy ostatních na stejné desce.</p>
  <p><strong>Další hraní až za 500 bodů.</strong> Započítáme XP za první dohrání ve Volné hře včetně Archivu, v Tajence, ve Spojkách a v Extra.${rate?' Patří sem i XP za první výhru v každé Zápletce.':''} Za každých 12 XP získáš jeden bod. Započítáme nejvýše 6 000 XP. Body za vydání přibývají i po dosažení tohoto limitu.</p>
  ${rate?zapletkaRewards():''}
  <p><strong>Celkem až ${pointLabel(limits.total)}.</strong> K bodům za Denní výzvy a Další hraní můžeš získat až ${pointLabel(limits.editions)} za nová vydání a až 90 bodů za pečeti a Hru týdne.</p>
  <p><strong>Při shodě</strong> rozhodují postupně body z Denních výzev, počet čistých řešení, nižší počet nápověd a kratší součet ověřených časů v nejlepší dvacítce. Při úplné shodě rozhodne závěrečný los. Prosincové pořadí se uzavře 3. ledna v 00:00 českého času. První tři hráči získají prosincové odznaky.</p></details>`;
}
function decemberContent(list,drawNotice,p,me){
 return `<div class="edition-layout"><section class="edition-sheet edition-standings" aria-label="Pořadí jednotlivců">${list}${drawNotice}</section>${editionRound(me)}${editionSummary(me,p)}</div>${decemberRules()}`;
}
function render(){refreshAwardOwnership();syncPanels();if(panel==='awards'){renderAwards();return;}if(!data)return;if(loadedKey!==month+':'+identity(profile())){loading();return;}updateHeading();$('#content').setAttribute('aria-busy','false');
const verifiedScenario=data.scenarioViewer===true&&typeof data.isolatedScenario==='string';
syncIsolationNotice();
const displayedMonth=verifiedScenario&&/^\d{4}-\d{2}$/.test(data.month)?data.month:month;
if(verifiedScenario){updateHeading(displayedMonth);$('#previousMonth').disabled=true;$('#nextMonth').disabled=true;}
const status=data.status||'upcoming',p=profile()||(verifiedScenario?{id:'scenario-viewer'}:null),me=data.me,standings=Array.isArray(data.standings)?data.standings:[];
$('#status').textContent=({upcoming:'První sezóna',open:'',provisional:'Předběžné výsledky',closed:'Konečné výsledky'}[status]??'');
if(data.enabled===false){$('#status').textContent='';$('#content').innerHTML=`<div class="empty"><h3>${data.reason==='policy-pending'?'Pravidla čekají na potvrzení':'Měsíční soutěž zatím není dostupná'}</h3><p>${data.reason==='non-production'||data.reason==='disabled'?'Pořadí nyní není dostupné. Zkus to prosím později.':'Potvrzené pořadí se zde nyní nezobrazuje.'}</p><button class="text-button" data-retry>Zkusit znovu</button></div>${rules()}`;return;}
const archive=status==='closed';
const visible=expanded?standings:standings.slice(0,5),mineOutside=!expanded&&standings.slice(5).find(r=>r.isMine===true);
const provisional=status==='provisional'?`<p class="notice">Uzávěrka ${esc(closeLabel(data.closesAt))} českého času. Do té doby přijímáme platná offline dokončení a kontrolujeme výsledky.${zapletkaRate()?' U Zápletky platí pro prosincové vydání jen výhry potvrzené do konce prosince.':''}</p>`:'';
const drawNotice=standings.some(r=>r.drawPending===true)?'<p class="state-copy">* Při úplné shodě je místo předběžné. Rozhodne až závěrečný los po uzávěrce.</p>':'';
const upcoming=status==='upcoming'?`<div class="empty">${awardImageButton('2026-11',1,'empty-art award-thumb')}<h3>Začínáme 1. listopadu</h3><p>První měsíční soutěž otevře listopadová Denní výzva. Každý začíná od nuly.</p></div>`:personal(me,p,status);
const list=standings.length?`<div class="section-head"><h3>${archive?'Konečné pořadí':'Pořadí jednotlivců'}</h3><button type="button" class="breakdown-toggle" data-breakdown aria-pressed="${showBreakdown}">Rozpis bodů</button></div><ol class="rank-list">${visible.map(r=>row(r,r.isMine===true,displayedMonth)).join('')}${mineOutside?row(mineOutside,true,displayedMonth):''}</ol>${standings.length>5?`<button class="text-button" data-expand aria-expanded="${expanded}">${expanded?'Zobrazit první pětici':data.truncated?'Zobrazit prvních '+fmt(data.limit||100)+' míst a tvoje':'Zobrazit celé pořadí ('+fmt(standings.length)+')'}</button>`:''}`:archive?'<div class="empty"><h3>Bez výsledků</h3><p>Za tento měsíc tu nejsou žádné soutěžní výsledky.</p></div>':status!=='upcoming'?'<div class="empty"><h3>Zatím bez výsledků</h3><p>Po prvních potvrzených herních bodech se tu objeví měsíční pořadí.</p></div>':'';
const podium=Array.isArray(data.previousPodium)?data.previousPodium:[];
const previous=podium.length?`<section class="previous"><h3>Minulé pódium</h3><ol class="rank-list">${podium.map(r=>row(r,false,String(r.month||shiftMonth(displayedMonth,-1)).slice(0,7))).join('')}</ol></section>`:'';
const awards=Array.isArray(data.badges)?data.badges:[];
const badge=awards.find(b=>b.month===displayedMonth||!b.month);
const earned=badge?`<div class="award">${awardImageButton(displayedMonth,badge.rank,'earned-art award-thumb')}<div><strong>${verifiedScenario?'Ukázka měsíčního odznaku':'Tvůj měsíční odznak'} za ${fmt(badge.rank)}. místo</strong><small>${esc(awardFor(displayedMonth,badge.rank)?.title||monthLabel(displayedMonth))}</small></div></div>`:'';
const offline=navigator.onLine===false?'<p class="notice">Jsi offline. Zobrazuje se poslední načtené pořadí; nové body ověříme po připojení.</p>':'';
if(isDecemberEditions()){
 $('#content').innerHTML=offline+provisional+earned+decemberContent(list,drawNotice,p,me)+previous;
}else if(status==='upcoming'){
 $('#content').innerHTML=offline+upcoming+rules()+previous;
}else{
 const hasResult=num(me?.rank)>0;
 const summary=archive&&p&&!hasResult?'<article class="personal"><p>V tomto měsíci nemáš započtený výsledek.</p></article>':upcoming;
 $('#content').innerHTML=offline+provisional+`<div class="archive-layout${hasResult?' has-result':''}"><section class="edition-sheet edition-standings" aria-label="${archive?'Konečné pořadí':'Pořadí jednotlivců'}">${list}${drawNotice}</section><div class="archive-personal">${summary}${earned}${daysDetail(me)}</div></div>`+rules()+previous;
}
}
function changeMonth(delta){
 const next=shiftMonth(month,delta);
 if(!availableMonth(next))return;
 month=next;monthSelected=true;expanded=false;closeAward();
 if(panel!=='awards')data=null;
 load(true);
}
$('#previousMonth').onclick=()=>changeMonth(-1);$('#nextMonth').onclick=()=>changeMonth(1);
root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-jump-round')){const round=$('#editionRound');round?.focus({preventScroll:true});round?.scrollIntoView({block:'start'});}
if(b.hasAttribute('data-open-today'))nav('daily');
if(b.dataset?.monthlyPanel)selectPanel(b.dataset.monthlyPanel);if(b.hasAttribute('data-close-award'))closeAward();if(b.dataset?.awardMonth&&b.dataset?.awardRank)showAward(b.dataset.awardMonth,num(b.dataset.awardRank),b);if(b.hasAttribute('data-retry-catalog')){catalogState='idle';loadCatalog();renderAwards();}if(b.hasAttribute('data-retry'))load(true);if(b.hasAttribute('data-account'))openProfileModal('create');if(b.hasAttribute('data-breakdown')){showBreakdown=!showBreakdown;render();$('#content [data-breakdown]')?.focus({preventScroll:true});}if(b.hasAttribute('data-expand')){expanded=!expanded;render();$('#content [data-expand]')?.focus({preventScroll:true});}});
function openMonthly(requestedMonth,requestedPanel){
 if(availableMonth(requestedMonth)){
   if(month!==requestedMonth){
     if(loadedKey!==requestedMonth+':'+identity(profile()))data=null;
     expanded=false;showBreakdown=false;
   }
   month=requestedMonth;monthSelected=true;
   if(requestedPanel==='standings'){closeAward();panel='standings';}
 }else if(!monthSelected){
   const galleryMonth=linkParams.get('collection');
   month=panel==='awards'&&availableMonth(galleryMonth)?galleryMonth:latestMonth();
 }
 nav('monthly');
}
function syncCalendar(){
 const next=latestMonth();
 if(next===calendarMonth)return;
 calendarMonth=next;
 if(!monthSelected){
   month=next;data=null;expanded=false;showBreakdown=false;closeAward();
 }
}
function scheduleRollover(){
 window.clearTimeout(rolloverTimer);
 if(document.hidden||currentScreen!=='monthly')return;
 const utc=Date.parse(shiftMonth(currentMonth(),1)+'-01T00:00:00Z');
 const boundary=utc-Number(pragueHour.format(utc))*3600000;
 const delay=boundary-clockNow().getTime()+100;
 // Browsers limit a single timer to ~24.8 days. A partial wait only rearms the clock.
 rolloverTimer=window.setTimeout(()=>{
   if(latestMonth()!==calendarMonth)resumeMonth();
   else scheduleRollover();
 },Math.max(100,Math.min(delay,2147483647)));
}
function resumeMonth(){
 syncCalendar();
 loadCatalog(true);load();scheduleRollover();
}
ROUTE_SCREENS.add('monthly');mountNavigation();
document.addEventListener('proplet:screen-changed',e=>{
 if(e.detail.screen==='monthly'){
   document.querySelector('.bottom-nav [data-nav="leaderboard"]')?.classList.add('active');
   mountNavigation();syncPanels();resumeMonth();
 }else{
   window.clearTimeout(rolloverTimer);closeAward();
 }
});
function accountChanged(){confirmedStoryAwards.clear();staleScores=false;sequence++;data=null;loadedAt=0;inflight=null;closeAward();if(currentScreen==='monthly')load(true);}
document.addEventListener('proplet:zapletka-calendar',()=>{
 if(isDecemberEditions()&&data.competitionDate<'2026-12-24'&&window.PropletZapletka?.available?.())invalidateScores();
});
document.addEventListener('proplet:zapletka-award',event=>{
 const {owner,boardId}=event.detail||{};
 if(!owner||!boardId||typeof playerScope!=='function'||owner!==playerScope()||confirmedStoryAwards.has(boardId))return;
 if(window.PropletZapletkaAwards?.read(owner,boardId)?.state!=='confirmed')return;
 confirmedStoryAwards.add(boardId);
 if(month>='2026-12'&&month===latestMonth())invalidateScores();
});
document.addEventListener('proplet:account-changed',accountChanged);
document.addEventListener('proplet:profile-refreshed',()=>{if(loadedKey&&loadedKey!==month+':'+identity(profile()))accountChanged();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)window.clearTimeout(rolloverTimer);else if(currentScreen==='monthly')resumeMonth();});
window.addEventListener('online',()=>{if(currentScreen==='monthly')resumeMonth();});
window.PropletMonthlyCompetition={open:openMonthly};
document.addEventListener('proplet:ready',()=>{if(linkParams.get('open')==='monthly')openMonthly(panel==='awards'&&availableMonth(linkParams.get('collection'))?linkParams.get('collection'):linkParams.get('month'));},{once:true});
})();
