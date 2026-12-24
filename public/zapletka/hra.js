// The host owns the account, routing and availability. This view only opens
// entries already returned by the publication service. Only a server receipt confirms XP.
(() => {
 'use strict';
 function mount(host, catalogue, bridge) {
 const surface=host.shadowRoot||host.attachShadow({mode:'open'});
 const lifecycle=new AbortController();
 const signal=lifecycle.signal;
 const root=document.createElement('div');
 root.className='za-inner';
 root.setAttribute('lang','cs');
 const $=s=>root.querySelector(s);
 const listen=(name,fn,options)=>root.addEventListener(name,fn,{...(options===true?{capture:true}:options||{}),signal});
 const css=document.createElement('link');
 css.rel='stylesheet';
 css.href='/zapletka/hra.css?v=zap4140r1';
 root.innerHTML='<div id="app"><header id="head"></header><div id="main"></div></div><dialog id="pop" aria-labelledby="popTitle"></dialog><div id="glass" hidden aria-hidden="true"></div><div id="note" role="status" aria-live="polite"></div>';
 const theme=()=>root.dataset.theme=document.documentElement.dataset.theme==='dark'?'dark':'light';
 theme();
 const themeWatcher=new MutationObserver(theme);
 themeWatcher.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 root.hidden=true;
 css.onload=()=>{if(!signal.aborted){root.hidden=false;focusPage()}};
 css.onerror=()=>{if(!signal.aborted){root.hidden=false;alertText('Vzhled se nenačetl. Hru můžeš zavřít a zkusit otevřít znovu.')}};
 surface.replaceChildren(css,root);
 const proper=v=>v.toUpperCase().replace(/[^\p{L}]/gu,'');
const icons={
 moon:'M20 14a8.6 8.6 0 0 1-10-10 8.6 8.6 0 1 0 10 10Z',sun:'M12 2v2m0 16v2M2 12h2m16 0h2M4.9 5l1.5 1.5m11.2 11.2 1.5 1.5m0-14.2-1.5 1.5m-11.2 11.2L5 19M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
 help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.6 9a2.5 2.5 0 1 1 4.2 1.9Q12 12 12 13.5M12 17v.1',close:'M6 6l12 12M6 18 18 6',
 back:'M20 12H4m7-7-7 7 7 7',next:'M4 12h16m-7-7 7 7-7 7',check:'m4 12 5 5L20 6',
 save:'M5 3h10l4 4v14H5zM9 10h6m-6 4h6m-6 4h4',download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 zoom:'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-1.5 4.5L21 21M7 10h6m-3-3v6',
 bulb:'M9 18c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9H9Zm1 3h4m-2-3v-6l-2-2m2 2 2-2',
 cupbook:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14M5 8l4 .7m6 0 4-.7M5 12l4 .7m6 0 4-.7',
 bell:'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 3 4 0M12 2v1M3 4l-2 3m20-3 2 3',
 bird:'M2 8l20-5-7 18-4-7-4 3v-6L2 8Zm5 3L22 3 11 14m-4-3 4 3',eyes:'M10 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0m12 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0m-12-1q2-2 4 0M2 13l3-8q.6-1.5 2-.8M22 13l-3-8q-.6-1.5-2-.8',
 pen:'M3 21 15 9M6 18c-2-7 4-15 15-15-1 5-2 7-4 9l-5 1 3 1q-3 4-9 4Z'
};
const ico=(name,size=21)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const attribute=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const btn=(a,t,c='',label='',dis=false)=>`<button type="button" class="${c}" data-act="${a}" ${label?'aria-label="'+attribute(label)+'" title="'+attribute(label)+'"':''} ${dis?'disabled':''}>${t}</button>`;
const badge=()=>'<span class="brand"><img src="/brand/mark.svg?v=brand1" alt="">Proplet</span>';
const helpIcon='<img class="mini" src="/assets/hints/printshop/gentle-v1.webp" alt="">';
const packs={easy:'Na pohodu',hard:'Pro pokročilé',master:'Pro mistry'};
const rewardFor=board=>({easy:100,hard:150,master:200})[board.pack];
const eligibleForDecember=board=>board.published>='2026-12-24'&&board.published<='2026-12-31'&&catalogue.serverToday<='2026-12-31'&&board.editionPoints!==0;
const fresh=()=>({solved:{},h:[0,0,0,0,0],blocked:0,blockedRows:[],win:false,first:false,guesses:0,alt:'',pad:[[],[],[],[]],groups:[]});
const dateLabel=s=>s.split('-').reverse().slice(0,2).map(p=>Number(p)+'.').join(' ');
let db,editions,pack,hard,master,storageOK=true;
let index=-1,g,E,mode='menu',pending=null,drag=null,feedback=null,clock,zoom=-1,tutorial=false;
function loadSet(which){
 pack=Object.hasOwn(packs,which)&&catalogue.decks[which].length?which:'easy';
 editions=catalogue.decks[pack];hard=pack!=='easy';master=pack==='master';
 root.dataset.pack=pack;
 db={rounds:editions.map(e=>bridge.read(e.id)||fresh()),last:editions.findIndex(e=>e.id===bridge.initialId)};
}
loadSet(bridge.initialPack);
function save(){
 if(index<0||signal.aborted)return;
 storageOK=bridge.save(E.id,pack,g)!==false;
 if(!storageOK)alertText(bridge.isGuest()?'Postup zůstane jen do zavření hry.':'Prohlížeč nemůže uložit místní kopii.')
}
const count=()=>Object.keys(g.solved).length,canTry=()=>!g.win&&(count()===4||count()>g.blocked);
function record(event,props={}){
 if(index<0)return;
 if(event==='win')g.winAt={early:props.early,found:props.found,assisted:props.assisted};
 save();
 if(event==='move'||event==='win')bridge.onPlayEvent(event,E.id,pack);
 if(event==='win')bridge.claim?.(E.id,g)
}
function firstMove(){if(!g.first){g.first=true;record('move')}}
function alertText(s){clearTimeout(clock);$('#note').textContent=s;clock=setTimeout(()=>{if(!signal.aborted)$('#note').textContent=''},2250)}
function exit(){
 clearTimeout(clock);$('#note').textContent='';
 if(mode==='play'&&g.first&&!g.win)save();
 pending=drag=feedback=null;$('#glass').hidden=true
}
function head(){
 $('#head').innerHTML=`${index>=0?btn('home',ico('back')+' Partie','backlink','Přehled partií'):btn('domu',ico('back')+' Domů','backlink','Zpět domů')}${badge()}
 <nav>${btn('learn',ico('help')+'<span>Jak hrát</span>','link','Jak hrát')}</nav>`
}
const focusPage=()=>{host.scrollTo(0,0);$('#main h1')?.focus({preventScroll:true})};
let refreshed=null;
function home(){
 exit();index=-1;mode='menu';g=E=null;
 if(refreshed){
   catalogue=refreshed.data;bridge=refreshed.bridge;refreshed=null;
   loadSet(pack);
 }
 head();
 const games=db.rounds,selected=games.findIndex((e,i)=>db.last===i&&e.first&&!e.win);
 const ongoing=selected>=0?selected:games.findIndex(r=>r.first&&!r.win);
 const recent=editions.findIndex((e,i)=>e.published===catalogue.latest&&!games[i].win);
 const next=ongoing>=0?ongoing:recent>=0?recent:games.findIndex(e=>!e.win);
 const wins=games.filter(v=>v.win).length;
 const christmas=catalogue.serverToday>='2026-12-24'&&catalogue.serverToday<='2026-12-25';
 const intro=christmas?'Pod stromeček jsme ti nadělili šest hádanek. Od každé obtížnosti dvě. Krásné Vánoce!':catalogue.serverToday==='2026-12-26'?'K šesti vánočním hádankám dnes přibyla sedmá. Najdeš ji mezi partiemi pro pokročilé.':master?'Někdo nám pomíchal stopy. Poznáš, která patří ke které větě?':'Ve čtyřech větách se schovala čtyři slova. Přijdeš na to, co je spojuje?';
 const done=wins===games.length;
 const levels=Object.keys(packs);
 const launch=levels.every(k=>catalogue.decks[k].every(d=>d.published===catalogue.latest));
 const newLevel=launch?null:levels.find(k=>catalogue.decks[k].some(d=>d.published===catalogue.latest&&!bridge.read(d.id)?.first));
 const nextLevel=newLevel&&newLevel!==pack?newLevel:levels.find(k=>k!==pack&&catalogue.decks[k].some(d=>!bridge.read(d.id)?.win));
 const cta=next>=0?btn('go:'+next,(games[next].first?'Pokračovat':next===0?'Hrát první partii':'Hrát '+(next+1)+'. partii')+ico('next'),'primary'):nextLevel?btn(nextLevel,packs[nextLevel]+ico('next'),'primary'):btn('domu','Zpět domů','primary');
 const order=editions.map((_,i)=>i).sort((a,b)=>editions[b].published.localeCompare(editions[a].published));
 const tile=i=>{
  const e=editions[i],s=games[i],done=Object.keys(s.solved).length;
  const note=s.win?'Vyřešeno':s.first?'Rozehráno':!launch&&e.published===catalogue.latest?'Nová partie':'Hrát';
  return btn('go:'+i,`<span class="stamp">${ico(e.symbol,29)}<b>${i+1}</b></span><span class="cardtext"><strong>${e.title}</strong><span>${note}${s.first&&(!s.receiptOnly||done)?' · '+done+'/4':''}${s.win?'':' · '+rewardFor(e)+' XP'}</span></span>${ico(s.win?'check':'next',19)}`,'edition e'+i%6+(s.win?' complete':''))
 };
 $('#main').innerHTML=`<section class="hero"><div class="itext"><h1 tabindex="-1">Zápletka</h1>
 <p>${done?(games.every(x=>Object.keys(x.solved).length===4)?'V téhle sadě jsi našel všechno!':'Všechny hádanky v téhle sadě už máš. Zbývající slova jsou pro radost.'):intro}</p>
 ${cta}</div><img src="/zapletka/kocka.svg?v=zap4140r1" class="reader" alt=""></section>
 <div class="pack" role="group" aria-label="Obtížnost">${Object.entries(packs).map(([k,name])=>`<button data-act="${k}" aria-pressed="${pack===k}" ${catalogue.decks[k].length?'':'disabled'}>${name}${k===newLevel&&k!==pack?'<span class="new-edition">Nová<span class="sr"> partie</span></span>':''}</button>`).join('')}</div>
 <div class="shelf"><h2>Přehled partií</h2><span>Vyřešeno ${wins} ${[4,6,7].includes(games.length)?'ze':'z'} ${games.length}</span></div>
 <div class="editions">${order.map(tile).join('')}</div>
 <div class="privacy"><span>${!storageOK?'Prohlížeč nemůže uložit místní kopii.':bridge.isGuest()?'Postup se ukládá v tomto prohlížeči. Přihlas se a můžeš pokračovat i jinde.':navigator.onLine===false?'Po připojení se postup uloží na účet.':'Postup se ukládá na tvůj účet.'}</span>
 ${catalogue.next?`<span>Další Zápletka ${dateLabel(catalogue.next)}</span>`:''}</div>`;
 focusPage()
}
function enter(i,fill=false){
 if(!editions[i])return;
 exit();index=i;E=editions[i];g=db.rounds[i];db.last=i;mode='play';head();
 bridge.selectBoard(E.id,pack);
 if(g.win&&!fill){result();return}
 draw();focusPage()
}
const graph=(s,i,found='',big=false)=>{
 let letter=0,k=proper(s).indexOf(found),j=k+found.length;
 return `<div class="sentence ${big?'large':''}" data-row="${i}" ${big?'tabindex="0"':''} aria-label="${attribute(s)}">`+s.split(' ').map(w=>'<span class="word">'+[...w].map(ch=>{
 if(!proper(ch))return '<span class="punct">'+ch+'</span>';let n=letter++;
 return `<span class="glyph${n>=k&&n<j?' hit':''}" data-p="${n}">${ch}</span>`
 }).join('')+'</span>').join(' ')+'</div>'
}
function masterClues(){
 return `<ul class="cluepool" aria-label="Čtyři stopy v jiném pořadí">${E.order.map(i=>{
   let solved=g.solved[i],linked=solved||g.h[i]>0;
   return `<li class="${solved?'matched':linked?'linked':''}"><span class="pin">${solved?ico('check',15):linked?i+1:'?'}</span><span>${E.rows[i][1]}</span></li>`
 }).join('')}</ul>`
}
function lineTools(i){
 return btn('zoom:'+i,ico('zoom'),'small','Zvětšit větu '+(i+1))+btn('hint:'+i,helpIcon,'small','Nápověda pro větu '+(i+1))
}
function masterLine(row,i){
 const [sentence,clue]=row;
 return `<section class="line mline${g.solved[i]?' solved':''}">
    <div class="mltext">
      <b class="mlindex">${i+1}</b>
      ${graph(sentence,i,g.solved[i])}
      ${!g.solved[i]?'<div class="mltools">'+lineTools(i)+'</div>':''}
    </div>
    ${g.solved[i]||g.h[i]?`<p class="mlanswer">${g.solved[i]?ico('check',15)+' <strong>'+g.solved[i]+'</strong> · ':''}${clue}</p>`:''}
    <div class="response" data-fb="${i}" role="status"></div>
  </section>`
}
function draw(){
 if(mode!=='play')return;
 const intro=g.win?'Máš vyhráno. Zbytek je pro radost.':master?'Stopy se pomíchaly. Najdi v každé větě jedno slovo přes mezeru.':'Začni v jednom slově a skonči v jiném. Táhni prstem nebo ťukni na obě krajní písmena.';
 const easyLine=([s,c],i)=>`<section class="line${g.solved[i]?' solved':''}">
 <div class="lhead"><span class="prompt">${g.solved[i]?ico('check',17)+' '+g.solved[i]:'<b>'+(i+1)+'</b> '+c}</span>
 ${g.solved[i]?'<span class="doneclue">'+c+'</span>':'<div>'+lineTools(i)+'</div>'}</div>
 ${graph(s,i,g.solved[i])}<div class="response" data-fb="${i}" role="status"></div></section>`;
 $('#main').innerHTML=`<div class="playtop"><div><h1 tabindex="-1">${E.title}</h1><p>${intro}</p></div><div class="coins" aria-label="${count()} ze 4 nálezů">${[0,1,2,3].map(i=>'<b class="'+(g.solved[i]?'filled':'')+'">'+(g.solved[i]?ico('check',15):i+1)+'</b>').join('')}</div></div>
 <div class="layout"><div class="paper">${master?masterClues():''}${E.rows.map(master?masterLine:easyLine).join('')}</div><div class="rightcol" id="final">${panel()}</div></div>`;renderResponse()
}
function panel(){
 if(g.win)return `<section class="final"><h2>${ico('check')} ${answerName()}</h2><p>Výhru máš v kapse. Schválně, jak do toho zapadnou ostatní slova?</p>${btn('result','Zpátky k výsledku','primary')}</section>`;
 const locked=!canTry(),empty=count()===0;
 let status=empty?'Začni kteroukoli větou.':locked?'Tentokrát to nevyšlo. Najdi ještě jedno slovo a zkus to znovu.':count()===4?'Teď už můžeš hádat, kolikrát chceš.':'Když se netrefíš, najdi ještě jedno slovo.';
 return `<section class="final"><div class="lhead"><h2>${master?'Rozuzlení':'Co je spojuje?'}</h2>${!locked?btn('hint:4',helpIcon+'<span>Napovědět</span>','help','Nápověda k pointě'):''}</div>
 <p class="question">${empty?'Až najdeš první slovo, ukážu ti hádanku.':E.question}</p>${!empty&&E.extra?'<p class="extraline">'+E.extra+'</p>':''}
 <div class="foundlist">${[0,1,2,3].map(i=>`<span class="${g.solved[i]?'chip':''}">${g.solved[i]||'· · ·'}</span>`).join('')}</div>
 ${locked?'':`<form id="guess"><label class="sr" for="answer">Tvoje odpověď</label><input id="answer" placeholder="${attribute(E.placeholder||'Tvůj tip')}" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="64" enterkeyhint="done"><button class="primary">Zkusit</button></form>`}
 <p id="status" role="status" class="status${locked&&!empty?' error':''}">${status}</p></section>
 ${empty?btn('learn',ico('help',18)+' Jak najdu první slovo?','plain sample'):hard?btn('pad',ico('pen',19)+(master?' Na zkoušku':' Pohrát si s písmeny'),'plain sample'):''}`
}
function modal(title,body,kind=''){
 $('#note').textContent='';
 const d=$('#pop');d.className=kind;d.innerHTML=`<div class="modhead"><h2 id="popTitle">${title}</h2>${btn('close',ico('close'),'round','Zavřít')}</div>${body}`;
 if(!d.open)d.showModal();d.scrollTop=0
}
function close(){hideGlass();if($('#pop').open)$('#pop').close();zoom=-1;tutorial=false;pending=null;drag=null;$('#glass').hidden=true;unpaint()}
function learn(){
 close();tutorial=true;
 modal('Jak na to',`<p>Ve větě „Táta má malý batoh“ se schovala i máma. Už ji vidíš?</p>
 <div class="demo"><strong>Zkus označit slovo MÁMA.</strong>${graph('Táta má malý batoh.',8,'',true)}<p class="demoanswer" role="status">Ťukni na <b>m</b> ve slově „má“ a pak na <b>a</b> ve slově „malý“. Můžeš po nich i přejet prstem.</p></div>
 <p>${master?'U každé věty zjisti, která ze čtyř stop k ní patří. Když tápeš, lupa ti ukáže tu správnou.':'Nad každou větou máš krátkou nápovědu.'} Čti zleva doprava přes jednu nebo víc mezer. Žádné písmeno nevynechej.</p>
 <p>Po prvním slově se objeví <b>závěrečná hádanka</b>. Už víš? Klidně odpověz hned. Když se netrefíš, najdi další slovo a zkus to znovu. Po čtvrtém můžeš hádat, kolikrát chceš.</p>
 <p>Za první výhru na každé desce získáš <b>100, 150 nebo 200 XP</b> podle obtížnosti. Počítá se i výhra po prvním slově nebo s nápovědou.${catalogue.serverToday<='2026-12-31'?' Za každou novou prosincovou desku, kterou stihneš vyřešit a uložit na účet do konce prosince, získáš ještě 20 bodů do měsíční soutěže.':''}</p>
 <p>${ico('zoom',18)} zvětší písmena. ${helpIcon} napoví, když se zasekneš.</p>
 ${btn('close','Jdu na to','primary full')}`)
}
const wordOf=i=>i===8?'MÁMA':E.rows[i][2],textOf=i=>i===8?'Táta má malý batoh.':E.rows[i][0];
const strip=(i,a,b)=>proper(textOf(i)).slice(Math.min(a,b),Math.max(a,b)+1);
function unpaint(){root.querySelectorAll('.pick').forEach(x=>x.classList.remove('pick'))}
function paint(el,a,b){unpaint();el.querySelectorAll('.glyph').forEach(x=>x.classList.toggle('pick',+x.dataset.p>=Math.min(a,b)&&+x.dataset.p<=Math.max(a,b)))}
function enlarge(i){
 const pre=feedback?.i===i?feedback:null;close();zoom=i;feedback=pre;
 modal('Větší písmena',`<p>${master&&!g.h[i]?'Věta '+(i+1):E.rows[i][1]}</p>${graph(textOf(i),i,'',true)}<div class="response" data-fb="${i}" role="status"></div>
 <p class="status">Ťukni na začátek a konec slova. Když se netrefíš, výběr doladíš šipkami.</p>${btn('hint:'+i,helpIcon+' Nápověda','plain')}`,'zoompage');
 if(pre)paint($('#pop .sentence'),pre.a,pre.b);
 renderResponse()
}
function renderResponse(){
 root.querySelectorAll('.response').forEach(el=>{
  const f=feedback;
  if(!f||f.i!==+el.dataset.fb||el.closest('dialog')&&!$('#pop').open){el.innerHTML='';return}
  if(!el.closest('dialog')&&zoom!==-1)return;
  el.innerHTML=`<div class="oops"><span>${f.msg}</span>${btn('clear',ico('close',17),'link','Zrušit výběr')}</div>
  <div class="adjust">${btn('shift:l:-1','‹','adjuster','Začátek doleva',f.a===0)}${btn('shift:l:1','›','adjuster','Začátek doprava',f.a===f.b)}
  <strong>${strip(f.i,f.a,f.b)}</strong>
  ${btn('shift:r:-1','‹','adjuster','Konec doleva',f.b===f.a)}${btn('shift:r:1','›','adjuster','Konec doprava',f.b===proper(textOf(f.i)).length-1)}</div>`
 })
}
const accepts=(i,w)=>w===wordOf(i)||E.alternatives?.[i]?.includes(w);
function selection(i,a,b,adjusted=false){
 $('#note').textContent='';
 const w=strip(i,a,b);
 if(i===8){
  const done=w==='MÁMA';$('#pop .demoanswer').textContent=done?'A je tu MÁMA! Mezeru uprostřed prostě přeskočíš.':'Čteš „'+w+'“. Zkus spojit „má“ a „ma“.';
  if(done){$('#pop .sentence').outerHTML=graph(textOf(8),8,'MÁMA',true);tutorial=false}return
 }
 if(g.solved[i])return;
 if(!g.win)firstMove();
 if(accepts(i,w)){
   let extra=g.win;
   g.solved[i]=w;feedback=null;close();record(extra?'extra':'found');
   if(extra&&count()===4){result();return}
   draw();alertText(w+(extra?' · Doplněno':count()===4?' · Teď už tipuj bez omezení.':' · Teď si můžeš tipnout.'));return
 }
 let lo=Math.min(a,b),hi=Math.max(a,b),msg='Zkus posunout začátek nebo konec.';
 if(!adjusted&&!g.win)record('miss');
 let start=0,space=false;
 for(const part of textOf(i).split(' ')){start+=proper(part).length;if(start>lo&&start<=hi)space=true}
 if(!space)msg='Kousek slova musí být i za mezerou.';
 else if(E.recognized?.includes(w))msg='Taky slovo! Hledáme ale něco jiného.';
 else if(adjusted)msg='Uprav začátek nebo konec slova.';
 feedback={i,a:lo,b:hi,msg};renderResponse()
}
function nearest(el,x,y){
 let best=Infinity,idx=0;
 el.querySelectorAll('.glyph').forEach(t=>{const r=t.getBoundingClientRect();const dy=y<r.top?r.top-y:y>r.bottom?y-r.bottom:0,d=Math.hypot((r.left+r.right)/2-x,dy*4);if(d<best){idx=+t.dataset.p;best=d}});
 return idx
}
function showGlass(el,i,a,b){
 const lens=$('#glass'),r=el.querySelector('[data-p="'+b+'"]').getBoundingClientRect();
 const content=strip(i,a,b);
 lens.textContent=content.length>15?'…'+content.slice(-14):content;
 if($('#pop').open)$('#pop').append(lens);
 lens.hidden=false;
 // A dialog forms its own top layer. The inline selection is visible even on short screens.
 lens.style.left=Math.max(lens.offsetWidth/2+6,Math.min(innerWidth-lens.offsetWidth/2-6,r.x+r.width/2))+'px';lens.style.top=(r.y>72?r.y-54:r.bottom+9)+'px'
}
function hideGlass(){let gl=$('#glass');if(gl){gl.hidden=true;root.append(gl)}}
function applyRange(el,i,a,b){paint(el,a,b);selection(i,a,b)}
function tapLetter(el,i,j){
 if(pending?.el===el){let a=pending.at;pending=null;if(a===j){unpaint();feedback=null;renderResponse();return}applyRange(el,i,a,j)}
 else{pending={el,at:j};paint(el,j,j);feedback=null;renderResponse();if(i!==8&&zoom===-1)alertText('Teď označ druhý konec slova.')}
}
// Selecting the last word can replace the sheet with the win panel under a finger.
// A synthesized click must not press the button that just appeared there.
let pressOnLetters=false;
listen('pointerdown',e=>{if(e.isPrimary)pressOnLetters=!!e.target.closest('.sentence')},true);
listen('click',e=>{
 if(pressOnLetters&&e.detail>0){e.preventDefault();e.stopImmediatePropagation()}
 pressOnLetters=false
},true);
listen('pointerdown',e=>{
 const el=e.target.closest('.sentence');if(!el||e.button!==0||!e.isPrimary)return;
 const i=+el.dataset.row;if(i===8?!tutorial:mode!=='play'||g.solved[i])return;
 let j=nearest(el,e.clientX,e.clientY);el.setPointerCapture(e.pointerId);
 drag={el,i,j,end:j,other:pending?.el===el?pending.at:null,x:e.clientX,y:e.clientY,id:e.pointerId};
 let a=drag.other??j;paint(el,a,j);showGlass(el,i,a,j)
})
// Leave vertical pan to the browser. Consume a horizontal drag while selecting;
// otherwise Chrome can suppress the click after a completed selection.
listen('touchmove',e=>{
 if(!drag||!e.cancelable||e.touches.length!==1)return;
 const t=e.touches[0];if(drag.end!==drag.j||Math.abs(t.clientX-drag.x)>Math.abs(t.clientY-drag.y))e.preventDefault();
},{passive:false});
listen('pointermove',e=>{
 if(!drag||e.pointerId!==drag.id)return;
 const {el,i,j,x,y}=drag;if(Math.hypot(e.clientX-x,e.clientY-y)<5)return;
 const to=nearest(el,e.clientX,e.clientY);
 if(to!==drag.end){drag.end=to;paint(el,j,to);showGlass(el,i,j,to)}
})
listen('pointercancel',()=>{drag=null;pending=null;hideGlass();unpaint()})
listen('pointerup',e=>{
 if(!drag||e.pointerId!==drag.id)return;
 const {el,i,j,end}=drag;drag=null;hideGlass();
 if(j===end)tapLetter(el,i,j);else {pending=null;applyRange(el,i,j,end)}
})
function adjust(edge,dx){
 if(!feedback)return;
 const {i,a,b}=feedback,el=$(zoom===i?'#pop .sentence':'#main .sentence[data-row="'+i+'"]');
 const l=a+(edge==='l'?dx:0),r=b+(edge==='r'?dx:0);
 if(l>=0&&l<=r&&r<proper(textOf(i)).length){paint(el,l,r);selection(i,l,r,true)}
}
function help(i,more=false){
 close();feedback=null;renderResponse();
 const row=E.rows[i];
 if(!g.h[i]||more){if(!g.win)firstMove();g.h[i]=Math.min(3,g.h[i]+1);record('hint')}
 const stepLength=()=>row[2].length===3?'Má tři písmena.':row[2].length===4?'Má čtyři písmena.':'Má '+row[2].length+' písmen.';
 const start=()=> 'Začni na „'+row[2][0]+'“ ve slově „'+startsIn(row[0],row[2])+'“.';
 const steps=i===4?(hard?E.hints:[...E.hints.slice(0,2),'Odpověď je schovaná i v téhle větě. '+E.hints[2]]):master?['K téhle větě patří stopa „'+row[1].replace(/\.$/,'')+'“.',row[3],stepLength()+' '+start()]:[
  hard?row[3]:E.alternatives?.[i]?'Má pět nebo šest písmen.':stepLength(),
  hard?stepLength():row[3],start()
 ];
 if(master&&i!==4){
  const pool=$('.cluepool');if(pool)pool.outerHTML=masterClues();
  const line=root.querySelectorAll('.mline')[i];if(line)line.outerHTML=masterLine(row,i)
 }
 modal(i===4?'Ještě malá stopa':master?'Věta '+(i+1):row[1],`<p>${i===4?E.question:row[0]}</p><ol class="hints">${steps.slice(0,g.h[i]).map(t=>'<li>'+t+'</li>').join('')}</ol>
 <div class="group">${g.h[i]<3?btn('more:'+i,'Ještě trochu','choice'):''}${btn('close','Zpět do hry','primary')}</div>`)
}
function startsIn(s,w){let x=proper(s).indexOf(w);for(const token of s.split(' ')){if(x<proper(token).length)return token.replace(/[^\p{L}]/gu,'');x-=proper(token).length}}
const answerName=()=>g.alt||E.answer;
function checkAnswer(v){
 if(!canTry())return;const status=$('#status'),field=$('#answer');
 const fail=s=>{status.className='status error';status.textContent=s;field.focus();field.select()};
 const answer=ZapletkaAnswers.adjudicate(E,v);
 if(answer.tip){fail(answer.tip);return}
 if(answer.yes){
   g.guesses++;g.win=true;g.alt=answer.label||'';
   record('win',{found:count(),assisted:g.h.some(Boolean),early:count()<4});result(true);return
 }
 g.guesses++;g.blocked=count();g.blockedRows=Object.keys(g.solved).map(Number);record('guess');
 if(count()===4)fail('Tohle nesedí ke všem slovům. Zkus to znovu, pokusy máš neomezené.');
 else{$('#final').innerHTML=panel();alertText('Další slovo ti otevře nový pokus.')}
}


function masterRow(row,i){
 const a=E.rows[i][2],done=count()===4;
 const eq=(x,y)=>`<p class="equation"><b>${x}</b><span>${ico('next',16)}${y}</span></p>`;
 const detail=(x,y)=>`<p><b>${x}</b><span>${y}</span></p>`;
 if(!done)return detail(a,row[1]);
 switch(E.kind){
  case 'tails':return eq(a.slice(0,-1)+'<del>'+a.slice(-1)+'</del>',E.reveal[i].slice(0,-1)+'<mark>'+E.reveal[i].slice(-1)+'</mark>');
  case 'pairs':return detail(a,row[4]);
  case 'legs':{
   const [animal,feet,j]=E.reveal[i];
   return eq(E.rows[j][2],`${animal}<small>${feet} ${feet===2?'nohy':feet===4?'nohy':'nohou'}</small>`).replace('class="equation"','class="equation legrow"');
  }
  case 'numbers':{
   const pos=E.reveal[i]-1;const phrase=proper(row[0]);const pair=phrase.slice(pos,pos+2);
   return detail(a,`${row[4]} ${pos+1}. a ${pos+2}. písmeno <mark>${pair}</mark>`)
  }
  case 'bridge':{
   if(i>1)return '';
   const words=E.answer.toUpperCase().split(' ');
   return detail(words[i],`<span class="seams">${E.reveal[i].replace(/\[([^\]]+)\]/g,'<mark>$1</mark>')}</span>`)
  }
  case 'circle':{
   const j=E.reveal[i],r=E.rows[j],s=r[0];
   return detail(`${j+1}. <mark>${s.slice(0,2).toUpperCase()}</mark>${s.split(' ')[0].slice(2)}`,r[4])
  }
 }
 return detail(a,row[4]);
}
let numbered=false;
function padTabs(showWords){
 if(!master)return '';
 return `<div class="pad-tabs" role="group" aria-label="Pracovní lístek">
 <button data-act="sort" aria-pressed="${showWords===true}">Celá slova</button>
 <button data-act="sortLetter" aria-pressed="${showWords===false}">Písmena</button><button data-act="sentences" aria-pressed="${showWords===null}">Věty</button></div>`
}
function showWordOrder(){
 modal('Na zkoušku',`${padTabs(true)}<p>Poskládej si slova v jiném pořadí. Klepnutím je přesuneš dolů a zase zpátky.</p><div id="order"></div>${btn('close','Zpátky ke hře','primary full')}`,'workpad');
 renderOrder()
}
function chooseWord(i){
 if(!g.solved[i])return;
 const order=g.groups??=[];const j=order.indexOf(i);
 if(j===-1)order.push(i);else order.splice(j,1);
 save();renderOrder()
}
function renderOrder(){
 const order=g.groups??=[];
 const word=(i,lower=false)=>btn('sortWord:'+i,g.solved[i],'wordpiece'+(lower?' used':order.includes(i)?' dim':''),(lower?'Vrátit ':'Přesunout ')+g.solved[i]);
 $('#order').innerHTML=`<div class="choicewords">${E.rows.map((r,i)=>g.solved[i]?word(i):'').join('')}</div>
  <div class="wordplace">${order.map(i=>word(i,true)).join('')||'<span>Sem si odlož slova.</span>'}</div>
  ${btn('clearOrder',ico('back',16)+' Vrátit všechna slova','plain','',!order.length)}`
}
function showSentences(show=false){
 numbered=show;
 const indices=[0,1,2,3],order=[...(g.groups||[]),...indices.filter(i=>!g.groups?.includes(i))];
 const html=order.map(i=>{
   let n=0;
   const content=E.rows[i][0].split(' ').map(word=>{
    return '<span class="watchword">'+[...word].map(x=>proper(x)?`<span class="watchchar">${x}${numbered?`<small>${++n}</small>`:''}</span>`:x).join('')+'</span>'
   }).join(' ');
   return `<p class="watchline"><b>${i+1}</b><span>${content}</span></p>`;
 }).join('');
 const instruction=g.groups?.length?'Nahoře jsou věty v pořadí, které sis zvolil ve slovech.':'Pořadí vět si můžeš změnit v záložce Celá slova.';
 modal('Na zkoušku',`${padTabs(null)}<p>${instruction}</p>${btn('counting',numbered?'Schovat čísla':'Očíslovat písmena','plain')}<div>${html}</div>${btn('close','Zpátky ke hře','primary full')}`,'workpad');
}

function hardRow(r,i){
 const reveal=E.reveal[i];
 const word=r[2],left=`<b>${word}</b>`;
 const mark=t=>t.replace(/\[([^\]]+)\]/g,'<mark>$1</mark>');
 if(E.format==='omission')return `<p class="equation"><b>${mark(reveal)}</b><span>${ico('next',16)} ${reveal.replace(/\[.\]/g,'')}</span></p>`;
 if(E.format==='vowels')return `<p class="equation"><b>${word.replace(/[AEIOUYĚÁÉÍÓÚÝŮ]/g,'<del>$&</del>')}</b><span>${ico('next',16)} ${reveal}</span></p>`;
 if(E.format==='seams'){
  const words=E.seams;
  return `<p>${left}<span class="seams">${mark(words[i])}</span></p>`
 }
 if(E.format==='initials')return `<p class="equation">${left}<span>${ico('next',16)}<span><mark>${reveal[0]}</mark>${reveal.slice(1)}</span></span></p>`;
 return `<p>${left}<span>${r[4]}</span></p>`
}
function openPad(){
 close();if(master)return showWordOrder();showLetters()
}
function showLetters(){
 modal('Na zkoušku',`${padTabs(false)}<p>Poskládej si písmena, jak se ti zlíbí. Dalším klepnutím písmeno vrátíš. Tady o pokus nepřijdeš.</p><div id="slip"></div>${btn('close','Zpátky ke hře','primary full')}`,'workpad');
 showPad()
}
function showPad(){
 $('#slip').innerHTML=E.rows.map((row,i)=>{
  const w=g.solved[i];if(!w)return '';
  const order=g.pad[i]||[];
  const card=(l,n,active)=>btn('letter:'+i+':'+n,l,'scrap'+(active?' live':order.includes(n)?' dim':''),(active?'Vrátit ':'Písmeno ')+l);
  return `<section><div class="padsrc"><b>${i+1}</b>${Array.from(w,(v,n)=>card(v,n,false)).join('')}</div>
  <div class="paddst">${order.length?order.map(n=>card(w[n],n,true)).join(''):'<span>Sem si odlož písmena</span>'}${btn('clearPad:'+i,ico('close',17),'link','Vyprázdnit řádek '+(i+1),!order.length)}</div></section>`
 }).join('')
}
function padLetter(i,n){
 const order=g.pad[i];const a=order.indexOf(n);if(a===-1)order.push(n);else order.splice(a,1);
 save();showPad()
}
let firstVictory=false;
function showAward(){
 const panel=$('#wonReward');
 if(mode!=='result'||!panel||!g.win)return;
 const state=bridge.award?.(E.id),xp=rewardFor(E);
 const confirmed=state?.state==='confirmed'&&state.receipt?.points===xp;
 const guest=bridge.isGuest?.();
 const newlyGranted=firstVictory&&confirmed&&state.receipt.newlyGranted;
 const text=confirmed?newlyGranted?'Za první výhru':'Odměnu už máš na účtu.':
   guest?'Pro odměnu za první výhru se přihlas.':
   state?.state==='failed'?'Odměnu se nepodařilo uložit.':
   navigator.onLine===false?'XP připíšeme po připojení.':'Čekáme na potvrzení výhry.';
 const december=confirmed&&state.receipt.monthlyEditionPoints===20;
 panel.innerHTML=`<div><b>${newlyGranted?'+':''}${xp} XP</b> <span>${text}</span></div>
 ${december?newlyGranted?'<p>+20 bodů do prosincové soutěže</p>':'<p>V prosincové soutěži máš za tuhle partii 20 bodů.</p>':!confirmed&&eligibleForDecember(E)?'<p>Když se výhra uloží do konce prosince, získáš i 20 bodů do soutěže.</p>':''}
 ${state?.state==='failed'?btn('retryAward','Zkusit znovu','plain'):''}`;
}
function result(first=false){
 close();exit();mode='result';firstVictory=first;head();
 if(!bridge.award?.(E.id))bridge.claim?.(E.id,g);
 const next=editions.map((_,i)=>i).find(i=>!db.rounds[i].win);
 const intro=g.winAt?.early?'A je to tu! Stačilo ti najít '+(['','jedno slovo','dvě slova','tři slova'][g.winAt.found]||'pár slov')+'.':'A je to doma!';
 const how=E.other?.[g.alt]||{};
 const done=count()===4;
 $('#main').innerHTML=`<section class="win"><div class="victory"><div class="seal">${ico('check',28)}</div><h1 tabindex="-1">${answerName()}!</h1>
 <p>${intro}</p>${E.mirror?`<div class="mirror"><span>${E.mirror[0]}</span> ${E.mirror[1]}<span>${E.mirror[2]}</span></div>`:''}${done||E.mirror||how.early?'<p class="story">'+(how.story||E.payoff)+'</p>':''}</div>
 <div id="wonReward" class="won-reward" role="status" aria-live="polite"></div>
 <div class="reasons">${E.rows.map((r,i)=>{
   if(!g.solved[i])return '';
   if(master)return masterRow(r,i);
   if(hard)return hardRow(r,i);
   return `<p><b>${g.solved[i]}</b><span>${E.alternativesText?.[g.solved[i]]||how.rows?.[i]||r[4]}</span></p>`;
 }).join('')}</div>
 ${done?'':btn('extra','Ještě najít '+(count()===3?'poslední slovo':(4-count())+' slova'),'plain')}
 <div class="group balance">${btn('home','Na výběr partií','choice')}${next===undefined?btn('domu','Zpět domů','choice'):btn('go:'+next,db.rounds[next].first?'Rozehraná partie':'Další partie','choice')}</div></section>`;
 showAward();focusPage()
}

listen('submit',e=>{if(e.target.id==='guess'){e.preventDefault();checkAnswer($('#answer').value.normalize('NFC').trim())}})
listen('click',e=>{
 let button=e.target.closest('[data-act]');if(!button)return;
 const [action,param,v]=button.dataset.act.split(':');
 switch(action){
 case 'domu':bridge.onLeave();break;
 case 'easy':case 'hard':case 'master':if(pack!==action&&catalogue.decks[action].length){const pos=host.scrollTop;loadSet(action);bridge.selectPack(action);home();host.scrollTop=pos}break;
 case 'pad':openPad();break;
 case 'sort':showWordOrder();break;
 case 'sentences':showSentences();break;
 case 'counting':showSentences(!numbered);break;
 case 'sortLetter':showLetters();break;
 case 'sortWord':chooseWord(+param);break;
 case 'clearOrder':g.groups=[];save();renderOrder();break;
 case 'letter':padLetter(+param,+v);break;
 case 'clearPad':g.pad[+param]=[];save();showPad();break;
 case 'go':enter(+param);break;
 case 'extra':enter(index,true);break;
 case 'home':home();break;
 case 'result':result();break;
 case 'retryAward':if(mode==='result'&&g?.win){bridge.claim?.(E.id,g);showAward()}break;
 case 'learn':learn();break;
 case 'hint':help(+param);break;
 case 'more':help(+param,true);break;
 case 'zoom':enlarge(+param);break;
 case 'close':close();break;
 case 'clear':pending=feedback=null;unpaint();renderResponse();break;
 case 'shift':adjust(param,+v);break;
 }
})
$('#pop').addEventListener('close',()=>{if(!signal.aborted&&refreshed&&mode==='menu'&&!$('#pop').open)home()});
$('#pop').addEventListener('cancel',e=>{e.preventDefault();close()});
$('#pop').addEventListener('click',e=>{
 const d=$('#pop'),r=d.getBoundingClientRect();
 if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))close()
})
listen('keydown',e=>{
 const el=e.target.closest('.sentence.large');if(!el)return;
 const i=+el.dataset.row;if(i===8&&!tutorial)return;
 const letters=el.querySelectorAll('.glyph');let j=Number(el.dataset.cursor||0);
 if(['ArrowRight','ArrowLeft','Enter',' '].includes(e.key)){
  e.preventDefault();if(e.key==='ArrowRight')j=Math.min(j+1,letters.length-1);if(e.key==='ArrowLeft')j=Math.max(0,j-1);
  if(e.key==='Enter'||e.key===' '){tapLetter(el,i,j);return}
  el.dataset.cursor=j;letters.forEach((v,n)=>v.classList.toggle('cursor',n===j));letters[j].scrollIntoView({block:'nearest'});
  if(pending?.el===el)paint(el,pending.at,j)
 }
})

 const requested=editions.findIndex(e=>e.id===bridge.initialId);
 if(requested>=0&&!db.rounds[requested].win)enter(requested);
 else home();
 return {
  refreshAward(id){if(mode==='result'&&E?.id===id)showAward()},
  refreshProgress(nextBridge){
   if(signal.aborted)return;
   bridge=nextBridge;
   const y=host.scrollTop,previous=surface.activeElement?.dataset.act;
   if(mode==='menu'){
    loadSet(pack);
    if(!$('#pop').open){
     home();host.scrollTop=y;
     if(previous)root.querySelector('[data-act="'+previous+'"]')?.focus({preventScroll:true});
    }
    return;
   }
   for(const [i,edition] of editions.entries()){
    const updated=bridge.read(edition.id);
    if(updated)db.rounds[i]=updated;
   }
   const next=db.rounds[index];
   if(!next||JSON.stringify(g)===JSON.stringify(next))return;
   const won=g.win;
   // An account refresh must not discard a tip that is being typed. Keep it
   // only in this page, and only while this attempt is still open.
   const field=$('#answer'),draft=field?.value,focused=field&&surface.activeElement===field;
   const selection=focused?[field.selectionStart,field.selectionEnd]:null;
   g=next;
   if(g.win&&(!won||mode==='result')){result(false);return}
   pending=drag=feedback=null;hideGlass();
   draw();host.scrollTop=y;
   const restored=$('#answer');
   if(restored&&draft!==undefined){
    restored.value=draft;
    if(focused){restored.focus({preventScroll:true});restored.setSelectionRange(...selection)}
   }
  },
  updateCatalogue(data,nextBridge){
   if(signal.aborted||!data?.available)return;
   refreshed={data,bridge:nextBridge};
   if(mode==='menu'&&!$('#pop').open){
    const y=host.scrollTop,previous=surface.activeElement?.dataset.act;
    home();host.scrollTop=y;
    if(previous)root.querySelector('[data-act="'+previous+'"]')?.focus({preventScroll:true});
   }
  },
  modal(){return $('#pop')?.open?$('#pop'):null},
  closeModal(){if($('#pop')?.open)close()},
  back(){
   if($('#pop')?.open){close();return true}
   if(index>=0){home();return true}
   return false;
  },
  destroy(){
   if(signal.aborted)return;
   clearTimeout(clock);themeWatcher.disconnect();lifecycle.abort();
   if($('#pop')?.open)$('#pop').close();
   surface.replaceChildren();
  }
 };
 }
 window.PropletZapletkaView=Object.freeze({mount});
})();
