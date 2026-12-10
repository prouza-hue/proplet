
const $=s=>document.querySelector(s);
const cash=new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:1});
const chevron='<svg class="chev" viewBox="0 0 18 18" aria-hidden="true"><path d="m4 7 5 5 5-5"/></svg>';
const moon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.9 8.9 0 1 0 20 14.5Z"/></svg>';
const sun='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/></svg>';
const awardList=[
 {person:'Král prosince',role:'king',quote:'Prosím vystavit. Neochutnávat.',alt:'Perníkový král se zlatou korunou'},
 {person:'Rytíř prosince',role:'knight',quote:'Letos hlídám cukroví. Zatím chybí šest kousků.',alt:'Rytíř z vykrajovátka se skořicovým mečem'},
 {person:'Kníže prosince',role:'prince',quote:'Cinknu jen jednou. Doma už všichni spí.',alt:'Bronzový kníže zvoneček'}];
const badgeAsset=a=>'/rewards/monthly/2026-12/'+a.role+'-v1.webp';
const players=[
 ['Papírová vlaštovka','26-papirova-vlastovka'],['Lesní ježek','03-jezek'],['Zrzavá veverka','08-veverka'],['Tichá sova','02-sova'],['Modré přesýpačky','27-presypacky-modre'],['Lískový oříšek','01-liska'],['Zvědavý kocour','12-mourek'],['Stříbrný jelen','05-jelen']];
function theme(dark) {
 document.documentElement.dataset.theme=dark?'dark':'light';
 $('#theme').innerHTML=dark?sun:moon;
 $('#theme').setAttribute('aria-label',dark?'Přepnout na světlý vzhled':'Přepnout na tmavý vzhled');
 document.querySelector('meta[name=theme-color]').content=dark?'#202421':'#f4efe4';
}
theme(matchMedia('(prefers-color-scheme: dark)').matches);
$('#theme').addEventListener('click',()=>theme(document.documentElement.dataset.theme!=='dark'));
function dialog(html,label) {
 $('#modalContent').innerHTML=html;$('#modal').setAttribute('aria-label',label);
 $('#modal').showModal();$('#modal .dialog-close').focus({preventScroll:true});
}
$('#modal .dialog-close').addEventListener('click',()=>$('#modal').close());
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close();}});
function award(index) {
 const a=awardList[index];dialog('<div class="badge-text"><img class="badge-art" src="'+badgeAsset(a)+'" alt="'+a.alt+'"><h2 class="dialog-title">'+a.person+'</h2><p>„'+a.quote+'“</p><p>Za '+(index+1)+'. místo v prosincové soutěži.</p></div>',a.person);
}
$('#awards').innerHTML=awardList.map((a,i)=>'<button class="award" type="button" data-award="'+i+'"><img src="'+badgeAsset(a)+'" alt=""><strong>'+a.person+'</strong><small>'+(i+1)+'. místo</small></button>').join('');
document.querySelectorAll('[data-award]').forEach(b=>b.onclick=()=>award(Number(b.dataset.award)));
document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>{
 const panel=b.dataset.panel;
 document.querySelectorAll('[data-panel]').forEach(other=>other.setAttribute('aria-pressed',String(other===b)));
 $('#standings').hidden=panel!=='standings';$('#awards').hidden=panel!=='awards';
});
let expanded=false;
function renderStandings() {
 const standings = players.map(([name, avatar], index) => ({
  name, avatar, me: index === 3, score: index === 3 ? myTotal() : points[index],
 })).sort((a, b) => b.score - a.score);
 const own = standings.find(p => p.me);
 $('#myRank').textContent = (standings.indexOf(own) + 1) + '.';
 $('#myScore').textContent = cash.format(own.score);
 $('#rows').innerHTML = standings.slice(0, expanded ? 8 : 5).map((p, i) =>
  '<li class="row '+(p.me?'mine':'')+'"><span class="rank">'+(i+1)+'.</span><img src="/assets/avatars/v2/'+p.avatar+'.svg" alt=""><span class="name">'+p.name+(p.me?'<span class="you">Ty</span>':'')+'</span><span class="points">'+cash.format(p.score)+'</span></li>'
 ).join('');
 $('#more').innerHTML = (expanded ? 'Zkrátit na první pětici' : 'Celé ukázkové pořadí') + chevron;
 $('#more').setAttribute('aria-expanded', String(expanded));
}
$('#more').onclick = () => { expanded = !expanded; renderStandings(); };
const points = [1852, 1756, 1663, null, 1595, 1486, 1408, 1284];
const daily = 1127;
const other = 500;
const modes = {
 Tajenka: { value: 20, icon: '/tajenka.svg' },
 Spojky: { value: 35, icon: '/design/spojky/spojky-print.svg' },
 Extra: { value: 45, icon: '/difficulty/printshop/hardcore.webp' },
};
const editions = [
 { mode: 'Tajenka', date: '14. 12.' },
 { mode: 'Spojky', date: '14. 12.', label: 'Vyzkoušet Spojky ze 14. 12.' },
 { mode: 'Spojky', date: '17. 12.', label: 'Dohrát další Spojky ze 17. 12.' },
 { mode: 'Extra', date: '18. 12.', label: 'Vyzkoušet Extra z 18. 12.' },
];
let completed = 1;
const earnedEditions = () => editions.slice(0, completed);
const stampModes = () => [...new Set(earnedEditions().map(e => e.mode))].slice(0, 2);
const editionScore = () => earnedEditions().reduce((sum, e) => sum + modes[e.mode].value, 0);
const stampScore = () => stampModes().length * 10;
const myTotal = () => daily + other + editionScore() + stampScore();

