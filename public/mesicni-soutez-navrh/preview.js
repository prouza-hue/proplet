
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
function renderStandings(){
 const standings=players.map(([name,avatar],i)=>({name,avatar,me:i===3,score:points[i]+(i===3&&played?10:0)})).sort((a,b)=>b.score-a.score);
 const own=standings.find(p=>p.me);
 $('#myRank').textContent=(standings.indexOf(own)+1)+'.';$('#myScore').textContent=cash.format(own.score);
 $('#rows').innerHTML=standings.slice(0,expanded?8:5).map((p,i)=>'<li class="row '+(p.me?'mine':'')+'"><span class="rank">'+(i+1)+'.</span><img src="/assets/avatars/v2/'+p.avatar+'.svg" alt=""><span class="name">'+p.name+(p.me?'<span class="you">Ty</span>':'')+'</span><span class="points">'+cash.format(p.score)+'</span></li>').join('');
 $('#more').innerHTML=(expanded?'Zkrátit na první pětici':'Celé ukázkové pořadí')+chevron;
 $('#more').setAttribute('aria-expanded',String(expanded));
}
$('#more').onclick=()=>{expanded=!expanded;renderStandings()};
function meters(parts) {
 $('#breakdown').innerHTML=parts.map(([name,value,cap,color])=>'<div class="meter"><dt>'+name+'</dt><dd>'+cash.format(value)+' <span style="font-weight:450;color:var(--mute)">/ '+cash.format(cap)+'</span></dd><div class="track" aria-hidden="true"><i style="width:'+Math.min(100,100*value/cap)+'%;background:'+color+'"></i></div></div>').join('');
}


const points=[1852,1786,1663,1657,1595,1486,1408,1284];
let played=false;
const rounds=[
 ['14.–20. prosince','Spojky','Při uzávěrce se započítá tvoje nejlepší umístění na jedné z desek Spojek vydaných v tomto kole.'],
 ['21.–27. prosince','Extra','Stejným způsobem se porovná tvoje nejlepší umístění na jedné z Extra desek vydaných v tomto kole.'],
 ['28.–31. prosince','Tajenka','Za dokončení dvou různých Tajenek vydaných v těchto čtyřech dnech získáš dalších 10 bodů. Čas nerozhoduje.']];
const featureRule='Na desce s alespoň pěti soutěžními časy hráčů dostaneš za první místo 10 bodů, za druhé 6 a za třetí 3. Při shodě rozhoduje pořadí dané desky. Z celého kola se započítá jediný nejlepší bonus.';
function displayRounds(){
 dialog('<h2 class="dialog-title">Prosincová kola</h2><ol class="roundlist">'+rounds.map(([date,name,rule])=>'<li><small>'+date+'</small><strong>'+name+'</strong><span>'+rule+'</span></li>').join('')+'</ol><div class="rules-text" style="border-top:1px solid var(--edge);margin-top:15px;padding-top:12px;font-size:14px"><p>'+featureRule+'</p></div>','Prosincová kola');
}
$('#roundsBtn').onclick=displayRounds;
$('#rulesBtn').onclick=()=>dialog('<h2 class="dialog-title">Jak se počítá prosinec</h2><div class="rules-text"><p><strong>Denní výzvy.</strong> Započítá se tvých 20 nejlepších dní, dohromady až 2 000 bodů. Za další hraní můžeš získat až 500 bodů.</p><p><strong>Dvě ze tří.</strong> Od 14. prosince má každé kolo vlastní sadu pečetí. První dohraná Extra, Tajenka nebo Spojky přidají 10 bodů. Za druhý různý režim získáš dalších 10.</p><p><strong>Hra týdne.</strong> V prvním kole jsou to Spojky, ve druhém Extra. '+featureRule+' V krátkém posledním kole získáš 10 bodů za dvě různé Tajenky vydané 28.–31. prosince.</p><p>Pro kolo platí české datum vydání desky. První platné dohrání musí proběhnout v tomto kole. Na synchronizaci čekáme 48 hodin, poslední výsledky uzavřeme 3. ledna v 00:00.</p><p>Za jedno kolo můžeš získat až 30 bodů. Tři prosincová kola mají celkem 90 bodů, za celý měsíc tak můžeš nasbírat až 2 590. Všechny dosavadní body se počítají dál.</p></div>','Pravidla prosincové soutěže');
$('#sampleDate').textContent='Ukázka k 18. 12.';
$('#weekTitle').textContent='Dvě ze tří';
$('#weekDate').textContent='14.–20. prosince';
const modes=[['Tajenka','/tajenka.svg'],['Spojky','/design/spojky/spojky-print.svg'],['Extra','/difficulty/printshop/hardcore.webp']];
function renderWeek(announce=false){
 $('#weekHint').textContent=played?'Máš obě pečeti a všech 20 bodů za dvě různé hry.':'Tajenku už máš. Za Spojky nebo Extra získáš druhou pečeť a dalších 10 bodů.';
 $('#stamps').innerHTML=modes.map(([name,icon],i)=>{
  const done=i===0||played&&i===1;
  return '<div class="stamp '+(done?'done':'')+'"><img src="'+icon+'" alt=""><b>'+name+'</b><span class="stamp-info">'+(done?'✓ +10':played?'':'K získání')+'</span></div>';
 }).join('');
 $('#weekBtn').classList.toggle('active',played);
 $('#weekBtn').textContent=played?'Vrátit ukázku na začátek':'Vyzkoušet dohrání Spojek';
 $('#featureText').textContent=played?'Na téhle desce máš zatím 2. místo ze 7. Pokud ti vydrží, po uzávěrce získáš ještě 6 bodů.':'Z tvých desek rozhodne nejlepší umístění. Za první tři místa je 10, 6 a 3 body, pokud na desce soutěží aspoň pět hráčů.';
 if(announce)$('#changes').textContent=played?'Přibylo 10 bodů. V měsíčním pořadí máš teď 3. místo.':'Ukázka je opět na začátku.';
 meters([['Denní výzvy',1147,2000,'var(--green)'],['Další hraní',500,500,'#b07942'],['Prosincová kola',played?20:10,90,'var(--accent)']]);
 renderStandings();
}
$('#weekBtn').onclick=()=>{played=!played;renderWeek(true)};
renderWeek();

$('#jumpRound').addEventListener('click',()=>{
 document.querySelector('[data-panel="standings"]').click();
 $('#weekCard').focus({preventScroll:true});
 $('#weekCard').scrollIntoView({block:'start'});
});