function renderBreakdown() {
 const parts = [
  ['Denní výzvy', daily, 2000, 'var(--green)'],
  ['Další hraní', other, 500, '#b07942'],
  ['Nová vydání', editionScore(), null],
  ['Pečeti a Hra týdne', stampScore(), 90, 'var(--accent)'],
 ];
 $('#breakdown').innerHTML = parts.map(([name, value, cap, color]) => {
  const end = cap ? ' / '+cash.format(cap) : ' bodů';
  const detail = cap
   ? '<div class="track" aria-hidden="true"><i style="width:'+Math.min(100, 100*value/cap)+'%;background:'+color+'"></i></div>'
   : '<small style="grid-column:1/-1;color:var(--mute)">Každá další vydaná deska se počítá.</small>';
  return '<div class="meter"><dt>'+name+'</dt><dd>'+cash.format(value)+'<span style="font-weight:450;color:var(--mute)">'+end+'</span></dd>'+detail+'</div>';
 }).join('');
}
const rounds=[
 ['14.–20. prosince','Spojky','Při uzávěrce se započítá tvoje nejlepší umístění na jedné z desek Spojek vydaných v tomto kole.'],
 ['21.–27. prosince','Extra','Stejným způsobem se porovná tvoje nejlepší umístění na jedné z Extra desek vydaných v tomto kole.'],
 ['28.–31. prosince','Tajenka','Za dokončení dvou různých Tajenek vydaných v těchto čtyřech dnech získáš dalších 10 bodů. Čas nerozhoduje.']];
const featureRule='Na desce s alespoň pěti soutěžními časy hráčů dostaneš za první místo 10 bodů, za druhé 6 a za třetí 3. Při shodě rozhoduje pořadí dané desky. Z celého kola se započítá jediný nejlepší bonus.';
function displayRounds(){
 dialog('<h2 class="dialog-title">Prosincová kola</h2><ol class="roundlist">'+rounds.map(([date,name,rule])=>'<li><small>'+date+'</small><strong>'+name+'</strong><span>'+rule+'</span></li>').join('')+'</ol><div class="rules-text" style="border-top:1px solid var(--edge);margin-top:15px;padding-top:12px;font-size:14px"><p>'+featureRule+'</p></div>','Prosincová kola');
}
$('#roundsBtn').onclick=displayRounds;
$('#rulesBtn').onclick = () => dialog(
 '<h2 class="dialog-title">Jak se počítá prosinec</h2><div class="rules-text">'+
 '<p><strong>Každé nové vydání boduje.</strong> Od 14. prosince získáš za každou dohranou Tajenku 20 bodů, za Spojky 35 a za Extra 45. Body dostaneš i s nápovědou nebo v klidném režimu. Každá deska může přispět jednou.</p>'+
 '<p>Počítají se desky vydané od 14. do 31. prosince a poprvé platně dohrané do konce měsíce. Tajenku můžeš dohnat i v jejím běžném kalendáři. Trénink a další pokus na stejné desce už body nepřidají.</p>'+
 '<p><strong>Dvě ze tří.</strong> První dva různé režimy dohrané v každém kole ti navíc přinesou po 10 bodech za pečeť. Za další vydání dál získáváš plný počet bodů, včetně třetího režimu.</p>'+
 '<p><strong>Hra týdne.</strong> V prvním kole jsou to Spojky, ve druhém Extra. '+featureRule+' V krátkém posledním kole získáš 10 bodů za dvě různé Tajenky vydané 28.–31. prosince.</p>'+
 '<p>Pro týdenní bonusy musí vydání i první dohrání spadat do stejného kola podle českého času. Na synchronizaci čekáme 48 hodin. Prosincové výsledky se uzavřou 3. ledna v 00:00.</p>'+
 '<p><strong>Tvoje dosavadní body zůstávají.</strong> Dvacet nejlepších Denních výzev dá až 2 000 bodů a běžné hraní přes XP až 500. Nová vydání bodují i po dosažení tohoto limitu.</p>'+
 '<p>Od 14. prosince vyjde 18 Tajenek, 11 Spojek a 7 Extra desek. Dohromady je na nich k získání 1 060 bodů. Tři týdenní kola přidají až 90. Kdo využije všechny příležitosti, může letos v prosinci dosáhnout na 3 650 bodů.</p></div>',
 'Pravidla prosincové soutěže');
$('#weekTitle').textContent = 'Dvě ze tří';
$('#weekDate').textContent = '14.–20. prosince';
const weekHints = [
 'Tajenku už máš. První Spojky ti přinesou 35 bodů za desku a dalších 10 za druhou pečeť.',
 'Obě pečeti máš doma. Čtvrteční Spojky ti i tak přinesou dalších 35 bodů.',
 'Dvě vydání Spojek, dvakrát 35 bodů. Teď si můžeš připsat ještě 45 za páteční Extra.',
 'Máš obě pečeti a čtyři dohrané desky. Další vydání budou bodovat dál.',
];
function renderWeek(announcement = '') {
 const last = editions[completed - 1];
 const next = editions[completed];
 const stamps = stampModes();
 $('#sampleDate').textContent = 'Ukázka k '+last.date;
 $('#weekHint').textContent = weekHints[completed - 1];
 $('#stamps').innerHTML = Object.entries(modes).map(([name, mode]) => {
  const stamped = stamps.includes(name);
  const title = stamped ? '✓ pečeť +10' : stamps.length < 2 ? 'Získat pečeť' : 'Obě pečeti máš';
  return '<div class="stamp '+(stamped?'done':'')+'"><img src="'+mode.icon+'" alt=""><b>'+name+' +'+mode.value+'</b><span class="stamp-info">'+title+'</span></div>';
 }).join('');
 $('#weekBtn').classList.toggle('active', !next);
 $('#weekBtn').textContent = next ? next.label : 'Vrátit ukázku na začátek';
 $('#featureText').textContent = completed > 1
  ? 'Na pondělní desce jsi zatím druhý ze sedmi. Jestli ti místo vydrží, po uzávěrce získáš ještě 6 bodů.'
  : 'Z tvých desek rozhodne nejlepší umístění. Za první tři místa je 10, 6 a 3 body, pokud na desce soutěží aspoň pět hráčů.';
 $('#changes').textContent = announcement;
 renderBreakdown();
 renderStandings();
}
$('#weekBtn').onclick = () => {
 if (completed === editions.length) {
  completed = 1;
  renderWeek('Ukázka je opět na začátku.');
  return;
 }
 const previousStamps = stampScore();
 const next = editions[completed];
 completed++;
 const earned = modes[next.mode].value;
 const extraStamp = stampScore() - previousStamps;
 const message = extraStamp
  ? '+'+(earned + extraStamp)+' bodů ('+earned+' za desku a '+extraStamp+' za pečeť).'
  : '+'+earned+' bodů za další vydání.';
 renderWeek(message+' Celkem máš '+cash.format(myTotal())+' bodů.');
};
renderWeek();

$('#jumpRound').addEventListener('click',()=>{
 document.querySelector('[data-panel="standings"]').click();
 $('#weekCard').focus({preventScroll:true});
 $('#weekCard').scrollIntoView({block:'start'});
});
