const APP_PREVIEW_RELEASE='proplet-v4.14.6-zpoll4146r1';
const APP_VERSION=window.PROPLET_RUNTIME_META?.version||'0.0.0';
function resetReloadEntry(){
 if(globalThis.performance?.getEntriesByType?.('navigation')?.[0]?.type!=='reload')return;
 const url=new URL(location.href);
 // The hosting preview can reload before its first render. Keep the requested Spojky view.
 const scorePreview=spojkyScorePreviewRoute(url.searchParams);
 for(const key of ['open','play','panel','collection'])if(key!=='open'||!scorePreview)url.searchParams.delete(key);
 history.replaceState(history.state,'',url.pathname+url.search+url.hash);
}
function spojkyScorePreviewRoute(params){
 if(globalThis.PROPLET_RUNTIME_META?.environment!=='preview'||(params.has('open')&&params.get('open')!=='spojky'))return null;
 if(params.get('spojkySample')==='1')return 'sample';
 if(params.get('spojkyPlaytest')==='1')return 'playtest';
 return null;
}
resetReloadEntry();
// A preview may use real player data only after its own server explicitly opts in.
// This is a UI capability, never authorization; all server write guards remain active.
let livePlayerPreviewEnabled=false,runtimeCapabilitiesChecked=false,runtimeCapabilitiesFlight=null,tajenkaIsolatedRuntime=false;
function previewRuntime(){return window.PROPLET_RUNTIME_ENV==='preview'||window.PROPLET_RUNTIME_META?.environment==='preview'}
function livePlayerPreview(){return previewRuntime()&&livePlayerPreviewEnabled===true}
let monthlyPreviewClockOffsetMs=null;
const MONTHLY_PREVIEW_CLOCK_KEY='proplet-monthly-preview-clock-v1';
function clearMonthlyPreviewClock(){monthlyPreviewClockOffsetMs=null;try{localStorage.removeItem(MONTHLY_PREVIEW_CLOCK_KEY)}catch{}}
function restoreMonthlyPreviewClock(){
 try{
  if(typeof previewRuntime!=='function'||!previewRuntime())return false;
  const saved=JSON.parse(localStorage.getItem(MONTHLY_PREVIEW_CLOCK_KEY)||'null'),age=Date.now()-saved?.receivedAt;
  if(saved?.origin!==location.origin||saved?.databaseRef!=='eanzztstmwlamwfdskbf'||saved?.branch!=='codex/monthly-competition-202611'||!Number.isFinite(saved?.offsetMs)||Math.abs(saved.offsetMs)>100*86400000||!Number.isFinite(age)||age<0||age>86400000)return false;
  monthlyPreviewClockOffsetMs=saved.offsetMs;return true;
 }catch{return false}
}
restoreMonthlyPreviewClock();
function acceptMonthlyPreviewClock(config){
 const clock=config?.monthlyPreview;
 if(config?.environment!=='preview'||clock?.isolated!==true||clock?.databaseRef!=='eanzztstmwlamwfdskbf'||clock?.branch!=='codex/monthly-competition-202611'){
  if(clock||config?.environment==='production'||config?.environment==='preview')clearMonthlyPreviewClock();
  return false;
 }
 const stamp=Date.parse(clock.qaNow||config.serverNow||'');
 if(!Number.isFinite(stamp)){clearMonthlyPreviewClock();return false}
 monthlyPreviewClockOffsetMs=stamp-Date.now();
 try{localStorage.setItem(MONTHLY_PREVIEW_CLOCK_KEY,JSON.stringify({origin:location.origin,databaseRef:clock.databaseRef,branch:clock.branch,offsetMs:monthlyPreviewClockOffsetMs,receivedAt:Date.now()}))}catch{}
 return true;
}
function monthlyPreviewNow(){return new Date(Date.now()+(monthlyPreviewClockOffsetMs??0))}
function resultCompletedAt(){return monthlyPreviewNow().toISOString()}
let entryExperimentEnabled=false,entryExperimentTest=false;
function acceptRuntimeCapabilities(config){
 entryExperimentEnabled=config?.entryExperimentEnabled===true;
 entryExperimentTest=['local','preview'].includes(config?.environment);
 acceptMonthlyPreviewClock(config);
 runtimeCapabilitiesChecked=true;
 livePlayerPreviewEnabled=config?.environment==='preview'&&config?.livePlayerPreview===true;
 globalThis.PROPLET_SPOJKY_SCORE_PREVIEW=config?.environment==='preview'&&config?.spojkyScorePreview===true;
 globalThis.PROPLET_LOCAL_BOARD_PREVIEW=config?.environment==='preview'&&config?.localBoardPreview===true&&!livePlayerPreviewEnabled;
 globalThis.PROPLET_LAST_MOVE_BOARD=globalThis.PROPLET_LOCAL_BOARD_PREVIEW?config.lastMoveSample:null;
 tajenkaIsolatedRuntime=['local','preview'].includes(config?.environment)&&config?.livePlayerPreview!==true;
 if(config?.environment==='preview')window.PROPLET_RUNTIME_ENV='preview';
 if(livePlayerPreview()){
  // Date/content demonstrations must never select future/test content for a real account.
  CONTENT_PREVIEW_DATE='';TAJENKA_PREVIEW=false;GEN4_CANDIDATE_PREVIEW=false;GEN5_CANDIDATE_PREVIEW=false;
  refreshTajenkaAvailability();
 }
 return livePlayerPreview();
}
async function loadRuntimeCapabilities(){
 if(runtimeCapabilitiesChecked)return livePlayerPreview();
 if(runtimeCapabilitiesFlight)return runtimeCapabilitiesFlight;
 runtimeCapabilitiesFlight=(async()=>{
  const params=new URLSearchParams(location.search);
  const sampleRequested=params.get('ukazka')==='posledni-tah'||(previewRuntime()&&params.get('spojkyPlaytest')==='1');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),sampleRequested?20000:3000);
  try{
   const response=await fetch('/api/config',{cache:'no-store',signal:controller.signal});
   if(!response.ok||(response.url&&new URL(response.url,location.origin).origin!==location.origin))throw new Error('runtime-config-unavailable');
   return acceptRuntimeCapabilities(await response.json());
  }catch{livePlayerPreviewEnabled=false;runtimeCapabilitiesChecked=false;return false}finally{clearTimeout(timer);runtimeCapabilitiesFlight=null}
 })();
 return runtimeCapabilitiesFlight;
}
window.PropletClientDiagnostics?.claimErrorListeners?.();
const RANK_RULES='Nejdřív rozhoduje počet nápověd, pak čas a počet tahů.';
const COLORS=['#7A3B32','#175944','#2E507E','#66500F','#574A8A','#7A3E61','#0F5862','#6B3F19','#3E5918','#1D526A','#6E3D79','#303A78'];
const AVATARS=["🙂","😎","🤓","🥳","🦊","🐱","🐶","🐼","🐯","🦁","🐸","🐵","🦄","🐲","🦖","🐙","🦉","🐝","🦋","🐧","🚀","⚡","🔥","🌈","🍕","⚽","🎮","🧩","🤯","👑","🦄✨","☠️","☢️","🌺","🛸","👽","💣","😈","🤖","🌩️","🐕","🐕‍🦺","👻","🐉","🍄","🎲","🪐"];
const SUPPORT_MODES={
 beginner:{icon:'🐣',label:'Brzy',desc:'Nabídne pomoc po 45 s bez nového slova.',idleMs:45000,seconds:45},
 younger:{icon:'🧒',label:'Vyváženě',desc:'Nabídne pomoc po 70 s bez nového slova.',idleMs:70000,seconds:70},
 older:{icon:'🎒',label:'Dát mi čas',desc:'Nabídne pomoc po 100 s bez nového slova.',idleMs:100000,seconds:100},
 none:{icon:'🧠',label:'Nenabízet',desc:'Pomocník sám pomoc nenabídne.',idleMs:0,seconds:0}
};
const WIN_PRAISE={
 easy:['A je to!','Bez problémů.','To byla pohoda.','Hezky propleteno.','To sedlo.','Další je doma.'],
 medium:['Pěkná práce!','Je to tam!','To se povedlo.','Pěkně sis s tím poradil.','Tohle sedlo.','Další je doma.'],
 hard:['Těžká? Pro tebe ne!','Fíha. Pěkný výkon.','Těžká je doma.','Klobouk dolů.','Tohle už nebyla náhoda.','Tohle už něco znamená.'],
 hardcore:['Tak kdo s koho?','Fíha. Respekt!','Klobouk dolů!','Je po něm, nesežral tě!','Další kousek za pasem.','Tvůj mozek odolal.'],
 mozkomor:['Tebe nic nezdolá!','Tohle už je jiná liga.','Našel jsi na Mozkomora recept.','Tvé neurony opět vítězí!','Velký klobouk, hodně dolů.','Endgame? Zjevně nesouhlasíš.']
};
const DIFF={
  easy:{label:'Snadná',icon:'/difficulty/printshop/easy.webp',desc:'6×6, menší plocha a přehlednější cesty.',xp:15},
  medium:{label:'Střední',icon:'/difficulty/printshop/medium.webp',desc:'Postupně větší plocha od přehledných cest k prvním zákrutám.',xp:25},
  hard:{label:'Těžká',icon:'/difficulty/printshop/hard.webp',desc:'8×8 až 9×9, delší slova a ostré zákruty.',xp:50},
  hardcore:{label:'Mozkožrout',icon:'/difficulty/printshop/hardcore.webp',desc:'10×10, dlouhá slova, šneci a minimum krátkých slov.',xp:100},
  mozkomor:{label:'Mozkomor',icon:'/difficulty/printshop/mozkomor.webp',desc:'10×10, náročné cesty pro každého, kdo má chuť na výzvu.',xp:150}
};
// Released sixth difficulty; existing progress remains in its original slots.
 DIFF.mozkokalypsa={label:'Mozkokalypsa',icon:'/difficulty/printshop/mozkokalypsa-series-ochre.svg',desc:'10×10, stovka nových desek, čtrnáct slov a plná mřížka.',xp:200};
 WIN_PRAISE.mozkokalypsa=['Mozkokalypsa rozpletena!','Tohle byla pořádná výzva.','Každé políčko má své místo.','Klobouk dolů!'];
const MOZKOMOR_QA_PRODUCTION_HOSTS=new Set(['proplet-nine.vercel.app','proplet-pavel-prouzas-projects.vercel.app','proplet-git-main-pavel-prouzas-projects.vercel.app']);
const MOZKOMOR_QA_HOST=location.hostname.endsWith('.vercel.app')&&location.hostname.includes('-git-')&&!MOZKOMOR_QA_PRODUCTION_HOSTS.has(location.hostname);
const MOZKOMOR_QA_PARAM=MOZKOMOR_QA_HOST?new URLSearchParams(location.search).get('mozkomor'):'';
const MOZKOMOR_QA_PREVIEW=MOZKOMOR_QA_PARAM==='final'||window.PROPLET_RUNTIME_META?.gen5CandidatePreview===true;
const isMozkomorQaDifficulty=diff=>!livePlayerPreview()&&MOZKOMOR_QA_PREVIEW&&diff==='mozkomor';
function difficultyIconMarkup(diff,className='difficulty-icon-img'){
 const d=DIFF[diff];return d?`<img class="${className}" src="${d.icon}" alt="" aria-hidden="true" draggable="false">`:'';
}
const BADGES=[
 {days:1,icon:'🥉',name:'První zářez'},{days:3,icon:'❤️',name:'Srdcař'},{days:5,icon:'⭐',name:'Pětka'},
 {days:7,icon:'🔥',name:'Týden v plamenech'},{days:10,icon:'🏆',name:'Desítka'},{days:14,icon:'⚡',name:'Půlměsíc'},
 {days:21,icon:'🦉',name:'Mistr slov'},{days:30,icon:'👑',name:'Koruna'},{days:50,icon:'💎',name:'Diamant'},{days:100,icon:'🚀',name:'Legenda'}
];
const LEVELS=[
 {xp:0,icon:'🌱',name:'Nováček',phase:'První kroky'},
 {xp:100,icon:'🧩',name:'Písmenkář',phase:'První kroky'},
 {xp:250,icon:'🧵',name:'Hledač nití',phase:'První kroky'},
 {xp:400,icon:'🔎',name:'Slovolovec',phase:'První kroky'},
 {xp:600,icon:'🪢',name:'Propletač',phase:'První kroky'},
 {xp:850,icon:'↪️',name:'Kličkař',phase:'První kroky'},
 {xp:1100,icon:'🧶',name:'Uzlovač',phase:'První kroky'},
 {xp:1450,icon:'🛤️',name:'Cestář',phase:'První kroky'},
 {xp:1800,icon:'🌿',name:'Stopař slov',phase:'První kroky'},
 {xp:2200,icon:'🔦',name:'Průzkumník mřížky',phase:'První kroky'},
 {xp:2700,icon:'🧱',name:'Labyrintník',phase:'První kroky'},
 {xp:3250,icon:'♟️',name:'Slovní taktik',phase:'První kroky'},
 {xp:3850,icon:'🐉',name:'Krotitel zákrut',phase:'První kroky'},
 {xp:4500,icon:'🧭',name:'Mistr cest',phase:'Mistrovství'},
 {xp:5200,icon:'🌀',name:'Mistr zákrut',phase:'Mistrovství'},
 {xp:6000,icon:'🐌',name:'Mistr šneků',phase:'Mistrovství'},
 {xp:6800,icon:'🥷',name:'Propletový ninja',phase:'Mistrovství'},
 {xp:7700,icon:'⚗️',name:'Slovní alchymista',phase:'Mistrovství'},
 {xp:8700,icon:'✨',name:'Slovní mág',phase:'Mistrovství'},
 {xp:9700,icon:'🔮',name:'Mřížkový mág',phase:'Mistrovství'},
 {xp:11000,icon:'🪄',name:'Slovočaroděj',phase:'Mistrovství'},
 {xp:12500,icon:'🤯',name:'Krotitel Mozkožroutů',phase:'Mistrovství'},
 {xp:14000,icon:'🛡️',name:'Strážce mřížky',phase:'Mistrovství'},
 {xp:15800,icon:'🕸️',name:'Architekt labyrintu',phase:'Velmistři a strážci'},
 {xp:18300,icon:'📜',name:'Mistr skrytých cest',phase:'Velmistři a strážci'},
 {xp:20000,icon:'♾️',name:'Mistr nekonečna',phase:'Velmistři a strážci'},
 {xp:21500,icon:'💎',name:'Velmistr Propletu',phase:'Velmistři a strážci'},
 {xp:25000,icon:'🎓',name:'Arcimistr Propletu',phase:'Velmistři a strážci'},
 {xp:27500,icon:'🗝️',name:'Strážce tajných cest',phase:'Velmistři a strážci'},
 {xp:30000,icon:'🛡️',name:'Strážce všech cest',phase:'Velmistři a strážci'},
 {xp:32500,icon:'🏰',name:'Král mřížky',phase:'Velmistři a strážci'},
 {xp:35000,icon:'🗿',name:'Propletový titán',phase:'Velmistři a strážci'},
 {xp:38500,icon:'🌌',name:'Nadslovník',phase:'Velmistři a strážci'},
 {xp:42000,icon:'🌠',name:'Hvězdný propletač',phase:'Za hranice mřížky'},
 {xp:46000,icon:'🛰️',name:'Orbitální luštitel',phase:'Za hranice mřížky'},
 {xp:50500,icon:'🚀',name:'Galaktický slovolovec',phase:'Za hranice mřížky'},
 {xp:55500,icon:'🧭',name:'Hvězdný navigátor',phase:'Za hranice mřížky'},
 {xp:58000,icon:'🌠',name:'Čtenář souhvězdí',phase:'Za hranice mřížky'},
 {xp:61000,icon:'⭐',name:'Strážce souhvězdí',phase:'Za hranice mřížky'},
 {xp:66000,icon:'🌟',name:'Mistr hvězdných cest',phase:'Za hranice mřížky'},
 {xp:70500,icon:'🌠',name:'Architekt souhvězdí',phase:'Za hranice mřížky'},
 {xp:75000,icon:'☀️',name:'Strážce slovního vesmíru',phase:'Za hranice mřížky'},
 {xp:80000,icon:'🌍',name:'Mistr slovního vesmíru',phase:'Za hranice mřížky'},
 {xp:85000,icon:'🌌',name:'Architekt slovního vesmíru',phase:'Za hranice mřížky'},
 {xp:90000,icon:'👑',name:'Vládce slovního vesmíru',phase:'Za hranice mřížky'},
 {xp:95000,icon:'🛡️',name:'Strážce nekonečna',phase:'Za hranice mřížky'},
 {xp:100000,icon:'💎',name:'Velmistr nekonečna',phase:'Za hranice mřížky'},
 {xp:105000,icon:'🎓',name:'Arcimistr nekonečna',phase:'Za hranice mřížky'},
 {xp:110000,icon:'👑',name:'Legenda Propletu',phase:'Legendy'},
 {xp:115000,icon:'🏆',name:'Absolutní Propletač',phase:'Legendy'},
 {xp:120000,icon:'🌌',name:'Legenda bez konce',phase:'Legendy'}
];
const ACHIEVEMENT_GROUPS=[
 ['general','Celkový postup'],['easy','Snadná'],['medium','Střední'],['hard','Těžká'],['hardcore','Mozkožrout'],['mozkomor','Mozkomor'],['mozkokalypsa','Mozkokalypsa'],
 ['daily','Denní výzva'],['tajenka','Tajenka'],['discovery','Objevená slova'],
 ['clean','Čistá řešení'],['cleanDaily','Čisté Daily'],['xp','XP'],['speed','Rychlost'],['rescue','Záchrana série']
];
const ACHIEVEMENTS=[
 {id:'all-1',group:'general',icon:'🧩',name:'První Proplet',desc:'Vyřeš první úlohu',value:s=>s.totalCompleted||0,target:1},
 {id:'all-5',group:'general',icon:'🖐️',name:'Pětka v kapse',desc:'Vyřeš 5 úloh',value:s=>s.totalCompleted||0,target:5},
 {id:'all-10',group:'general',icon:'🔟',name:'Rozjezd',desc:'Vyřeš 10 úloh',value:s=>s.totalCompleted||0,target:10},
 {id:'all-25',group:'general',icon:'🎯',name:'Čtvrtsto',desc:'Vyřeš 25 úloh',value:s=>s.totalCompleted||0,target:25},
 {id:'all-50',group:'general',icon:'🛤️',name:'Půl stovky',desc:'Vyřeš 50 úloh',value:s=>s.totalCompleted||0,target:50},
 {id:'all-100',group:'general',icon:'💯',name:'Stovka úloh',desc:'Vyřeš 100 úloh',value:s=>s.totalCompleted||0,target:100},
 {id:'all-250',group:'general',icon:'🚂',name:'Nezastavitelný',desc:'Vyřeš 250 úloh',value:s=>s.totalCompleted||0,target:250},
 {id:'all-400',group:'general',icon:'🏃',name:'Propletový maratonec',desc:'Vyřeš 400 úloh',value:s=>s.totalCompleted||0,target:400},
 {id:'all-800',group:'general',icon:'🌌',name:'Nekonečný propletač',desc:'Vyřeš 800 úloh',value:s=>s.totalCompleted||0,target:800},

 {id:'easy-1',group:'easy',icon:'🌱',name:'První klíček',desc:'Dokonči první Snadnou',value:s=>s.freeCompleted?.easy||0,target:1},
 {id:'easy-10',group:'easy',icon:'🌿',name:'Rozcvička',desc:'Dokonči 10 Snadných',value:s=>s.freeCompleted?.easy||0,target:10},
 {id:'easy-25',group:'easy',icon:'🍀',name:'Lehká váha',desc:'Dokonči 25 Snadných',value:s=>s.freeCompleted?.easy||0,target:25},
 {id:'easy-50',group:'easy',icon:'🌳',name:'Půlka zahrady',desc:'Dokonči 50 Snadných',value:s=>s.freeCompleted?.easy||0,target:50},
 {id:'easy-100',group:'easy',icon:'🏡',name:'Zelený velmistr',desc:'Dokonči 100 Snadných',value:s=>s.freeCompleted?.easy||0,target:100},
 {id:'easy-200',group:'easy',icon:'🌲',name:'Vládce zelené banky',desc:'Dokonči 200 Snadných',value:s=>s.freeCompleted?.easy||0,target:200},

 {id:'medium-1',group:'medium',icon:'🧠',name:'Hlavička',desc:'Dokonči první Střední',value:s=>s.freeCompleted?.medium||0,target:1},
 {id:'medium-10',group:'medium',icon:'🤔',name:'Mozkovna',desc:'Dokonči 10 Středních',value:s=>s.freeCompleted?.medium||0,target:10},
 {id:'medium-25',group:'medium',icon:'🧐',name:'Přemýšlivec',desc:'Dokonči 25 Středních',value:s=>s.freeCompleted?.medium||0,target:25},
 {id:'medium-50',group:'medium',icon:'🧬',name:'Šedá kůra',desc:'Dokonči 50 Středních',value:s=>s.freeCompleted?.medium||0,target:50},
 {id:'medium-100',group:'medium',icon:'🎓',name:'Mistr středu',desc:'Dokonči 100 Středních',value:s=>s.freeCompleted?.medium||0,target:100},
 {id:'medium-200',group:'medium',icon:'🧬',name:'Dvojitá mozkovna',desc:'Dokonči 200 Středních',value:s=>s.freeCompleted?.medium||0,target:200},

 {id:'hard-1',group:'hard',icon:'🧨',name:'Odvážlivec',desc:'Dokonči první Těžkou',value:s=>s.freeCompleted?.hard||0,target:1},
 {id:'hard-5',group:'hard',icon:'💥',name:'Rozbuška',desc:'Dokonči 5 Těžkých',value:s=>s.freeCompleted?.hard||0,target:5},
 {id:'hard-10',group:'hard',icon:'🦾',name:'Nebojácný',desc:'Dokonči 10 Těžkých',value:s=>s.freeCompleted?.hard||0,target:10},
 {id:'hard-25',group:'hard',icon:'⛏️',name:'Těžká práce',desc:'Dokonči 25 Těžkých',value:s=>s.freeCompleted?.hard||0,target:25},
 {id:'hard-50',group:'hard',icon:'🗿',name:'Ocelová hlava',desc:'Dokonči 50 Těžkých',value:s=>s.freeCompleted?.hard||0,target:50},
 {id:'hard-100',group:'hard',icon:'🏆',name:'Demoliční četa',desc:'Dokonči 100 Těžkých',value:s=>s.freeCompleted?.hard||0,target:100},
 {id:'hard-200',group:'hard',icon:'⚒️',name:'Nezničitelná hlava',desc:'Dokonči 200 Těžkých',value:s=>s.freeCompleted?.hard||0,target:200},

 {id:'hc-1',group:'hardcore',icon:'🤯',name:'Mozkožrout',desc:'Dokonči první Mozkožrout',value:s=>s.freeCompleted?.hardcore||0,target:1},
 {id:'hc-5',group:'hardcore',icon:'🍽️',name:'Nakrmil Mozkožrouta',desc:'Dokonči 5 Mozkožroutů',value:s=>s.freeCompleted?.hardcore||0,target:5},
 {id:'hc-10',group:'hardcore',icon:'🔥',name:'Neurony v plamenech',desc:'Dokonči 10 Mozkožroutů',value:s=>s.freeCompleted?.hardcore||0,target:10},
 {id:'hc-25',group:'hardcore',icon:'🐌',name:'Požírač šneků',desc:'Dokonči 25 Mozkožroutů',value:s=>s.freeCompleted?.hardcore||0,target:25},
 {id:'hc-50',group:'hardcore',icon:'🧠',name:'Mozkový kulturista',desc:'Dokonči 50 Mozkožroutů',value:s=>s.freeCompleted?.hardcore||0,target:50},
 {id:'hc-100',group:'hardcore',icon:'👑',name:'Mozkožroutí král',desc:'Dokonči 100 Mozkožroutů',value:s=>s.freeCompleted?.hardcore||0,target:100},
 {id:'hc-200',group:'hardcore',icon:'🧠',name:'Mozkožroutí nesmrtelný',desc:'Dokonči 200 Mozkožroutů',value:s=>s.freeCompleted?.hardcore||0,target:200},

 {id:'daily-1',group:'daily',icon:'☀️',name:'Dnešní dávka',desc:'Dokonči první Denní výzvu',value:s=>s.dailyCompleted||0,target:1},
 {id:'daily-3',group:'daily',icon:'🌤️',name:'Tři slunce',desc:'Dokonči 3 Denní výzvy',value:s=>s.dailyCompleted||0,target:3},
 {id:'daily-7',group:'daily',icon:'📅',name:'Týdenní hráč',desc:'Dokonči 7 Denních výzev',value:s=>s.dailyCompleted||0,target:7},
 {id:'daily-14',group:'daily',icon:'🗓️',name:'Dva týdny',desc:'Dokonči 14 Denních výzev',value:s=>s.dailyCompleted||0,target:14},
 {id:'daily-30',group:'daily',icon:'🌞',name:'Měsíčník',desc:'Dokonči 30 Denních výzev',value:s=>s.dailyCompleted||0,target:30},
 {id:'daily-50',group:'daily',icon:'🌻',name:'Sluneční sběratel',desc:'Dokonči 50 Denních výzev',value:s=>s.dailyCompleted||0,target:50},
 {id:'daily-100',group:'daily',icon:'💯',name:'Stovka rán',desc:'Dokonči 100 Denních výzev',value:s=>s.dailyCompleted||0,target:100},
 {id:'daily-200',group:'daily',icon:'🧭',name:'Kalendářní démon',desc:'Dokonči 200 Denních výzev',value:s=>s.dailyCompleted||0,target:200},
 {id:'daily-365',group:'daily',icon:'🌍',name:'Celý rok',desc:'Dokonči 365 Denních výzev',value:s=>s.dailyCompleted||0,target:365},

 {id:'tajenka-1',group:'tajenka',icon:'✦',name:'První tajemství',desc:'Odhal první Tajenku',value:s=>s.tajenkaCompleted||0,target:1},
 {id:'tajenka-3',group:'tajenka',icon:'🗝️',name:'Čtenář mezi řádky',desc:'Odhal 3 Tajenky',value:s=>s.tajenkaCompleted||0,target:3},
 {id:'tajenka-5',group:'tajenka',icon:'💭',name:'Sběratel myšlenek',desc:'Odhal 5 Tajenek',value:s=>s.tajenkaCompleted||0,target:5},
 {id:'tajenka-10',group:'tajenka',icon:'📜',name:'Mistr skrytých vět',desc:'Odhal 10 Tajenek',value:s=>s.tajenkaCompleted||0,target:10},

 {id:'mozkomor-1',group:'mozkomor',icon:'🕳️',name:'Vstup do Hlubiny',desc:'Dokonči první Mozkomor',value:s=>s.mozkomorCompleted||0,target:1},
 {id:'mozkomor-5',group:'mozkomor',icon:'🧠',name:'Pětkrát bez milosti',desc:'Dokonči 5 Mozkomorů',value:s=>s.mozkomorCompleted||0,target:5},
 {id:'mozkomor-10',group:'mozkomor',icon:'🌀',name:'Krotitel chaosu',desc:'Dokonči 10 Mozkomorů',value:s=>s.mozkomorCompleted||0,target:10},
 {id:'mozkomor-25',group:'mozkomor',icon:'🕸️',name:'Pán zákrut',desc:'Dokonči 25 Mozkomorů',value:s=>s.mozkomorCompleted||0,target:25},
 {id:'mozkomor-50',group:'mozkomor',icon:'⚙️',name:'Neuron z ocele',desc:'Dokonči 50 Mozkomorů',value:s=>s.mozkomorCompleted||0,target:50},
 {id:'mozkomor-100',group:'mozkomor',icon:'👁️',name:'Mozkomorova Nemesis',desc:'Dokonči všech 100 Mozkomorů',value:s=>s.mozkomorCompleted||0,target:100},

 {id:'mozkokalypsa-1',group:'mozkokalypsa',icon:'🌀',name:'První trhlina',desc:'Dokonči první desku Mozkokalypsy',value:s=>s.freeCompleted?.mozkokalypsa||0,target:1},
 {id:'mozkokalypsa-5',group:'mozkokalypsa',icon:'🌀',name:'Za bodem zlomu',desc:'Dokonči 5 různých desek Mozkokalypsy',value:s=>s.freeCompleted?.mozkokalypsa||0,target:5},
 {id:'mozkokalypsa-10',group:'mozkokalypsa',icon:'🌀',name:'Oko bouře',desc:'Dokonči 10 různých desek Mozkokalypsy',value:s=>s.freeCompleted?.mozkokalypsa||0,target:10},
 {id:'mozkokalypsa-25',group:'mozkokalypsa',icon:'🌀',name:'Krotitel pohromy',desc:'Dokonči 25 různých desek Mozkokalypsy',value:s=>s.freeCompleted?.mozkokalypsa||0,target:25},
 {id:'mozkokalypsa-50',group:'mozkokalypsa',icon:'🌀',name:'Nezlomná mysl',desc:'Dokonči 50 různých desek Mozkokalypsy',value:s=>s.freeCompleted?.mozkokalypsa||0,target:50},
 {id:'mozkokalypsa-75',group:'mozkokalypsa',icon:'🌀',name:'Vládce epicentra',desc:'Dokonči 75 různých desek Mozkokalypsy',value:s=>s.freeCompleted?.mozkokalypsa||0,target:75},
 {id:'mozkokalypsa-100',group:'mozkokalypsa',icon:'👑',name:'Poslední slovo',desc:'Dokonči 100 různých desek Mozkokalypsy',value:s=>s.freeCompleted?.mozkokalypsa||0,target:100},

 {id:'discovery-1',group:'discovery',icon:'👍',name:'Slovo navíc',desc:'Objev první platné vedlejší slovo',value:s=>s.discoveredWords||0,target:1},
 {id:'discovery-10',group:'discovery',icon:'🌿',name:'Boční stezka',desc:'Objev 10 různých vedlejších slov',value:s=>s.discoveredWords||0,target:10},
 {id:'discovery-50',group:'discovery',icon:'🔦',name:'Lovec skrytých slov',desc:'Objev 50 různých vedlejších slov',value:s=>s.discoveredWords||0,target:50},
 {id:'discovery-100',group:'discovery',icon:'🏺',name:'Slovní archeolog',desc:'Objev 100 různých vedlejších slov',value:s=>s.discoveredWords||0,target:100},

 {id:'clean-1',group:'clean',icon:'✨',name:'Bez berliček',desc:'Vyřeš první úlohu bez nápovědy',value:s=>s.cleanSolves||0,target:1},
 {id:'clean-5',group:'clean',icon:'🫧',name:'Čistá pětka',desc:'5 čistých řešení',value:s=>s.cleanSolves||0,target:5},
 {id:'clean-10',group:'clean',icon:'🧼',name:'Čistá desítka',desc:'10 čistých řešení',value:s=>s.cleanSolves||0,target:10},
 {id:'clean-25',group:'clean',icon:'💎',name:'Bez nápovědy',desc:'25 čistých řešení',value:s=>s.cleanSolves||0,target:25},
 {id:'clean-50',group:'clean',icon:'🦅',name:'Samostatný mozek',desc:'50 čistých řešení',value:s=>s.cleanSolves||0,target:50},
 {id:'clean-100',group:'clean',icon:'🪞',name:'Čistokrevný propletač',desc:'100 čistých řešení',value:s=>s.cleanSolves||0,target:100},
 {id:'clean-250',group:'clean',icon:'🧙',name:'Nápovědy jsou pro ostatní',desc:'250 čistých řešení',value:s=>s.cleanSolves||0,target:250},

 {id:'cd-1',group:'cleanDaily',icon:'🌅',name:'Čisté slunce',desc:'Denní výzva čistě',value:s=>s.cleanDaily||0,target:1},
 {id:'cd-7',group:'cleanDaily',icon:'🌈',name:'Sedm čistých rán',desc:'7 Denních výzev čistě',value:s=>s.cleanDaily||0,target:7},
 {id:'cd-30',group:'cleanDaily',icon:'☀️',name:'Čistý měsíc',desc:'30 Denních výzev čistě',value:s=>s.cleanDaily||0,target:30},
 {id:'cd-100',group:'cleanDaily',icon:'🌟',name:'Sluneční purista',desc:'100 Denních výzev čistě',value:s=>s.cleanDaily||0,target:100},

 {id:'xp-100',group:'xp',icon:'💯',name:'První stovka XP',desc:'Nasbírej 100 XP',value:s=>s.points||0,target:100},
 {id:'xp-500',group:'xp',icon:'🪙',name:'Sběrač XP',desc:'Nasbírej 500 XP',value:s=>s.points||0,target:500},
 {id:'xp-1000',group:'xp',icon:'💰',name:'Tisícovka',desc:'Nasbírej 1 000 XP',value:s=>s.points||0,target:1000},
 {id:'xp-2500',group:'xp',icon:'🎒',name:'Pokladnice',desc:'Nasbírej 2 500 XP',value:s=>s.points||0,target:2500},
 {id:'xp-5000',group:'xp',icon:'🏦',name:'Pět tisíc',desc:'Nasbírej 5 000 XP',value:s=>s.points||0,target:5000},
 {id:'xp-10000',group:'xp',icon:'🔢',name:'Pěticiferný',desc:'Nasbírej 10 000 XP',value:s=>s.points||0,target:10000},
 {id:'xp-25000',group:'xp',icon:'💸',name:'XP magnát',desc:'Nasbírej 25 000 XP',value:s=>s.points||0,target:25000},
 {id:'xp-40000',group:'xp',icon:'🛡️',name:'Čtyřicet tisíc cest',desc:'Nasbírej 40 000 XP',value:s=>s.points||0,target:40000},
 {id:'xp-50000',group:'xp',icon:'🚀',name:'Padesátitisícový let',desc:'Nasbírej 50 000 XP',value:s=>s.points||0,target:50000},
 {id:'xp-61000',group:'xp',icon:'🏆',name:'Absolutní sběratel',desc:'Nasbírej 61 000 XP',value:s=>s.points||0,target:61000},
 {id:'xp-75000',group:'xp',icon:'🗝️',name:'Klíč ke všem cestám',desc:'Nasbírej 75 000 XP',value:s=>s.points||0,target:75000},
 {id:'xp-95000',group:'xp',icon:'🕸️',name:'Architekt XP',desc:'Nasbírej 95 000 XP',value:s=>s.points||0,target:95000},
 {id:'xp-120000',group:'xp',icon:'🌌',name:'Za hranicí mřížky',desc:'Nasbírej 120 000 XP',value:s=>s.points||0,target:120000},

 {id:'speed-300',group:'speed',icon:'🏃',name:'Pohodový sprint',desc:'Denní výzva pod 5 minut',value:s=>s.bestDailyMs!=null&&s.bestDailyMs<300000?1:0,target:1},
 {id:'speed-180',group:'speed',icon:'💨',name:'Svižník',desc:'Denní výzva pod 3 minuty',value:s=>s.bestDailyMs!=null&&s.bestDailyMs<180000?1:0,target:1},
 {id:'speed-120',group:'speed',icon:'⚡',name:'Rychlík',desc:'Denní výzva pod 2 minuty',value:s=>s.bestDailyMs!=null&&s.bestDailyMs<120000?1:0,target:1},
 {id:'speed-60',group:'speed',icon:'🚀',name:'Blesk',desc:'Denní výzva pod 1 minutu',value:s=>s.bestDailyMs!=null&&s.bestDailyMs<60000?1:0,target:1},

 {id:'rescue-1',group:'rescue',icon:'🛟',name:'Ne dnes, série!',desc:'Poprvé zachraň sérii',value:s=>s.rescuedDays||0,target:1},
 {id:'rescue-3',group:'rescue',icon:'🚒',name:'Záchranář',desc:'Zachraň sérii 3×',value:s=>s.rescuedDays||0,target:3},
 {id:'rescue-5',group:'rescue',icon:'🐈',name:'Devět životů',desc:'Zachraň sérii 5×',value:s=>s.rescuedDays||0,target:5},
 {id:'rescue-10',group:'rescue',icon:'🧯',name:'Hasící přístroj',desc:'Zachraň sérii 10×',value:s=>s.rescuedDays||0,target:10}
];
ACHIEVEMENTS.forEach(a=>a.test=s=>a.value(s)>=a.target);
// The original badge rollout celebrated existing progress on the player's next finish.
const MOZKOKALYPSA_BADGES_LAUNCHED_AT=Date.parse('2026-10-04T02:30:16Z');
function pendingMozkokalypsaRollout(completed){
 const wins=Object.values(completed).filter(row=>row?.mode==='free'&&row.difficulty==='mozkokalypsa');
 return wins.length>0&&wins.every(row=>Date.parse(row.completedAt)<MOZKOKALYPSA_BADGES_LAUNCHED_AT);
}
function completionAchievements(before,after,game,announced=[],rollout=false){
 const seen=new Set(Array.isArray(announced)?announced:[]),mozkokalypsa=game?.mode==='free'&&game.puzzle?.difficulty==='mozkokalypsa'&&!game.postStarterWarmup;
 return ACHIEVEMENTS.filter(a=>a.group==='mozkokalypsa'?mozkokalypsa&&(rollout||!a.test(before))&&a.test(after)&&!seen.has(a.id):!a.test(before)&&a.test(after));
}
function achievementCard(a,stats){const v=Math.max(0,a.value(stats)||0),pct=Math.min(100,Math.round(v/a.target*100)),done=a.test(stats);return `<div data-achievement="${a.id}" data-achievement-detail="${a.id}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(a.name)} – zobrazit detail" class="achievement ${done?'earned':''}"><span class="emoji">${a.icon}</span><strong>${a.name}</strong><small>${a.desc}</small><div class="achievement-progress"><span style="width:${pct}%"></span></div><em>${done?'Splněno ✓':`${Math.min(v,a.target)}/${a.target}`}</em></div>`}
function renderAchievements(stats){return ACHIEVEMENT_GROUPS.map(([id,label])=>{const list=ACHIEVEMENTS.filter(a=>a.group===id);if(!list.length)return '';const earned=list.filter(a=>a.test(stats)).length;return `<section class="achievement-group"><div class="achievement-group-head"><strong>${label}</strong><span>${earned}/${list.length}</span></div><div class="achievement-grid">${list.map(a=>achievementCard(a,stats)).join('')}</div></section>`}).join('')}
let profileAchievementsExpanded=false;
function achievementProgressState(a,stats){const value=Math.max(0,a.value(stats)||0),done=a.test(stats),pct=Math.min(100,Math.round(value/a.target*100));return {a,value,done,pct}}
function renderAchievementSummary(stats){
 const states=ACHIEVEMENTS.map(a=>achievementProgressState(a,stats)),earned=states.filter(x=>x.done),pending=states.filter(x=>!x.done).sort((a,b)=>b.pct-a.pct||a.a.target-b.a.target),earnedLimit=pending.length?Math.min(4,earned.length):Math.min(8,earned.length),preview=[...earned.slice(-earnedLimit),...pending.slice(0,8-earnedLimit)],pct=states.length?Math.round(earned.length/states.length*100):0,closest=pending[0];
 return `<div class="achievement-summary-copy"><div><strong>${earned.length} z ${states.length} splněno</strong><small>${closest?`Nejblíž: ${esc(closest.a.name)} (${Math.min(closest.value,closest.a.target)}/${closest.a.target})`:'Všechny úspěchy jsou tvoje. Respekt!'}</small></div><span>${pct}%</span></div><div class="achievement-summary-progress"><span style="width:${pct}%"></span></div><div class="achievement-summary-icons">${preview.map(x=>`<span data-achievement-detail="${x.a.id}" role="button" tabindex="0" aria-haspopup="dialog" class="achievement-peek ${x.done?'earned':'next'}" title="${esc(x.a.name)}" aria-label="${esc(x.a.name)}${x.done?', splněno':''}"><b>${x.a.icon}</b>${x.done?'<i>✓</i>':''}</span>`).join('')}</div>`;
}
function syncAchievementDisclosure(){const button=$('#achievementToggleBtn'),details=$('#achievementDetails');if(!button||!details)return;details.hidden=!profileAchievementsExpanded;button.setAttribute('aria-expanded',String(profileAchievementsExpanded));button.innerHTML=profileAchievementsExpanded?'Sbalit <span>⌃</span>':'Zobrazit vše <span>⌄</span>'}
function focusProfileRoadmap(){requestAnimationFrame(()=>{const rail=$('#levelRoadmap'),current=rail?.querySelector('.current');if(!rail||!current)return;const max=Math.max(0,rail.scrollWidth-rail.clientWidth),wide=window.matchMedia?.('(min-width:1000px) and (min-height:650px)')?.matches,gap=parseFloat(getComputedStyle(rail).columnGap)||0,position=current.getBoundingClientRect().left-rail.getBoundingClientRect().left+rail.scrollLeft,target=wide?position-current.offsetWidth-gap:position-(rail.clientWidth-current.offsetWidth)/2;rail.scrollLeft=Math.max(0,Math.min(max,target))})}
const SHARE_URL='https://hrajproplet.cz/';
const STORE_KEY='proplet-v2-state';
const PROFILE_KEY='proplet-v2-profile';
const QUEUE_KEY='proplet-v2-sync-queue';
const REJECTED_QUEUE_KEY='proplet-v4-rejected-sync-queue';
const SETTINGS_KEY='proplet-v3-settings';
const ONBOARD_KEY='proplet-v3-7-required-onboarding';
const SUPPORT_MODE_KEY='proplet-v3-16-2-helper-mode';
const HELPER_ONBOARD_KEY='proplet-v3-16-2-helper-onboarding';
const ACCOUNT_NUDGE_KEY='proplet-v3-5-account-nudge';
const PROGRESS_GUARD_KEY='proplet-v4-01-4-progress-guard';
const ANALYTICS_SESSION_KEY='proplet-analytics-session-v1';
const PUSH_NUDGE_KEY='proplet-v3-8-2-push-nudge';
const INSTALL_NUDGE_KEY='proplet-v3-26-install-nudge';
const INSTALL_NUDGE_CAMPAIGN='offline-v1';
const ANON_ID_KEY='proplet-v3-15-anonymous-id';
const RESCUE_OFFER_KEY='proplet-v3-19-2-rescue-offer';
const TAJENKA_STATE_KEY='proplet-tajenka-test-v1';
const TAJENKA_VIEW_KEY='proplet-tajenka-test-viewed-v1';
const TAJENKA_REWARD_XP=200;
const ACCOUNT_NUDGE_THRESHOLDS=[1,4,10];
const PROGRESS_GUARD_COOLDOWN_MS=14*24*60*60*1000;
const PROGRESS_GUARD_MOBILE_AWAY_MS=20*1000;

const $=s=>document.querySelector(s);
function renderWinBadges(html=''){
 let box=$('#newBadgeBox');
 const modal=$('#winModal'),card=$('#winModal .win-card');
 if(!box&&card){box=document.createElement('div');box.id='newBadgeBox';box.className='new-badge-box hidden';const anchor=$('#starterHardActions')||$('#winPrimaryBtn');if(anchor&&card.contains(anchor))anchor.before(box);else card.append(box);}
 if(!box)return;
 box.classList.toggle('hidden',!html);box.classList.remove('win-awards-grouped');box.removeAttribute('role');box.removeAttribute('aria-label');delete box.dataset.awardCount;box.innerHTML=html;
 if(!html||modal?.classList.contains('starter-win')||modal?.classList.contains('first-steps-win'))return;
 const rows=[...box.querySelectorAll(':scope > .unlock-row')];
 if(rows.length){
  // Keep the rare series celebration prominent; all other earned rows retain
  // their original order, artwork slots and delegated detail identities.
  const featured=rows.find(row=>row.dataset.achievementDetail?.startsWith('mozkokalypsa-'))||rows[0];
  box.querySelectorAll(':scope > .unlock-title').forEach(title=>title.remove());
  box.classList.add('win-awards-grouped');box.dataset.awardCount=String(rows.length);box.setAttribute('role','group');box.setAttribute('aria-label','Nově získané odměny');
  featured.classList.add('win-award-featured');box.prepend(featured);
  const others=rows.filter(row=>row!==featured);
  if(others.length){
   const details=document.createElement('details');details.className='win-awards-more';
   const summary=document.createElement('summary');summary.textContent=`Další odměny (${others.length})`;
   const list=document.createElement('div');list.className='win-awards-list';
   for(const row of others){row.classList.add('win-award-compact');list.append(row);}
   details.append(summary,list);box.append(details);
  }
 }
 positionWinBadges();
}
function positionWinBadges(){
 const modal=$('#winModal'),box=$('#newBadgeBox'),card=$('#winModal .win-card');
 if(!box||!card||box.classList.contains('hidden')||modal?.classList.contains('starter-win')||modal?.classList.contains('first-steps-win'))return;
 const anchor=card.querySelector('.win-secondary-actions')||$('#winResultActions')||$('#winPrimaryBtn');
 if(anchor?.parentElement===card&&anchor.nextElementSibling!==box)anchor.after(box);
}
const $$=s=>[...document.querySelectorAll(s)];
let puzzleDB=null;
let GEN4_CANDIDATE_PREVIEW=false;
let GEN5_CANDIDATE_PREVIEW=false;
let currentScreen='daily';
let runtimeUpdateRequired=false;
let legacyGameCompatibility=null;
let legacyTimerId=null;
let leaderTab='daily';
let leagueScope='family';
let globalWeekOffset=0;
let globalLeagueData=null;
let winDailyGlobalData=null;
let audioCtx=null;
let toastTimer=null;
let syncState={status:'idle',error:null,lastAt:null};
let accountMode='login';
let rescueStatus=null;
let onboardingStep=0;
let tutorialState={dragging:false,path:[],done:false};
let onboardingTutorialTracked=false;
let onboardingSupportTracked=false;
let pendingSW=null;
let serviceWorkerFirstInstallMessagePending=false;
let canonicalUpdateTarget=null;
let runtimeRecoveryBusy=false;
let releaseProbeBusy=false;
let lastReleaseProbeAt=0;
let automaticUpdateTimer=null;
let automaticUpdateTarget='';
let winFeedbackSent=false;
let pendingPostWinAction=null;
let pendingPushPostWinAction=null;
let pendingPushFollowUp=null;
let pushNudgeContext='standard';
let pendingInstallPostWinAction=null;
let installModalManual=false;
let deferredInstallPrompt=null;
let postWinEngagementNudgeShown=false;
let profileModalFromNudge=false;
let profileModalFromWin=false;
let leagueCreateMode='join';
let onboardingMandatory=false;
let onboardingFocusedHelper=false;
let onboardingSupportMode=null;
let supportModeDraft='none';
let accountNudgeStage=0;
let progressGuardHiddenAt=0;
let legacyTeamLogin=false;
let levelDetailContext=null;
let pushUiBusy=false;
let gameWakeLock=null;
let resultQueueController=null;
let resultQueueControllerIdentity=null;
let apiClientController=null;
let productAnalyticsController=null;
let scopedStorageController=null;
let accountSessionController=null;
let tajenkaStorageController=null;
let completionPipelineController=null;
let gameSessionController=null;
let gameBoardController=null;
let gameInputController=null;
let gameHintsController=null;
let progressionController=null;
let datedDailyController=null;
let datedSpecialController=null;
let dailySpecialUIController=null;
let pendingSpecialInvitation=null;
async function fetchDatedDaily(url,options){
 const response=await fetch(url,{...options,...(typeof AbortSignal?.timeout==='function'?{signal:AbortSignal.timeout(8000)}:{})});
 if(response.ok&&url==='/api/daily'&&previewRuntime())try{const row=await response.clone().json();if(row?.monthlyPreview)acceptMonthlyPreviewClock({environment:'preview',...row})}catch{}
 return response;
}
function datedDaily(){
 if(!datedDailyController)datedDailyController=window.PropletDatedDaily.create({storage:localStorage,dateISO:devicePragueDateISO,fetchFn:fetchDatedDaily});
 return datedDailyController;
}
async function refreshDatedDaily(){if(!puzzleDB?.datedDaily)return null;return datedDaily().refresh()}
function datedSpecial(){
 if(!datedSpecialController&&window.PropletDatedDailySpecial?.create)datedSpecialController=window.PropletDatedDailySpecial.create({storage:localStorage,dateISO:devicePragueDateISO,fetchFn:(url,options)=>fetch(url,{...options,...(typeof AbortSignal?.timeout==='function'?{signal:AbortSignal.timeout(8000)}:{})})});
 return datedSpecialController;
}
async function refreshDatedSpecial(){return datedSpecial()?.refresh()||null}
function dailySpecialResultState(iso=pragueDateISO()){return progression().dailySpecialResultState(iso)}
function dailySpecialUI(){
 if(!dailySpecialUIController&&window.PropletDailySpecialUI?.create)dailySpecialUIController=window.PropletDailySpecialUI.create({
  $,$$,DIFF,pragueDateISO,formatDateCZ,countCz,getProfile,getAnonymousId,getQueue,getSyncState:()=>syncState,dailyResultState,
  canShowIntro:()=>currentScreen==='daily'&&!onboardingMandatory&&localStorage.getItem(ONBOARD_KEY)==='done'&&!window.PropletFirstSteps?.quiet()&&!openTransientModal(),
  dailySpecialResultState:()=>dailySpecialResultState(),getSchedule:()=>datedSpecial()?.schedule()||[],
  startGame,showDailyResult,showSpecialResult,startDaily,startSpecial,openFree:()=>nav('free'),refreshSpecial:refreshDatedSpecial,showToast,
  renderBase:()=>dailyOrchestration().renderDaily(),
 });
 return dailySpecialUIController;
}
function renderDailySpecialUI(){dailySpecialUI()?.render()}
function dailyExtraIntroPending(){return !!dailySpecialUI()?.introPending()}
function isSpecialDailySelected(){return dailySpecialUI()?.getState()?.selected==='special'}
function startSelectedDaily(){const ui=dailySpecialUI();return ui?ui.start():startDaily()}
function shareSelectedDaily(){
 if(isSpecialDailySelected()){
  const daily=dailySpecialResultState();if(!daily.active)return;
  currentGame=dailyResultSnapshot(daily.puzzle,daily.descriptor.dailyDate,daily.active,'daily_special');return shareProplet(shareText());
 }
 const date=pragueDateISO(),daily=dailyResultState(date);if(!daily.active)return;currentGame=dailyResultSnapshot(daily.puzzle,date,daily.active);return shareDaily();
}
async function startSpecial(){
 const button=$('#playDailyBtn');if(button?.disabled)return;button&&(button.disabled=true);
 try{
  await refreshDatedSpecial();const daily=dailySpecialResultState();
  if(!daily.descriptor||!daily.puzzle){showToast('Dnes dobrovolný speciál není.');return}
  if(daily.active)return await showSpecialResult(daily.descriptor.dailyDate,daily.active);
  return await startGame(daily.puzzle,'daily_special',daily.descriptor.dailyDate);
 }catch(error){showToast(error?.status===409?error.message:'Speciál se nepodařilo načíst. Zkus to prosím znovu.')}
 finally{if(button)button.disabled=false;renderDaily()}
}
function resumeSpecialInvitation(){
 const descriptor=pendingSpecialInvitation;if(!descriptor)return false;pendingSpecialInvitation=null;
 const url=new URL(location.href);for(const field of ['open','date','puzzle'])url.searchParams.delete(field);history.replaceState(history.state,'',`${url.pathname}${url.search}${url.hash}`);
 if(descriptor.dailyDate===pragueDateISO()&&descriptor.rewardEligible!==false){dailySpecialUI()?.select('special');startSpecial()}
 else startGame(descriptor.puzzle,'daily_special',descriptor.dailyDate);
 return true;
}
async function openSpecialInvitation(entry=null){
 const params=new URLSearchParams(location.search);if(params.get('open')!=='daily-special')return false;
 const date=params.get('date')||pragueDateISO(),puzzleId=params.get('puzzle');
 if(!window.PropletDatedDailySpecial?.isDate(date)||date>pragueDateISO()){showToast('Tento speciál ještě není dostupný.');return false}
 try{
  const descriptor=await datedSpecial().historical(date,puzzleId||undefined);
  if(entry&&!entry.isCurrent())return false;
  if(date===pragueDateISO()){dailySpecialUI()?.select('special');nav('daily',{replace:true})}
  const intro=$('#onboardingModal'),training=currentGame?.mode==='starter'&&!currentGame.finished;
  if(intro&&!intro.classList.contains('hidden')||training){pendingSpecialInvitation=descriptor;return true}
  if(date<pragueDateISO()){pendingSpecialInvitation=descriptor;return resumeSpecialInvitation()}
  return true;
 }catch{if(entry&&!entry.isCurrent())return false;showToast('Tento sdílený speciál se nepodařilo načíst. Zkus to prosím znovu.');return false}
}
function renderPreviousDailyResume(){
 const hero=document.querySelector('.daily-hero');if(!hero||!puzzleDB?.datedDaily)return;
 let button=document.querySelector('#resumePreviousDailyBtn');const today=pragueDateISO(),cutover=puzzleDB.datedDaily.cutover,state=getState();
 const row=Object.values(state.inProgress||{}).filter(r=>r.mode==='daily'&&r.dailyDate<today&&r.dailyDate<cutover&&r.dailyDate>=addDaysISO(today,-3)&&!state.completed?.[`daily:${r.dailyDate}`]).sort((a,b)=>b.dailyDate.localeCompare(a.dailyDate))[0];
 if(!row){button?.remove();return}
 if(!button){button=document.createElement('button');button.id='resumePreviousDailyBtn';button.className='hero-secondary';button.type='button';hero.appendChild(button)}
 button.textContent=`Pokračovat v rozehrané výzvě z ${formatDateCZ(row.dailyDate)}`;
 button.onclick=async()=>{button.disabled=true;try{const puzzle=await historicalDailyPuzzle(row.dailyDate,row.puzzleId);await startGame(puzzle,'daily',row.dailyDate)}catch{showToast('Rozehranou výzvu se nepodařilo načíst. Zkus to prosím znovu.')}finally{button.disabled=false}};
}
async function historicalDailyPuzzle(iso,puzzleId){
 try{return (await datedDaily().historical(iso,puzzleId)).puzzle}catch(error){
  const local=[...(puzzleDB?.daily||[]),...(puzzleDB?.previousDaily?.puzzles||[])].find(p=>p.id===puzzleId&&Array.isArray(p.answers)&&Array.isArray(p.letters));
  if(local)return local;throw error;
 }
}
let dailyOrchestrationController=null;
let rankingsOrchestrationController=null;

function progression(){
 if(progressionController)return progressionController;
 const factory=window.PropletContentProgression;if(typeof factory?.create!=='function')throw new Error('Progression modul není dostupný.');
 const controller=factory.create({getPuzzleDB:()=>puzzleDB,datedDaily:datedDaily(),datedSpecial:datedSpecial(),getState,dayOffsetISO,sortedFreeBank,localFreeSlotState,resumableFreePuzzle,pragueDateISO,addDaysISO,getContentPreviewDate:()=>CONTENT_PREVIEW_DATE});
 // The pre-4.06 module used the same cache URL but did not expose this method.
 // Adapt only that known additive seam, using the same authoritative special
 // state as the current module. Never invent an empty/completed result, reload
 // the page, clear storage or interrupt a game to repair the cached facade.
 progressionController=typeof controller?.dailySpecialResultState==='function'?controller:{...controller,dailySpecialResultState:iso=>datedSpecial().resultState(iso,getState())};
 return progressionController;
}
function dailyOrchestration(){
 if(dailyOrchestrationController)return dailyOrchestrationController;
 const factory=window.PropletDaily;if(!factory?.create)throw new Error('Daily modul není dostupný.');
 dailyOrchestrationController=factory.create({
  $,$$,documentObj:document,MutationObserverCtor:MutationObserver,setTimeoutFn:setTimeout,DIFF,pragueDateISO,dailyResultState,effectiveStats,formatDateCZ,countCz,
  renderDailyWeekRhythm,renderLevelCard,getProfile,getQueue,getSyncState:()=>syncState,
  renderRescueCard:(...args)=>renderRescueCard(...args),renderQuickPlay:(...args)=>renderQuickPlay(...args),renderTajenkaEntry:(...args)=>renderTajenkaEntry(...args),
  showDailyResult:(...args)=>showDailyResult(...args),startGame:(...args)=>startGame(...args),showToast,
  afterRender:()=>{renderNewContentBanner('#todayNewContentBanner');renderPreviousDailyResume();window.PropletHomeLayout?.applyDailyLayout?.();renderAccountProgressStatus();window.PropletPlaytest?.render();renderDailySpecialUI();globalThis.PropletArchiveExperience?.home();window.PropletHomeLayout?.orderDailyNodes?.()},
 });
 return dailyOrchestrationController;
}
function rankingsOrchestration(){
 if(rankingsOrchestrationController)return rankingsOrchestrationController;
 const factory=window.PropletRankings;if(!factory?.create)throw new Error('Rankings modul není dostupný.');
 rankingsOrchestrationController=factory.create({
  $,$$,api,pragueDateISO,ensureRankingProfileState,getProfile,updateAccountProfile,
  esc,countCz,levelFor,fmtTime,adjustAccountRankingData:data=>window.PROPLET_ACCOUNT_BONUS_API?.adjustRankingData?.(data)||data,
  nav,openProfileModal,openTeamMembershipModal,openFamilyLeagueModal,showToast,
  canShowRankingPrivacyNotice:()=>{if(window.PropletFirstSteps?.quiet())return false;const stats=effectiveStats();return (stats.totalCompleted>0||stats.tajenkaCompleted>0)&&currentScreen!=='game'&&currentScreen!=='spojky'&&currentScreen!=='zapletka'&&!document.querySelector('.modal:not(.hidden)')},
 });
 return rankingsOrchestrationController;
}

function blankState(){return {completed:{},rescues:{},inProgress:{},dailyDates:[],statsVersion:5};}
let accountProgressRequest=null,accountProgressReady=null,accountProgressError=false,accountProgressAuthRequired=false;
function hasCachedAccountProgress(profile=getProfile()){
 if(!profile?.id||!profile?.token)return false;
 // Only a completed server read can set this marker, and storage is keyed by player ID.
 const state=getState(profile.id),loadedAt=Date.parse(state.remoteProgressLoadedAt||'');
 return Number.isFinite(loadedAt)&&!!state.completed&&typeof state.completed==='object'&&!Array.isArray(state.completed);
}
function accountProgressAvailable(){
 const p=getProfile();
 return !p?.token||accountProfileMatches(accountProgressReady)||hasCachedAccountProgress(p);
}
function renderAccountProgressStatus(){
 const blocked=!accountProgressAvailable(),p=getProfile();
 // A verified local history stays playable while it refreshes silently.
 const showNotice=blocked||(navigator.onLine!==false&&(accountProgressAuthRequired||(accountProgressError&&hasCachedAccountProgress(p))));
 if(document.body.classList.contains('account-progress-pending')!==blocked)document.body.classList.toggle('account-progress-pending',blocked);
 for(const selector of ['#quickPlayCard','#difficultyCards','#tajenkaPreviewCard','#tajenkaPlayCard','#newContentBanner','#todayNewContentBanner','#screen-daily .daily-hero']){
  const element=$(selector);if(element){if(element.inert!==blocked)element.inert=blocked;if(element.getAttribute('aria-busy')!==String(blocked))element.setAttribute('aria-busy',String(blocked))}
 }
 for(const screen of ['daily','free']){
  const root=$(`#screen-${screen}`);if(!root)continue;
  let notice=root.querySelector('.account-progress-status');
  if(!notice){notice=document.createElement('div');notice.className='account-progress-status card';notice.setAttribute('role','status');root.prepend(notice)}
  if(notice.hidden===showNotice)notice.hidden=!showNotice;
  notice.classList.toggle('is-background',!blocked);
  const message=accountProgressAuthRequired?'Pro načtení postupu se přihlas znovu. Tvé výsledky zůstávají uložené.':blocked?(accountProgressError?'Postup se nepodařilo načíst. Zkus to znovu.':'Načítám tvůj uložený postup…'):(accountProgressError?'Zobrazuji uložený postup. Obnovení se zatím nepodařilo.':'');
  const actionText=accountProgressAuthRequired?'Přihlásit se':'Zkusit znovu';
  const text=message+(accountProgressError?' '+actionText:'');
  if(notice.textContent!==text){notice.textContent=message;if(accountProgressError){const retry=document.createElement('button');retry.className='secondary-btn';retry.textContent=' '+actionText;retry.onclick=()=>accountProgressAuthRequired?openProfileModal('login'):refreshRemoteProfile();notice.appendChild(retry)}}
 }
}
function allowAccountGameStart(){
 if(accountProgressAvailable())return true;
 renderAccountProgressStatus();showToast(accountProgressAuthRequired?'Pro načtení postupu se přihlas znovu.':accountProgressError?'Nejdřív načti svůj postup tlačítkem Zkusit znovu.':'Ještě načítáme tvůj postup. Za chvilku můžeš hrát.');return false;
}
function accountSession(){
 if(accountSessionController)return accountSessionController;
 const factory=window.PropletAccountSession;if(!factory?.create)return null;
 accountSessionController=factory.create({storage:localStorage,profileKey:PROFILE_KEY,adoptGuestData,onChange:(next,previous)=>{
  if(next?.id!==previous?.id||next?.token!==previous?.token||next?.familyCode!==previous?.familyCode)document.dispatchEvent(new CustomEvent('proplet:account-changed'));
  if(next?.id===previous?.id&&next?.token===previous?.token)return;
  if(next?.id&&next.id===previous?.id&&next.token&&next.token!==previous?.token)resultQueue(next,next.id)?.resetAuthRetry?.();
  accountProgressReady=null;accountProgressError=false;accountProgressAuthRequired=false;
  if(typeof puzzleDB!=='undefined'&&puzzleDB){renderAccountProgressStatus();if(next?.token)queueMicrotask(()=>refreshRemoteProfile());else{renderDaily();renderFree()}}
 }});return accountSessionController;
}
function getProfile(){if(window.PropletDailyTajenka?.isReview())return null;const session=accountSession();if(session)return session.get();try{return JSON.parse(localStorage.getItem(PROFILE_KEY)||'null')}catch{return null}}
function getAnonymousId(){
 let id=localStorage.getItem(ANON_ID_KEY);if(id)return id;
 try{id=crypto.randomUUID()}catch{id=`anon-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`}
 localStorage.setItem(ANON_ID_KEY,id);return id;
}
function rotateAnonymousId(){localStorage.removeItem(ANON_ID_KEY);return getAnonymousId()}
function playerScope(){return getProfile()?.id||(globalThis.PROPLET_LAST_MOVE_SAMPLE?'sample-last-move':'guest')}
function scopedStorage(){
 if(scopedStorageController)return scopedStorageController;
 const factory=window.PropletScopedStorage;if(!factory?.create)return null;
 scopedStorageController=factory.create({storage:localStorage,getScope:playerScope,blankState,firstResult});return scopedStorageController;
}
function scopedStorageKey(base,scope=playerScope()){const core=scopedStorage();return core?core.scopedKey(base,scope):`${base}:${scope}`}
function getState(scope=playerScope()){const core=scopedStorage();if(core)return core.readState(STORE_KEY,scope);try{return {...blankState(),...JSON.parse(localStorage.getItem(scopedStorageKey(STORE_KEY,scope))||'{}')}}catch{return blankState()}}
function saveState(s,scope=playerScope()){const core=scopedStorage();if(core)return core.writeState(STORE_KEY,s,scope);localStorage.setItem(scopedStorageKey(STORE_KEY,scope),JSON.stringify(s))}
function tajenkaStorage(){
 if(tajenkaStorageController)return tajenkaStorageController;
 const factory=window.PropletTajenkaStorage;if(!factory?.create)return null;
 tajenkaStorageController=factory.create({storage:localStorage,stateKey:TAJENKA_STATE_KEY,marker:'proplet-v4-01-40-scoped-tajenka',rewardXp:TAJENKA_REWARD_XP,getScope:playerScope,scopedKey:scopedStorageKey});return tajenkaStorageController;
}
function saveProfile(p){const session=accountSession();if(session)session.save(p);else localStorage.setItem(PROFILE_KEY,JSON.stringify(p));updateProfileChip();return p}
function updateAccountProfile(patch){const session=accountSession();let profile;if(session)profile=session.update(patch);else{const current=getProfile();profile=current?{...current,...(patch||{})}:null;if(profile)localStorage.setItem(PROFILE_KEY,JSON.stringify(profile))}updateProfileChip();return profile}
function acceptAccountProfile(profile){if(profile?.id&&!getProfile())try{localStorage.setItem(`proplet-pending-telemetry-claim:${profile.id}`,getAnonymousId())}catch{}const session=accountSession();if(session){const accepted=session.accept(profile);freeOrder().newAccount(accepted).catch(()=>{});updateProfileChip();return accepted}const hadProfile=!!getProfile();if(!hadProfile)adoptGuestData(profile.id);return saveProfile(profile)}
function persistAccountResponseProfile(profile){const session=accountSession();if(session){const stored=session.persistResponseProfile(profile);updateProfileChip();return stored}if(!profile?.id||!profile?.token)return null;const current=getProfile();if(!current)adoptGuestData(profile.id);return saveProfile(current?.id===profile.id?{...current,...profile}:{...profile})}
function clearAccountProfile(){const session=accountSession();if(session)session.clear();else localStorage.removeItem(PROFILE_KEY);updateProfileChip()}
function accountAuthHeaders(){const session=accountSession();if(session)return session.authHeaders();const p=getProfile();return p?.token?{Authorization:`Bearer ${p.token}`}:{}}
function accountProfileMatches(snapshot){const session=accountSession();if(session?.matches)return session.matches(snapshot);const current=getProfile();return !!snapshot?.id&&!!snapshot?.token&&current?.id===snapshot.id&&current?.token===snapshot.token}
window.PROPLET_ACCOUNT_SESSION_ACTIVE=true;
function validSupportMode(mode){return Object.prototype.hasOwnProperty.call(SUPPORT_MODES,mode)}
function localSupportMode(){try{const mode=localStorage.getItem(SUPPORT_MODE_KEY);return validSupportMode(mode)?mode:null}catch{return null}}
function rememberSupportMode(mode){if(validSupportMode(mode))try{localStorage.setItem(SUPPORT_MODE_KEY,mode)}catch{}}
function getQueue(scope=playerScope()){const core=scopedStorage();if(core)return core.readQueue(QUEUE_KEY,scope);try{return JSON.parse(localStorage.getItem(scopedStorageKey(QUEUE_KEY,scope))||'[]')}catch{return []}}
function saveQueue(q,scope=playerScope()){const core=scopedStorage();const saved=core?core.writeQueue(QUEUE_KEY,q,scope):localStorage.setItem(scopedStorageKey(QUEUE_KEY,scope),JSON.stringify(q));document.dispatchEvent(new CustomEvent('proplet:queue-changed'));return saved}
function queuedResultPayload(r){return {puzzle_id:r.puzzleId,challenge_key:r.challengeKey,mode:r.mode,difficulty:r.difficulty,elapsed_ms:Math.max(1000,Math.round(r.elapsedMs)),moves:Math.max(1,r.moves),daily_date:r.dailyDate,hints_used:Math.max(0,r.hintsUsed||0),wrong_attempts:Math.max(0,r.wrongAttempts||0),max_hint_level:Math.max(0,r.maxHintLevel||0),attempt_id:r.attemptId||null,clean_solve:r.cleanSolve===true,completed_at:r.completedAt||null,calm_mode:r.calmMode===true,timing_unverified:r.timingUnverified===true,...(r.mode==='daily_special'?{content_hash:r.contentHash||null}:{}),...(r.archiveSolution?{archive_solution:r.archiveSolution}:{})}}
async function committedResult(row,profile){
 if(!row?.attemptId||!accountProfileMatches(profile))return null;
 const params=new URLSearchParams({attempt_id:row.attemptId,puzzle_id:row.puzzleId,challenge_key:row.challengeKey,mode:row.mode,difficulty:row.difficulty});
 const response=await api('/api/result-receipt?'+params,{authProfile:profile});
 return accountProfileMatches(profile)?window.PropletResultQueue?.confirmedResult(row,response):null;
}
async function reconcileQueuedResult(row,profile,scope){
 const canonical=await committedResult(row,profile);
 if(!canonical||!accountProfileMatches(profile)||!quarantineRejectedResult(row,'ALREADY_COMMITTED',scope))return false;
 mergeRemoteProgress([canonical],scope);
 return true;
}
async function completedServerAttempt(puzzle,mode,dailyDate,attemptId,profile){
 const canonical=await committedResult({puzzleId:puzzle.id,challengeKey:challengeKey(mode,puzzle,dailyDate),mode,difficulty:puzzle.difficulty,attemptId},profile);
 if(!canonical||!accountProfileMatches(profile))return false;
 mergeRemoteProgress([canonical],profile.id);
 return true;
}
function resultQueue(profile=getProfile(),scope=profile?.id||playerScope()){
 const identity=`${scope}:${profile?.token||''}`;if(resultQueueController&&resultQueueControllerIdentity===identity)return resultQueueController;
 const factory=window.PropletResultQueue;
 if(!factory?.create)return null;
 resultQueueControllerIdentity=identity;
 resultQueueController=factory.create({isActive:()=>accountProfileMatches(profile),getQueue:()=>getQueue(scope),saveQueue:q=>saveQueue(q,scope),getRetry:()=>{try{return JSON.parse(localStorage.getItem(scopedStorageKey("proplet-sync-retry-v2",scope))||"{}")}catch{return {}}},saveRetry:value=>{try{localStorage.setItem(scopedStorageKey("proplet-sync-retry-v2",scope),JSON.stringify(value))}catch{}},post:r=>api('/api/result',{method:'POST',headers:{'X-Proplet-Result-Receipt':'1'},body:JSON.stringify(queuedResultPayload(r)),authProfile:profile}).then(receipt=>{try{window.PropletTeamVictories?.resultConfirmed(r,receipt,profile)}catch{}window.PropletArchiveExperience?.resultConfirmed(r,receipt,profile);return receipt}),quarantine:(row,reason)=>quarantineRejectedResult(row,reason,scope),reconcile:row=>reconcileQueuedResult(row,profile,scope)});
 return resultQueueController;
}
function quarantineRejectedResult(row,reason,scope=playerScope()){
 try{
  const key=scopedStorageKey(REJECTED_QUEUE_KEY,scope),parsed=JSON.parse(localStorage.getItem(key)||'[]'),old=Array.isArray(parsed)?parsed:[],id=row?.attemptId||`${row?.challengeKey||''}:${row?.completedAt||''}`;
  if(!old.some(item=>(item?.attemptId||`${item?.challengeKey||''}:${item?.completedAt||''}`)===id))old.push({...row,rejectedAt:new Date().toISOString(),rejectedReason:reason||'Neznámá úloha',rejectedByVersion:APP_VERSION});
  localStorage.setItem(key,JSON.stringify(old.slice(-20)));
  return true;
 }catch{return false}
}
function obsoleteQueuedResultError(error){return Number(error?.status)===400&&error?.message==='Neznámá úloha'}
function migrateScopedStorage(){
 const marker='proplet-v3-9-scoped-storage',core=scopedStorage();if(core)return core.migrateLegacy({marker,stateKey:STORE_KEY,queueKey:QUEUE_KEY});
 if(localStorage.getItem(marker))return;const scope=playerScope();
 const legacyState=localStorage.getItem(STORE_KEY),legacyQueue=localStorage.getItem(QUEUE_KEY);
 if(legacyState&&!localStorage.getItem(scopedStorageKey(STORE_KEY,scope)))localStorage.setItem(scopedStorageKey(STORE_KEY,scope),legacyState);
 if(legacyQueue&&!localStorage.getItem(scopedStorageKey(QUEUE_KEY,scope)))localStorage.setItem(scopedStorageKey(QUEUE_KEY,scope),legacyQueue);
 localStorage.setItem(marker,'1');
}
function migrateTajenkaStorage(){
 const core=tajenkaStorage();if(core)return core.migrateLegacy('guest');
 const marker='proplet-v4-01-40-scoped-tajenka';
 try{
  if(localStorage.getItem(marker))return;
  const legacy=localStorage.getItem(TAJENKA_STATE_KEY),target=tajenkaState('guest');
  if(legacy){const incoming=JSON.parse(legacy||'{}'),completions={...(incoming.completions||{}),...(target.completions||{})};if(incoming.completed?.puzzleId&&!completions[incoming.completed.puzzleId])completions[incoming.completed.puzzleId]=incoming.completed;saveTajenkaState({...incoming,...target,completions,version:2},'guest')}
  localStorage.removeItem(TAJENKA_STATE_KEY);localStorage.setItem(marker,'1');
 }catch{}
}
function adoptGuestTajenkaData(profileId){
 const core=tajenkaStorage();if(core)return core.adoptGuest(profileId);
 const guestKey=tajenkaStateKey('guest'),playerKey=tajenkaStateKey(profileId);
 try{
  const guestRaw=localStorage.getItem(guestKey);if(!guestRaw)return;
  const guest={...JSON.parse(guestRaw||'{}')},player={...JSON.parse(localStorage.getItem(playerKey)||'{}')};
  const guestCompletions={...(guest.completions||{})},playerCompletions={...(player.completions||{})};
  if(guest.completed?.puzzleId&&!guestCompletions[guest.completed.puzzleId])guestCompletions[guest.completed.puzzleId]=guest.completed;
  if(player.completed?.puzzleId&&!playerCompletions[player.completed.puzzleId])playerCompletions[player.completed.puzzleId]=player.completed;
  for(const [puzzleId,completion] of Object.entries(guestCompletions))if(!playerCompletions[puzzleId])playerCompletions[puzzleId]=completion;
  player.completions=playerCompletions;
  if(!player.completed&&guest.completed)player.completed=guest.completed;
  if(!player.inProgress&&guest.inProgress&&!playerCompletions[guest.inProgress.puzzleId])player.inProgress=guest.inProgress;
  localStorage.setItem(playerKey,JSON.stringify(player));localStorage.removeItem(guestKey);
 }catch{}
}
function adoptGuestData(profileId){
 freeOrder().adopt(profileId);
 const core=scopedStorage();
 if(core){if(core.adoptGuest({profileId,stateKey:STORE_KEY,queueKey:QUEUE_KEY})===false)throw new Error('Postup se nepodařilo bezpečně uložit. Uvolni místo v prohlížeči a zkus přihlášení znovu.')}
 else{
  const guestStateKey=scopedStorageKey(STORE_KEY,'guest'),guestQueueKey=scopedStorageKey(QUEUE_KEY,'guest'),playerStateKey=scopedStorageKey(STORE_KEY,profileId),playerQueueKey=scopedStorageKey(QUEUE_KEY,profileId);
  try{const guest={...blankState(),...JSON.parse(localStorage.getItem(guestStateKey)||'{}')},player={...blankState(),...JSON.parse(localStorage.getItem(playerStateKey)||'{}')};for(const [k,r] of Object.entries(guest.completed||{}))player.completed[k]=player.completed[k]?firstResult(player.completed[k],r):r;for(const [k,r] of Object.entries(guest.inProgress||{}))if(!player.completed[k]&&!player.inProgress[k])player.inProgress[k]=r;player.rescues={...(player.rescues||{}),...(guest.rescues||{})};localStorage.setItem(playerStateKey,JSON.stringify(player))}catch{}
  try{const gq=JSON.parse(localStorage.getItem(guestQueueKey)||'[]'),pq=JSON.parse(localStorage.getItem(playerQueueKey)||'[]');const ids=new Set(pq.map(r=>r.attemptId||`${r.challengeKey}:${r.completedAt}`));for(const r of gq){const id=r.attemptId||`${r.challengeKey}:${r.completedAt}`;if(!ids.has(id)){pq.push(r);ids.add(id)}}localStorage.setItem(playerQueueKey,JSON.stringify(pq))}catch{}
  localStorage.removeItem(guestStateKey);localStorage.removeItem(guestQueueKey);
 }
 adoptGuestTajenkaData(profileId);window.PropletArchiveExperience?.adoptGuest(profileId);window.PropletSpojky?.adoptGuest(profileId);window.PropletZapletka?.adoptGuest(profileId);window.PropletZapletkaLaunch?.adoptGuest(profileId);window.PropletZapletkaAwards?.adoptGuest(profileId);
}
const THEME_MODES=new Set(['auto','light','dark']);
const THEME_COLORS={light:'#6c5ce7',dark:'#111019'};
function normalizeThemeMode(mode){return THEME_MODES.has(mode)?mode:'auto'}
function getSettings(){try{const s={sound:true,haptics:true,wakeLock:true,magnifier:true,theme:'auto',...JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}')};s.theme=normalizeThemeMode(s.theme);s.magnifier=s.magnifier!==false;return s}catch{return {sound:true,haptics:true,wakeLock:true,magnifier:true,theme:'auto'}}}
function saveSettings(s){s.theme=normalizeThemeMode(s.theme);s.magnifier=s.magnifier!==false;localStorage.setItem(SETTINGS_KEY,JSON.stringify(s))}
function gameMotionAllowed(game){
 const root=document.documentElement;
 return root.dataset.gameMotion!=='off'&&!root.classList.contains('calm-preference-v334')&&!game?.calmMode;
}
function resolvedTheme(mode=getSettings().theme){mode=normalizeThemeMode(mode);if(mode==='dark')return 'dark';if(mode==='light')return 'light';return window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light'}
function applyTheme(mode=getSettings().theme,{persist=false}={}){
 mode=normalizeThemeMode(mode);if(persist){const s=getSettings();s.theme=mode;saveSettings(s)}
 const resolved=resolvedTheme(mode),root=document.documentElement;root.dataset.theme=resolved;root.dataset.themePreference=mode;root.style.colorScheme=resolved;
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',THEME_COLORS[resolved]);
 renderThemeSettings();return resolved;
}
function renderThemeSettings(){
 const s=getSettings(),resolved=resolvedTheme(s.theme);$$('[data-theme-mode]').forEach(b=>{const active=b.dataset.themeMode===s.theme;b.classList.toggle('active',active);b.setAttribute('aria-checked',active?'true':'false')});
 const note=$('#themeModeNote');if(note){const labels={light:'světlý',dark:'tmavý'};note.textContent=s.theme==='auto'?`Teď používáme ${labels[resolved]} režim podle nastavení zařízení.`:s.theme==='dark'?'Tmavý režim je zapnutý jen na tomto zařízení.':'Světlý režim je zapnutý jen na tomto zařízení.'}
}

function fmtTime(ms){if(ms==null)return '—';const sec=Math.floor(ms/1000),m=Math.floor(sec/60),s=sec%60;return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`}
function czPlural(n,one,few,many){const a=Math.abs(Number(n)||0);return a===1?one:(a>=2&&a<=4?few:many)}
function countCz(n,one,few,many){return `${n} ${czPlural(n,one,few,many)}`}
function resultHintLabel(record){
 const hints=record?.hintsUsed;
 if(hints>0)return countCz(hints,'nápověda','nápovědy','nápověd');
 if(record?.cleanSolve===true||hints===0&&record?.cleanSolve!==false)return 'Bez nápovědy';
 return '';
}
function resultHintPrefix(record){
 const label=resultHintLabel(record);
 return label?label+' - ':'';
}
function stableTextIndex(seed,size){let h=2166136261;for(const ch of String(seed||'')){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return size?(h>>>0)%size:0}
function completionPraise(difficulty,rec={}){
 const pool=WIN_PRAISE[difficulty]||WIN_PRAISE.medium,seed=rec.attemptId||`${rec.puzzleId||''}:${rec.completedAt||''}:${rec.elapsedMs||0}:${rec.moves||0}`;
 return {title:pool[stableTextIndex(seed,pool.length)],line:''};
}
function renderCompletionPraise(difficulty,rec){const praise=completionPraise(difficulty,rec);$('#winTitle').textContent=praise.title;$('#winPraise').textContent='';$('#winPraise').classList.add('hidden')}
function configureWinReplay(mode,date,rec){const button=$('#winReplayBtn');if(!button)return;if(mode!=='daily'&&mode!=='daily_special'){button.classList.add('hidden');return}let active;if(mode==='daily')try{active=dailyPuzzleFor(date)}catch{}const upgrade=!!active&&!!rec?.puzzleId&&rec.puzzleId!==active.id;button.classList.remove('hidden');button.textContent=upgrade?'↻ Nová výzva':'↻ Znovu';button.dataset.dailyDate=date;button.dataset.dailyUpgrade=upgrade?'1':'0';button.dataset.challengeMode=mode}
function resultRankTuple(r){const elapsed=Number(r?.elapsedMs??1e15);return [r?.cleanSolve===true?0:1,Number(r?.hintsUsed??99),Math.floor(elapsed/1000),Number(r?.moves??1e9)]}
function betterResult(a,b){if(!a)return b;if(!b)return a;const x=resultRankTuple(a),y=resultRankTuple(b);for(let i=0;i<x.length;i++){if(x[i]!==y[i])return y[i]<x[i]?b:a}return a}
function firstResult(a,b){
 if(!a)return b;if(!b)return a;
 const ta=Date.parse(a.completedAt||'')||Number.MAX_SAFE_INTEGER,tb=Date.parse(b.completedAt||'')||Number.MAX_SAFE_INTEGER;
 return tb<ta?b:a;
}
function sortedFreeBank(diff){return [...(puzzleDB?.free?.[diff]||[])].sort((a,b)=>(a.meta?.level||9999)-(b.meta?.level||9999)||(a.meta?.difficultyScore||0)-(b.meta?.difficultyScore||0))}
function freePuzzleSlot(puzzleId,diffHint=null){
 if(!puzzleId||!puzzleDB)return null;const diffs=diffHint&&DIFF[diffHint]?[diffHint]:Object.keys(DIFF);
 for(const diff of diffs){const active=puzzleDB.free?.[diff]||[];for(let i=0;i<active.length;i++){const p=active[i];if(p.id===puzzleId)return {difficulty:diff,level:Number(p.meta?.level)||i+1,generation:Number(p.meta?.contentGeneration)||Number(puzzleDB.freeGeneration)||1,legacy:false,puzzle:p}}}
 const indexed=puzzleDB.legacyFreeIndex?.[puzzleId];if(indexed&&(!diffHint||indexed.difficulty===diffHint))return {difficulty:indexed.difficulty,level:Number(indexed.level)||0,generation:Number(indexed.generation)||1,legacy:true,puzzle:null};
 for(const diff of diffs){const legacy=puzzleDB.legacyFree?.[diff]||[];for(let i=legacy.length-1;i>=0;i--){const p=legacy[i];if(p.id===puzzleId)return {difficulty:diff,level:Number(p.meta?.level)||i+1,generation:Number(p.meta?.contentGeneration)||1,legacy:true,puzzle:p}}}
 return null;
}
function localFreeSlotState(diff,state=getState(),bank=sortedFreeBank(diff)){
 const actual=new Set(),prior=new Set(),rows=Object.values(state.completed||{}),activeGeneration=Number(puzzleDB?.freeGeneration)||1;
 // Released slots can have gaps: scheduled boards retain their numbers before Gen5.
 const availableLevels=new Set(bank.map(p=>Number(p.meta?.level)));
 const activeIds=new Set(bank.map(p=>p.id));
 for(const r of rows){
  if(r?.mode!=='free'||r.difficulty!==diff)continue;
  const complete=Number(r.level)&&Number(r.contentGeneration);
  // Active IDs always take precedence over the legacy index in freePuzzleSlot.
  const resolved=complete&&activeIds.has(r.puzzleId)?null:freePuzzleSlot(r.puzzleId,diff);
  const info=complete?{level:Number(r.level),generation:Number(r.contentGeneration),legacy:resolved?.legacy===true}:resolved;
  if(!info||!availableLevels.has(info.level))continue;
  (info.generation===activeGeneration&&!info.legacy?actual:prior).add(info.level);
 }
 const effective=new Set([...prior,...actual]),transferred=new Set([...prior].filter(level=>!actual.has(level)));
 return {actual,legacy:prior,prior,effective,transferred};
}
function reconcileLocalGen4Rewards(){
 if(getProfile()?.stats?.xpAuthoritative===true)return {repairedXp:0,returnBonusXp:Number(getProfile().stats.gen4ReturnBonusXp)||0};
 const state=getState(),rows=Object.values(state.completed||{}),activeGeneration=Number(puzzleDB?.freeGeneration)||1;
 if(activeGeneration<4)return {repairedXp:0,returnBonusXp:0};
 let priorGenerationPlayed=false;const current=[];
 for(const row of rows){
  const diff=row?.difficulty;if(row?.mode!=='free'||!DIFF[diff])continue;
  const resolved=freePuzzleSlot(row.puzzleId,diff),info=(Number(row.level)&&Number(row.contentGeneration))?{generation:Number(row.contentGeneration),legacy:resolved?.legacy===true}:resolved;
  if(!info)continue;
  if(info.generation===activeGeneration&&!info.legacy)current.push({row,base:DIFF[diff].xp});else priorGenerationPlayed=true;
 }
 if(!current.length)return {repairedXp:0,returnBonusXp:0};
 const bonusAlready=current.some(({row,base})=>Number(row.points||0)>=base+500),earliest=[...current].sort((a,b)=>String(a.row.completedAt||'').localeCompare(String(b.row.completedAt||'')))[0];let repairedXp=0,missingBoardXp=false;
 for(const item of current){const oldPoints=Math.max(0,Number(item.row.points)||0);if(oldPoints<item.base)missingBoardXp=true;let target=Math.max(oldPoints,item.base);if(priorGenerationPlayed&&!bonusAlready&&item===earliest)target+=500;if(target!==oldPoints){item.row.points=target;repairedXp+=target-oldPoints}}
 if(missingBoardXp)state.gen4XpRepairNotice=true;
 if(repairedXp)saveState(state);
 return {repairedXp,returnBonusXp:priorGenerationPlayed?500:0};
}
function normalizeLeagueCode(v){return accountUI().normalizeLeagueCode(v)}
function selectedLeague(){return accountUI().selectedLeague()}
function togglePassword(inputIds,btn){const ids=Array.isArray(inputIds)?inputIds:[inputIds],show=ids.some(id=>$('#'+id)?.type==='password');ids.forEach(id=>{const el=$('#'+id);if(el)el.type=show?'text':'password'});if(btn)btn.textContent=show?'🙈 Skrýt heslo':'👁 Zobrazit heslo'}
function formatDateCZ(iso){const [y,m,d]=iso.split('-').map(Number);return new Intl.DateTimeFormat('cs-CZ',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Prague'}).format(new Date(Date.UTC(y,m-1,d,12)))}
function pragueDateISO(){return datedSpecialController?.authoritativeToday()||datedDailyController?.today()||devicePragueDateISO()}
function devicePragueDateISO(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
function addDaysISO(iso,days){const [y,m,d]=iso.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d+days,12));return dt.toISOString().slice(0,10)}
function dayOffsetISO(iso,base){const [y,m,d]=iso.split('-').map(Number),[by,bm,bd]=base.split('-').map(Number);return Math.floor((Date.UTC(y,m-1,d)-Date.UTC(by,bm-1,bd))/86400000)}
function dailyBankFor(iso){return progression().dailyBankFor(iso)}
function dailyPuzzleFor(iso){return progression().dailyPuzzleFor(iso)}
function mondayWeekdayIndex(iso){const [y,m,d]=iso.split('-').map(Number),day=new Date(Date.UTC(y,m-1,d,12)).getUTCDay();return (day+6)%7}
function renderDailyWeekRhythm(iso){const root=$('#dailyWeekRhythm');if(!root)return;const cadence=puzzleDB.dailyCadence||{},pattern=cadence.pattern||['easy','easy','medium','medium','medium','hard','hard'],labels=cadence.labels||['Po','Út','St','Čt','Pá','So','Ne'],activeFrom=cadence.activeFrom||puzzleDB.dailyGeneration3From||null,active=!activeFrom||iso>=activeFrom,today=active?mondayWeekdayIndex(iso):-1;root.classList.toggle('pending',!active);root.innerHTML=`<div class="daily-week-days">${pattern.map((diff,i)=>`<span class="daily-week-day ${diff} ${i===today?'active':''}" ${i===today?'aria-current="date"':''} aria-label="${labels[i]}, ${DIFF[diff]?.label||diff}${i===today?' (dnes)':''}" title="${labels[i]}, ${DIFF[diff]?.label||diff}"><b>${labels[i]}</b><i aria-hidden="true">${difficultyIconMarkup(diff,'daily-week-icon')}</i></span>`).join('')}</div>`}
function dailyResultState(iso){return progression().dailyResultState(iso)}
function challengeKey(mode,puzzle,date){return mode==='daily'?`daily:${date}`:mode==='daily_special'?(puzzle?.meta?.dailySpecialBinding?.challengeKey||`daily-special:${date}:${puzzle?.difficulty}`):mode==='starter'?`starter:${puzzle.id}`:mode==='tajenka'?`tajenka:${puzzle.id}`:`free:${puzzle.id}`}
function pointsFor(mode,difficulty,puzzle=null){
 if(puzzle?.meta?.archiveExperience)return globalThis.PropletArchiveExperience.reward(puzzle);
 if(mode==='tajenka')return tajenkaCompletion(puzzle)?0:Number(puzzle?.meta?.rewardXp)||TAJENKA_REWARD_XP;if(mode==='daily')return 100;if(mode==='daily_special')return puzzle?.meta?.dailySpecialBinding?.rewardEligible===true?200:0;if(mode==='starter')return Number(puzzle?.meta?.rewardXp)||10;if(mode!=='free')return DIFF[difficulty].xp;
 const info=freePuzzleSlot(puzzle?.id,difficulty),slots=localFreeSlotState(difficulty);
 return info&&slots.actual.has(info.level)?0:DIFF[difficulty].xp;
}
function savedProgressFor(puzzle,mode,dailyDate){
 const session=gameSession();if(session)return session.restore(puzzle,mode,dailyDate);
 if(mode==='tajenka')return savedTajenkaProgress(puzzle);
 if(mode==='rescue'||mode==='starter')return null;const s=getState(),key=challengeKey(mode,puzzle,dailyDate),completed=s.completed?.[key];if(completed&&!(mode==='daily'&&completed.puzzleId!==puzzle.id))return null;const r=s.inProgress?.[key];
 if(!r||r.puzzleId!==puzzle.id||r.mode!==mode)return null;
 const seen=new Set(),found=[];
 for(const f of r.found||[]){const a=puzzle.answers?.[f.answerIndex],corrected=a&&(puzzle.meta?.answerCorrections||[]).some(c=>c.from===f.word&&c.to===a.word&&Array.isArray(c.path)&&samePath(c.path,a.path));if(!a||seen.has(f.answerIndex)||(!corrected&&a.word!==f.word)||!samePath(a.path,f.path||[]))continue;seen.add(f.answerIndex);found.push({answerIndex:f.answerIndex,word:a.word,colorIndex:Number.isFinite(f.colorIndex)?f.colorIndex:found.length%COLORS.length,path:[...f.path]})}
 return {...r,found,moves:Math.max(0,Number(r.moves)||0),hints:Math.max(0,Number(r.hints)||0),wrongAttempts:Math.max(0,Number(r.wrongAttempts)||0),maxHintLevel:Math.max(0,Number(r.maxHintLevel)||0),elapsedMs:Math.max(0,Number(r.elapsedMs)||0)};
}
function gameElapsed(g=currentGame){const session=gameSession();if(session)return session.elapsed(g);if(!g)return 0;const end=g.pausedAt??performance.now();return Math.max(0,(g.baseElapsedMs||0)+(end-g.start))}
function saveRescueProgress(g=currentGame){
 const session=gameSession();if(session)return session.saveRescueProgress(g);
 if(!g||g.mode!=='rescue'||g.finished||!g.dailyDate)return;const s=getState();s.rescues=s.rescues||{};s.rescues[g.dailyDate]={...(s.rescues[g.dailyDate]||{}),status:'started',puzzleId:g.puzzle.id,elapsedMs:Math.round(gameElapsed(g))};saveState(s);g.lastAutosaveAt=Date.now()
}
function syncGamePauseCover(){
 const paused=!!currentGame&&!currentGame.finished&&currentGame.pausedAt!=null;
 const stage=$('#boardStage'),wrap=$('#boardWrap'),cover=$('#gamePauseCover');
 stage?.classList.toggle('game-paused',paused);
 if(wrap){wrap.inert=paused;wrap.setAttribute('aria-hidden',String(paused))}
 if(cover)cover.hidden=!paused;
 if(paused)hideTouchMagnifier();
}
function pauseGameClock(reason='background'){
 gameInputController?.resetStarter();
 if(currentGame?.firstStepsTelemetry&&!currentGame.finished&&currentScreen==='game')
  window.PropletFirstSteps?.interrupt?.(currentGame,reason);
 if(currentGame)currentGame.pauseEpoch=(currentGame.pauseEpoch||0)+1;
 const session=gameSession();if(session){const paused=session.pause(reason,{screen:currentScreen,onUpdateActive:updateActive});syncGamePauseCover();if(paused)fairPlay().pause(currentGame);return paused}
 const g=currentGame;if(!g||g.finished||g.pausedAt!=null||currentScreen!=='game')return false;const now=performance.now(),elapsed=gameElapsed(g);g.baseElapsedMs=elapsed;g.elapsedMs=elapsed;g.start=now;g.pausedAt=now;g.pauseReason=reason;g.dragging=false;g.lastPointer=null;g.path=[];stopTimer();updateActive();if(g.mode==='rescue'){g.rescueElapsedMs=elapsed;saveRescueProgress(g)}else saveGameProgress();return true;
}
function resumeGameClock(remoteReady=false){
 if($('#tajenkaRulesModal')&&!$('#tajenkaRulesModal').classList.contains('hidden'))return false;
 const pending=currentGame;
 if(pending?.fairPlay&&!pending.finished&&pending.pausedAt!=null&&!remoteReady&&document.visibilityState!=='hidden'&&document.hasFocus()){
  if(!pending.resumePending){const epoch=pending.pauseEpoch||0;pending.resumePending=true;fairPlay().resume(pending).finally(()=>{pending.resumePending=false;if(currentGame===pending&&!pending.fairPlayConflict&&(pending.pauseEpoch||0)===epoch&&currentScreen==='game'&&document.visibilityState!=='hidden'&&document.hasFocus())resumeGameClock(true);else fairPlay().pause(pending)})}return false;
 }
 if(pending?.fairPlayConflict)return false;
 const session=gameSession();if(session){const resumed=session.resume({screen:currentScreen,visibilityState:document.visibilityState,focused:typeof document.hasFocus==='function'?document.hasFocus():true,onResume:startTimer});syncGamePauseCover();return resumed}
 const g=currentGame;if(!g||g.finished||g.pausedAt==null||currentScreen!=='game'||document.visibilityState==='hidden'||(typeof document.hasFocus==='function'&&!document.hasFocus()))return false;const now=performance.now();g.start=now;g.pausedAt=null;g.pauseReason=null;g.lastProgressAt=now;startTimer();return true;
}
async function acquireGameWakeLock(){
 if(!getSettings().wakeLock||currentScreen!=='game'||!currentGame||currentGame.finished||document.visibilityState!=='visible'||!navigator.wakeLock?.request)return false;
 if(gameWakeLock&&!gameWakeLock.released)return true;
 try{const lock=await navigator.wakeLock.request('screen');gameWakeLock=lock;lock.addEventListener('release',()=>{if(gameWakeLock===lock)gameWakeLock=null},{once:true});return true}catch{return false}
}
async function releaseGameWakeLock(){const lock=gameWakeLock;gameWakeLock=null;if(lock&&!lock.released)try{await lock.release()}catch{}}
function syncGameWakeLock(){if(getSettings().wakeLock&&currentScreen==='game'&&currentGame&&!currentGame.finished&&document.visibilityState==='visible')acquireGameWakeLock();else releaseGameWakeLock()}
function saveGameProgress(){
 if(currentGame?.mode==='otisky')return window.PropletPetOtiskuGame.persist(currentGame);
 if(currentGame?.mode==='playtest')return window.PropletPlaytest.persist(currentGame);
 const session=gameSession();if(session)return session.saveProgress(currentGame);
 const g=currentGame;if(!g||g.finished||g.mode==='rescue'||g.mode==='starter')return;if(g.mode==='tajenka')return saveTajenkaGameProgress(g);const key=challengeKey(g.mode,g.puzzle,g.dailyDate),s=getState();s.inProgress=s.inProgress||{},elapsed=gameElapsed(g);
 s.inProgress[key]={puzzleId:g.puzzle.id,mode:g.mode,difficulty:g.puzzle.difficulty,dailyDate:g.dailyDate||null,...(g.mode==='free'&&g.contentBatchId?{contentBatchId:g.contentBatchId}:{}),found:g.found.map(f=>({answerIndex:f.answerIndex,word:f.word,colorIndex:f.colorIndex,path:[...f.path]})),moves:g.moves||0,hints:g.hints||0,wrongAttempts:g.wrongAttempts||0,maxHintLevel:g.maxHintLevel||0,cleanSolve:(g.hints||0)===0,elapsedMs:Math.round(elapsed),attemptId:g.attemptId||null,serverTimingAnchored:!!g.serverTimingAnchored,disconnected:!!g.disconnected,timingUnverified:!!g.timingUnverified,wordDiscoveryXpAwarded:Math.max(0,Number(g.wordDiscoveryXpAwarded)||0),helperOffered:!!g.helperOffered,helperHintUsed:!!g.helperHintUsed,postStarterWarmup:!!g.postStarterWarmup,savedAt:Date.now()};saveState(s);g.lastAutosaveAt=Date.now();
}
function saveTajenkaGameProgress(g=currentGame){
 if(!g||g.mode!=='tajenka'||g.finished||g.tajenkaScope&&g.tajenkaScope!==playerScope())return;
 const state=tajenkaState();
 if(g.isReplay||tajenkaCompletion(g.puzzle,state))return;
 const row={puzzleId:g.puzzle.id,mode:'tajenka',wordDiscoveryXpAwarded:Math.max(0,Number(g.wordDiscoveryXpAwarded)||0),found:g.found.map(f=>({answerIndex:f.answerIndex,word:f.word,colorIndex:f.colorIndex,path:[...f.path]})),moves:g.moves||0,hints:g.hints||0,wrongAttempts:g.wrongAttempts||0,maxHintLevel:g.maxHintLevel||0,elapsedMs:Math.round(gameElapsed(g)),attemptId:g.attemptId,serverTimingAnchored:!!g.serverTimingAnchored,disconnected:!!g.disconnected,timingUnverified:!!g.timingUnverified,mergedAttempts:!!g.mergedAttempts,calmMode:!!g.calmMode,savedAt:Date.now()};
 // Older clients kept only their most recent unfinished edition.
 state.progressByPuzzle={...state.progressByPuzzle};
 if(state.inProgress?.puzzleId)state.progressByPuzzle[state.inProgress.puzzleId]=state.inProgress;
 state.progressByPuzzle[row.puzzleId]=row;
 if(!g.kdoRecovery||!state.inProgress||state.inProgress.puzzleId===row.puzzleId)state.inProgress=row;
 state.version=Math.max(3,Number(state.version)||0);saveTajenkaState(state);g.lastAutosaveAt=row.savedAt;
}
function clearGameProgress(mode,puzzle,dailyDate){if(mode==='playtest')return;const s=getState(),key=challengeKey(mode,puzzle,dailyDate);if(s.inProgress?.[key]){delete s.inProgress[key];saveState(s)}}
function resumableFreePuzzle(diff,list,s=getState()){
 const rows=Object.values(s.inProgress||{}).filter(r=>r?.mode==='free'&&r.difficulty===diff&&!s.completed?.[`free:${r.puzzleId}`]).sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));if(!rows.length)return null;
 return rows.map(row=>list.find(p=>p.id===row.puzzleId)).find(Boolean)||null;
}
async function archivedFreePuzzle(puzzleId){const payload=await api(`/api/free-archive?puzzle_id=${encodeURIComponent(puzzleId)}`);return payload?.puzzle||null}

function currentLocalStats(){
 const s=getState(),rows=Object.values(s.completed),dailyDates=[...new Set(rows.filter(r=>r.mode==='daily').map(r=>r.dailyDate).filter(Boolean))];
 const rescueDates=Object.entries(s.rescues||{}).filter(([,r])=>r?.status==='passed').map(([d])=>d),effectiveDates=[...new Set([...dailyDates,...rescueDates])];
 const streak=calcStreak(effectiveDates),longest=calcLongest(effectiveDates),dailyTimes=rows.filter(r=>r.mode==='daily').map(r=>r.elapsedMs);
 const free=Object.fromEntries(Object.keys(DIFF).map(d=>[d,0])),freeTransferred={...free},freePlayedGen2={...free};for(const diff of Object.keys(free)){const slots=localFreeSlotState(diff,s);free[diff]=slots.effective.size;freeTransferred[diff]=slots.transferred.size;freePlayedGen2[diff]=slots.actual.size}
 const gameRows=rows.filter(r=>r.mode==='daily'||r.mode==='free'),cleanRows=gameRows.filter(r=>r.cleanSolve===true);
 const specialKeys=new Set(rows.filter(r=>r.mode==='daily_special'&&r.rewardEligible!==false&&r.official!==false&&r.challengeKey===`daily-special:${r.dailyDate}:${r.difficulty}`).map(r=>r.challengeKey)),dailySpecialCompleted=specialKeys.size;
 const tajenkaCompleted=Object.keys(tajenkaState()?.completions||{}).length;
 return {points:rows.reduce((a,r)=>a+(r.points||0),0),totalCompleted:gameRows.length,dailyCompleted:dailyDates.length,dailySpecialCompleted,dailyChallengeCompleted:dailyDates.length+dailySpecialCompleted,freeCompleted:free,freeTransferred,freePlayedGen2,currentStreak:streak,longestStreak:longest,bestDailyMs:dailyTimes.length?Math.min(...dailyTimes):null,cleanSolves:cleanRows.length,cleanDaily:cleanRows.filter(r=>r.mode==='daily').length,rescuedDays:rescueDates.length,tajenkaCompleted,mozkomorCompleted:free.mozkomor,discoveredWords:0};
}
function pendingAuthoritativeXp(scope=playerScope()){
 const state=getState(scope),completed=state.completed||{},confirmed=state.remoteConfirmedChallenges||{},seen=new Set();let pending=0;
 for(const row of getQueue(scope)){
  const key=row?.challengeKey;if(!key||seen.has(key)||confirmed[key]===true||completed[key]?.serverConfirmed===true||(row.mode==='tajenka'&&tajenkaState(scope)?.completions?.[row.puzzleId]?.remote===true))continue;
  seen.add(key);
  const cap=row.mode==='daily'?100:row.mode==='daily_special'&&row.official!==false&&row.rewardEligible!==false?200:row.mode==='free'?Number(DIFF[row.difficulty]?.xp)||0:row.mode==='starter'?Number(puzzleDB?.starter?.meta?.rewardXp)||10:row.mode==='tajenka'?TAJENKA_REWARD_XP:0;
  pending+=Math.min(cap,Math.max(0,Number(row.points)||0));
 }
 return pending;
}
function effectiveStats(){
 const local=currentLocalStats(),remote=getProfile()?.stats;if(!remote)return local;
 const free=Object.fromEntries(Object.keys(DIFF).map(d=>[d,0])),freeTransferred={...free},freePlayedGen2={...free};for(const k of Object.keys(free)){free[k]=Math.max(local.freeCompleted?.[k]||0,remote.freeCompleted?.[k]||0);freeTransferred[k]=Math.max(local.freeTransferred?.[k]||0,remote.freeTransferred?.[k]||0);freePlayedGen2[k]=Math.max(local.freePlayedGen2?.[k]||0,remote.freePlayedGen2?.[k]||0)}
 return {...remote,
  points:remote.xpAuthoritative===true?Math.max(0,Number(remote.points)||0)+pendingAuthoritativeXp():Math.max(local.points||0,remote.points||0),totalCompleted:Math.max(local.totalCompleted||0,remote.totalCompleted||0),
  dailyCompleted:Math.max(local.dailyCompleted||0,remote.dailyCompleted||0),freeCompleted:free,freeTransferred,freePlayedGen2,
  dailySpecialCompleted:Math.max(local.dailySpecialCompleted||0,remote.dailySpecialCompleted||0),dailyChallengeCompleted:Math.max(local.dailyChallengeCompleted||0,remote.dailyChallengeCompleted||0),
  currentStreak:Math.max(local.currentStreak||0,remote.currentStreak||0),longestStreak:Math.max(local.longestStreak||0,remote.longestStreak||0),
  bestDailyMs:[local.bestDailyMs,remote.bestDailyMs].filter(v=>v!=null).sort((a,b)=>a-b)[0]??null,
  cleanSolves:Math.max(local.cleanSolves||0,remote.cleanSolves||0),cleanDaily:Math.max(local.cleanDaily||0,remote.cleanDaily||0),rescuedDays:Math.max(local.rescuedDays||0,remote.rescuedDays||0),
  tajenkaCompleted:Math.max(local.tajenkaCompleted||0,remote.tajenkaCompleted||0),mozkomorCompleted:Math.max(local.mozkomorCompleted||0,remote.mozkomorCompleted||0),discoveredWords:Math.max(local.discoveredWords||0,remote.discoveredWords||0)
 };
}
function isoShift(iso,days){const d=new Date(`${iso}T12:00:00Z`);return new Date(d.getTime()+days*86400000).toISOString().slice(0,10)}
function streakEndingOn(dateStrings,anchor){const set=new Set(dateStrings),start=typeof anchor==='string'?anchor:anchor.toISOString().slice(0,10);let n=0,d=start;while(set.has(d)){n++;d=isoShift(d,-1)}return n}
function localRescueStatus(){
 const st=getState(),today=pragueDateISO(),missed=isoShift(today,-1),before=isoShift(today,-2),daily=Object.values(st.completed).filter(r=>r.mode==='daily'&&r.dailyDate).map(r=>r.dailyDate),passed=Object.entries(st.rescues||{}).filter(([,r])=>r?.status==='passed').map(([d])=>d),effective=[...new Set([...daily,...passed])],existing=st.rescues?.[missed],prior=streakEndingOn(effective,before);
 if(existing?.status==='started'){const elapsed=Math.max(0,Number(existing.elapsedMs)||0);if(elapsed>=30000){st.rescues[missed]={...existing,status:'failed',elapsedMs:elapsed};saveState(st);return {eligible:false,state:'failed',missedDate:missed,priorStreak:prior}}return {eligible:true,state:'started',missedDate:missed,priorStreak:prior,puzzleId:existing.puzzleId,timeLimitMs:30000,secondsRemaining:Math.max(0,(30000-elapsed)/1000)}}
 if(existing)return {eligible:false,state:existing.status,missedDate:missed,priorStreak:prior,puzzleId:existing.puzzleId};
 const eligible=!effective.includes(missed)&&effective.includes(before)&&prior>0;return {eligible,state:eligible?'available':'none',missedDate:eligible?missed:null,priorStreak:eligible?prior:0};
}
function calcStreak(dateStrings){const set=new Set(dateStrings);if(!set.size)return 0;const today=pragueDateISO();const y=new Date(`${today}T12:00:00Z`);const prev=new Date(y.getTime()-86400000).toISOString().slice(0,10);let anchor=set.has(today)?today:(set.has(prev)?prev:null);if(!anchor)return 0;let n=0,d=new Date(`${anchor}T12:00:00Z`);while(set.has(d.toISOString().slice(0,10))){n++;d=new Date(d.getTime()-86400000)}return n}
function calcLongest(dateStrings){const arr=[...new Set(dateStrings)].sort();let best=0,cur=0,prev=null;for(const s of arr){const d=Date.parse(`${s}T12:00:00Z`);cur=prev!==null&&d-prev===86400000?cur+1:1;best=Math.max(best,cur);prev=d}return best}
function levelFor(points){let i=0;for(let n=0;n<LEVELS.length;n++)if(points>=LEVELS[n].xp)i=n;const current=LEVELS[i],next=LEVELS[i+1]||null;const pct=next?Math.max(0,Math.min(100,((points-current.xp)/(next.xp-current.xp))*100)):100;return {index:i+1,current,next,pct}}

const ROUTE_SCREENS=new Set(['daily','free','leaderboard','profile','game','spojky','zapletka']);
// v3.21.3 — orientation is responsive-only; it never blocks or pauses play.
function applyScreen(screen){
 screen=ROUTE_SCREENS.has(screen)?screen:'daily';const prev=currentScreen;
 if(prev==='game'&&screen!=='game'){if(!currentGame?.finished)trackStarterPhase(currentGame?.starterTrace,'left','navigation');releaseGameWakeLock();pauseGameClock('menu');if(currentGame?.mode!=='rescue'){saveGameProgress();sendAttemptCheckpoint('leave')}trackTajenkaAbandon();stopTimer()}
 currentScreen=screen;$$('.screen').forEach(x=>x.classList.remove('active'));$(`#screen-${screen}`).classList.add('active');
 const playing=screen==='game'||screen==='spojky'||screen==='zapletka';
 document.body.classList.toggle('playing',playing);$$('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.nav===(screen==='archive'?'free':screen)));$('.bottom-nav').classList.toggle('hidden',playing);
 if(screen==='daily'){renderDaily();refreshRescueStatus()}if(screen==='free'){renderFree();if(prev!==screen)refreshFreeOrder()}if(screen==='leaderboard')renderLeaderboard();if(screen==='profile')renderProfile({focusRoadmap:prev!=='profile'});if(screen==='game')requestAnimationFrame(fitGameBoard);else window.scrollTo({top:0,behavior:'instant'});
 globalThis.PropletArchiveExperience?.screen(screen,prev);
 globalThis.PropletArchiveContinuation?.screen(screen,prev);
 if(screen!==prev&&!playing)trackProductEvent(`screen_${screen}_viewed`);
 document.dispatchEvent(new CustomEvent('proplet:screen-changed',{detail:{screen}}));
 if(prev==='game'&&currentGame?.tajenkaEditionsScreen===screen)requestAnimationFrame(()=>{if(currentScreen===screen)window.PropletDailyTajenka?.open()});
}
function nav(screen,{replace=false,fromPop=false}={}){
 screen=ROUTE_SCREENS.has(screen)?screen:'daily';
 if(screen==='zapletka'&&!window.PropletZapletka)screen='daily';
 if(screen==='spojky'&&!window.PropletSpojky?.available()&&spojkyScorePreviewRoute(new URLSearchParams(location.search))!=='sample')screen='daily';
 if(!fromPop&&screen!==currentScreen){const state={proplet:true,screen};if(replace)history.replaceState(state,'',location.href);else history.pushState(state,'',location.href)}
 applyScreen(screen);
}
function initNavigation(){
 // A new document always starts on Today; history is only for in-session Back.
 const initial='daily';
 history.replaceState({proplet:true,screen:initial},'',location.href);applyScreen(initial);
 async function handleBack(e){
  if(currentScreen==='zapletka'&&window.PropletZapletka?.back()){
   if(e)history.pushState({proplet:true,screen:'zapletka'},'',location.href);
   return
  }
  const modal=openTransientModal();
  if(modal){
   if(modal.id==='friendModal')window.PropletFriendRound?.close();
   else if(modal.id==='tajenkaEditionsDialog')window.PropletDailyTajenka.close();
   else if(modal.id==='weeklyDifficultyDialog'||modal.id==='spojkyPoll'||modal.id==='zapletkaPoll')modal.close();
   else if(modal.id==='zapletkaLaunch'||modal.id==='spojkyLaunch')window.PropletZapletkaLaunch?.close();
   else if(modal.id==='freeExpansionRelease')window.PropletFreeExpansionRelease?.close();
   else if(currentScreen==='spojky'&&modal.matches?.('.sj-dialog[open]'))modal.close();
   else if(modal.id==='winModal'&&(window.PropletDailyTajenka?.isReview()||tajenkaRecapOpen&&tajenkaRecapFromEditions))await closeWinAndContinue();
   else if(modal.id==='archiveExperienceModal')globalThis.PropletArchiveExperience.closeModal();
   else if(modal.id==='onboardingModal'&&onboardingMandatory){}
   else if(modal.id==='winModal'&&await maybeOfferFirstWinReturnNudge('menu')){}
   else if(modal.id==='winModal'&&shouldOfferAccountNudge())maybeOfferAccountNudge('menu');
   else if(modal.id==='winModal'&&await maybeOfferPushNudge('menu')){}
   else if(modal.id==='winModal'&&maybeOfferInstallNudge('menu','daily')){}
   else if(modal.id==='accountNudgeModal')dismissAccountNudge();
   else if(modal.id==='progressGuardModal')dismissProgressGuard();
   else if(modal.id==='pushNudgeModal')dismissPushNudge();
   else if(modal.id==='installNudgeModal')dismissInstallNudge();
   else if(modal.id==='profileModal'&&profileModalFromWin){modal.classList.add('hidden');restoreWinAfterAccountModal()}
   else if(modal.id==='profileModal'&&profileModalFromNudge){modal.classList.add('hidden');resumeAfterAccountNudge()}
   else if(modal.id==='achievementDetail')window.PropletAchievementDetails?.close();
   else if(modal.id==='freeRefreshAnnouncement')window.PropletRefreshRelease?.close();
   else if(modal.id==='dailyExtraIntro')dailySpecialUI()?.closeIntro();
   else if(modal.id==='contentReleaseModal'||modal.id==='mk100LaunchPreview')window.PropletContentRelease?.close();
   else if(modal.id==='tajenkaRulesModal')closeTajenkaRules();
   else if(modal.id==='helperOfferModal')dismissHelperOffer();
   else modal.classList.add('hidden');
   if(e)history.pushState({proplet:true,screen:currentScreen},'',location.href);
   return
  }
  if(!e)return;
  const screen=e.state?.proplet&&ROUTE_SCREENS.has(e.state.screen)?e.state.screen:'daily';nav(screen,{fromPop:true});
 }
 window.addEventListener('popstate',handleBack);
 if(typeof window.CloseWatcher==='function'&&isStandaloneApp()&&/Android/i.test(navigator.userAgent))bindPwaBack(handleBack);
}
function bindPwaBack(dismissModal){
 let watcher=null;
 function syncWatcher(){
  // At the root, native Android Back must reach the host and leave the PWA.
  // Only custom overlays need a watcher; native dialogs own their close signal.
  if(currentScreen!=='daily'||document.visibilityState==='hidden'||document.querySelector('dialog[open]')||!openTransientModal()){
   watcher?.destroy();
   watcher=null;
   return;
  }
  if(watcher)return;
  watcher=new window.CloseWatcher();
  watcher.addEventListener('close',async ()=>{
   watcher=null;
   await dismissModal();
   syncWatcher();
  });
 }
 document.addEventListener('proplet:screen-changed',syncWatcher);
 document.addEventListener('visibilitychange',syncWatcher);
 new MutationObserver(syncWatcher).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','class']});
 syncWatcher();
}
function transientModals(){return ['friendModal','archiveExperienceModal','tajenkaRulesModal','winModal','accountNudgeModal','progressGuardModal','pushNudgeModal','installNudgeModal','profileModal','teamMembershipModal','passwordModal','hintModal','supportModeModal','helperOfferModal','rescueOfferModal','onboardingModal','wordReportModal','validWordFailsafeModal','playedLevelsModal','levelDetailModal','mk100LaunchPreview','freeRefreshAnnouncement','dailyExtraIntro'].map(id=>document.getElementById(id)).filter(Boolean)}
function openTransientModal(){return window.PropletZapletka?.modal()||document.querySelector('#zapletkaLaunch[open],#spojkyLaunch[open]')||document.querySelector('#spojkyPoll[open],#zapletkaPoll[open]')||document.querySelector('#screen-spojky .sj-dialog[open]')||document.querySelector('#tajenkaEditionsDialog[open]')||document.querySelector('#achievementDetail[open]')||document.querySelector('#contentReleaseModal[open]')||document.querySelector('#weeklyDifficultyDialog[open],#freeExpansionRelease[open]')||transientModals().find(el=>!el.classList.contains('hidden'))||null}
function closeTransientModals(){window.PropletZapletka?.closeModal();window.PropletZapletkaLaunch?.close(false);document.querySelector('#weeklyDifficultyDialog[open]')?.close();window.PropletFreeExpansionRelease?.close();window.PropletDailyTajenka?.close();globalThis.PropletArchiveExperience?.closeModal();window.PropletAchievementDetails?.close();window.PropletRefreshRelease?.close();window.PropletContentRelease?.close();if(typeof dailySpecialUIController!=='undefined')dailySpecialUIController?.closeIntro();transientModals().forEach(el=>el.classList.add('hidden'))}
function goBackFromGame(){
 if(currentScreen!=='game')return;
 if(currentGame?.mode!=='rescue')saveGameProgress();hideGameUndo();stopTimer();
 if(history.state?.proplet&&history.state.screen==='game'&&history.length>1)history.back();
 else nav(currentGame?.puzzle?.meta?.archiveExperience?'archive':currentGame?.mode==='free'?'free':'daily',{replace:true});
}

function renderLevelCard(stats){
 const l=levelFor(stats.points||0),toNext=l.next?l.next.xp-(stats.points||0):0,risk=rescueStatus&&(rescueStatus.state==='available'||rescueStatus.state==='started'),shownStreak=risk?Math.max(stats.currentStreak||0,rescueStatus.priorStreak||0):stats.currentStreak,next=BADGES.find(b=>shownStreak<b.days);
 $('#levelCard').innerHTML=`<div class="daily-progress-rank"><span>${l.current.icon}</span><div><strong>${l.current.name}</strong><small>${stats.points||0} XP${l.next?`, ${toNext.toLocaleString('cs-CZ')} do ${esc(l.next.name)}`:''}</small></div></div><div class="daily-progress-track"><i><b style="width:${l.pct}%"></b></i></div><div class="daily-progress-streak ${risk?'at-risk':''}"><span>🔥</span><div><strong>${shownStreak||0}</strong><small>${risk?'zachraň sérii':next?`${countCz(next.days-shownStreak,'den','dny','dní')} do ${esc(next.name)}`:'legendární série'}</small></div></div>`;
}
function renderDaily(){return dailyOrchestration().renderDaily()}

async function refreshRescueStatus(){
 const profile=getProfile();
 try{rescueStatus=profile?.token?await api('/api/rescue-status'):localRescueStatus()}catch(e){rescueStatus=localRescueStatus()}
 renderDaily();maybeOfferRescue();
 return rescueStatus;
}
function renderRescueCard(){
 const card=$('#rescueCard');if(!card)return;const rs=rescueStatus;if(!rs||(rs.state!=='available'&&rs.state!=='started')){card.classList.add('hidden');return}
 card.classList.remove('hidden');$('#rescueTitle').textContent=`Série ${countCz(rs.priorStreak,'den','dny','dní')} je v ohrožení`;
 $('#rescueText').textContent=rs.state==='started'?`Záchranný pokus už běží. Zbývá přibližně ${Math.ceil(rs.secondsRemaining||0)} s.`:`Včerejší Denní výzva ti utekla. Máš jeden pokus, jak navázat tam, kde jsi skončil.`;
 $('#rescueBtn').textContent=rs.state==='started'?`Pokračovat (${Math.ceil(rs.secondsRemaining||0)} s)`:'Zachránit sérii (30 s)';
}
function maybeOfferRescue(){
 const rs=rescueStatus;if(currentScreen!=='daily'||!rs||!['available','started'].includes(rs.state)||!rs.missedDate)return false;
 const offerId=`${rs.missedDate}:${rs.state}`,storageKey=scopedStorageKey(RESCUE_OFFER_KEY);
 try{if(localStorage.getItem(storageKey)===offerId)return false}catch{}
 setTimeout(()=>{
  const current=rescueStatus;if(currentScreen!=='daily'||!current||current.missedDate!==rs.missedDate||current.state!==rs.state||openTransientModal())return;
  try{if(localStorage.getItem(storageKey)===offerId)return;localStorage.setItem(storageKey,offerId)}catch{}
  openRescueOffer();
 },500);
 return true;
}
function openRescueOffer(){
 const rs=rescueStatus;if(!rs||(rs.state!=='available'&&rs.state!=='started'))return;
 $('#rescueOfferTitle').textContent=rs.state==='started'?'Záchrana už běží!':'Chceš zachránit sérii?';
 $('#rescueOfferText').textContent=rs.state==='started'?`Zbývá ti asi ${countCz(Math.ceil(rs.secondsRemaining||0),'sekunda','sekundy','sekund')}. Čas běží i mimo obrazovku.`:`Máš ${countCz(rs.priorStreak,'den','dny','dní')} v řadě. Když zvládneš rychlý Proplet do 30 sekund, série pokračuje. Když ne, předchozí série končí.`;
 $('#confirmRescueBtn').textContent=rs.state==='started'?'Pokračovat teď 🔥':'Ano, jdu do toho 🔥';$('#rescueOfferModal').classList.remove('hidden');
}
function rescuePuzzleById(id){return (puzzleDB.rescue||[]).find(p=>p.id===id)}
function localRescuePuzzleId(missed){const bank=puzzleDB.rescue||[];let h=0;for(const ch of missed)h=(h*31+ch.charCodeAt(0))>>>0;return bank.length?bank[h%bank.length].id:null}
async function beginRescue(){
 $('#rescueOfferModal').classList.add('hidden');let rs=rescueStatus||localRescueStatus();const profile=getProfile();
 try{
  if(rs.state!=='started'){
   if(profile?.token)rs=await api('/api/rescue/start',{method:'POST',body:'{}'});
   else{const st=getState(),id=localRescuePuzzleId(rs.missedDate);st.rescues=st.rescues||{};st.rescues[rs.missedDate]={status:'started',puzzleId:id,elapsedMs:0};saveState(st);rs={...rs,state:'started',puzzleId:id,timeLimitMs:30000,secondsRemaining:30}}
  }
  rescueStatus=rs;const puzzle=rescuePuzzleById(rs.puzzleId);if(!puzzle)throw new Error('Záchranná úloha se nenašla');
  const remaining=Math.max(1000,Math.round((rs.secondsRemaining??30)*1000));startGame(puzzle,'rescue',rs.missedDate,{limitMs:remaining,rescueTotalLimitMs:30000});
 }catch(e){showToast(`Záchrana nejde spustit: ${e.message}`);refreshRescueStatus()}
}
async function finishRescue(passed){
 const g=currentGame;if(!g||g.mode!=='rescue'||g.rescueFinished)return;g.rescueFinished=true;g.finished=true;stopTimer();releaseGameWakeLock();const elapsed=Math.max(0,Math.round(gameElapsed(g))),profile=getProfile();let ok=passed;
 try{
  if(profile?.token){const r=await api('/api/rescue/finish',{method:'POST',body:JSON.stringify({puzzle_id:g.puzzle.id,completed:!!passed,elapsed_ms:Math.min(120000,elapsed)})});ok=!!r.ok;if(r.stats)saveProfile({...profile,stats:r.stats})}
  else{const st=getState(),missed=g.dailyDate;st.rescues=st.rescues||{};st.rescues[missed]={...(st.rescues[missed]||{}),status:passed&&elapsed<=30000?'passed':'failed',puzzleId:g.puzzle.id,elapsedMs:elapsed,completedAt:resultCompletedAt()};saveState(st);ok=passed&&elapsed<=30000}
 }catch(e){ok=false;showToast(`Záchranu se nepodařilo potvrdit: ${e.message}`)}
 $('#tajenkaWinPhrase')?.classList.add('hidden');$('#winDetails')?.classList.remove('hidden');$('#winModal').classList.remove('hidden');$('#winAccountBtn')?.classList.add('hidden');$('#winBadge').textContent=ok?'🔥':'💨';$('#winTitle').textContent=ok?'Série zachráněna!':'Série tentokrát padla';$('#winPraise').textContent=ok?'Třicet sekund, žádné výmluvy. Série může dýchat dál.':'Nevadí. I série občas potřebuje nový začátek.';$('#winPraise').classList.remove('hidden');$('#winText').textContent=ok?`Hotovo za ${fmtTime(elapsed)}. Tvoje série pokračuje.`:'Pokus je vyčerpaný. Dnešní výzva může odstartovat novou sérii.';setWinXpDisplay(ok?'Série pokračuje (bez XP)':'Nový začátek');$('#winClean').classList.add('hidden');$('#winWords').innerHTML=ok?g.found.map(f=>`<span class="win-word" style="--word-color:${COLORS[f.colorIndex%COLORS.length]};background:color-mix(in srgb,${COLORS[f.colorIndex%COLORS.length]} 55%,white)">${f.word}</span>`).join(''):'';renderWinBadges();$('#winReplayBtn').classList.add('hidden');$('#winShareBtn').classList.add('hidden');$('#winMenuBtn').classList.add('hidden');$('#winPrimaryBtn').textContent='Zpět na dnešek';renderWinFeedback();if(ok){confetti();fx('win')}else fx('wrong');await refreshRescueStatus();renderProfile();
}
function failRescue(){finishRescue(false)}

// A fully hydrated local Free bank can run under the same account guard as
// airplane mode when Wi-Fi stays connected but the server cannot be reached.
function canPlayStoredFree(){
 return isStandaloneApp()&&!!puzzleDB&&!puzzleDB.bootstrapSchema&&accountProgressAvailable();
}
let freeOrderController=null;
function freeOrder(){
 if(freeOrderController)return freeOrderController;
 freeOrderController=window.PropletFreeOrderStore.create({engine:window.PropletFreeOrder,shared:window.PROPLET_SHARED_FREE_ORDER_MANIFEST,storage:localStorage,
  profile:getProfile,
  api:(path,options)=>api(path,path==='/api/free-order'&&!options?.method&&canPlayStoredFree()?{...options,timeoutMs:2000}:options),
  uuid:newAttemptId,bank:sortedFreeBank,
  prepare:async()=>{await window.__PROPLET_ENSURE_FULL_PUZZLE_DB?.();await refreshRollingContent()},
  completed:(diff,progress)=>{const slots=progress?.slots||localFreeSlotState(diff);return (progress?.list||sortedFreeBank(diff)).filter(p=>slots.actual.has(Number(p.meta?.level))).map(p=>p.id)},
  hasHistory:scope=>{const state=getState(scope);return Object.values(state.completed||{}).some(r=>r.mode!=='starter')||Object.values(state.inProgress||{}).some(r=>r.mode!=='starter')||getQueue(scope).length>0},
  isolated:()=>{window.PROPLET_ISOLATED_FAIR_PLAY_PREVIEW=true},
  notice:showToast,changed:()=>{if(puzzleDB){renderFree();renderQuickPlay()}}
 });return freeOrderController;
}
function freeProgress(diff,state){
 const q=progression().freeProgress(diff,state);
 q.resume=freeOrder().resume(diff,q)||q.resume;
 q.nextUnsolved=freeOrder().next(diff,q.nextUnsolved,q);
 return q;
}
async function changeFreeOrder(diff,mode){
 saveGameProgress();try{await freeOrder().change(diff,mode)}catch(e){showToast('Volbu se nepodařilo synchronizovat: '+e.message)}
}
const FREE_ORDER_RESUME_REFRESH_MS=5*60*1000;
let freeOrderRefreshRequest=null,freeOrderLastRefreshAt=0;
async function refreshFreeOrder({forceConfig=false,minAgeMs=FREE_ORDER_RESUME_REFRESH_MS}={}){
 if(!navigator.onLine||currentScreen==='game')return false;
 const now=Date.now();
 if(minAgeMs>0&&freeOrderLastRefreshAt&&now-freeOrderLastRefreshAt<minAgeMs)return false;
 if(freeOrderRefreshRequest)return freeOrderRefreshRequest;
 const job=(async()=>{try{
  await freeOrder().configure({force:forceConfig});
  await freeOrder().sync();
  freeOrderLastRefreshAt=Date.now();
  return true;
 }catch{return false}})().finally(()=>{if(freeOrderRefreshRequest===job)freeOrderRefreshRequest=null});
 freeOrderRefreshRequest=job;return job;
}

function renderQuickPlay(){
 const root=$('#quickPlayGrid');if(!root||!puzzleDB)return;
 const state=getState();
 root.innerHTML=Object.entries(DIFF).map(([key,d])=>{const q=freeProgress(key,state),nextLevel=Number((q.resume||q.nextUnsolved)?.meta?.level)||null,status=q.resume?`Pokračovat${nextLevel?` na úrovni ${nextLevel}`:''}`:q.done===q.total&&q.total?'Hotovo, hrát znovu':`Další úroveň ${nextLevel||1}`;return `<button class="quick-game" data-quick-free="${key}" data-diff="${key}"><span class="quick-game-icon">${difficultyIconMarkup(key,'difficulty-icon-img')}</span><span class="quick-game-copy"><strong>${d.label}</strong><small>${status}</small><i><b style="width:${q.pct}%"></b></i></span><span class="quick-game-arrow">›</span></button>`}).join('');
 $$('[data-quick-free]').forEach(b=>b.onclick=()=>startFree(b.dataset.quickFree));
}


function latestContentBatch(){return progression().latestContentBatch()}
function latestContentIsFresh(){return progression().latestContentIsFresh()}
function latestContentPuzzles(){return progression().latestContentPuzzles()}
function latestContentUnplayed(){return progression().latestContentUnplayed()}
function newContentCount(diff){return progression().newContentCount(diff)}
function startLatestContent(){
 const batch=latestContentBatch(),left=latestContentUnplayed();
 if(!batch||!left.length)return;
 if(batch.levels?.length>5)return chooseWeeklyDifficulty(batch,left);
 return startGame(left[0],'free',null,{contentBatchId:batch.id});
}
function weeklyPuzzle(diff,left){
 return resumableFreePuzzle(diff,left)||left.find(p=>p.difficulty===diff);
}
function weeklyResumeBatch(id,puzzle){
 const batch=latestContentBatch();
 return batch?.id===id&&latestContentIsFresh()&&batch.levels?.some(row=>row.id===puzzle.id&&row.difficulty===puzzle.difficulty)?id:null;
}
function chooseWeeklyDifficulty(batch,left){
 if(!allowAccountGameStart()||document.querySelector('#weeklyDifficultyDialog[open]'))return;
 const dialog=document.createElement('dialog'),scope=playerScope(),state=getState();
 dialog.id='weeklyDifficultyDialog';
 dialog.setAttribute('aria-labelledby','weeklyDifficultyTitle');
 dialog.setAttribute('aria-describedby','weeklyDifficultyPrompt');
 const rows=Object.entries(DIFF).map(([key,d])=>{
  const total=batch.levels.filter(row=>row.difficulty===key).length;
  if(!total)return '';
  const remaining=left.filter(p=>p.difficulty===key).length;
  const resume=remaining&&resumableFreePuzzle(key,left,state);
  const status=remaining?(resume?'Pokračovat':'Hrát'):'Hotovo';
  return `<button type="button" class="play-tile" data-diff="${key}"${remaining?'':' disabled'} aria-label="${esc(d.label)}. Hotovo ${total-remaining} z ${total}.${remaining?' '+status+'.':''}">${difficultyIconMarkup(key,'weekly-art')}<span>${esc(d.label)}${resume?'<small>Rozehráno</small>':''}</span><b>${total-remaining} / ${total}</b><i aria-hidden="true">${remaining?'→':'✓'}</i></button>`;
 }).join('');
 dialog.innerHTML=`<button type="button" class="weekly-close" aria-label="Zavřít výběr">×</button>
  <h2 id="weeklyDifficultyTitle" tabindex="-1">Pondělní novinky</h2>
  <p id="weeklyDifficultyPrompt">Vyber si obtížnost.</p>
  <div class="weekly-choices">${rows}</div>`;
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 dialog.addEventListener('click',event=>{
  if(event.target===dialog||event.target.closest('.weekly-close')){dialog.close();return}
  const choice=event.target.closest('[data-diff]');
  if(!choice||choice.disabled||!dialog.open)return;
  dialog.close();
  // The account may have synced or the Prague week rolled over while open.
  if(playerScope()!==scope||latestContentBatch()?.id!==batch.id)return;
  const puzzle=weeklyPuzzle(choice.dataset.diff,latestContentUnplayed());
  if(puzzle)startGame(puzzle,'free',null,{contentBatchId:batch.id});
  else startLatestContent();
 });
 document.body.append(dialog);
 dialog.showModal();
 dialog.querySelector('h2').focus({preventScroll:true});
}
function weeklyNext(game){
 const batch=latestContentBatch();
 if(!batch||game.contentBatchId!==batch.id)return {};
 const left=latestContentUnplayed();
 if(batch.levels?.length>5&&left.length){
  const puzzle=weeklyPuzzle(game.puzzle.difficulty,left);
  return {puzzle,choose:!puzzle};
 }
 return {puzzle:left[0]};
}
function weeklyResultAction(game){
 const next=weeklyNext(game);
 return next.puzzle?'Další nová deska':next.choose?'Vybrat další obtížnost':'Zpět k Volné hře';
}
function continueLatestContent(){
 const {puzzle,choose}=weeklyNext(currentGame);
 if(puzzle)return startGame(puzzle,'free',null,{contentBatchId:currentGame.contentBatchId});
 nav('free',{replace:true});
 if(choose)startLatestContent();
}
function renderNewContentBanner(selector='#newContentBanner'){
 const root=$(selector);if(!root)return;root.classList.add('hidden');root.innerHTML='';
 const batch=latestContentBatch();if(!batch||!latestContentIsFresh())return;
 const left=latestContentUnplayed();
 if(!left.length)return;
 const compact=root.id==='newContentBanner'&&$('#screen-free')?.classList.contains('play-compact');
 const total=batch.levels?.length||batch.count,expanded=total>5,done=total-left.length;
 const title=total===5?'Pondělní pětka':'Pondělní novinky';
 const detail=done?`Hotovo ${done} z ${total}`:`${total} desek`;
 const info=`data-weekly-done="${done}" data-weekly-total="${total}"`+(expanded?` data-weekly-progress="${detail}" aria-haspopup="dialog"`:'');
 const action=expanded?`${detail}. Vybrat obtížnost`:'Hrát novinky';
 root.innerHTML=compact?
  `<button type="button" id="playNewContentBtn" class="play-news-strip" ${info} aria-label="${title}. ${action}."><img src="/assets/navigation/monday-five-v1.webp" alt="" width="34" height="34"><strong>${title}</strong><span class="play-news-action">${expanded?done+' / '+total:'Hrát<span class="play-news-long"> novinky</span>'}<svg class="play-news-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></span></button>`:
  `<div class="new-content-main"><div class="new-content-spark"></div><div><h2>${title}</h2></div></div><div class="new-content-actions"><button id="${root.id==='newContentBanner'?'playNewContentBtn':'playTodayNewContentBtn'}" class="primary-btn" ${info}>${expanded?'Vybrat obtížnost':'Hrát novinky'}</button></div>`;
 root.classList.remove('hidden');root.querySelector(compact?'.play-news-strip':'.primary-btn').onclick=()=>{trackProductEvent('content_drop_cta_clicked');startLatestContent()};
}

let homeLayoutRecovery=null,homeLayoutRecoveryAttempts=0,homeLayoutRecoveryRetryAt=0;
function renderFreeResumeCard(){
 // An available module also refreshes Today's resume after progress changes.
 if(typeof window.PropletHomeLayout?.renderResumeCard==='function'){window.PropletHomeLayout.renderResumeCard();return;}
 // Compact Play owns its exact-board resume in the difficulty tile. It has
 // no legacy card to recover, even when the optional HomeLayout failed.
 if(document.getElementById('screen-free')?.classList.contains('play-compact')){
  document.getElementById('freeResumeCard')?.remove();return;
 }
 if(!Object.values(getState().inProgress||{}).some(item=>item?.mode==='free'))return;
 if(homeLayoutRecovery||homeLayoutRecoveryAttempts>=2||Date.now()<homeLayoutRecoveryRetryAt)return;
 homeLayoutRecoveryAttempts++;
 homeLayoutRecovery=new Promise((resolve,reject)=>{
  // Join the shell's in-flight script instead of starting a duplicate fetch.
  const existing=document.querySelector('script[data-proplet-home-layout]');
  const shared=existing&&existing.dataset.loaded!=='1'&&existing.dataset.loadFailed!=='1';
  const script=shared?existing:document.createElement('script');let settled=false,timer;
  const cleanup=()=>{clearTimeout(timer);script.removeEventListener('load',loaded);script.removeEventListener('error',failed);if(!shared)script.remove();};
  const finish=reason=>{if(settled)return;settled=true;if(reason==='timeout')script.dataset.loadFailed='1';cleanup();typeof window.PropletHomeLayout?.renderResumeCard==='function'?resolve():reject(new Error(reason));};
  const loaded=()=>{script.dataset.loaded='1';finish('missing_export');},failed=()=>{script.dataset.loadFailed='1';finish('load_error');};
  script.addEventListener('load',loaded,{once:true});script.addEventListener('error',failed,{once:true});
  timer=setTimeout(()=>finish('timeout'),10000);
  if(!shared){script.src='/home-layout.js?v=perf4123';try{document.head.append(script)}catch{finish('append_error')}}
 }).then(()=>window.PropletHomeLayout.renderResumeCard()).catch(error=>{
  homeLayoutRecoveryRetryAt=Date.now()+30000;
  reportClientError('home_layout_contract',`HomeLayout module unavailable: ${error.message}`,error);
 }).finally(()=>{homeLayoutRecovery=null;});
}
function lastPlayedDifficulty(){try{const diff=localStorage.getItem('proplet:played-levels:difficulty');if(DIFF[diff])return diff}catch{}return 'easy';}
function renderFree(){
 renderAccountProgressStatus();
 renderNewContentBanner();
 const state=getState();
 $('#difficultyCards').innerHTML=Object.entries(DIFF).map(([key,d])=>{
  const {total,done,pct,resume}=freeProgress(key,state),complete=!!total&&done>=total,action=resume?'Pokračovat':complete?'Zahrát znovu':'Hrát',fresh=newContentCount(key)>0;
  const reward=complete?'Opakování bez dalších XP':`+${d.xp} XP za novou úroveň`;
  return `<article class="play-tile" data-diff="${key}"${complete&&!resume?' data-free-complete':''}><button type="button" class="play-tile-button" data-play-free="${key}" aria-label="${action}: ${esc(d.label)}. ${done} z ${total} dokončeno. ${reward}${fresh?'. Nové úrovně':''}">${difficultyIconMarkup(key,'play-tile-art')}<span class="play-tile-xp">${complete?'Hotovo':`+${d.xp} XP`}</span><span class="play-tile-title">${esc(d.label)}</span>${fresh?'<span class="play-tile-new">Nové</span>':''}<span class="play-tile-track" aria-hidden="true"><i style="width:${pct}%"></i></span><span class="play-tile-bottom"><span class="play-tile-count">${done} / ${total}</span><span class="play-tile-action">${resume?'Pokračovat':complete?'Znovu':''}<span aria-hidden="true">→</span></span></span></button></article>`
 }).join('');
 $$('[data-play-free]').forEach(b=>{b.onclick=()=>startFree(b.dataset.playFree)});
 const history=$('#playHistoryEntry');if(history)history.onclick=()=>{openPlayedLevels(lastPlayedDifficulty());$('#playedLevelsDifficulty')?.focus({preventScroll:true});};
 window.PropletFreeOrderUI?.mount({store:freeOrder(),progress:freeProgress,labels:DIFF,change:changeFreeOrder});
 globalThis.PropletArchiveExperience?.free(state);
 globalThis.PropletArchiveContinuation?.tiles(state);
 renderFreeResumeCard();
}

async function startFree(diff,{nextOnly=false}={}){
 if(!allowAccountGameStart())return;
 const profile=getProfile();
 let offlineStart=false;
 if(freeOrder().enabled()&&profile?.token&&navigator.onLine){
  try{await freeOrder().sync()}
  catch(error){
   if(error.networkUnavailable&&canPlayStoredFree())offlineStart=true;
   else if(!freeOrder().ready()){showToast('Nejdřív načti uložené pořadí. Zkus to znovu.');return}
  }
  if(getProfile()?.id!==profile.id||getProfile()?.token!==profile.token)return;
 }
 const q=freeProgress(diff),p=q.resume||q.nextUnsolved||(nextOnly?null:q.list[0]);
 if(p)startGame(p,'free',null,{offlineStart});
 else if(nextOnly)nav('free',{replace:true});
}
function showStarterDailyNudge(){const n=$('#starterDailyNudge'),hero=$('.daily-hero');if(n)n.classList.remove('hidden');hero?.classList.add('starter-next');setTimeout(()=>hero?.classList.remove('starter-next'),2400)}
async function startDaily(options={}){if(currentGame?.mode==='starter'&&currentGame.finished&&(resumeSpecialInvitation()||window.PropletSharing?.resumeInvitation?.()))return;
 const button=$('#playDailyBtn');if(button?.disabled)return;const original=button?.textContent;if(button){button.disabled=true;button.textContent='Načítám dnešní výzvu…'}
 try{await refreshDatedDaily();renderDaily();return dailyOrchestration().startDaily(options)}catch{showToast('Dnešní výzvu se nepodařilo načíst. Zkus to prosím znovu.');renderDaily()}finally{if(button){button.disabled=false;if(!puzzleDB?.datedDaily)button.textContent=original}}
}
function startStarterWarmup(){if(currentGame?.mode==='starter'&&currentGame.finished&&window.PropletSharing?.resumeInvitation?.())return;const q=freeProgress('easy'),p=q.resume||q.nextUnsolved||q.list[0];if(!p){nav('free',{replace:true});return}startGame(p,'free',null,{postStarterWarmup:true})}
async function startTajenka(puzzle=tajenkaPuzzle,editionsScreen=null){
 if(!puzzle?.id){showToast('Tajenka teď není dostupná.');return false}
 const review=window.PropletDailyTajenka?.isReview()===true;
 const started=await startGame(puzzle,'tajenka',null,{offlineStart:navigator.onLine===false,tajenkaReview:review,tajenkaEditionsScreen:editionsScreen||(review?'daily':null)});
 if(started&&!review)trackProductEvent('tajenka_started',{puzzleId:puzzle.id});
 return started;
}

function newAttemptId(){try{return crypto.randomUUID()}catch{return `a-${Date.now()}-${Math.random().toString(36).slice(2,10)}`}}
// Register the attempt in the background. Bind delayed signals to this game
// and actor, even if a different board opens while /start is in flight.
const attemptStarts=new WeakMap();
function attemptActorKey(){
 const profile=getProfile();
 return profile?.token?(profile.id?'p:'+profile.id:null):'a:'+getAnonymousId();
}
function startAttemptTelemetry(g){
 if(g?.mode==='playtest'||g?.mode==='otisky')return;
 if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||isMozkomorQaDifficulty(g?.puzzle?.difficulty)||!g||g.mode==='rescue'||g.mode==='starter'||g.mode==='tajenka')return;
 try{
  const start={actor:attemptActorKey(),direct:g.firstStepsTelemetry?.provenance.entryAssignment?.variant==='B'};
  const body=JSON.stringify({attempt_id:g.attemptId,puzzle_id:g.puzzle.id,challenge_key:challengeKey(g.mode,g.puzzle,g.dailyDate),mode:g.mode,difficulty:g.puzzle.difficulty});
  attemptStarts.set(g,start);
  const send=()=>api('/api/attempt/start',{method:'POST',body,keepalive:start.direct});
  start.pending=send().catch(error=>{
   if(!start.direct||g!==currentGame||g.finished||start.actor!==attemptActorKey())return;
   window.PropletFirstSteps?.interrupt?.(g,'attempt_failed');
   if(error?.status&&error.status<500)return;
   // /start is idempotent by actor + attempt ID. Never retry under a new owner.
   const retry=()=>{
    if(currentGame===g&&!g.finished&&start.actor===attemptActorKey())return send().catch(()=>{});
   };
   if(navigator.onLine===false)window.addEventListener('online',retry,{once:true});
   else return retry();
  }).finally(()=>{start.pending=null});
 }catch{}
}
async function sendAttemptCheckpoint(eventType){
 if(currentGame?.mode==='otisky')return;
 if(currentGame?.mode==='playtest')return window.PropletPlaytest.record(eventType,currentGame);
 const g=currentGame;if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||isMozkomorQaDifficulty(g?.puzzle?.difficulty)||!g||g.mode==='rescue'||g.mode==='starter'||g.mode==='tajenka'||g.finished)return;
 const foundWords=g.found.length;
 // The server still sees the first correct word immediately. Later correct-word
 // checkpoints are sampled; leave/hint/reset/resume and the final result stay exact.
 if(eventType==='correct'&&foundWords!==1&&(foundWords-1)%5!==0)return;
 if(eventType==='leave'){
  const now=Date.now(),key=`leave:${foundWords}`;
  if(g.lastCheckpointKey===key&&now-(g.lastCheckpointAt||0)<1500)return;
  g.lastCheckpointKey=key;g.lastCheckpointAt=now;
 }
 try{
  const start=attemptStarts.get(g),attemptId=g.attemptId;
  const firstWord=eventType==='correct'&&foundWords===1;
  const body=JSON.stringify({attempt_id:attemptId,event_type:eventType,elapsed_ms:Math.max(0,Math.round(gameElapsed(g))),found_words:foundWords});
  const stillOwned=()=>g.attemptId===attemptId&&(!start||(start.actor&&start.actor===attemptActorKey()));
  const send=()=>api('/api/attempt/checkpoint',{method:'POST',body,keepalive:firstWord&&!!start?.direct});
  if(start?.pending)await start.pending;
  if(!stillOwned())return;
  const receipt=await send();
  // Only an explicit no-op can be retried. Never repeat counted resumes/resets.
  if(firstWord&&receipt?.ignored===true&&stillOwned())await send();
 }catch{}
}
// Diagnostic phases are additive; legacy funnel events keep their meaning.
let starterBootTrace=null;
let firstStepsRuntimeRequest=null;
function firstStepsRuntimeReady(){return ['analyticsVersion','trainingPuzzle','captureFirstGame','isFirstGame','recordStarted','recordCompleted','afterStart','completeGesture','eventHeaders','prepareEntry'].every(key=>typeof window.PropletFirstSteps?.[key]==='function')}
async function ensureFirstStepsRuntime(){
 if(firstStepsRuntimeReady())return;
 if(firstStepsRuntimeRequest)return firstStepsRuntimeRequest;
 firstStepsRuntimeRequest=new Promise((resolve,reject)=>{
  const script=document.createElement('script');let settled=false;
  const finish=()=>{if(settled)return;settled=true;clearTimeout(timer);script.remove();firstStepsRuntimeReady()?resolve():reject(new Error('first-steps-contract'))};
  const timer=setTimeout(finish,10000);
  script.src='/app/engagement/first-steps.js?v=trace4138r1';script.onload=finish;script.onerror=finish;
  try{document.head.append(script)}catch{finish()}
 });
 try{await firstStepsRuntimeRequest}finally{firstStepsRuntimeRequest=null}
}
function createStarterTrace(){return {id:newAttemptId(),started:performance.now(),seen:new Set(),provenance:Object.freeze({onboardingVersion:window.PropletFirstSteps?.analyticsVersion()||'board-v2',clientRelease:APP_PREVIEW_RELEASE})}}
function trackStarterPhase(trace,phase,reason,presentation={}){
 if(!trace||trace.seen.has(phase))return;
 trace.seen.add(phase);
 if(['interaction','completed','failed','cancelled','left'].includes(phase))clearTimeout(trace.idleTimer);
 try{trackProductEvent('starter_v1_'+phase,{...presentation,starterRunId:trace.id,starterElapsedMs:Math.round(performance.now()-trace.started),starterReason:reason,starterProvenance:trace.provenance})}catch{}
}
function trackStarterInput(outcome){
 const g=currentGame;
 if(g?.mode!=='starter'||!g.starterTrace||!['correct','invalid','empty','cancelled'].includes(outcome)||g.starterTrace.seen.has('input_outcome'))return;
 g.starterTrace.seen.add('input_outcome');
 try{trackProductEvent('starter_v1_input_outcome',{starterRunId:g.starterTrace.id,starterElapsedMs:Math.round(performance.now()-g.starterTrace.started),starterProvenance:g.starterTrace.provenance,starterInputOutcome:outcome})}catch{}
}
function starterPresentationSnapshot(g){
 const detail={starterViewportWidth:Math.max(0,Math.min(8192,Math.round(Number(globalThis.innerWidth)||0))),starterViewportHeight:Math.max(0,Math.min(8192,Math.round(Number(globalThis.innerHeight)||0))),starterObscurer:'none',starterObscurerTag:'NONE'};
 const result=reason=>({reason,...detail});
 if(currentGame!==g||currentScreen!=='game')return result('navigation');
 if(document.hidden)return result('visibility');
 if(g.pausedAt!=null)return result('paused');
 const board=$('#board'),rect=board?.getBoundingClientRect();
 if(!rect?.width||!rect.height||board.querySelectorAll('.cell').length!==g.puzzle.mask.length)return result('not_visible');
 const top=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
 if(top&&board.contains(top))return result('visible');
 // Only known static UI IDs and finite tags. Never collect arbitrary DOM IDs,
 // text, classes, URLs, input values or third-party identifiers.
 const ids=['starterCoach','profileModal','accountNudgeModal','progressGuardModal','pushNudgeModal','installNudgeModal','winModal','hintModal','helperOfferModal'];
 detail.starterObscurer=top?'other':'outside_viewport';
 let node=top,depth=0;
 while(node&&depth++<8){if(ids.includes(node.id)){detail.starterObscurer=node.id;break}node=node.parentElement}
 const tag=String(top?.tagName||'NONE').toUpperCase();
 detail.starterObscurerTag=['NONE','DIV','BUTTON','IFRAME','DIALOG','SVG','CANVAS','BODY','HTML','SPAN','INPUT'].includes(tag)?tag:'OTHER';
 return result('obscured');
}
function starterPresentationReason(g){return starterPresentationSnapshot(g).reason}
function observeStarterPresentation(g){
 if(!g?.starterTrace)return;
 const record=(phase,stage)=>{const {reason,...detail}=starterPresentationSnapshot(g);trackStarterPhase(g.starterTrace,phase,reason,{...detail,starterPresentationStage:stage})};
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(currentGame!==g||g.finished)return;
  record('presentation_checked','initial');
 }));
 g.starterTrace.idleTimer=setTimeout(()=>{
  if(currentGame===g&&!g.finished&&!g.starterTrace.seen.has('interaction'))record('idle','idle');
 },10000);
}
function freshStarterVisit(){
 try{if(!livePlayerPreview()&&(window.PROPLET_RUNTIME_META?.gen4CandidatePreview||window.PROPLET_RUNTIME_META?.gen5CandidatePreview))return false;const state=getState();return !getProfile()?.token&&!localStorage.getItem(ONBOARD_KEY)&&!Object.keys(state.completed||{}).length&&!Object.keys(state.inProgress||{}).length}catch{return false}
}
let gameLaunchSequence=0;
async function startGame(puzzle,mode,dailyDate,options={}){
 // A cached document/module may expose the old facade. Restore its contract
 // before preparing an attempt or replacing the player's current game.
 try{await ensureFirstStepsRuntime()}catch{trackStarterPhase(starterBootTrace,'failed','module');reportClientError('first_steps_module_unavailable','first-steps-contract');showToast('Herní modul se nepodařilo načíst. Zkus spustit hru znovu.');return false}
 if(options.archiveCurrent&&!options.archiveCurrent())return false;
 if(mode==='daily_special'&&navigator.onLine===false&&puzzle?.meta?.dailySpecialBinding?.rewardEligible!==false){showToast('Extra výzva potřebuje připojení. Offline si můžeš zahrát volnou hru nebo Archiv.');return}
 if(mode==='daily_special'){
  const binding=puzzle?.meta?.dailySpecialBinding;
  if(!binding||binding.dailyDate!==dailyDate||!binding.contentHash){showToast('Vazbu speciálu se nepodařilo ověřit. Načti ho prosím znovu.');return false}
  if(binding.rewardEligible&&dailyDate!==pragueDateISO())puzzle=(await datedSpecial().historical(dailyDate,puzzle.id)).puzzle;
 }
 const review=mode==='tajenka'&&options.tajenkaReview===true&&window.PropletDailyTajenka?.isReview()===true;
 if(mode==='tajenka')puzzle=playableTajenkaPuzzle(puzzle);
 if(mode==='starter')puzzle=window.PropletFirstSteps?.trainingPuzzle(puzzle)||puzzle;
 if(!review&&mode!=='starter'&&!(mode==='otisky'&&options.otisky?.preview)&&!allowAccountGameStart())return;
 const starterTrace=mode==='starter'?(starterBootTrace&&!starterBootTrace.seen.has('ready')&&!starterBootTrace.seen.has('failed')?starterBootTrace:createStarterTrace()):null;
 trackStarterPhase(starterTrace,'requested');
 try{
 if(mode==='free'&&options.firstSteps&&puzzle?.answers?.length&&puzzle.letters?.length&&puzzle.mask?.length)
  window.PropletFirstSteps?.dataReady?.(puzzle);
 if(starterTrace){if(!puzzle?.answers?.length||!puzzle?.letters?.length||!puzzle?.mask?.length)throw new Error('starter-data');trackStarterPhase(starterTrace,'data_ready')}
 pauseGameClock('switch');
 $('#tajenkaHintBanner')?.remove();
 hideTouchMagnifier();
 stopTimer();hideGameUndo();
 // Když hráč otevře Free hru z rychlé nabídky na Daily, vytvoř v historii mezikrok Free menu.
 // Android/PWA tlačítko Zpět pak vrátí hra → výběr her, ne rovnou na Daily.
 if(mode==='free'&&!puzzle?.meta?.archiveExperience&&currentScreen!=='free'&&currentScreen!=='game')history.pushState({proplet:true,screen:'free'},'',location.href);
 if(mode==='rescue'&&currentScreen!=='daily'&&currentScreen!=='game')history.pushState({proplet:true,screen:'daily'},'',location.href);
 const launch=++gameLaunchSequence,scope=playerScope();
 let prepared;
 try{
  let offlineStart=options.offlineStart===true;
  if(!review&&!offlineStart&&mode!=='otisky'){
   const claim=claimTelemetryAfterAuth();
   if(mode==='free'&&canPlayStoredFree()){
    // A guest-to-account claim may still be draining telemetry. Keep its
    // original job and queue ownership, and start locally if it cannot finish.
    let timer;
    try{offlineStart=(await Promise.race([claim,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2000)})]))===false}
    finally{clearTimeout(timer)}
   }else await claim;
  }
  if(options.lastMoveSample&&globalThis.PROPLET_LAST_MOVE_SAMPLE&&mode==='free'&&puzzle===globalThis.PROPLET_LAST_MOVE_BOARD){
   const found=puzzle.answers.slice(0,-1).map(({word,path},answerIndex)=>({word,path:[...path],answerIndex,colorIndex:answerIndex%COLORS.length}));
   prepared={fairPlay:false,restored:{found,moves:found.length}};
  }else if(review)prepared={fairPlay:false,restored:savedTajenkaProgress(puzzle)};
  else if(puzzle?.meta?.archiveExperience)prepared={fairPlay:false,restored:savedProgressFor(puzzle,mode,dailyDate)};
  else if(mode==='otisky')prepared={fairPlay:false,restored:window.PropletPetOtiskuGame.restore(puzzle,options.otisky)};
  else if(mode==='playtest')prepared=await window.PropletPlaytest.prepare(puzzle);
  else prepared=await fairPlay().prepare(puzzle,mode,dailyDate,mode==='rescue'||mode==='starter'?null:savedProgressFor(puzzle,mode,dailyDate),offlineStart);
 }catch(error){trackStarterPhase(starterTrace,'failed','prepare');showToast(error.message);return false}
 if(launch!==gameLaunchSequence||scope!==playerScope()||(options.archiveCurrent&&!options.archiveCurrent())){trackStarterPhase(starterTrace,'cancelled','superseded');return false;}
 if(options.kdoRecovery&&prepared.restored?.found?.length!==puzzle.answers.length){
  if(prepared.replay){$('#tajenkaRecoveryNotice')?.classList.add('hidden');showToast('Tuhle Tajenku už máš dokončenou.')}
  else showToast('Uložené tahy se nepodařilo načíst. Zkus to prosím znovu.');
  return false;
 }
 const totalLimit=options.rescueTotalLimitMs||30000,remaining=options.limitMs||totalLimit,restored=prepared.restored,sessionEvent={puzzle,mode,dailyDate,options,restored,data:Object.create(null)};if(!review)runGameSessionHooks('beforeStart',sessionEvent);options=sessionEvent.options||options;const found=restored?.found||[],used=new Map();found.forEach(f=>f.path.forEach(i=>used.set(i,f.colorIndex)));
 let baseElapsedMs=mode==='rescue'?Math.max(0,totalLimit-remaining):(restored?.elapsedMs||0);
 currentGame={starterTrace,puzzle,mode,dailyDate,tajenkaScope:mode==='tajenka'?scope:null,tajenkaReview:review,tajenkaEditionsScreen:options.tajenkaEditionsScreen,kdoRecovery:options.kdoRecovery===true,found,used,path:[],wrongPath:[],dragging:false,lastPointer:null,moves:restored?.moves||0,start:performance.now(),pausedAt:null,pauseReason:null,baseElapsedMs,elapsedMs:baseElapsedMs,finished:false,lastFound:[],hints:restored?.hints||0,wrongAttempts:restored?.wrongAttempts||0,maxHintLevel:restored?.maxHintLevel||0,cleanSolve:(restored?.hints||0)===0,attemptId:mode==='starter'?null:(restored?.attemptId||newAttemptId()),wordDiscoveryXpAwarded:Math.max(0,Number(restored?.wordDiscoveryXpAwarded)||0),rescueFinished:false,rescueTotalLimitMs:totalLimit,rescueOffsetMs:baseElapsedMs,lastAutosaveAt:Date.now(),lastProgressAt:performance.now(),helperOffered:!!restored?.helperOffered,helperHintUsed:!!restored?.helperHintUsed,nextHintSource:'manual',isReplay:mode==='tajenka'?!!tajenkaCompletion(puzzle):!!getState().completed[challengeKey(mode,puzzle,dailyDate)],contentBatchId:options.contentBatchId||(mode==='free'&&restored?.contentBatchId?weeklyResumeBatch(restored.contentBatchId,puzzle):null),postStarterWarmup:!!(options.postStarterWarmup||restored?.postStarterWarmup),starterHardDirect:!!options.starterHardDirect,starterHintUsed:false,starterHintOfferShown:false,starterTrackedWordCount:0,starterGuidePath:[],undoSnapshot:null};
 currentGame.firstStepsTelemetry=review?null:(window.PropletFirstSteps?.captureFirstGame(puzzle,options)||null);
 if(mode==='otisky'){currentGame.otisky=options.otisky;currentGame.isReplay=options.otisky.completed.includes(options.otisky.board)}
 if(mode==='playtest')window.PropletPlaytest.attach(currentGame);
 Object.assign(currentGame,{fairPlay:!!prepared.fairPlay,serverTimingAnchored:!!restored?.serverTimingAnchored,disconnected:!!restored?.disconnected,timingUnverified:!!restored?.timingUnverified,mergedAttempts:!!restored?.mergedAttempts});
 $('#screen-game').classList.toggle('otisky-mode',mode==='otisky');$('#screen-game').classList.toggle('rescue-mode',mode==='rescue');$('#screen-game').classList.toggle('starter-mode',mode==='starter');$('#screen-game').classList.toggle('tajenka-mode',mode==='tajenka');$('#gameModeLabel').textContent=mode==='daily'?'Denní výzva':mode==='daily_special'?(puzzle.meta.dailySpecialBinding.rewardEligible?'Denní speciál':'Speciál (trénink)'):mode==='rescue'?'Záchrana série':mode==='starter'?'První Proplet':mode==='tajenka'?'Tajenka':mode==='playtest'?'Mozkokalypsa':'Volná hra';const levelNo=Number(puzzle.meta?.level)||null,firstStepsGame=window.PropletFirstSteps?.isFirstGame(currentGame);if(mode==='rescue'||mode==='starter')$('#gameDifficulty').textContent=mode==='rescue'?'🔥 6×6, jeden pokus':'🎓 Trénink 5×5';else if(mode==='tajenka')$('#gameDifficulty').innerHTML='<span class="tajenka-game-label">✦ Tajenka</span>';else if(mode==='otisky')$('#gameDifficulty').textContent=puzzle.title;else if(mode==='playtest')$('#gameDifficulty').innerHTML=window.PropletPlaytest.labelMarkup();else $('#gameDifficulty').innerHTML=`${difficultyIconMarkup(puzzle.difficulty,'game-difficulty-icon')}<span>${esc(DIFF[puzzle.difficulty].label)}${firstStepsGame?' (první hra)':mode==='free'&&levelNo?` ${levelNo}`:''}</span>`;
 const resumed=prepared.resumed??!!restored;
 $('#timer').textContent=mode==='rescue'?fmtCountdown(remaining):fmtTime(baseElapsedMs);message(resumed?'Pokračuješ přesně tam, kde jsi skončil.':mode==='starter'||mode==='tajenka'?'':options.sharedChallenge&&!getProfile()?.token&&!found.length?'Táhni po sousedních písmenech. Šikmo ne.':'Propleť všechna políčka. Slova můžou zatáčet.');$('#starterCoach')?.classList.toggle('hidden',mode!=='starter');nav('game');renderGameBoard();renderGameHUD();updateGameFeel();syncGameWakeLock();if(mode==='starter'){trackProductEvent('starter_started');updateStarterGuidance()}if(mode==='tajenka')renderTajenkaPhrase(currentGame);if(mode==='tajenka'&&!tajenkaRulesSeen())openTajenkaRules();else startTimer();if(mode!=='rescue'&&mode!=='starter')saveGameProgress();startAttemptTelemetry(currentGame);if(resumed)sendAttemptCheckpoint('resume');if(!review){window.PropletFirstSteps?.recordStarted(currentGame);runGameSessionHooks('afterStart',{...sessionEvent,game:currentGame})}window.PropletFirstSteps?.afterStart(currentGame,options);if((mode==='otisky'||!currentGame.isReplay)&&currentGame.found.length===puzzle.answers.length)queueMicrotask(()=>{if(currentGame?.puzzle===puzzle)finishGame()});
 if(options.archiveSource&&puzzle.meta?.archiveExperience)trackProductEvent('archive_selected',{archiveSource:options.archiveSource,archiveDifficulty:puzzle.difficulty,puzzleId:puzzle.id,attemptId:currentGame.attemptId});
 trackStarterPhase(starterTrace,'ready');
 observeStarterPresentation(currentGame);
 return true;
 }catch(error){
  if(!starterTrace)throw error;
  trackStarterPhase(starterTrace,'failed',error.message==='starter-data'?'data':'render');
  pauseGameClock('starter-error');stopTimer();showToast('Trénink se nepodařilo spustit. Zkus obnovit stránku.');return false;
 }
}
function tajenkaRulesKey(){return 'proplet-tajenka-rules-v1:'+playerScope()}
function tajenkaRulesSeen(){if(window.PropletDailyTajenka?.isReview())return tajenkaReviewRules;try{return localStorage.getItem(tajenkaRulesKey())==='1'}catch{return false}}
function openTajenkaRules(){
 if(currentGame?.mode!=='tajenka')return;
 pauseGameClock('tajenka-rules');
 $('#tajenkaRulesModal').classList.remove('hidden');
 $('#tajenkaRulesDone').focus({preventScroll:true});
}
function closeTajenkaRules(){
 if($('#tajenkaRulesModal').classList.contains('hidden'))return;
 $('#tajenkaRulesModal').classList.add('hidden');
 if(window.PropletDailyTajenka?.isReview())tajenkaReviewRules=true;else try{localStorage.setItem(tajenkaRulesKey(),'1')}catch{}
 resumeGameClock();$('#tajenkaRulesBtn').focus({preventScroll:true});
}
function startStarter(){const p=puzzleDB?.starter;if(!p){nav('daily');showToast('Tréninková úroveň se nepodařila načíst.');return}startGame(p,'starter',null,{starter:true})}
function starterGuideFor(g=currentGame){if(!g||g.mode!=='starter')return[];const n=g.puzzle.answers.findIndex((a,i)=>!g.found.some(f=>f.answerIndex===i));if(n===0)return [...(g.puzzle.answers[0]?.path||[])];if(n===1)return (g.puzzle.answers[1]?.path||[]).slice(0,3);return[]}
function hideStarterHintNudge(){const n=$('#starterHintNudge');n?.classList.add('hidden');$('#hintBtn')?.classList.remove('starter-attention')}
function acceptStarterHintNudge(){hideStarterHintNudge();openHintModal()}
function dismissStarterHintNudge(){hideStarterHintNudge()}
function maybeOfferStarterHint(){
 if(window.PropletFirstSteps?.assist(currentGame))return;
 const g=currentGame,owner=window.PropletEngagementOnboarding;
 const eligible=owner?owner.shouldOfferStarterHint({game:g,now:performance.now(),hidden:document.hidden,transientOpen:openTransientModal()}):!!(g&&g.mode==='starter'&&!g.finished&&!g.starterHintUsed&&!g.starterHintOfferShown&&g.found.length>=2&&!g.dragging&&!document.hidden&&!openTransientModal()&&performance.now()-(g.lastProgressAt||g.start)>=10000);
 if(!eligible)return;g.starterHintOfferShown=true;trackProductEvent('starter_hint_offer_shown');$('#starterHintNudge')?.classList.remove('hidden');$('#hintBtn')?.classList.add('starter-attention');
}
function renderStarterCoach(step,title,copy,hintFocus=false){
 const coach=$('#starterCoach');if(!coach)return;coach.classList.remove('hidden');coach.classList.toggle('hint-focus',hintFocus);$('#starterCoachStep').textContent=`${step} / 4`;$('#starterCoachTitle').textContent=title;$('#starterCoachCopy').textContent=copy;$('#hintBtn')?.classList.toggle('starter-attention',hintFocus);
}
function updateStarterGuidance(){
 if(window.PropletFirstSteps?.guidance(currentGame))return;
 const g=currentGame;if(!g||g.mode!=='starter')return;g.starterGuidePath=starterGuideFor(g);const next=g.puzzle.answers.findIndex((a,i)=>!g.found.some(f=>f.answerIndex===i));
 if(next===0)renderStarterCoach(1,'Najdi MRAK','Začni na M. Táhni přes fialová písmena až ke K, nebo na ně postupně klepni.');
 else if(next===1)renderStarterCoach(2,'Paráda! Teď najdi JABLKO','Hledáš vybraná slova, která společně zaplní celou desku. Jiná slova se nepočítají. JABLKO má 6 písmen a zahne za roh.');
 else if(next===2)renderStarterCoach(3,'Najdi slovo ČOKOLÁDA','Čísla nahoře ukazují délky zbývajících slov. Zkus další cestu najít sám.');
 else if(next===3){hideStarterHintNudge();renderStarterCoach(4,'Poslední slovo už zkus sám','Spoj zbývající písmena. Hotovo bude, až zaplníš celou desku.');}
 renderGameBoard();renderGameHUD();updateGameFeel();
}
function updateGameFeel(){
 const g=currentGame,stage=$('#boardStage');if(!g||!stage)return;const progress=g.puzzle.answers?.length?g.found.length/g.puzzle.answers.length:0;stage.style.setProperty('--solve-progress',String(progress));stage.style.setProperty('--board-glow',(0.025+progress*.12).toFixed(3));stage.style.setProperty('--board-mint',(0.02+Math.max(0,progress-.35)*.16).toFixed(3));stage.classList.toggle('near-complete',progress>=.72&&progress<1);stage.classList.toggle('board-complete',progress>=1);
}
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
function hideGameUndo(){const el=$('#gameUndoToast');if(el)el.classList.add('hidden');if(currentGame)currentGame.undoSnapshot=null}
function showGameUndo(){const el=$('#gameUndoToast');if(!el)return;el.classList.remove('hidden');clearTimeout(showGameUndo._t);showGameUndo._t=setTimeout(hideGameUndo,4800)}
function undoReset(){const g=currentGame,snap=g?.undoSnapshot;if(!g||!snap||g.finished)return;g.found=snap.found.map(f=>({...f,path:[...f.path]}));g.used=new Map(snap.used);g.path=[];g.wrongPath=[];g.undoSnapshot=null;$('#gameUndoToast')?.classList.add('hidden');message('Plocha vrácena. Čas, tahy i nápovědy běží dál.','good');if(g.mode==='starter')updateStarterGuidance();else{renderGameBoard();renderGameHUD();updateGameFeel()}saveGameProgress()}
function flashWrongPath(path){const g=currentGame;if(!g||!path?.length)return;g.wrongPath=[...path];renderGameBoard();setTimeout(()=>{if(currentGame!==g)return;g.wrongPath=[];renderGameBoard();renderGameHUD();updateGameFeel()},210)}
function stopTimer(){const session=gameSession();if(session){session.stopTimer();return}if(legacyTimerId){clearInterval(legacyTimerId);legacyTimerId=null}}
function fmtCountdown(ms){const sec=Math.max(0,Math.ceil(ms/1000));return `00:${String(sec).padStart(2,'0')}`}
function startTimer(){
 syncGamePauseCover();renderTimingStatus(currentGame);fairPlay().start(currentGame);
 const tick=(game,elapsed)=>{if(game.mode==='rescue'){game.rescueElapsedMs=elapsed;const rem=game.rescueTotalLimitMs-elapsed;$('#timer').textContent=fmtCountdown(rem);if(Date.now()-(game.lastAutosaveAt||0)>1000)saveRescueProgress(game);if(rem<=0){stopTimer();finishRescue(false)}}else{game.elapsedMs=elapsed;$('#timer').textContent=fmtTime(elapsed);if(Date.now()-(game.lastAutosaveAt||0)>5000)saveGameProgress();if(game.mode==='starter')maybeOfferStarterHint();else maybeOfferHelper()}};
 const session=gameSession();if(session)return session.startTimer(tick,currentGame?.mode==='rescue'?100:250);
 stopTimer();if(!currentGame||currentGame.finished||currentGame.pausedAt!=null)return;legacyTimerId=setInterval(()=>{if(!currentGame||currentGame.finished||currentGame.pausedAt!=null)return;tick(currentGame,gameElapsed(currentGame))},currentGame?.mode==='rescue'?100:250)
}
function renderTajenkaPhrase(g=currentGame){
 if(!g||g.mode!=='tajenka')return;
 const box=$('#tajenkaPhrase'),slots=$('#tajenkaSlots'),progress=$('#tajenkaProgress');
 if(!box||!slots||!progress)return;
 box.classList.remove('hidden');
 const solved=new Set((g.found||[]).map(f=>f.answerIndex));
 const key=[...solved].join(','),previous=slots.phraseView;
 // HUD updates must leave an unfolding word in place. Restored words are already printed.
 if(previous?.game===g&&previous.key===key&&previous.progress===progress)return;
 slots.phraseView={game:g,key,progress};
 const words=tajenkaPhraseWords(g.puzzle),tokens=tajenkaPhraseTokens(g.puzzle);
 slots.innerHTML=tokens.map(token=>{
  if(!token.isWord)return `<span class="tajenka-literal">${esc(token.text)}</span>`;
  const answerIndex=token.answerIndex,automatic=[...token.text].length<4,revealed=automatic||solved.has(answerIndex);
  const fresh=!automatic&&solved.has(answerIndex)&&answerIndex===g.lastTajenkaReveal&&globalThis.gameMotionAllowed(g);
  const text=revealed?esc(token.text):'·'.repeat(Math.max(1,[...token.text].length));
  return `<span class="tajenka-slot ${revealed?'revealed':'pending'} ${fresh?'newly-revealed':''}">${text}</span>`;
 }).join('');
 g.lastTajenkaReveal=null;
 progress.innerHTML=words.map((_,i)=>`<i class="${solved.has(i)?'done':''}"></i>`).join('')+`<strong>${solved.size}/${words.length}</strong>`;
}
function answerIndexForTajenka(puzzle,phraseIndex){return Number(puzzle?.tajenka?.answerOrder?.[phraseIndex]??phraseIndex)}
function renderGameHUD(){
 const g=currentGame,p=g.puzzle;$('#moves').textContent=countCz(g.moves,'tah','tahy','tahů');$('#gameProgress').textContent=`${g.found.length}/${p.answers.length}`;
 const remaining=p.answers.map((a,i)=>({len:a.word.length,i})).filter(x=>!g.found.some(f=>f.answerIndex===x.i)).sort((a,b)=>a.len-b.len||a.i-b.i);
 $('#lengths').innerHTML=remaining.length?remaining.map(x=>`<span class="length-pill ${g.mode==='starter'&&x.i===p.answers.findIndex((a,i)=>!g.found.some(f=>f.answerIndex===i))?'starter-target':''}" title="${countCz(x.len,'písmeno','písmena','písmen')}">${x.len}</span>`).join(''):'<span class="all-found">✓ nic</span>';
 const foundList=$('#foundWords');
 const newFind=!g.finished&&g.found.length&&g.found.at(-1).word!==foundList.lastElementChild?.textContent;
 foundList.innerHTML=g.found.length?g.found.map(f=>`<span class="found-word-chip" style="--word-color:${COLORS[f.colorIndex%COLORS.length]};background:color-mix(in srgb,var(--word-color) 58%,white)">${esc(f.word)}</span>`).join(''):'<span class="empty-found">zatím nic</span>';
 // Keep the latest accepted word in view, without moving the page or the rail.
 if(newFind)requestAnimationFrame(()=>{foundList.scrollLeft=foundList.scrollWidth});
 const modeStatus=$('#cleanStatus');
 let status='';
 if(g.mode==='otisky')status=g.isReplay?'Opakování':'300 osobních XP';
 if(g.mode==='starter')status='🎓 Trénink';
 if(g.mode==='tajenka')status=g.tajenkaReview?'Náhled':g.isReplay?'↻ Bez dalších XP':'🎁 +200 XP';
 modeStatus.textContent=status;
 modeStatus.classList.toggle('hidden',!modeStatus.textContent);
 $('#hintBtn').textContent='💡 Nápověda';
 renderTajenkaPhrase(g);renderMagnifierControls();updateGameFeel();
}
function fitGameBoard(){return gameBoard()?.fit()}
function renderGameBoard(){return gameBoard()?.render()}
function pNeighbours(i){return gameBoard()?.neighbours(i)||[]}
function touchMagnifierDeviceSupported(){return gameInput()?.magnifierDeviceSupported()??false}
function touchMagnifierAvailable(g=currentGame){return gameInput()?.magnifierAvailable(g)??false}
function touchMagnifierEnabled(g=currentGame){return gameInput()?.magnifierEnabled(g)??false}
function renderMagnifierControls(){
 const isTajenka=currentGame?.mode==='tajenka';$('#tajenkaRulesBtn')?.classList.toggle('hidden',!isTajenka);
 const s=getSettings(),available=!isTajenka&&touchMagnifierAvailable(),btn=$('#magnifierQuickBtn'),actions=btn?.closest('.game-actions');
 if(btn){btn.classList.toggle('hidden',!available);btn.classList.toggle('on',s.magnifier);btn.setAttribute('aria-pressed',s.magnifier?'true':'false');btn.setAttribute('aria-label',s.magnifier?'Vypnout lupu při tahu':'Zapnout lupu při tahu');btn.title=s.magnifier?'Lupa při tahu zapnutá':'Lupa při tahu vypnutá'}
 actions?.classList.toggle('magnifier-control-visible',available);
}
function setMagnifierPreference(enabled,{announce=true}={}){
 const s=getSettings();s.magnifier=!!enabled;saveSettings(s);if(!s.magnifier)hideTouchMagnifier();renderMagnifierControls();renderSettings();if(announce)showToast(s.magnifier?'Lupa při tahu zapnutá 🔍':'Lupa při tahu vypnutá');
}
function toggleMagnifierPreference(){setMagnifierPreference(getSettings().magnifier===false)}

function ensureTouchMagnifier(){return gameInput()?.ensureMagnifier()||null}
function renderTouchMagnifier(centerIndex){return gameInput()?.renderMagnifier(centerIndex)}
function showTouchMagnifier(centerIndex){return gameInput()?.showMagnifier(centerIndex)}
function hideTouchMagnifier(){return gameInput()?.hideMagnifier()}
function pointerDown(e){return gameInput()?.pointerDown(e)}
function pointerEnter(e){return gameInput()?.pointerEnter(e)}
function samplePointer(x,y){return gameInput()?.samplePointer(x,y)}
function pointerMove(e){return gameInput()?.pointerMove(e)}
function extendPath(i){return gameInput()?.extendPath(i)}
function pointerUp(e){return gameInput()?.pointerUp(e)}
function pointerCancel(e){return gameInput()?.pointerCancel(e)}
function currentWord(){return gameInput()?.currentWord()||''}
function updateActive(){
 const path=currentGame?.path||[],order=new Map(path.map((index,step)=>[index,step]));
 $$('.cell').forEach(c=>{const step=order.get(+c.dataset.index),active=step!==undefined;c.classList.toggle('active',active);c.classList.toggle('route-start',active&&step===0);c.classList.toggle('route-end',active&&step===path.length-1);if(active)c.dataset.routeOrder=String(step+1);else delete c.dataset.routeOrder});
 $('#currentWord').textContent=path.length?currentWord():'—';drawPaths()
}
function samePath(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i])}
function submitPath(){
 if(!currentGame||currentGame.finished||currentGame.pausedAt!=null)return;
 const g=currentGame,word=currentWord(),path=[...g.path];
 if(g.firstStepsTelemetry)window.PropletFirstSteps?.submitted?.(g,path.length);
 if(!word){trackStarterInput('empty');g.path=[];return updateActive()}const minLength=g.mode==='starter'&&g.puzzle.meta?.starterVersion===3?3:4;if(word.length<minLength){trackStarterInput('invalid');g.path=[];message(`Slova mají aspoň ${minLength} písmena.`);renderGameBoard();renderGameHUD();$('#currentWord').textContent='—';return}
 g.moves++;
 globalThis.PropletArchiveExperience?.beforeSubmit(g,word,path);
 const ai=g.puzzle.answers.findIndex((a,i)=>!g.found.some(f=>f.answerIndex===i)&&a.word===word&&samePath(a.path,g.path));
 const wordIndex=g.puzzle.answers.findIndex((a,i)=>!g.found.some(f=>f.answerIndex===i)&&a.word===word),alreadyFound=g.found.some(f=>f.word===word);
 let wrong=false;
 trackStarterInput(ai>=0?'correct':'invalid');
 if(ai>=0){const colorIndex=g.found.length%COLORS.length;g.found.push({answerIndex:ai,word,colorIndex,path});path.forEach(i=>g.used.set(i,colorIndex));g.lastFound=path;g.lastProgressAt=performance.now();if(g.mode==='tajenka'){g.lastTajenkaReveal=ai;trackProductEvent('tajenka_word_found')}else{
   if(g.found.length===1&&g.firstStepsTelemetry)window.PropletFirstSteps?.correct?.(g);
   sendAttemptCheckpoint('correct');
  }message(word==='KIVI'?'✓ KIVI je pták, KIWI ovoce.':`✓ ${word}`,'good');fx('correct')}
 else if(wordIndex>=0){g.wrongAttempts=(g.wrongAttempts||0)+1;message(`„${word}“ je správné slovo, ale tahle cesta se do plochy nevejde.`,'bad');wrong=true;fx('wrong')}
 else if(alreadyFound){g.wrongAttempts=(g.wrongAttempts||0)+1;message(`„${word}“ už máš. Hledej dál.`,'bad');wrong=true;fx('wrong')}
 else{g.wrongAttempts=(g.wrongAttempts||0)+1;message(g.mode==='starter'?`„${word}“ do řešení této desky nepatří. Hledáš vybraná slova, která zaplní celou plochu.`:`„${word}“ do tohohle Propletu nezapadá.`,'bad');wrong=true;fx('wrong')}
 if(wrong&&g.mode==='playtest')window.PropletPlaytest.record('wrong',g);
 g.path=[];if(wrong)g.wrongPath=path;renderGameBoard();renderGameHUD();$('#currentWord').textContent='—';if(wrong){setTimeout(()=>{if(currentGame!==g)return;g.wrongPath=[];renderGameBoard();renderGameHUD();updateGameFeel()},210)}if(g.mode==='starter'&&ai>=0){const n=g.found.length;if(n<=3&&n>g.starterTrackedWordCount){g.starterTrackedWordCount=n;trackProductEvent(`starter_word_${n}_completed`);if(n===1)trackStarterPhase(g.starterTrace,'first_correct')}updateStarterGuidance()}if(g.mode!=='rescue'&&g.mode!=='starter')saveGameProgress();
 if(g.mode==='tajenka'&&ai>=0&&g.found.length<g.puzzle.answers.length)fairPlay().checkpointTajenka?.(g);
 if(g.found.length===g.puzzle.answers.length){if(g.mode==='rescue')finishRescue(true);else finishGame();}
}
function resetGame(){gameInputController?.resetStarter();const g=currentGame;if(!g||g.mode==='rescue'||g.finished)return;if(!g.found.length){message('Plocha je už prázdná.');return}if(g.mode==='starter')trackProductEvent('starter_reset');const usedHints=g.hints||0,elapsed=gameElapsed(g),now=performance.now();g.undoSnapshot={found:g.found.map(f=>({...f,path:[...f.path]})),used:[...g.used.entries()]};g.found=[];g.used=new Map();g.path=[];g.wrongPath=[];g.baseElapsedMs=elapsed;g.start=now;if(g.pausedAt!=null)g.pausedAt=now;g.elapsedMs=elapsed;g.lastFound=[];sendAttemptCheckpoint('reset');g.hints=usedHints;g.cleanSolve=usedHints===0;message('Plocha vyčištěna. Čas, tahy i nápovědy běží dál.');if(g.mode==='starter')updateStarterGuidance();else{renderGameBoard();renderGameHUD();updateGameFeel()}saveGameProgress();showGameUndo()
}
let hintContractReported=false;
function hintContractFailure(){
 if(!hintContractReported){hintContractReported=true;reportClientError('game_hints_contract','PropletGameHints controller unavailable',new Error('game_hints_contract'))}
 showToast('Nápověda čeká na aktualizaci aplikace. Hra i postup zůstávají beze změny.');
}
function renderHintChoices(mode){if(typeof globalThis.PropletGameHints?.renderChoices==='function')globalThis.PropletGameHints.renderChoices($('#hintModal'),mode)}
function closeHintModal(){
 const modal=$('#hintModal');
 if(typeof globalThis.PropletGameHints?.closeModal==='function')globalThis.PropletGameHints.closeModal(modal);
 else{modal?.classList.add('hidden');$('#hintBtn')?.focus({preventScroll:true})}
}
function openHintModal(fromHelper=false){
 if(window.PropletFirstSteps?.assist(currentGame,true))return;
 if(!currentGame||currentGame.mode==='rescue'||currentGame.finished)return;
 const g=currentGame;
 if(typeof globalThis.PropletGameHints?.openModal!=='function'||!gameHints()){hintContractFailure();return}
 if(g.undoSnapshot)hideGameUndo();if(g.mode==='starter')hideStarterHintNudge();
 if(!fromHelper)g.nextHintSource='manual';
 globalThis.PropletGameHints?.openModal($('#hintModal'),{mode:g.mode});
}

function pickHintTarget(){return gameHints()?.pickTarget()||null}
function clearHintTrace(){$$('.cell.hint,.cell.hint-route,.cell.hint-full').forEach(c=>{c.classList.remove('hint','hint-route','hint-full');delete c.dataset.hintOrder})}
function setTajenkaHintBanner(text=''){
 const stage=$('#boardStage');if(!stage)return;let banner=$('#tajenkaHintBanner');
 if(!banner){banner=document.createElement('div');banner.id='tajenkaHintBanner';banner.className='tajenka-hint-banner hidden';banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');stage.before(banner)}
 const value=String(text||'').trim();banner.textContent=value;banner.classList.toggle('hidden',!value);
}
function applySmartHint(level){const g=currentGame;if(!g||g.finished)return;const controller=gameHints();closeHintModal();if(!controller){hintContractFailure();return}const pick=controller.pickTarget();if(!pick)return;const plan=controller.applyState(level,pick,{onStarter:({level})=>{hideStarterHintNudge();trackProductEvent('starter_hint_used',{level})},onScored:({level,source,complimentary})=>{sendHintEvent(level,source,complimentary);sendAttemptCheckpoint('hint')}});if(!plan)return;globalThis.PropletArchiveExperience?.hintUsed(g,pick,plan.level);const {starter,tajenka}=plan,path=pick.a.path;level=plan.level;if(tajenka&&level===1){const hintText=`💭 ${pick.a.clue||`Hledáš slovo o ${pick.a.word.length} písmenech.`}`;message(hintText,'good');setTajenkaHintBanner(hintText)}else if(tajenka&&level===2){const c=$(`.cell[data-index="${path[0]}"]`);c?.classList.add('hint');message(`Začni na ${pick.a.word[0]}. Hledáš slovo o ${countCz(pick.a.word.length,'písmenu','písmenech','písmenech')}.`)}else if(level===1){const c=$(`.cell[data-index="${path[0]}"]`);c?.classList.add('hint');message(starter?`Tady začíná ${pick.a.word}. Teď už ho propleť sám.`:`Začni na ${pick.a.word[0]}. Hledáš slovo o ${countCz(pick.a.word.length,'písmenu','písmenech','písmenech')}.`)}else if(level===2){path.slice(0,Math.min(3,path.length)).forEach((i,n)=>{const c=$(`.cell[data-index="${i}"]`);if(c){c.classList.add('hint-route');c.dataset.hintOrder=String(n+1)}});message(starter?`První tři kroky slova ${pick.a.word} svítí. Zbytek je na tobě.`:`První tři kroky svítí. Slovo má ${countCz(pick.a.word.length,'písmeno','písmena','písmen')}.`)}else{path.forEach((i,n)=>{const c=$(`.cell[data-index="${i}"]`);if(c){c.classList.add('hint-full');if(n<3){c.classList.add('hint-route');c.dataset.hintOrder=String(n+1)}}});message(starter?`Takhle vypadá celá cesta slova ${pick.a.word}. Teď ji zkus propojit.`:`Je to „${pick.a.word}“. Cesta na chvíli svítí.`)}renderGameHUD();if(!starter)saveGameProgress();if(tajenka)fairPlay().checkpointTajenka?.(g);fx('hint');setTimeout(clearHintTrace,level===3?3600:2600)
}
function message(t,kind=''){
 const el=$('#gameMessage');el.textContent=t;el.className=`game-message ${kind}`;
 if(currentGame?.directEntryCoach){
  const coach=document.createElement('span');coach.id='directEntryCoach';coach.textContent='Táhni přes sousední písmena.';
  el.prepend(coach,' ');
  if(!t&&currentGame.puzzle.id==='g4-e-009')el.append('Najdi slovo ze čtyř písmen.');
 }
}
function setWinXpDisplay(text,detail=''){const el=$('#winXp');if(!el)return;el.classList.toggle('win-xp-total',!!detail);el.replaceChildren();if(!detail){el.textContent=text;return}const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=text;small.textContent=detail;el.append(strong,small)} function renderRunWinXp(g=currentGame){if(!g)return;if(window.PropletArchiveExperience?.renderResult(g))return;const baseXp=Math.max(0,Number(g.winBaseXpAwarded)||0),bonusXp=Math.max(0,Number(g.wordDiscoveryXpAwarded)||0);if(bonusXp>0){const totalXp=baseXp+bonusXp,detail=baseXp>0?`${baseXp} základ, +${bonusXp} bonus`:`+${bonusXp} bonusová slova`;setWinXpDisplay(`+${totalXp} XP`,detail)}else setWinXpDisplay(g.winXpFallbackText||`+${baseXp} XP`)}
function drawPaths(){return gameBoard()?.drawPaths()}
async function finishAttemptTelemetry(rec){
 if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||isMozkomorQaDifficulty(rec?.difficulty)||!rec?.attemptId||rec.mode==='rescue'||rec.mode==='starter')return;
 try{await api('/api/attempt/finish',{method:'POST',body:JSON.stringify({attempt_id:rec.attemptId,puzzle_id:rec.puzzleId,challenge_key:rec.challengeKey,mode:rec.mode,difficulty:rec.difficulty,elapsed_ms:rec.elapsedMs,moves:rec.moves,hints_used:rec.hintsUsed||0,wrong_attempts:rec.wrongAttempts||0,max_hint_level:rec.maxHintLevel||0,clean_solve:rec.cleanSolve===true,completed_at:rec.completedAt})})}catch{}
}

async function finishStarterGame(g){
 window.PropletEngagementOnboarding?.completeTutorial();
 $('#tajenkaWinPhrase')?.classList.add('hidden');$('#winDetails')?.classList.remove('hidden');g.finished=true;g.justCompleted=true;g.elapsedMs=gameElapsed(g);stopTimer();releaseGameWakeLock();g.starterGuidePath=[];hideStarterHintNudge();renderGameBoard();renderGameHUD();updateGameFeel();
 let starterDaily;try{starterDaily=dailyPuzzleFor(pragueDateISO())}catch{}const hardNext=starterDaily?.difficulty==='hard';g.starterNextHard=hardNext;if(hardNext)trackProductEvent('starter_hard_choice_shown');
 await sleep(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?220:760);
 const key=challengeKey('starter',g.puzzle,null),state=getState(),old=state.completed[key],rec={puzzleId:g.puzzle.id,challengeKey:key,mode:'starter',difficulty:'easy',dailyDate:null,level:null,contentGeneration:null,elapsedMs:Math.max(1000,Math.round(g.elapsedMs)),moves:Math.max(1,g.moves),points:old?0:pointsFor('starter','easy',g.puzzle),hintsUsed:0,wrongAttempts:g.wrongAttempts||0,maxHintLevel:0,attemptId:null,cleanSolve:true,completedAt:resultCompletedAt()};
 if(!old)state.completed[key]=rec;saveState(state);if(!old)queueResult(rec);trackProductEvent('starter_completed');trackStarterPhase(g.starterTrace,'completed');
 const winBoard=$('#levelLeaderboardBox');winBoard?.classList.add('hidden');$('#winBadge').textContent='🎓';$('#winTitle').textContent='První Proplet je doma!';$('#winPraise').textContent='';$('#winPraise').classList.add('hidden');$('#winText').textContent='';setWinXpDisplay('Trénink dokončen');const wc=$('#winClean');wc.classList.remove('hidden','hinted');wc.textContent='🎓 Zaškoleno';$('#winWords').innerHTML=g.found.map(f=>`<span class="win-word" style="--word-color:${COLORS[f.colorIndex%COLORS.length]};background:color-mix(in srgb,${COLORS[f.colorIndex%COLORS.length]} 55%,white)">${f.word}</span>`).join('');renderWinBadges();const hardActions=$('#starterHardActions');hardActions?.classList.toggle('hidden',!hardNext);
 $('#winReplayBtn').classList.add('hidden');$('#winShareBtn').classList.add('hidden');$('#winMenuBtn').classList.toggle('hidden',hardNext);if(!hardNext)$('#winMenuBtn').textContent='Vybrat volnou hru';$('#winAccountBtn')?.classList.add('hidden');$('#winDetails')?.classList.add('hidden');$('#winFeedback')?.classList.add('hidden');$('#winPrimaryBtn').classList.toggle('hidden',hardNext);if(!hardNext)$('#winPrimaryBtn').textContent='Hrát dnešní výzvu ☀️';$('#winModal').classList.add('starter-win');$('#winModal').classList.remove('hidden');confetti();fx('win');renderDaily();renderFree();renderProfile();
 if(getProfile()?.token&&!old)syncQueue({announce:false}).catch(()=>{});
}
async function finishTajenkaGame(g){
 if(!g||g.mode!=='tajenka'||g.finished||g.tajenkaScope&&g.tajenkaScope!==playerScope())return;
 g.finished=true;g.justCompleted=true;g.elapsedMs=gameElapsed(g);stopTimer();releaseGameWakeLock();renderGameBoard();renderGameHUD();updateGameFeel();
 const state=tajenkaState(),old=tajenkaCompletion(g.puzzle,state),rewardXp=g.tajenkaReview||old?0:Number(g.puzzle.meta?.rewardXp)||TAJENKA_REWARD_XP,completion={puzzleId:g.puzzle.id,found:g.found.map(f=>({answerIndex:f.answerIndex,word:f.word,colorIndex:f.colorIndex,path:[...f.path]})),moves:g.moves||0,hints:g.hints||0,elapsedMs:Math.round(g.elapsedMs),completedAt:resultCompletedAt(),rewarded:true,rewardXp};state.version=Math.max(3,Number(state.version)||0);state.completions=state.completions||{};
 if(!old){state.completions[g.puzzle.id]=completion;state.completed=completion}
 if(state.inProgress?.puzzleId===g.puzzle.id)delete state.inProgress;
 if(state.progressByPuzzle)delete state.progressByPuzzle[g.puzzle.id];
 saveTajenkaState(state);
 if(g.puzzle.id===KDO_PUZZLE_ID){recoveryRequest++;recoveryPuzzle=null;$('#tajenkaRecoveryNotice')?.classList.add('hidden')}
 if(!g.tajenkaReview&&TAJENKA_RELEASE_ENABLED&&!old){const rec={puzzleId:g.puzzle.id,challengeKey:challengeKey('tajenka',g.puzzle,null),mode:'tajenka',difficulty:g.puzzle.difficulty||'medium',dailyDate:null,level:null,contentGeneration:null,elapsedMs:Math.max(1000,Math.round(g.elapsedMs)),moves:Math.max(1,g.moves),points:rewardXp,hintsUsed:g.hints||0,wrongAttempts:g.wrongAttempts||0,maxHintLevel:g.maxHintLevel||0,attemptId:g.serverTimingAnchored?g.attemptId:null,timingUnverified:!!g.timingUnverified,mergedAttempts:!!g.mergedAttempts,calmMode:!!g.calmMode,cleanSolve:(g.hints||0)===0,completedAt:completion.completedAt};queueResult(rec);if(getProfile()?.token)syncQueue({announce:false}).catch(()=>{})}
 trackProductEvent('tajenka_completed');
 await sleep(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?220:760);
 if(currentGame!==g||currentScreen!=='game'||g.tajenkaScope&&g.tajenkaScope!==playerScope())return;
 $('#screen-game').classList.add('tajenka-mode');$('#winModal').classList.remove('starter-win','hidden');$('#levelLeaderboardBox')?.classList.add('hidden');$('#winAccountBtn')?.classList.add('hidden');renderWinBadges();$('#winFeedback')?.classList.add('hidden');$('#winDetails')?.classList.add('hidden');$('#winBadge').textContent='✦';$('#winTitle').textContent='Tajenka odhalena!';$('#winPraise').classList.add('hidden');$('#winText').textContent=`${fmtTime(g.elapsedMs)} - ${countCz(g.moves,'tah','tahy','tahů')}, Tajenka`;setWinXpDisplay(rewardXp?`+${rewardXp} XP (jednou za tuto Tajenku)`:'Znovu bez dalších XP');$('#winClean').classList.remove('hidden','hinted');$('#winClean').textContent='Bonus bez žebříčku';const phrase=$('#tajenkaWinPhrase'),words=tajenkaPhraseWords(g.puzzle);if(phrase){phrase.classList.remove('hidden');phrase.innerHTML=`<strong>${esc(g.puzzle.tajenka.phrase)}</strong><small>${countCz(words.length,'nalezené slovo','nalezená slova','nalezených slov')}</small>`}$('#winWords').innerHTML='';$('#winReplayBtn').classList.add('hidden');$('#winShareBtn').classList.add('hidden');$('#winMenuBtn').classList.add('hidden');$('#winPrimaryBtn').classList.remove('hidden');$('#winPrimaryBtn').textContent='Zpět domů';confetti();fx('win');renderTajenkaEntry();
}
function retryPendingFinish(g){
 clearTimeout(g.finishRetryTimer);
 if(g.fairPlayError){g.finishRetryTimer=null;return}
 g.finishRetryTimer=setTimeout(()=>{
  g.finishRetryTimer=null;
  if(currentGame!==g||g.finished||g.fairPlayConflict||g.fairPlayError)return;
  if(navigator.onLine===false){retryPendingFinish(g);return}
  fairPlay().resume(g).then(row=>{if(row&&currentGame===g&&!g.finished)finishGame();else if(currentGame===g&&!g.finished)retryPendingFinish(g)}).catch(()=>{if(currentGame===g&&!g.finished)retryPendingFinish(g)});
 },10000);
}
async function finishGame(){
 if(!currentGame||currentGame.finished||currentGame.finishing)return;
 if(currentGame.tajenkaScope&&currentGame.tajenkaScope!==playerScope()){refreshTajenkaPlayer();return}
 clearTimeout(currentGame.finishRetryTimer);currentGame.finishRetryTimer=null;
 if(currentGame.mode==='daily_special'&&currentGame.puzzle?.meta?.dailySpecialBinding?.rewardEligible!==false&&navigator.onLine===false){saveGameProgress();message('Všechna slova jsou uložená. Dokončení Extra výzvy potvrdíme po připojení.');return}
 currentGame.finishing=true;
 const finishing=currentGame;
 if(finishing.mode==='otisky')return window.PropletPetOtiskuGame.finish(finishing);
 if(finishing.mode==='playtest')return window.PropletPlaytest.finish(finishing);
 if(finishing.mode==='daily_special'&&finishing.puzzle.meta?.dailySpecialBinding?.rewardEligible===true&&finishing.dailyDate<pragueDateISO()){
  // A run that was not finished on release day may continue as practice only.
  fairPlay().stop();await fairPlay().drain();
  const saved=datedSpecial().cached(finishing.dailyDate)||{...finishing.puzzle.meta.dailySpecialBinding,puzzle:finishing.puzzle,puzzleId:finishing.puzzle.id,difficulty:finishing.puzzle.difficulty};
  const practice=datedSpecial().asPractice(saved),restored={found:finishing.found,moves:finishing.moves,hints:finishing.hints,wrongAttempts:finishing.wrongAttempts,maxHintLevel:finishing.maxHintLevel,calmMode:finishing.calmMode,elapsedMs:Math.round(gameElapsed(finishing)),attemptId:newAttemptId(),timingUnverified:true};
  const prepared=await fairPlay().prepare(practice.puzzle,'daily_special',finishing.dailyDate,restored);
  if(currentGame!==finishing)return;
  finishing.puzzle=practice.puzzle;finishing.attemptId=prepared.restored?.attemptId||restored.attemptId;finishing.fairPlay=!!prepared.fairPlay;finishing.timingUnverified=true;
 }
 let finishReceipt=null;
 if(finishing.fairPlay){
  finishing.elapsedMs=gameElapsed(finishing);finishing.baseElapsedMs=finishing.elapsedMs;finishing.start=performance.now();finishing.pausedAt=finishing.start;
  stopTimer();finishReceipt=await fairPlay().finish(finishing);
  if(currentGame!==finishing)return;
 }
 if((finishing.serverTimingAnchored||(finishing.mode==='daily_special'&&finishing.puzzle?.meta?.dailySpecialBinding?.rewardEligible!==false))&&!finishing.remoteCommitted&&finishReceipt?.finished!==true){
  finishing.finishing=false;saveGameProgress();if(finishing.fairPlayError){message(finishing.fairPlayError);return}retryPendingFinish(finishing);message('Všechna slova jsou uložená. Čekám na potvrzení dokončení a času po připojení; do času se započítá i doba odpojení.');return;
 }
 if(finishing.tajenkaReview)return finishTajenkaGame(finishing);
 const g=currentGame,completion={game:g,data:Object.create(null)};await runGameCompletionHooks('before',completion);if(g?.puzzle?.meta?.archiveExperience)globalThis.PropletArchiveExperience.prepareCompletion(g);if(g?.mode==='starter'){const out=await finishStarterGame(g);await runGameCompletionHooks('after',completion);return out}if(g?.mode==='tajenka'){const out=await finishTajenkaGame(g);await runGameCompletionHooks('after',completion);return out}postWinEngagementNudgeShown=false;g.finished=true;g.justCompleted=true;
 if(g.firstStepsTelemetry)g.firstStepsTelemetry.completedAt=Math.round(performance.timeOrigin+performance.now());
 g.elapsedMs=gameElapsed(g);stopTimer();releaseGameWakeLock();g.starterGuidePath=[];$('#tajenkaWinPhrase')?.classList.add('hidden');$('#winDetails')?.classList.remove('hidden');renderGameBoard();renderGameHUD();updateGameFeel();await sleep(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?220:760);if(g.puzzle?.meta?.archiveExperience&&(currentGame!==g||g.archiveScope!==playerScope()))return;const key=challengeKey(g.mode,g.puzzle,g.dailyDate),statsBefore=effectiveStats(),state=getState(),old=state.completed[key];
 const pendingBadgeRollout=g.mode==='free'&&g.puzzle.difficulty==='mozkokalypsa'&&pendingMozkokalypsaRollout(state.completed);
 const dailyGenerationUpgrade=g.mode==='daily'&&!!old&&old.puzzleId!==g.puzzle.id;
 const dailyReplay=g.mode==='daily'&&!!old&&!dailyGenerationUpgrade,specialPractice=g.mode==='daily_special'&&g.puzzle.meta?.dailySpecialBinding?.rewardEligible===false,specialReplay=g.mode==='daily_special'&&!!old;
 const rec={puzzleId:g.puzzle.id,challengeKey:key,mode:g.mode,difficulty:g.puzzle.difficulty,dailyDate:g.dailyDate,level:g.mode==='free'?Number(g.puzzle.meta?.level)||null:null,contentGeneration:g.mode==='free'?Number(g.puzzle.meta?.contentGeneration)||Number(puzzleDB.freeGeneration)||2:null,elapsedMs:Math.max(1000,Math.round(g.elapsedMs)),moves:Math.max(1,g.moves),points:pointsFor(g.mode,g.puzzle.difficulty,g.puzzle),hintsUsed:g.hints||0,wrongAttempts:g.wrongAttempts||0,maxHintLevel:g.maxHintLevel||0,attemptId:g.attemptId||null,cleanSolve:(g.hints||0)===0,completedAt:resultCompletedAt(),...(g.mode==='daily_special'?{contentHash:g.puzzle.meta.dailySpecialBinding.contentHash,officialChallengeKey:g.puzzle.meta.dailySpecialBinding.officialChallengeKey,official:!specialPractice,rewardEligible:!specialPractice}:{}),calmMode:!!g.calmMode,...(g.archiveSolution?{archiveSolution:g.archiveSolution}:{})};
 rec.wordDiscoveryXpAwarded=Math.max(0,Number(g.wordDiscoveryXpAwarded)||0);rec.timingUnverified=!!g.timingUnverified;rec.mergedAttempts=!!g.mergedAttempts;renderTimingStatus(g);if(dailyGenerationUpgrade)rec.points=old.points??rec.points;if(!specialPractice&&(!old||dailyGenerationUpgrade))state.completed[key]=rec;if(state.inProgress?.[key])delete state.inProgress[key];if(specialPractice&&g.puzzle.meta.dailySpecialBinding.officialChallengeKey&&state.inProgress?.[g.puzzle.meta.dailySpecialBinding.officialChallengeKey])delete state.inProgress[g.puzzle.meta.dailySpecialBinding.officialChallengeKey];saveState(state);g.resultRecord=rec;if(!g.remoteCommitted)queueResult(rec);g.finishTelemetryPromise=g.remoteCommitted?Promise.resolve(null):finishAttemptTelemetry(rec);
 window.PropletFirstSteps?.recordCompleted(g);
 $('#winModal').classList.remove('starter-win');$('#starterHardActions')?.classList.add('hidden');$('#winPrimaryBtn').classList.remove('hidden');$('#winDetails')?.classList.remove('hidden');$('#winFeedback')?.classList.remove('hidden');winDailyGlobalData=null;const winBoard=$('#levelLeaderboardBox');if(winBoard){winBoard.classList.remove('daily-global-board','free-level-board');if(g.mode==='free'&&!g.postStarterWarmup){winBoard.classList.remove('hidden');winBoard.innerHTML='<div class="leaderboard-empty"><strong>Aktualizuji pořadí…</strong><small>Započítávám právě dohraný výsledek.</small></div>'}else if(g.postStarterWarmup){winBoard.classList.add('hidden')}else if(g.mode==='daily'||(g.mode==='daily_special'&&!specialPractice)){winBoard.classList.remove('hidden');winBoard.classList.add('daily-global-board');winBoard.innerHTML='<div class="leaderboard-empty"><strong>Načítám pořadí…</strong><small>Nejdřív bezpečně ukládám výsledek.</small></div>'}else winBoard.classList.add('hidden')}
 const beforeLongest=calcLongest(Object.values(getState().completed).filter(r=>r.mode==='daily'&&r.challengeKey!==key).map(r=>r.dailyDate));const stats=effectiveStats(),newBadge=(!old&&g.mode==='daily')?BADGES.find(b=>b.days>beforeLongest&&b.days<=stats.longestStreak):null,newAchievements=completionAchievements(statsBefore,stats,g,getState().mozkokalypsaCelebrated,pendingBadgeRollout);
 $('#winBadge').textContent=g.mode==='daily'?(newBadge?.icon||'☀️'):'✦';renderCompletionPraise(g.puzzle.difficulty,rec);if(g.postStarterWarmup){trackProductEvent('starter_easy_warmup_completed');$('#winTitle').textContent='Paráda. Teď už jsi rozehřátý.';}const levelSuffix=g.mode==='free'&&g.puzzle.meta?.level?` ${g.puzzle.meta.level}`:'';$('#winText').textContent=`${fmtTime(rec.elapsedMs)} - ${countCz(rec.moves,'tah','tahy','tahů')}, ${DIFF[g.puzzle.difficulty].label}${levelSuffix}`;
 g.winBaseXpAwarded=(dailyGenerationUpgrade||dailyReplay||specialPractice||specialReplay||(old&&g.mode==='free')||(g.mode==='free'&&rec.points===0))?0:Math.max(0,Number(rec.points)||0);g.winXpFallbackText=specialPractice?'Tréninkový pokus bez dalších XP':specialReplay?'Tréninkový pokus, 200 XP už máš':dailyGenerationUpgrade?'✓ Nová Daily započítaná, 100 XP už máš':dailyReplay?'Tréninkový pokus, 100 XP už máš':old&&g.mode==='free'?'Tréninkový pokus, do pořadí platí první výsledek':g.mode==='free'&&rec.points===0?'Tréninkový pokus, XP už máš':`+${rec.points} XP`;renderRunWinXp(g);const wc=$('#winClean');wc.classList.remove('hidden','hinted');wc.textContent=resultHintLabel(rec);$('#winWords').innerHTML=g.found.map(f=>`<span class="win-word" style="--word-color:${COLORS[f.colorIndex%COLORS.length]};background:color-mix(in srgb,${COLORS[f.colorIndex%COLORS.length]} 55%,white)">${f.word}</span>`).join('');
 const celebrations=[];if(!g.postStarterWarmup&&newBadge)celebrations.push(`<div class="unlock-row" data-streak-detail="${esc(newBadge.name)}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(newBadge.name)} – zobrazit detail odznaku"><span class="emoji">${newBadge.icon}</span><div><strong>Nový odznak: ${newBadge.name}</strong><small>${countCz(newBadge.days,'den','dny','dní')} v řadě</small></div></div>`);if(!g.postStarterWarmup&&newAchievements.length){celebrations.push(`<div class="unlock-title">🏆 ${newAchievements.length===1?'Nový úspěch!':`Nové úspěchy (${newAchievements.length})`}</div>`+newAchievements.map(a=>`<div class="unlock-row achievement-unlock" data-achievement-detail="${a.id}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(a.name)} – zobrazit detail"><span class="emoji">${a.icon}</span><div><strong>${a.name}</strong><small>${a.desc}</small></div></div>`).join(''))}renderWinBadges(celebrations.join(''));
 const celebratedMk=newAchievements.filter(a=>a.group==='mozkokalypsa').map(a=>a.id);
 positionWinBadges();
 if(celebratedMk.length&&!g.postStarterWarmup){const latest=getState();latest.mozkokalypsaCelebrated=[...new Set([...(Array.isArray(latest.mozkokalypsaCelebrated)?latest.mozkokalypsaCelebrated:[]),...celebratedMk])];saveState(latest)}
 configureWinReplay(g.mode,g.dailyDate,rec);$('#winShareBtn').classList.toggle('hidden',!!g.postStarterWarmup);$('#winMenuBtn').classList.remove('hidden');$('#winMenuBtn').textContent=g.postStarterWarmup?'Zůstat ve Volné hře':(g.mode==='daily'||g.mode==='daily_special')?'← Domů':'← Menu';$('#winPrimaryBtn').textContent=g.postStarterWarmup?'☀️ Jdu na dnešní výzvu':g.mode==='daily_special'?'Zpět domů':g.mode==='daily'?'Vybrat další hru':g.mode==='free'&&g.contentBatchId?weeklyResultAction(g):'Hraj další úroveň';$('#winModal').classList.remove('hidden');updateWinAccountCta();renderWinFeedback();confetti();fx('win');renderDaily();renderFree();renderProfile();
 if(g.puzzle?.meta?.archiveExperience){
  if(getProfile()?.token)syncQueue({announce:false,waitForProfile:false}).catch(()=>{});
 }else if(g.mode==='free'&&!g.postStarterWarmup){
 if(getProfile()?.token){syncQueue({announce:false,waitForProfile:false}).then(r=>{if(currentGame!==g)return;if(r.ok||!r.failedKeys?.includes(rec.challengeKey))return loadWinLevelLeaderboard(g.puzzle,rec);const box=$('#levelLeaderboardBox');if(box)box.innerHTML='<div class="leaderboard-empty"><strong>Výsledek čeká na synchronizaci.</strong><small>Pořadí ukážeme, jakmile ho server potvrdí.</small></div>'}).catch(()=>{});}
  else loadWinLevelLeaderboard(g.puzzle,rec);
 }else if(g.mode==='daily'){
  if(getProfile()?.token){syncQueue({announce:false,waitForProfile:false}).then(r=>{if(currentGame!==g)return;if(r.ok||!r.failedKeys?.includes(rec.challengeKey))return loadWinDailyGlobalLeaderboard(g.dailyDate,rec);const box=$('#levelLeaderboardBox');if(box)box.innerHTML='<div class="leaderboard-empty"><strong>Výsledek čeká na synchronizaci.</strong><small>Globální místo ukážeme, jakmile ho server potvrdí.</small></div>'}).catch(()=>{});}
  else loadWinDailyGlobalLeaderboard(g.dailyDate,rec);
 }else if(g.mode==='daily_special'&&!specialPractice){
  if(getProfile()?.token)syncQueue({announce:false,waitForProfile:false}).then(r=>{if(currentGame!==g)return;if(r.ok||!r.failedKeys?.includes(rec.challengeKey))return loadWinSpecialLeaderboard(g.dailyDate,rec);const box=$('#levelLeaderboardBox');if(box)box.innerHTML='<div class="leaderboard-empty"><strong>Výsledek čeká na synchronizaci.</strong><small>Pořadí speciálu ukážeme po potvrzení serverem.</small></div>'}).catch(()=>{});
  else loadWinSpecialLeaderboard(g.dailyDate,rec);
 }else{ $('#levelLeaderboardBox').classList.add('hidden');if(specialPractice&&getProfile()?.token)syncQueue({announce:false}).catch(()=>{}); }
 await runGameCompletionHooks('after',completion);
 globalThis.PropletArchiveContinuation?.win(g);
}
function accountNudgeState(){
 try{const raw=localStorage.getItem(ACCOUNT_NUDGE_KEY);if(!raw)return {shown:[]};const parsed=JSON.parse(raw);if(Array.isArray(parsed?.shown))return parsed;if(parsed?.shownAt)return {shown:[1],legacy:true};return {shown:[]}}catch{return {shown:[]}}
}
function saveAccountNudgeState(state){try{localStorage.setItem(ACCOUNT_NUDGE_KEY,JSON.stringify(state))}catch{}}
function completedGameCount(){return Object.values(getState().completed||{}).filter(r=>r&&(r.mode==='daily'||r.mode==='daily_special'||r.mode==='free')).length}
function dueAccountNudgeStage(){
 const count=completedGameCount(),shown=new Set(accountNudgeState().shown||[]);return ACCOUNT_NUDGE_THRESHOLDS.findIndex((threshold,i)=>count>=threshold&&!shown.has(i+1))+1||0;
}
function shouldOfferAccountNudge(){
 if(window.PROPLET_ARCHIVE_PREVIEW)return 0;
 if(window.PropletFirstSteps?.quiet())return 0;
 if(getProfile()?.token||currentGame?.mode==='rescue'||currentGame?.mode==='starter'||currentGame?.postStarterWarmup||currentGame?.justCompleted!==true)return 0;
 const guardShownAt=Date.parse(progressGuardState().lastShownAt||'');if(Number.isFinite(guardShownAt)&&Date.now()-guardShownAt<PROGRESS_GUARD_COOLDOWN_MS)return 0;
 return dueAccountNudgeStage();
}
function renderAccountNudge(stage){
 const count=completedGameCount();
 $('#accountNudgeTitle').textContent='Nepřijď o své výsledky';
 $('#accountNudgeCopy').textContent=stage===1?'První výhra je doma. Ulož si ji do účtu.':stage===2?`Už máš ${countCz(count,'hotový Proplet','hotové Proplety','hotových Propletů')}. Ulož si je do účtu.`:'Ulož si výsledky, XP i sérii a pokračuj na kterémkoli zařízení.';
}

function performPostWinAction(action){
 if(currentGame?.puzzle?.meta?.archiveExperience){globalThis.PropletArchiveExperience.postWin(action);return}
 const mode=currentGame?.mode,diff=currentGame?.puzzle?.difficulty;
 if(mode==='tajenka'||mode==='daily_special'){nav(currentGame.tajenkaEditionsScreen||'daily',{replace:true});return}
 if(mode==='starter'){
  if(resumeSpecialInvitation())return;
  if(window.PropletSharing?.resumeInvitation?.())return;
  if(currentGame?.starterNextHard){if(action==='menu'){trackProductEvent('starter_hard_direct_selected');startDaily({starterHardDirect:true});return}trackProductEvent('starter_easy_warmup_selected');startStarterWarmup();return}
  if(action==='menu'){nav('free',{replace:true});return}startDaily();return
 }
 if(mode==='free'&&currentGame?.postStarterWarmup){if(action==='continue'){startDaily();return}nav('free',{replace:true});return}
 if(action==='continue'){if(mode==='free'&&currentGame?.contentBatchId){continueLatestContent();return}if(mode==='free')startFree(diff,{nextOnly:true});else if(mode==='rescue')nav('daily',{replace:true});else nav('free',{replace:true});return}
 nav(mode==='daily'||mode==='daily_special'||mode==='rescue'?'daily':'free',{replace:currentScreen==='game'});
}
function maybeOfferAccountNudge(action){
 const stage=shouldOfferAccountNudge();if(!stage)return false;accountNudgeStage=stage;const state=accountNudgeState(),shown=new Set(state.shown||[]);shown.add(stage);saveAccountNudgeState({...state,shown:[...shown].sort(),lastShownAt:new Date().toISOString()});trackProductEvent('account_nudge_shown');trackProductEvent(`account_nudge_${stage}_shown`);renderAccountNudge(stage);
 postWinEngagementNudgeShown=true;pendingPostWinAction=action;$('#winModal').classList.add('hidden');$('#accountNudgeModal').classList.remove('hidden');return true;
}
async function resumeAfterAccountNudge(){
 const action=pendingPostWinAction;pendingPostWinAction=null;profileModalFromNudge=false;accountNudgeStage=0;
 if(action){if(await maybeOfferPushNudge(action))return;performPostWinAction(action)}
}
function openAccountFromNudge(mode){
 trackProductEvent(mode==='create'?'account_nudge_create':'account_nudge_login');if(accountNudgeStage)trackProductEvent(`account_nudge_${accountNudgeStage}_${mode==='create'?'create':'login'}`);$('#accountNudgeModal').classList.add('hidden');profileModalFromNudge=true;openProfileModal(mode);
}
function dismissAccountNudge(){trackProductEvent('account_nudge_dismissed');if(accountNudgeStage)trackProductEvent(`account_nudge_${accountNudgeStage}_dismissed`);$('#accountNudgeModal').classList.add('hidden');resumeAfterAccountNudge()}
function progressGuardState(){try{return JSON.parse(localStorage.getItem(PROGRESS_GUARD_KEY)||'{}')||{}}catch{return {}}}
function saveProgressGuardState(state){try{localStorage.setItem(PROGRESS_GUARD_KEY,JSON.stringify(state))}catch{}}
function progressGuardHasCoarsePointer(){return !!window.matchMedia?.('(hover: none), (pointer: coarse)')?.matches}
function progressGuardLastPromptAt(){
 const times=[progressGuardState().lastShownAt,accountNudgeState().lastShownAt].map(value=>Date.parse(value||'')).filter(Number.isFinite);return times.length?Math.max(...times):0;
}
function canOfferProgressGuard(source){
 if(window.PropletFirstSteps?.quiet())return false;
 if(getProfile()?.token||completedGameCount()<1||currentScreen==='game'||currentScreen==='spojky'||currentScreen==='zapletka'||openTransientModal())return false;
 if(source==='desktop'&&progressGuardHasCoarsePointer())return false;
 if(source==='mobile'&&!progressGuardHasCoarsePointer())return false;
 const last=progressGuardLastPromptAt();return !last||Date.now()-last>=PROGRESS_GUARD_COOLDOWN_MS;
}
function renderProgressGuard(source){
 const stats=currentLocalStats(),count=stats.totalCompleted||completedGameCount();
 $('#progressGuardCopy').textContent='Ulož si výsledky a pokračuj i na dalším zařízení.';
 $('#progressGuardGames').textContent=String(count);
 $('#progressGuardGames').nextElementSibling.textContent=czPlural(count,'hotová hra','hotové hry','hotových her');
 $('#progressGuardXp').textContent=`${Number(stats.points||0).toLocaleString('cs-CZ')} XP`;
}
function maybeOfferProgressGuard(source){
 if(!canOfferProgressGuard(source))return false;
 renderProgressGuard(source);saveProgressGuardState({...progressGuardState(),lastShownAt:new Date().toISOString(),lastSource:source});trackProductEvent(`progress_guard_${source}_shown`);$('#progressGuardModal').classList.remove('hidden');return true;
}
function dismissProgressGuard(){trackProductEvent('progress_guard_dismissed');$('#progressGuardModal').classList.add('hidden')}
function openProgressGuardGoogle(){trackProductEvent('progress_guard_google_selected');location.href='/api/auth/google/start'}
function openProgressGuardAccount(){trackProductEvent('progress_guard_other_account_selected');$('#progressGuardModal').classList.add('hidden');openProfileModal('create')}
function rememberProgressGuardDeparture(){
 if(!progressGuardHasCoarsePointer())return;progressGuardHiddenAt=Date.now();saveProgressGuardState({...progressGuardState(),lastHiddenAt:new Date(progressGuardHiddenAt).toISOString()});
}
function consumeProgressGuardAwayTime(){
 const state=progressGuardState(),persisted=Date.parse(state.lastHiddenAt||''),started=progressGuardHiddenAt||(Number.isFinite(persisted)?persisted:0),away=started?Date.now()-started:0;progressGuardHiddenAt=0;if(state.lastHiddenAt)saveProgressGuardState({...state,lastHiddenAt:null});return away;
}
function bindProgressGuard(){
 document.addEventListener('mouseout',e=>{if(e.relatedTarget||e.clientY>4||performance.now()<15000)return;maybeOfferProgressGuard('desktop')});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){rememberProgressGuardDeparture();return}const away=consumeProgressGuardAwayTime();if(away>=PROGRESS_GUARD_MOBILE_AWAY_MS)setTimeout(()=>maybeOfferProgressGuard('mobile'),500)});
 if(document.visibilityState==='visible'&&progressGuardHasCoarsePointer()){const away=consumeProgressGuardAwayTime();if(away>=PROGRESS_GUARD_MOBILE_AWAY_MS)setTimeout(()=>maybeOfferProgressGuard('mobile'),900)}
}
function winExtraAvailable(){
 if(!currentGame?.finished||currentGame.mode!=='daily'||currentGame.dailyDate!==pragueDateISO())return false;
 const special=dailySpecialResultState();
 return !!special.descriptor&&!!special.puzzle&&special.descriptor.dailyDate===pragueDateISO()&&special.descriptor.rewardEligible===true&&!special.active;
}
function renderWinExtraAction(){
 const button=$('#winExtraBtn');if(!button)return;
 const show=winExtraAvailable();if(button.classList.contains('hidden')===show)button.classList.toggle('hidden',!show);
 if(button.textContent!=='Hraj Extra')button.textContent='Hraj Extra';
}
async function playExtraFromWin(){
 const button=$('#winExtraBtn');if(button?.disabled)return;
 if(!winExtraAvailable()){renderWinExtraAction();return}
 const previous=currentGame;button&&(button.disabled=true);$('#winModal').classList.add('hidden');
 try{await startSpecial();if(currentGame===previous)$('#winModal').classList.remove('hidden')}
 finally{if(button)button.disabled=false;renderWinExtraAction()}
}
function updateWinAccountCta(){renderWinExtraAction();if(window.PropletFirstSteps?.isFirstGame(currentGame)){ $('#winAccountBtn')?.classList.add('hidden');return; }const button=$('#winAccountBtn'),show=!!button&&!getProfile()?.token&&!!currentGame?.finished&&currentGame.mode!=='rescue'&&currentGame.mode!=='starter'&&!currentGame?.postStarterWarmup;button?.classList.toggle('hidden',!show);if(show&&!button.dataset.impression){button.dataset.impression='1';trackProductEvent('win_account_cta_shown')}else if(!show&&button)delete button.dataset.impression}
function restoreWinAfterAccountModal(){profileModalFromWin=false;if(!currentGame?.finished)return;$('#winModal').classList.remove('hidden');updateWinAccountCta();globalThis.PropletArchiveContinuation?.refresh()}
function openAccountFromWin(){if(getProfile()?.token)return;trackProductEvent('win_account_cta_create');profileModalFromWin=true;$('#winModal').classList.add('hidden');openProfileModal('create')}
async function refreshWinLeaderboardAfterAuth(){if(!currentGame?.finished)return;updateWinAccountCta();if(currentGame?.puzzle?.meta?.archiveExperience){window.PropletArchiveExperience?.renderResult(currentGame);return;}if(currentGame.mode==='daily')await loadWinDailyGlobalLeaderboard(currentGame.dailyDate||pragueDateISO(),getState().completed[`daily:${currentGame.dailyDate||pragueDateISO()}`]||currentGame);else if(currentGame.mode==='daily_special')await loadWinSpecialLeaderboard(currentGame.dailyDate,currentGame.resultRecord||getState().completed[currentGame.puzzle.meta?.dailySpecialBinding?.officialChallengeKey]||currentGame);else if(currentGame.mode==='free')await loadWinLevelLeaderboard(currentGame.puzzle,getState().completed[`free:${currentGame.puzzle.id}`]||currentGame)}
async function runPostWinEngagement(action){
 if(currentGame?.tajenkaReview){$('#winModal').classList.add('hidden');nav(currentGame.tajenkaEditionsScreen||'daily',{replace:true});return false}
 const owner=window.PropletEngagementNudges;
 if(owner)return owner.runPostWin(action,{maybeOfferFirstWinReturnNudge,maybeOfferAccountNudge,maybeOfferPushNudge,maybeOfferInstallNudge,hideWin:()=>$('#winModal').classList.add('hidden'),performPostWinAction});
 if(await maybeOfferFirstWinReturnNudge(action))return true;if(maybeOfferAccountNudge(action))return true;if(await maybeOfferPushNudge(action))return true;if(maybeOfferInstallNudge(action,'daily'))return true;$('#winModal').classList.add('hidden');performPostWinAction(action);return false;
}
async function closeWinAndContinue(){if(globalThis.PropletArchiveContinuation?.continueWin())return;if(tajenkaRecapOpen){tajenkaRecapOpen=false;$('#winModal').classList.add('hidden');if(tajenkaRecapFromEditions||window.PropletDailyTajenka?.isReview())window.PropletDailyTajenka.open();return}await runPostWinEngagement('continue')}
async function closeWinToMenu(){if(!globalThis.PropletArchiveContinuation?.menuWin())await runPostWinEngagement('menu')}
function dailyResultSnapshot(p,date,rec,mode='daily'){
 return {puzzle:p,mode,dailyDate:date,elapsedMs:rec.elapsedMs,moves:rec.moves,finished:true,isReplay:true,resultRecord:rec,wordDiscoveryXpAwarded:Math.max(0,Number(rec.wordDiscoveryXpAwarded)||0),winBaseXpAwarded:Math.max(0,Number(rec.points)||0),calmMode:!!rec.calmMode,timingUnverified:!!rec.timingUnverified,timingVerified:rec.timingVerified,found:(p.answers||[]).map((a,i)=>({answerIndex:i,word:a.word,path:[...(a.path||[])],colorIndex:i%COLORS.length})),path:[],wrongPath:[],lastFound:[],used:new Map(),hints:rec.hintsUsed||0};
}
async function showSpecialResult(date,rec){return showDailyResult(date,rec,'daily_special')}
async function showDailyResult(date,rec,mode='daily'){
 globalThis.PropletResultPrint?.clear();
 let p;try{p=mode==='daily_special'?(await datedSpecial().historical(date,rec.puzzleId)).puzzle:await historicalDailyPuzzle(date,rec.puzzleId)}catch{showToast('Tuto uloženou výzvu se nepodařilo načíst. Zkus to prosím znovu.');return}stopTimer();winDailyGlobalData=null;currentGame=dailyResultSnapshot(p,date,rec,mode);renderTimingStatus({...currentGame,...rec,mode});
 $('#winModal').classList.remove('first-steps-win');$('#firstStepsAccount')?.classList.add('hidden');$('#winPrimaryBtn').classList.remove('hidden');
 const tajenkaWin=$('#tajenkaWinPhrase');if(tajenkaWin){tajenkaWin.classList.add('hidden');tajenkaWin.innerHTML=''}$('#screen-game')?.classList.remove('tajenka-mode','starter-mode','rescue-mode');$('#winModal')?.classList.remove('starter-win');$('#starterHardActions')?.classList.add('hidden');$('#winDetails')?.classList.remove('hidden');$('#winFeedback')?.classList.remove('hidden');
 $('#winBadge').textContent=mode==='daily_special'?'✦':'☀️';renderCompletionPraise(p.difficulty,rec);$('#winText').textContent=`${fmtTime(rec.elapsedMs)} - ${countCz(rec.moves,'tah','tahy','tahů')}, ${DIFF[p.difficulty].label}${mode==='daily_special'?' (speciál)':''}`;renderRunWinXp(currentGame);const wc=$('#winClean');wc.classList.remove('hidden','hinted');wc.textContent=resultHintLabel(rec)||'Výsledek z předchozího postupu';
 $('#winWords').innerHTML=p.answers.map((a,i)=>`<span class="win-word" style="--word-color:${COLORS[i%COLORS.length]};background:color-mix(in srgb,${COLORS[i%COLORS.length]} 55%,white)">${a.word}</span>`).join('');
 renderWinBadges();configureWinReplay(mode,date,rec);$('#winShareBtn').classList.remove('hidden');$('#winMenuBtn').classList.remove('hidden');$('#winMenuBtn').textContent='← Domů';$('#winPrimaryBtn').textContent=mode==='daily_special'?'Zpět domů':'Vybrat další hru';$('#winModal').classList.remove('hidden');updateWinAccountCta();renderWinFeedback();if(mode==='daily_special')loadWinSpecialLeaderboard(date,rec);else loadWinDailyGlobalLeaderboard(date,rec);
}
function shareText(){
 const g=currentGame;if(!g?.puzzle)return `Proplet 🧩

Zahraj si taky: ${SHARE_URL}`;const key=challengeKey(g.mode,g.puzzle,g.dailyDate),rec=g.resultRecord||getState().completed[key]||g,clean=resultHintLabel(rec);
 if(g.mode==='daily_special'){
  const date=g.dailyDate||pragueDateISO(),officialKey=g.puzzle.meta?.dailySpecialBinding?.officialChallengeKey||rec.officialChallengeKey||rec.challengeKey,world=winDailyGlobalData?.challengeKey===officialKey&&winDailyGlobalData.myRank?`\n🌍 ${winDailyGlobalData.myRank}. z ${winDailyGlobalData.total}`:'',practice=rec.rewardEligible===false?' (trénink)':'',url=new URL(SHARE_URL);url.searchParams.set('open','daily-special');url.searchParams.set('date',date);url.searchParams.set('puzzle',g.puzzle.id);
  return `Proplet: speciál ${DIFF[g.puzzle.difficulty].label}, ${formatDateCZ(date)}${practice}\n⏱ ${fmtTime(rec.elapsedMs)} - ${countCz(rec.moves,'tah','tahy','tahů')}${clean?`, ${clean}`:''}${world}\n\nZahraj si taky: ${url}`;
 }
 if(g.mode==='daily'){const stats=effectiveStats(),date=g.dailyDate||pragueDateISO(),world=winDailyGlobalData?.challengeKind!=='special'&&winDailyGlobalData?.date===date&&winDailyGlobalData.myRank?`\n🌍 ${winDailyGlobalData.myRank}. z ${winDailyGlobalData.total}`:'';return `Proplet - ${formatDateCZ(date)}
${DIFF[g.puzzle.difficulty].label} - ⏱ ${fmtTime(rec.elapsedMs)}, 🔥 ${countCz(stats.currentStreak,'den','dny','dní')}${world}${clean?`
${clean}`:''}

Zahraj si taky: ${SHARE_URL}`}
 const level=g.puzzle.meta?.level||'?';const rank=levelDetailContext?.puzzleId===g.puzzle.id&&levelDetailContext?.globalRank?`\n🌍 ${levelDetailContext.globalRank}. globálně`:levelDetailContext?.puzzleId===g.puzzle.id&&levelDetailContext?.teamRank?`\n${levelDetailContext.teamRank}. místo v týmu`:'';
 return `Proplet: ${DIFF[g.puzzle.difficulty].label} - úroveň ${level}${rank}
⏱ ${fmtTime(rec.elapsedMs)} - ${countCz(rec.moves,'tah','tahy','tahů')}${clean?`, ${clean}`:''}

Zahraj si taky: ${SHARE_URL}`;
}
async function shareProplet(text){
 const body=text.split('\n\nZahraj si taky:')[0],url=text.match(/\n\nZahraj si taky: (https?:\/\/\S+)/)?.[1]||SHARE_URL;
 const mode=url.includes('open=daily-special')?'daily_special':url.includes('open=spojky')?'spojky':null;
 const growth=mode&&window.PropletGrowth?.boardContext(mode),profile=typeof getProfile==='function'?getProfile()?.id:null;
 function record(event){
  if(growth&&profile===getProfile()?.id)window.PropletGrowth.emit(event,growth);
 }
 record('growth_content_clicked');
 try{
  if(navigator.share){
   record('growth_native_requested');
   await navigator.share({title:'Proplet – česká slovní hra',text:body,url});
   record('growth_content_native_resolved');
  }else{
   record('growth_copy_requested');
   await navigator.clipboard.writeText(text);
   record('growth_content_copied');
   showToast('Výsledek i odkaz jsou ve schránce ✓');
  }
 }catch(e){
  record(e?.name==='AbortError'?'growth_content_cancelled':'growth_content_failed');
  if(e?.name!=='AbortError')showToast('Sdílení se nepovedlo. Zkus to znovu.');
 }
}
async function shareDaily(){await shareProplet(shareText())}
async function replayDailyFromWin(){if(tajenkaRecapOpen){tajenkaRecapOpen=false;$('#winModal').classList.add('hidden');startTajenka(tajenkaRecapPuzzle,tajenkaRecapFromEditions?currentScreen:null);return}const date=$('#winReplayBtn')?.dataset.dailyDate||currentGame?.dailyDate||pragueDateISO();
 if(currentGame?.mode==='daily_special'){
  try{const descriptor=datedSpecial().asPractice(await datedSpecial().historical(date,currentGame.puzzle.id));$('#winModal').classList.add('hidden');await startGame(descriptor.puzzle,'daily_special',date)}catch{showToast('Tento speciál se nepodařilo načíst. Zkus to prosím znovu.')}return;
 }
 try{const puzzle=await historicalDailyPuzzle(date,currentGame?.puzzle?.id);$('#winModal').classList.add('hidden');startGame(puzzle,'daily',date)}catch{showToast('Tuto výzvu se nepodařilo načíst. Zkus to prosím znovu.')}
}

function queueResult(rec){
 if(window.PROPLET_MK100_INTEGRATED_PREVIEW===true)return;
 if(GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||isMozkomorQaDifficulty(rec?.difficulty))return;
 if(CONTENT_PREVIEW_DATE&&rec?.mode==='free'&&Number(rec?.level||0)>200)return;
 const controller=resultQueue();if(controller){controller.enqueue(rec);renderDaily();return}
 const q=getQueue();if(rec.mode==='daily'){const i=q.findIndex(x=>x.challengeKey===rec.challengeKey);if(i<0)q.push(rec);else if(q[i].puzzleId!==rec.puzzleId)q[i]=rec}else{const id=rec.attemptId||`${rec.challengeKey}:${rec.completedAt}`;if(!q.some(x=>(x.attemptId||`${x.challengeKey}:${x.completedAt}`)===id))q.push(rec)}saveQueue(q);renderDaily();
}
function apiClient(){
 if(apiClientController)return apiClientController;
 const factory=window.PropletApiClient;if(!factory?.create)return null;
 apiClientController=factory.create({fetch:(...args)=>window.fetch(...args),getProfile,getAnonymousId,getVersion:()=>APP_VERSION,getPreviewDate:()=>CONTENT_PREVIEW_DATE,getAnalyticsHeaders:analyticsHeaders,isOnline:()=>navigator.onLine,timeoutMs:12000});return apiClientController;
}
function completionPipeline(){
 if(completionPipelineController)return completionPipelineController;
 const factory=window.PropletCompletionPipeline;if(!factory?.create)return null;
 completionPipelineController=factory.create();return completionPipelineController;
}
function registerGameCompletionHook(hook){const pipeline=completionPipeline();return pipeline?pipeline.register(hook):false}
async function runGameCompletionHooks(phase,context){const pipeline=completionPipeline();if(!pipeline)return;if(phase==='before')return pipeline.runBefore(context);return pipeline.runAfter(context)}
function renderTimingStatus(g){
 const unverified=!!g&&['daily','daily_special','free'].includes(g.mode)&&(g.timingUnverified===true||g.timingVerified===false);
 if($('#gameTimingNotice'))$('#gameTimingNotice').hidden=!unverified;
 if($('#winTimingNotice'))$('#winTimingNotice').hidden=!unverified;
}
let fairPlayController=null;
function fairPlay(){
 if(fairPlayController)return fairPlayController;
 if(!window.PropletFairPlay)return {prepare:async(p,m,d,restored)=>({restored}),pause(){},resume:async()=>null,start(){},stop(){},drain:async()=>{},finish:async()=>null};
 fairPlayController=window.PropletFairPlay.create({api,canStartOffline:canPlayStoredFree,tajenkaFound:tajenkaFoundFromState,profile:getProfile,claim:()=>claimTelemetryAfterAuth(),restored:g=>{if(g===currentGame){renderGameBoard();renderGameHUD();saveGameProgress();if(!g.finished&&!g.isReplay&&g.found.length===g.puzzle.answers.length)queueMicrotask(()=>{if(g===currentGame&&!g.finished)finishGame()})}},completed:(p,m,d)=>m==='tajenka'?!!tajenkaCompletion(p):!!getState().completed[challengeKey(m,p,d)],completedAttempt:completedServerAttempt,elapsed:gameElapsed,key:challengeKey,now:()=>performance.now(),setInterval:(fn,ms)=>window.setInterval(fn,ms),clearInterval:id=>window.clearInterval(id),status:renderTimingStatus,persist:g=>{if(g===currentGame)saveGameProgress()},
 failure:(g,text)=>{if(g!==currentGame)return;clearTimeout(g.finishRetryTimer);g.finishRetryTimer=null;pauseGameClock('timing-error');message(text);showToast(text)},
 conflict:(g,text)=>{if(g!==currentGame)return;g.fairPlayConflict=true;g.fairPlay=false;pauseGameClock('other-device');showToast(text)}});
 return fairPlayController;
}
function gameSession(){
 if(gameSessionController)return gameSessionController;
 const factory=window.PropletGameState;if(!factory?.create)return null;
 gameSessionController=factory.create({
  performanceNow:()=>performance.now(),
  dateNow:()=>Date.now(),
  setIntervalFn:(fn,ms)=>setInterval(fn,ms),
  clearIntervalFn:id=>clearInterval(id),
  readState:getState,
  writeState:saveState,
  readTajenkaProgress:puzzle=>savedTajenkaProgress(puzzle),
  writeTajenkaProgress:game=>saveTajenkaGameProgress(game),
  writeOtiskyProgress:game=>window.PropletPetOtiskuGame.persist(game),
  readPlaytestProgress:puzzle=>window.PropletPlaytest?.restore(puzzle),
  writePlaytestProgress:game=>window.PropletPlaytest?.persist(game),
  challengeKey,
  samePath,
  colorCount:COLORS.length,
 });
 return gameSessionController;
}
function registerGameSessionHook(hook){const session=gameSession();return session?session.registerHook(hook):false}
function runGameSessionHooks(phase,event){const session=gameSession();if(session)return session.runHooks(phase,event)}
try{
 Object.defineProperty(window,'currentGame',{configurable:true,get(){const session=gameSession();return session?session.get():legacyGameCompatibility},set(value){const session=gameSession();if(session)session.replace(value);else legacyGameCompatibility=value}});
}catch{window.currentGame=legacyGameCompatibility}
function gameBoard(){
 if(gameBoardController)return gameBoardController;
 const factory=window.PropletGameBoard;if(!factory?.create)return null;
 gameBoardController=factory.create({
  getGame:()=>gameSession()?.get()||currentGame,getScreen:()=>currentScreen,query:$,queryAll:$$,colors:COLORS,
  documentObj:document,getComputedStyleFn:getComputedStyle,requestAnimationFrameFn:requestAnimationFrame,setTimeoutFn:setTimeout,
  onPointerDown:e=>pointerDown(e),onPointerEnter:e=>pointerEnter(e),
 });return gameBoardController;
}
function gameInput(){
 if(gameInputController)return gameInputController;
 const factory=window.PropletGameInput;if(!factory?.create)return null;
 gameInputController=factory.create({
  getGame:()=>gameSession()?.get()||currentGame,neighbours:i=>pNeighbours(i),updateActive,ensureAudio,fx,hideUndo:hideGameUndo,clearHints:clearHintTrace,submit:()=>submitPath(),firstInput:trackStarterInput,feedback:text=>message(text),
  onTouch:g=>window.PropletFirstSteps?.touch?.(g),
  onDrag:g=>window.PropletFirstSteps?.completeGesture?.(g),
  query:$,documentObj:document,windowObj:window,navigatorObj:navigator,colors:COLORS,escapeHtml:esc,getSettings,
 });return gameInputController;
}
function gameHints(){
 const valid=api=>api&&['pickTarget','applyState','choices'].every(key=>typeof api[key]==='function');
 if(valid(gameHintsController))return gameHintsController;
 const factory=window.PropletGameHints;if(typeof factory?.create!=='function')return null;
 const controller=factory.create({getGame:()=>gameSession()?.get()||currentGame,supportMode});
 if(!valid(controller))return null;
 gameHintsController=controller;return gameHintsController;
}


async function api(path,opts={}){
 const client=apiClient();if(client)return client(path,opts);
 const hasAuthSnapshot=Object.prototype.hasOwnProperty.call(opts,'authProfile'),p=hasAuthSnapshot?opts.authProfile:getProfile(),{authProfile:_authProfile,...requestOptions}=opts,headers={'Content-Type':'application/json','X-Proplet-Version':APP_VERSION,...analyticsHeaders(),...(opts.headers||{})};if(p?.token)headers.Authorization=`Bearer ${p.token}`;else headers['X-Proplet-Anon-ID']=getAnonymousId();if(CONTENT_PREVIEW_DATE)headers['X-Proplet-Preview-As-Of']=CONTENT_PREVIEW_DATE;
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);let r;
 try{r=await fetch(path,{...requestOptions,headers,signal:controller.signal,cache:'no-store'})}catch(e){clearTimeout(timeout);if(e.name==='AbortError')throw new Error('Server se neozval včas');throw new Error(navigator.onLine?'Spojení se serverem selhalo':'Telefon je offline')}
 clearTimeout(timeout);if(!r.ok){let msg=`Server vrátil chybu ${r.status}`,requestId='';try{const body=await r.json();msg=body.detail||body.message||msg;requestId=String(body.requestId||'').replace(/[^A-Za-z0-9_.:-]/g,'').slice(0,24)}catch{}if(requestId)msg+=` (kód ${requestId})`;const error=new Error(msg);error.status=r.status;error.retryAfterMs=Number(r.headers.get("Retry-After")||0)*1000;throw error}return r.json();
}
let anonymousClaimFlight=null;
async function claimTelemetryAfterAuth(anonymousId){
 const profile=getProfile();if(!profile?.id)return true;
 const key=`proplet-pending-telemetry-claim:${profile.id}`;
 let anon=anonymousId;try{anon=anon||localStorage.getItem(key);if(anon)localStorage.setItem(key,anon)}catch{}
 if(!anon)return true;
 if(navigator.onLine===false)return false;
 if(anonymousClaimFlight?.key===key&&anonymousClaimFlight.anon===anon)return anonymousClaimFlight.promise;
 const flight={key,anon,promise:null};anonymousClaimFlight=flight;
 flight.promise=(async()=>{
  await fairPlayController?.drain();
  await productAnalytics()?.flush();productAnalytics()?.adoptGuest(anon,profile.id);
  try{await api('/api/anonymous/claim',{method:'POST',body:JSON.stringify({anonymous_id:anon}),authProfile:profile});localStorage.removeItem(key);if(getProfile()?.id===profile.id&&getAnonymousId()===anon)rotateAnonymousId();productAnalytics()?.flush();return true}catch{return false}
 })().finally(()=>{if(anonymousClaimFlight===flight)anonymousClaimFlight=null});
 return flight.promise;
}
function analyticsHeaders(eventType,properties){
 const referralEvent=eventType?.startsWith('referral_')===true||eventType?.startsWith('growth_')===true;
 const spojkyEvent=eventType==='spojky_started'||eventType==='spojky_completed';
 const archiveEvent=eventType?.startsWith('archive_')||eventType==='free_exhausted';
 const zapletkaEvent=eventType==='zapletka_started'||eventType==='zapletka_completed';
 const g=referralEvent||spojkyEvent||zapletkaEvent||archiveEvent?null:currentGame,puzzleId=referralEvent?null:properties?.puzzleId||g?.puzzle?.id;
 const archiveHeaders={};
 if(archiveEvent&&properties?.archiveSource)archiveHeaders['X-Proplet-Archive-Source']=properties.archiveSource;
 if(archiveEvent&&properties?.archiveDifficulty)archiveHeaders['X-Proplet-Archive-Difficulty']=properties.archiveDifficulty;
 const referralHeaders=typeof window!=='undefined'&&window.PropletGrowth?.headers?.(eventType,properties)||{};
 if(referralEvent&&['daily','tajenka','win','home','profile','announcement','landing'].includes(properties?.entry_source))referralHeaders['X-Proplet-Referral-Source']=properties.entry_source;
 if(referralEvent&&['referral_copy_succeeded','referral_copy_failed'].includes(eventType)&&['copy_button','share_fallback','no_native'].includes(properties?.copy_method))referralHeaders['X-Proplet-Referral-Copy-Method']=properties.copy_method;
 const starterTrace=g?.starterTrace,starterRun=properties?.starterRunId||starterTrace?.id;
 const provenance=properties?.starterProvenance||(eventType&&starterRun===starterTrace?.id?starterTrace?.provenance:null);
 const starterHeaders=eventType&&starterRun?{'X-Proplet-Starter-Run':starterRun,'X-Proplet-Starter-Ms':String(properties?.starterElapsedMs??Math.max(0,Math.round(performance.now()-starterTrace.started)))}:{};
 if(['correct','invalid','empty','cancelled'].includes(properties?.starterInputOutcome))starterHeaders['X-Proplet-Starter-Input']=properties.starterInputOutcome;
 if(properties?.starterReason)starterHeaders['X-Proplet-Starter-Reason']=properties.starterReason;
 if(starterRun&&['starter_v1_presentation_checked','starter_v1_idle'].includes(eventType)){
  if(['initial','idle'].includes(properties?.starterPresentationStage))starterHeaders['X-Proplet-Starter-Stage']=properties.starterPresentationStage;
  if(['none','other','outside_viewport','starterCoach','profileModal','accountNudgeModal','progressGuardModal','pushNudgeModal','installNudgeModal','winModal','hintModal','helperOfferModal'].includes(properties?.starterObscurer))starterHeaders['X-Proplet-Starter-Obscurer']=properties.starterObscurer;
  if(['NONE','DIV','BUTTON','IFRAME','DIALOG','SVG','CANVAS','BODY','HTML','SPAN','INPUT','OTHER'].includes(properties?.starterObscurerTag))starterHeaders['X-Proplet-Starter-Obscurer-Tag']=properties.starterObscurerTag;
  for(const [property,header]of[['starterViewportWidth','X-Proplet-Starter-Viewport-Width'],['starterViewportHeight','X-Proplet-Starter-Viewport-Height']])if(Number.isInteger(properties?.[property])&&properties[property]>0&&properties[property]<=8192)starterHeaders[header]=String(properties[property]);
 }
 const gameHeaders=puzzleId?{'X-Proplet-Puzzle':puzzleId,'X-Proplet-Run':properties?.attemptId??g?.attemptId??'','X-Proplet-Hints':String(g?.hints||0),'X-Proplet-Elapsed-Ms':String(Math.round(g?.elapsedMs||0))}:{};
 const experimentKey=/^[a-z0-9_-]{1,64}$/.test(properties?.experimentKey||'')?properties.experimentKey:null,experimentVariant=/^[a-z0-9_-]{1,64}$/.test(properties?.experimentVariant||'')?properties.experimentVariant:null,experimentBucket=Number.isInteger(properties?.experimentBucket)&&properties.experimentBucket>=0&&properties.experimentBucket<100?properties.experimentBucket:null;
 const experimentHeaders=experimentKey&&experimentVariant&&experimentBucket!==null?{'X-Proplet-Experiment':experimentKey,'X-Proplet-Experiment-Variant':experimentVariant,'X-Proplet-Experiment-Bucket':String(experimentBucket)}:{};
 const marketingGate=eventType?.startsWith('marketing_')&&['eligible','unknown_parameter','auth_url','nonproduction','non_game_path'].includes(properties?.marketingGate)?properties.marketingGate:null;
 return {...(typeof window!=='undefined'?window.PropletFirstSteps?.entryHeaders?.():{}),...(eventType&&typeof window!=='undefined'&&window.PropletMarketing?window.PropletAcquisition?.headers():{}),...referralHeaders,...archiveHeaders,...gameHeaders,...starterHeaders,...experimentHeaders,...(marketingGate?{'X-Proplet-Marketing-Gate':marketingGate}:{}),...(eventType?{'X-Proplet-Auth-At-Event':getProfile()?.token?'account':'anonymous'}:{}),...(eventType==='starter_hint_used'&&Number.isInteger(properties?.level)?{'X-Proplet-Hint-Level':String(properties.level)}:{}),'X-Proplet-Client-Release':provenance?.clientRelease||APP_PREVIEW_RELEASE,'X-Proplet-Analytics':'2','X-Proplet-Onboarding':provenance?.onboardingVersion||window.PropletFirstSteps?.analyticsVersion()||'board-v2',...(properties?.firstStepsProvenance||eventType?.startsWith('first_steps_v1_')||eventType?.startsWith('first_board_experiment_')||eventType==='account_created'?window.PropletFirstSteps?.eventHeaders(properties):{}),...(new URLSearchParams(location.search).get('tutorial')==='1'?{'X-Proplet-Test':'1'}:{})};
}
function productAnalytics(){
 if(productAnalyticsController)return productAnalyticsController;
 const factory=window.PropletAnalytics;if(!factory?.create)return null;
 productAnalyticsController=factory.create({storage:localStorage,getScope:()=>getProfile()?.id?`p:${getProfile().id}`:`a:${getAnonymousId()}`,getProfile,getHeaders:analyticsHeaders,shouldSend:eventType=>!eventType.startsWith('marketing_')?true:window.PropletMarketing?window.PropletMarketing.consented():null,request:(path,opts)=>api(path,{...opts,headers:window.PropletAcquisition?.filterHeaders(opts.headers)||opts.headers}),isDisabled:()=>!!(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||(previewRuntime()&&!livePlayerPreview()))});
 return productAnalyticsController;
}
function trackProductEvent(eventType,properties){
 if((currentGame?.mode==='playtest'||currentGame?.mode==='otisky')&&currentScreen==='game')return;
 const controller=productAnalytics();
 if(controller){controller.track(eventType,properties);return}
 if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||(previewRuntime()&&!livePlayerPreview()))return;
 api('/api/product-event',{method:'POST',body:JSON.stringify({event_type:eventType})}).catch(()=>{});
}
function trackInboundCampaign(){
 try{const u=new URL(location.href),via=u.searchParams.get('via'),event={"push-daily":"push_daily_opened","push-weekly":"push_weekly_opened","push-content":"push_content_opened","push-return":"push_return_opened","push-tajenka":"push_tajenka_opened"}[via];if(!event)return;trackProductEvent(event);u.searchParams.delete('via');history.replaceState(history.state,'',`${u.pathname}${u.search}${u.hash}`)}catch{}
}
function trackAppSession(){
 try{const now=Date.now(),day=pragueDateISO(),last=JSON.parse(sessionStorage.getItem(ANALYTICS_SESSION_KEY)||'null');if(last?.day===day&&now-last.at<1800000)return;sessionStorage.setItem(ANALYTICS_SESSION_KEY,JSON.stringify({at:now,day}))}catch{}
 trackProductEvent('app_session_started');
 if(currentScreen!=='game'&&currentScreen!=='spojky'&&currentScreen!=='zapletka')trackProductEvent(`screen_${currentScreen}_viewed`);
}

async function syncQueue({announce=false,waitForProfile=true}={}){
 if(navigator.onLine===false){renderOfflineStatus();return {ok:false,left:getQueue().length,offline:true,error:'Výsledky odešleme po připojení.'}}
 if(previewRuntime())await loadRuntimeCapabilities();
 if(GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||(previewRuntime()&&!livePlayerPreview()&&!window.PROPLET_ISOLATED_FAIR_PLAY_PREVIEW&&!window.PROPLET_ARCHIVE_PREVIEW)||new URLSearchParams(location.search).get('tutorial')==='1'){if(getProfile()?.token)await refreshRemoteProfile();syncState={status:'local',error:null,lastAt:null};renderDaily();renderProfile();return {ok:true,left:getQueue().length,preview:true}}
 if(await claimTelemetryAfterAuth()===false)return {ok:false,left:getQueue().length,error:"Převod postupu čeká na spojení se serverem."};
 const p=getProfile();if(!p?.token){syncState={status:'local',error:null,lastAt:null};if(announce)showToast('Nejdřív si ulož hráčský účet.');renderDaily();renderProfile();return {ok:false,left:getQueue().length,error:'Bez hráče'}}
 const scope=p.id,controller=resultQueue(p,scope);if(controller&&controller.getQueue().length){
  syncState={status:'syncing',error:null,lastAt:syncState.lastAt};renderProfile();renderDaily();
  const result=await controller.sync();
  if(!accountProfileMatches(p)){syncState={status:'idle',error:null,lastAt:syncState.lastAt};renderProfile();renderDaily();return {...result,ok:false,stale:true}}
  const refresh=refreshRemoteProfile({throwOnError:result.left===0});
  if(waitForProfile){try{await refresh}catch(e){if(!result.error)result.error=e.message}}else refresh.catch(()=>{});
  if(result.left){syncState={status:'error',error:result.error||'Některé výsledky zůstaly ve frontě',lastAt:syncState.lastAt};if(announce)showToast(`Synchronizace selhala: ${syncState.error}`)}else{syncState={status:'success',error:null,lastAt:new Date().toISOString()};if(announce)showToast(result.quarantined?`Synchronizace opravena: ${countCz(result.quarantined,'zastaralý záznam','zastaralé záznamy','zastaralých záznamů')} bezpečně odložen ✓`:result.sent?`Synchronizováno ${countCz(result.sent,'výsledek','výsledky','výsledků')} ✓`:'Všechno je synchronizované ✓')}
  renderProfile();renderDaily();if(currentScreen==='leaderboard'&&!result.left)renderLeaderboard();return {...result,failedKeys:result.failedKeys||[]};
 }
 const q=getQueue(scope);syncState={status:'syncing',error:null,lastAt:syncState.lastAt};renderProfile();renderDaily();
 if(!q.length){try{await refreshRemoteProfile({throwOnError:true});if(!accountProfileMatches(p)){syncState={status:'idle',error:null,lastAt:syncState.lastAt};renderProfile();renderDaily();return {ok:false,left:0,stale:true}}syncState={status:'success',error:null,lastAt:new Date().toISOString()};if(announce)showToast('Všechno je synchronizované ✓');renderProfile();renderDaily();if(currentScreen==='leaderboard')renderLeaderboard();return {ok:true,left:0}}catch(e){syncState={status:'error',error:e.message,lastAt:syncState.lastAt};if(announce)showToast(`Synchronizace: ${e.message}`);renderProfile();renderDaily();return {ok:false,left:0,error:e.message}}}
 const left=[];let firstError=null,sent=0,quarantined=0;
 for(const r of q){try{const receipt=await api('/api/result',{method:'POST',body:JSON.stringify(queuedResultPayload(r)),authProfile:p});window.PropletArchiveExperience?.resultConfirmed(r,receipt,p);sent++}catch(e){if(Number(e?.status)===409&&e?.message==='IDEMPOTENCY_CONFLICT'){try{if(await reconcileQueuedResult(r,p,scope))continue}catch{}}if(obsoleteQueuedResultError(e)&&quarantineRejectedResult(r,e.message,scope)){quarantined++;continue}left.push(r);if(!firstError)firstError=e.message}}
 saveQueue(left,scope);
 if(!accountProfileMatches(p)){syncState={status:'idle',error:null,lastAt:syncState.lastAt};renderProfile();renderDaily();return {ok:false,left:left.length,error:firstError,stale:true,failedKeys:[...new Set(left.map(r=>r.challengeKey))]}}
 try{await refreshRemoteProfile({throwOnError:left.length===0})}catch(e){if(!firstError)firstError=e.message}
 if(left.length){syncState={status:'error',error:firstError||'Některé výsledky zůstaly ve frontě',lastAt:syncState.lastAt};if(announce)showToast(`Synchronizace selhala: ${syncState.error}`)}else{syncState={status:'success',error:null,lastAt:new Date().toISOString()};if(announce)showToast(quarantined?`Synchronizace opravena: ${countCz(quarantined,'zastaralý záznam','zastaralé záznamy','zastaralých záznamů')} bezpečně odložen ✓`:sent?`Synchronizováno ${countCz(sent,'výsledek','výsledky','výsledků')} ✓`:'Všechno je synchronizované ✓')}
 renderProfile();renderDaily();if(currentScreen==='leaderboard'&&!left.length)renderLeaderboard();return {ok:!left.length,left:left.length,error:firstError,failedKeys:[...new Set(left.map(r=>r.challengeKey))]};
}
function mergeRemoteProgress(rows,scope=playerScope()){
 mergeRemoteTajenkaProgress(rows,scope);
 const state=getState(scope);
 for(const r of rows||[]){
  if(!r?.challengeKey)continue;
  if(r.mode==='daily_special'&&(r.rewardEligible===false||r.official===false||r.challengeKey!==`daily-special:${r.dailyDate}:${r.difficulty}`))continue;
  state.remoteConfirmedChallenges=state.remoteConfirmedChallenges||{};state.remoteConfirmedChallenges[r.challengeKey]=true;
  const old=state.completed[r.challengeKey];
  if(r.mode==='daily_special'&&old&&(old.mode!==r.mode||old.puzzleId!==r.puzzleId||(old.contentHash&&r.contentHash&&old.contentHash!==r.contentHash)))continue;
  if(!old){state.completed[r.challengeKey]={...r,serverConfirmed:true};if(state.inProgress?.[r.challengeKey])delete state.inProgress[r.challengeKey];continue}
  // Aktivní Daily nesmí přepsat opožděná synchronizace archivované desky.
  if(r.mode==='daily'&&r.dailyDate){let activeId=datedDailyController?.cached(r.dailyDate)?.puzzleId;try{activeId=activeId||dailyPuzzleFor(r.dailyDate).id}catch{}if(activeId&&old.puzzleId===activeId&&r.puzzleId!==activeId){old.points=r.points;old.serverConfirmed=true;continue}}
  // Server drží první oficiální dokončení pro Daily i volné úrovně.
  state.completed[r.challengeKey]={...old,...r,serverConfirmed:true};
  if(state.inProgress?.[r.challengeKey])delete state.inProgress[r.challengeKey];
 }
 saveState(state,scope);
}
async function refreshRemoteProfile({throwOnError=false}={}){
 const p=getProfile();if(!p?.token)return null;
 if(accountProgressRequest&&accountProgressRequest.profile.id===p.id&&accountProgressRequest.profile.token===p.token){try{return await accountProgressRequest.promise}catch(e){if(throwOnError)throw e;return null}}
 accountProgressError=false;renderAccountProgressStatus();
 async function loadSnapshot(){
  for(let attempt=0;attempt<2;attempt++){
   try{
    const cachedState=getState(p.id),cachedAt=cachedState?.remoteProgressLoadedAt,validCursor=cachedState.remoteXpCanonicalVersion===1&&typeof cachedAt==='string'&&Number.isFinite(Date.parse(cachedAt));
    const suffix=validCursor?`?since=${encodeURIComponent(cachedAt)}`:'';
    return await api('/api/account/snapshot'+suffix,{authProfile:p});
   }
   catch(e){
    const status=Number(e?.status||0),retryable=!status||status===408||status===425||status===429||status>=500;
    if(attempt||navigator.onLine===false||!retryable||!accountProfileMatches(p))throw e;
    const delay=Math.min(5000,Math.max(1000,Number(e?.retryAfterMs)||0));
    await new Promise(resolve=>setTimeout(resolve,delay));
   }
  }
 }
 const request={profile:p,promise:null};
 request.promise=(async()=>{try{
  const me=await loadSnapshot();
  if(!accountProfileMatches(p))return null;
  if(!Array.isArray(me.completed))throw new Error('Neúplná odpověď postupu');
  mergeRemoteProgress(me.completed||[],p.id);
  const loadedState=getState(p.id),cursor=typeof me.cursor==='string'&&Number.isFinite(Date.parse(me.cursor))?me.cursor:new Date().toISOString();loadedState.remoteProgressLoadedAt=cursor;loadedState.remoteXpCanonicalVersion=1;saveState(loadedState,p.id);
  accountProgressReady=p;accountProgressAuthRequired=false;
  const remoteMode=validSupportMode(me.supportMode)?me.supportMode:(validSupportMode(p.supportMode)?p.supportMode:'none');rememberSupportMode(remoteMode);
  const repairedBoardXp=Number(me.stats?.gen4RewardRepairXp||0)-Number(me.stats?.gen4ReturnBonusAwardedNow||0);if(repairedBoardXp>0){const state=getState();state.gen4XpRepairNotice=true;saveState(state);document.dispatchEvent(new CustomEvent('proplet:gen4-xp-repair'))}
  updateAccountProfile({name:me.name,familyCode:me.familyCode,leagueName:me.leagueName,avatar:me.avatar||p.avatar||'🙂',googleLinked:!!me.googleLinked,googleAvatarUrl:me.googleAvatarUrl||null,useGoogleAvatar:!!me.useGoogleAvatar,supportMode:remoteMode,hasPassword:!!me.hasPassword,stats:me.stats});
  freeOrder().sync().catch(()=>{});
  document.dispatchEvent(new CustomEvent('proplet:profile-refreshed'));
  renderDaily();renderFree();renderProfile();
  return me;
 }catch(e){if(accountProfileMatches(p)){accountProgressError=true;accountProgressAuthRequired=e?.status===401;renderAccountProgressStatus()}throw e}
 finally{if(accountProgressRequest===request)accountProgressRequest=null}
 })();accountProgressRequest=request;
 try{return await request.promise}catch(e){if(throwOnError)throw e;return null}
}


function renderPrivacyActions(){
 const p=getProfile();$('#exportDataBtn')?.classList.toggle('hidden',!p?.token);$('#deleteAccountBtn')?.classList.toggle('hidden',!p?.token);
}
function openSupportReport(){
 $('#supportReportCategory').value='bug';$('#supportReportMessage').value='';$('#supportReportReply').value='';$('#supportReportError').textContent='';$('#supportReportModal').classList.remove('hidden');setTimeout(()=>$('#supportReportMessage')?.focus(),0);
}
async function saveSupportReport(){
 const category=$('#supportReportCategory').value,message=$('#supportReportMessage').value.trim(),reply_to=$('#supportReportReply').value.trim(),button=$('#saveSupportReportBtn');$('#supportReportError').textContent='';
 if(message.length<3){$('#supportReportError').textContent='Napiš prosím aspoň krátce, co se stalo.';return}
 button.disabled=true;button.textContent='Odesílám…';
 try{await api('/api/support-report',{method:'POST',body:JSON.stringify({category,message,reply_to:reply_to||null,page:`${location.pathname}${location.search}`.slice(0,120)})});$('#supportReportModal').classList.add('hidden');showToast('Hlášení dorazilo. Díky, podívám se na něj ✓')}catch(e){$('#supportReportError').textContent=e.message}finally{button.disabled=false;button.textContent='Odeslat hlášení'}
}
async function exportAccountData(){
 const p=getProfile();if(!p?.token){openProfileModal('login');return}
 const button=$('#exportDataBtn');button.disabled=true;button.textContent='Připravuji export…';
 try{const data=await api('/api/account/export'),blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`proplet-data-${pragueDateISO()}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);showToast('Export dat je připravený ✓')}catch(e){showToast(e.message)}finally{button.disabled=false;button.textContent='⬇ Export mých dat'}
}
function openDeleteAccount(){
 const p=getProfile();if(!p?.token){openProfileModal('login');return}$('#deleteAccountConfirm').value='';$('#deleteAccountPassword').value='';$('#deleteAccountError').textContent='';$('#deleteAccountPasswordLabel').classList.toggle('hidden',!p.hasPassword);$('#deleteAccountModal').classList.remove('hidden');setTimeout(()=>$('#deleteAccountConfirm')?.focus(),0);
}
async function deleteAccount(){
 const p=getProfile();if(!p?.token)return;const confirmation=$('#deleteAccountConfirm').value.trim(),password=$('#deleteAccountPassword').value,button=$('#confirmDeleteAccountBtn');$('#deleteAccountError').textContent='';
 if(confirmation.toLocaleUpperCase('cs-CZ')!=='SMAZAT'){ $('#deleteAccountError').textContent='Pro potvrzení napiš přesně SMAZAT.';return }
 if(p.hasPassword&&!password){$('#deleteAccountError').textContent='Zadej také své heslo.';return}
 button.disabled=true;button.textContent='Mažu účet…';const deletedId=p.id;
 try{
  await api('/api/account',{method:'DELETE',body:JSON.stringify({confirmation:'SMAZAT',password:p.hasPassword?password:null})});
  window.PropletSpojky?.removeAccount(deletedId);window.PropletZapletka?.removeAccount(deletedId);window.PropletZapletkaLaunch?.removeAccount(deletedId);window.PropletZapletkaAwards?.removeAccount(deletedId);
  try{const reg=await getPushRegistration(),sub=await reg.pushManager.getSubscription();if(sub)await sub.unsubscribe()}catch{}
  try{const reg=await navigator.serviceWorker?.ready,sub=await reg?.pushManager?.getSubscription?.();if(sub)await sub.unsubscribe()}catch{}
  clearAccountProfile();localStorage.removeItem(scopedStorageKey(STORE_KEY,deletedId));localStorage.removeItem(scopedStorageKey(QUEUE_KEY,deletedId));localStorage.removeItem(scopedStorageKey(REJECTED_QUEUE_KEY,deletedId));localStorage.removeItem(scopedStorageKey(RESCUE_OFFER_KEY,deletedId));tajenkaStorage()?.remove(deletedId);localStorage.removeItem(tajenkaStateKey(deletedId));localStorage.removeItem(ACCOUNT_NUDGE_KEY);localStorage.removeItem(PROGRESS_GUARD_KEY);localStorage.removeItem(PUSH_NUDGE_KEY);localStorage.removeItem(SUPPORT_MODE_KEY);rotateAnonymousId();syncState={status:'idle',error:null,lastAt:null};currentGame=null;stopTimer();$('#deleteAccountModal').classList.add('hidden');updateProfileChip();renderProfile();renderDaily();renderFree();nav('daily',{replace:true});showToast('Účet a serverová data jsou smazaná.');
 }catch(e){$('#deleteAccountError').textContent=e.message}finally{button.disabled=false;button.textContent='Trvale smazat účet'}
}
let reportingClientError=false;
let clientErrorReportingBound=false;
function clientErrorSource(detail){
 const candidates=[];if(detail?.filename)candidates.push([detail.filename,detail.lineno,detail.colno]);
 const stack=String(detail?.stack||detail?.error?.stack||'');
 for(const m of stack.matchAll(/(https?:\/\/[^\s)]+):([0-9]+):([0-9]+)/g))candidates.push([m[1],m[2],m[3]]);
 const frames=[];
 for(const [file,line,column]of candidates){try{const u=new URL(file,location.origin);if(u.origin!==location.origin||u.pathname.length>120||!/^\/(?:app\/)?[A-Za-z0-9_./-]+\.js$/.test(u.pathname)||u.pathname.includes('..'))continue;const l=Number(line),c=Number(column);if(Number.isInteger(l)&&l>0&&l<=1000000&&Number.isInteger(c)&&c>0&&c<=1000000&&!frames.some(f=>f.file===u.pathname&&f.line===l&&f.column===c))frames.push({file:u.pathname,line:l,column:c});if(frames.length===3)break}catch{}}
 return frames.length?{source_file:frames[0].file,source_line:frames[0].line,source_column:frames[0].column,source_frames:frames,source_availability:'available'}:{source_availability:detail?.message==='Script error.'?'opaque':'missing'};
}
function clientErrorHeaders(){
 let captured={};try{captured=analyticsHeaders();
  const trace=currentGame?.starterTrace,flow=currentGame?.firstStepsTelemetry?.provenance?.firstStepsRunId;
  if(trace?.id)captured['X-Proplet-Starter-Run']=trace.id;
  if(flow)captured['X-Proplet-First-Steps-Run']=flow;
 }catch{}
 const release=typeof APP_PREVIEW_RELEASE==='string'?APP_PREVIEW_RELEASE:'legacy',version=release.match(/^proplet-v(\d+\.\d+\.\d+)-/)?.[1]||APP_VERSION;
 const test=captured['X-Proplet-Test']==='1'||new URLSearchParams(location.search).get('tutorial')==='1'||(typeof CONTENT_PREVIEW_DATE!=='undefined'&&!!CONTENT_PREVIEW_DATE)||window.PROPLET_RUNTIME_ENV==='preview';
 return {...captured,'Content-Type':'application/json','X-Proplet-Version':version,'X-Proplet-Client-Release':release,'X-Proplet-Analytics':'2',...(test?{'X-Proplet-Test':'1'}:{})};
}
function reportClientError(code,message,detail){
 if(window.PropletClientDiagnostics?.report)return window.PropletClientDiagnostics.report(code,message,detail,clientErrorHeaders());
 if(reportingClientError||!navigator.onLine)return;reportingClientError=true;
 const headers=clientErrorHeaders();let p;try{p=getProfile();if(p?.token)headers.Authorization=`Bearer ${p.token}`;else headers['X-Proplet-Anon-ID']=getAnonymousId()}catch{}
 const body={code:String(code||'client_error').slice(0,80),message:String(message||'').slice(0,200),route:location.pathname.slice(0,120),client_release:headers['X-Proplet-Client-Release'],client_version:headers['X-Proplet-Version'],reporter_release:APP_PREVIEW_RELEASE,is_test:headers['X-Proplet-Test']==='1',...clientErrorSource(detail)};
 try{return fetch('/api/client-error',{method:'POST',headers,body:JSON.stringify(body),keepalive:true,cache:'no-store'}).catch(()=>{}).finally(()=>{reportingClientError=false})}catch{reportingClientError=false}
}
function bindClientErrorReporting(){
 if(window.PropletClientDiagnostics?.ownsErrorListeners||clientErrorReportingBound)return;
 clientErrorReportingBound=true;
 window.addEventListener('error',e=>reportClientError('window_error',e?.message||'JavaScript error',e));window.addEventListener('unhandledrejection',e=>{const r=e?.reason;reportClientError('unhandled_rejection',r?.message||String(r||'Promise rejection'),r)});
}

let accountUIController=null;
function accountUI(){
 if(accountUIController)return accountUIController;
 const factory=window.PropletAccountUI;if(!factory?.create)throw new Error('Account UI modul není dostupný.');
 accountUIController=factory.create({
  $,$$,api,getProfile,getState,accountProgressAvailable,updateAccountProfile,esc,countCz,czPlural,fmtTime,currentLocalStats,effectiveStats,levelFor,getQueue,
  AVATARS,LEVELS,BADGES,SUPPORT_MODES,renderInstallUI,renderAchievementSummary,renderAchievements,syncAchievementDisclosure,
  toggleProfileAchievementsExpanded:()=>{profileAchievementsExpanded=!profileAchievementsExpanded},focusProfileRoadmap,updatePushUI,
  renderSettings,renderPrivacyActions,getSyncState:()=>syncState,getCurrentScreen:()=>currentScreen,showToast,
  openProfileModal:(...args)=>openProfileModal(...args),syncQueue,openPasswordModal,openSupportModeModal,
  logoutPlayer:(...args)=>logoutPlayer(...args),refreshAdminEntry,reportClientError,renderProfile:(...args)=>renderProfile(...args),
  renderDaily:(...args)=>renderDaily(...args),renderLeaderboard:(...args)=>renderLeaderboard(...args),confirm:message=>confirm(message)
 });
 return accountUIController;
}
function safeGoogleAvatarUrl(value){return accountUI().safeGoogleAvatarUrl(value)}
function profileAvatarMarkup(p,css=''){return accountUI().profileAvatarMarkup(p,css)}
function updateProfileChip(){return accountUI().updateProfileChip()}

function setLeagueCreateMode(mode){leagueCreateMode=mode}
function renderLeaguePinField(){if($('#leaguePinLabel'))$('#leaguePinLabel').classList.add('hidden');if($('#teamPinHelp'))$('#teamPinHelp').classList.add('hidden')}
function loadLeagues(){return accountUI().loadLeagues()}
function setAccountMode(mode){
 accountMode=mode;const create=mode==='create';legacyTeamLogin=false;$('#profileModeLogin').classList.toggle('active',!create);$('#profileModeCreate').classList.toggle('active',create);$('#profileModalTitle').textContent=create?'Ulož si postup':'Přihlásit se';$('#profileModalDesc').textContent=create?'Jméno a heslo stačí. Postup uložíme do cloudu; tým je volitelný a můžeš ho přidat později.':'Stačí jméno a osobní heslo. Tým vybírej jen u staršího účtu, pokud máš v Propletu jmenovce.';$('#saveProfileBtn').textContent=create?'Uložit můj postup':'Přihlásit se';$('#playerPasswordInput').setAttribute('autocomplete',create?'new-password':'current-password');$('#legacyTeamLoginToggle').classList.toggle('hidden',create);$('#leagueChooser').classList.add('hidden');$('#profileFormError').textContent='';
}
async function openProfileModal(mode='login'){
 setAccountMode(mode);$('#profileModal').classList.remove('hidden');const p=getProfile();if(p)$('#playerNameInput').value=p.name||'';$('#playerPasswordInput').value='';$('#playerPasswordInput').type='password';$('#profilePasswordToggle').textContent='👁 Zobrazit heslo';if(mode==='login')loadLeagues();
}
function showDailyAfterRegistration(){
 if(window.PropletFirstSteps?.resumeAfterAuth())return;
 profileModalFromWin=false;profileModalFromNudge=false;pendingPostWinAction=null;accountNudgeStage=0;
 ['#profileModal','#winModal','#accountNudgeModal'].forEach(id=>$(id)?.classList.add('hidden'));
 nav('daily',{replace:true});
}
async function saveNewProfile(){
 const authAction=accountMode,offerInstallAfterCreate=authAction==='create'&&!profileModalFromNudge&&!profileModalFromWin;
 const name=$('#playerNameInput').value.trim(),password=$('#playerPasswordInput').value;$('#profileFormError').textContent='';if(!name||!password){$('#profileFormError').textContent='Vyplň jméno a heslo.';return}if(password.length<8){$('#profileFormError').textContent='Heslo musí mít alespoň 8 znaků.';return}
 try{
  const endpoint=accountMode==='create'?'/api/player':'/api/login-integrity',family_code=accountMode==='login'&&legacyTeamLogin?normalizeLeagueCode($('#leagueSelect').value):null,body=accountMode==='create'?{name,password,inviteCode:window.PropletReferrals?.pendingCode()||undefined}:{name,password,family_code},selectedBeforeAuth=localSupportMode(),anonId=getAnonymousId(),profile=await api(endpoint,{method:'POST',body:JSON.stringify(body),headers:authAction==='create'?window.PropletFirstSteps?.authHeaders():{}});
  window.PropletFirstSteps?.captureAccount(profile.id);
  window.PropletMarketing?.registration({id:profile.id,accountCreated:authAction==='create'&&profile.accountCreated===true});
  try{await currentGame?.finishTelemetryPromise}catch{}
  pauseGameClock('login');
  if(currentGame?.fairPlay)await fairPlay().pause(currentGame);
  const serverMode=validSupportMode(profile.supportMode)?profile.supportMode:'none';acceptAccountProfile({id:profile.id,name:profile.name,familyCode:profile.familyCode||null,leagueName:profile.leagueName||null,avatar:profile.avatar||'🙂',googleLinked:!!profile.googleLinked,googleAvatarUrl:profile.googleAvatarUrl||null,useGoogleAvatar:!!profile.useGoogleAvatar,supportMode:serverMode,token:profile.token,hasPassword:!!profile.hasPassword,freeOrderNewAccount:profile.freeOrderNewAccount===true,stats:profile.stats});rememberSupportMode(serverMode);
  if(accountMode==='create'&&selectedBeforeAuth)try{await persistSupportMode(selectedBeforeAuth)}catch{}
  await claimTelemetryAfterAuth(anonId);
  trackProductEvent('account_authenticated');trackProductEvent(authAction==='create'?'account_created':'account_logged_in');if(profileModalFromNudge&&accountNudgeStage)trackProductEvent(`account_nudge_${accountNudgeStage}_authenticated`);if(profileModalFromWin)trackProductEvent('win_account_cta_authenticated');$('#profileModal').classList.add('hidden');await syncQueue({announce:true});updateProfileChip();renderProfile();renderDaily();renderFree();renderLeaderboard();if(window.PropletFirstSteps?.resumeAfterAuth())return;if(authAction==='create'){showDailyAfterRegistration();if(offerInstallAfterCreate)setTimeout(()=>maybeOfferInstallNudge(null,'account'),320)}else if(profileModalFromWin){restoreWinAfterAccountModal();await refreshWinLeaderboardAfterAuth()}else if(profileModalFromNudge)resumeAfterAccountNudge();else if(offerInstallAfterCreate)setTimeout(()=>maybeOfferInstallNudge(null,'account'),320);
 }catch(e){window.PropletFirstSteps?.authOutcome('failed',navigator.onLine?'request':'offline');$('#profileFormError').textContent=e.message}
}
function toggleLegacyTeamLogin(){legacyTeamLogin=!legacyTeamLogin;$('#leagueChooser').classList.toggle('hidden',!legacyTeamLogin);$('#legacyTeamLoginToggle').textContent=legacyTeamLogin?'Skrýt výběr týmu':'Mám starší účet v týmu';if(legacyTeamLogin)loadLeagues()}
function setTeamMembershipMode(mode){return accountUI().setTeamMembershipMode(mode)}
function openTeamMembershipModal(){return accountUI().openTeamMembershipModal()}
function saveTeamMembership(){return accountUI().saveTeamMembership()}
function openPasswordModal(){
 $('#passwordFormError').textContent='';$('#setPasswordInput').value='';$('#setPasswordConfirmInput').value='';$('#setPasswordInput').type='password';$('#setPasswordConfirmInput').type='password';$('#setPasswordToggle').textContent='👁 Zobrazit heslo';$('#passwordModal').classList.remove('hidden');
}
async function savePassword(){
 const password=$('#setPasswordInput').value,confirm=$('#setPasswordConfirmInput').value;$('#passwordFormError').textContent='';
 if(password.length<8){$('#passwordFormError').textContent='Heslo musí mít alespoň 8 znaků.';return}
 if(password!==confirm){$('#passwordFormError').textContent='Hesla se neshodují.';return}
 try{
  await api('/api/password',{method:'POST',body:JSON.stringify({password})});
  updateAccountProfile({hasPassword:true});$('#passwordModal').classList.add('hidden');showToast('Heslo nastaveno. Teď se můžeš přihlásit i na jiném zařízení ✓');renderProfile();
 }catch(e){$('#passwordFormError').textContent=e.message}
}

const adminAccessCache=new Map();
let adminEntryPromise=null,adminEntryPromiseProfile=null;
function renderAdminEntryAccess(allowed){$('#adminEntryBtn')?.classList.toggle('hidden',!allowed)}
async function refreshAdminEntry(){
 const p=getProfile();
 if(currentScreen!=='profile'||!p?.token){renderAdminEntryAccess(false);return}
 if(adminAccessCache.has(p.id)){renderAdminEntryAccess(adminAccessCache.get(p.id));return}
 if(adminEntryPromise&&adminEntryPromiseProfile===p.id){await adminEntryPromise;renderAdminEntryAccess(!!adminAccessCache.get(p.id));return}
 adminEntryPromiseProfile=p.id;
 adminEntryPromise=api('/api/admin/me').then(()=>true).catch(()=>false).then(allowed=>{adminAccessCache.set(p.id,allowed);return allowed}).finally(()=>{adminEntryPromise=null;adminEntryPromiseProfile=null});
 const allowed=await adminEntryPromise;if(getProfile()?.id===p.id)renderAdminEntryAccess(allowed);
}

function renderProfile(options){return accountUI().renderProfile(options)}
function supportOutcomeHtml(mode,compact=false){const cfg=SUPPORT_MODES[mode]||SUPPORT_MODES.none;if(compact){if(!cfg.seconds)return '<strong>Pomocník nic sám nenabídne.</strong>Nápověda zůstane vždy po ruce.';return `<strong>Po ${cfg.seconds} s bez nového slova nabídne pomoc.</strong>Bez souhlasu nic neukáže.`}if(!cfg.seconds)return '<strong>Pomocník ti pomoc sám nenabídne.</strong>Tlačítko Nápověda zůstane během hry kdykoli dostupné.';return `<strong>Po ${cfg.seconds} sekundách bez nového slova nabídne malé postrčení.</strong>Když souhlasíš, ukáže startovní políčko, první písmeno a délku jednoho slova. Bez souhlasu neukáže nic.`}
function supportChoicesHtml(context='onboard'){const compact=context==='onboard';return Object.entries(SUPPORT_MODES).map(([mode,cfg])=>`<button class="support-choice" data-${context}-support="${mode}"><span>${cfg.icon}</span><div><strong>${cfg.label}${compact&&cfg.seconds?` (${cfg.seconds} s)`:''}</strong>${compact?'':`<small>${cfg.seconds?`po ${cfg.seconds} sekundách`:'sám se neozve'}</small>`}</div></button>`).join('')}
function renderSupportChoice(rootSelector,mode,outcomeSelector,compact=false){$(`${rootSelector}`)?.querySelectorAll('.support-choice').forEach(b=>b.classList.toggle('selected',(b.dataset.supportMode||b.dataset.onboardSupport)===mode));const outcome=$(outcomeSelector);if(outcome)outcome.innerHTML=supportOutcomeHtml(mode,compact)}
async function persistSupportMode(mode){
 if(!validSupportMode(mode))throw new Error('Neplatné nastavení Pomocníka');rememberSupportMode(mode);const p=getProfile();if(!p?.token)return mode;const previous=validSupportMode(p.supportMode)?p.supportMode:'none';updateAccountProfile({supportMode:mode});
 try{const r=await api('/api/support-mode',{method:'POST',body:JSON.stringify({support_mode:mode})});const saved=validSupportMode(r.supportMode)?r.supportMode:mode;rememberSupportMode(saved);updateAccountProfile({supportMode:saved});return saved}catch(e){rememberSupportMode(previous);updateAccountProfile({supportMode:previous});throw e}
}
function selectSupportModeDraft(mode){if(!validSupportMode(mode))return;supportModeDraft=mode;renderSupportChoice('#supportModeModal',mode,'#supportModeOutcome')}
function openSupportModeModal(){
 const p=getProfile();if(!p?.token){openProfileModal('create');return}supportModeDraft=supportMode();renderSupportChoice('#supportModeModal',supportModeDraft,'#supportModeOutcome');$('#supportModeModal').classList.remove('hidden');
}
async function saveSupportMode(){try{const mode=await persistSupportMode(supportModeDraft);$('#supportModeModal').classList.add('hidden');renderProfile();showToast(`Pomocník: ${SUPPORT_MODES[mode].label} ✓`)}catch(e){showToast(e.message)}}
function supportMode(){const local=localSupportMode(),profile=getProfile()?.supportMode;return local||validSupportMode(profile)&&profile||'none'}
function helperThreshold(){return SUPPORT_MODES[supportMode()]?.idleMs||0}
async function sendHelperEvent(eventType){
 if(currentGame?.tajenkaReview||currentGame?.mode==='playtest'||currentGame?.mode==='otisky')return;
 const g=currentGame;if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||!g||g.mode==='rescue'||g.mode==='starter')return;
 const elapsed=Math.max(0,Math.round(gameElapsed(g))),idle=Math.max(0,Math.round(performance.now()-(g.lastProgressAt||g.start)));
 try{await api('/api/helper-event',{method:'POST',body:JSON.stringify({attempt_id:g.attemptId,puzzle_id:g.puzzle.id,challenge_key:challengeKey(g.mode,g.puzzle,g.dailyDate),event_type:eventType,support_mode:supportMode(),elapsed_ms:elapsed,idle_ms:idle,found_words:g.found.length,total_words:g.puzzle.answers.length})})}catch{}
}
async function sendHintEvent(level,source='manual',complimentary=false){
 if(currentGame?.tajenkaReview||currentGame?.mode==='playtest'||currentGame?.mode==='otisky')return;
 const g=currentGame;if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW||!g||g.mode==='rescue'||g.mode==='starter')return;
 try{await api('/api/hint-event',{method:'POST',body:JSON.stringify({attempt_id:g.attemptId,puzzle_id:g.puzzle.id,challenge_key:challengeKey(g.mode,g.puzzle,g.dailyDate),hint_level:level,source,support_mode:supportMode(),complimentary:!!complimentary,elapsed_ms:Math.max(0,Math.round(gameElapsed(g))),found_words:g.found.length,total_words:g.puzzle.answers.length})})}catch{}
}
function maybeOfferHelper(){
 const g=currentGame,threshold=helperThreshold();
 if(!g||g.finished||g.mode==='rescue'||g.mode==='starter'||!threshold||g.helperOffered||g.dragging||document.hidden||openTransientModal())return;
 const idle=performance.now()-(g.lastProgressAt||g.start);
 if(idle<threshold)return;
 g.helperOffered=true;saveGameProgress();sendHelperEvent('offered');$('#helperOfferText').textContent=g.mode==='tajenka'?'Ukážu ti vodítko k jednomu slovu.':'Ukážu ti začátek jednoho slova.';$('#helperOfferModal').classList.remove('hidden');
}
function acceptHelperOffer(){
 const g=currentGame;if(!g)return;$('#helperOfferModal').classList.add('hidden');g.nextHintSource='helper';sendHelperEvent('accepted');applySmartHint(1);
}
function dismissHelperOffer(){
 const g=currentGame;if(!g)return;$('#helperOfferModal').classList.add('hidden');sendHelperEvent('dismissed');g.lastProgressAt=performance.now(); // znovu už v tomto pokusu nenabízíme
}

function saveAvatar(avatar){return accountUI().saveAvatar(avatar)}
function saveGoogleAvatar(){return accountUI().saveGoogleAvatar()}
function openTeamPinModal(){return accountUI().openTeamPinModal()}
function saveTeamPin(){return accountUI().saveTeamPin()}
async function logoutPlayer(){
 const p=getProfile();if(!p)return;const q=getQueue();if(q.length&&navigator.onLine)await syncQueue({announce:false});if(getQueue().length&&!confirm('Některé výsledky ještě čekají na synchronizaci. Opravdu se chceš odhlásit?'))return;
 pauseGameClock('logout');
 if(currentGame?.fairPlay)await fairPlay().pause(currentGame);
 // Web Push je subscription zařízení. Při střídání hráčů ji odpojíme od starého profilu,
 // aby nový hráč nedostával připomínky podle cizí Denní výzvy.
 try{const reg=await getPushRegistration(),sub=await reg.pushManager.getSubscription();if(sub){try{await api('/api/push/unsubscribe',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint})})}catch{}await sub.unsubscribe()}}catch{}
 try{await api('/api/logout',{method:'POST'})}catch{}
 clearAccountProfile();rotateAnonymousId();localStorage.removeItem(ACCOUNT_NUDGE_KEY);localStorage.removeItem(PROGRESS_GUARD_KEY);localStorage.removeItem(PUSH_NUDGE_KEY);localStorage.removeItem(SUPPORT_MODE_KEY);localStorage.removeItem(scopedStorageKey(STORE_KEY,'guest'));localStorage.removeItem(scopedStorageKey(QUEUE_KEY,'guest'));tajenkaStorage()?.remove('guest');window.PropletZapletka?.removeAccount('guest');window.PropletZapletkaLaunch?.removeAccount('guest');window.PropletZapletkaAwards?.removeAccount('guest');localStorage.removeItem(tajenkaStateKey('guest'));syncState={status:'idle',error:null,lastAt:null};currentGame=null;stopTimer();updateProfileChip();renderProfile();renderDaily();renderFree();showToast(`${p.name} je odhlášený. Teď může hrát někdo další.`);nav('daily',{replace:true});
}

function renderSettings(){
 const s=getSettings(),supported=typeof navigator.vibrate==='function',wakeSupported=!!navigator.wakeLock?.request;
 renderThemeSettings();
 const toggle=(id,label,on,available=true)=>{
  const el=$(id);if(!el)return;
  if(el.textContent!==label)el.textContent=label;
  el.classList.add('settings-switch');el.classList.toggle('on',!!on&&available);
  el.setAttribute('role','switch');el.setAttribute('aria-checked',String(!!on&&available));el.disabled=!available;
  el.title=available?'':'Toto zařízení funkci nepodporuje.';
 };
 const systemReducesMotion=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const animate=s.gameMotion!==false&&!systemReducesMotion;
 const motionState=animate?'on':'off';
 if(document.documentElement.dataset.gameMotion!==motionState)document.documentElement.dataset.gameMotion=motionState;
 toggle('#gameMotionToggle',systemReducesMotion?'Herní animace vypnuté systémem':'Herní animace',animate,!systemReducesMotion);
 if(systemReducesMotion&&$('#gameMotionToggle'))$('#gameMotionToggle').title='Podle nastavení pohybu v zařízení.';
 toggle('#soundToggle','Zvuk',s.sound);
 toggle('#hapticToggle',supported?'Vibrace':'Vibrace — nepodporovány',s.haptics,supported);
 toggle('#wakeLockToggle',wakeSupported?'Nezhasínat displej při hraní':'Nezhasínat displej — nepodporováno',s.wakeLock,wakeSupported);
 const test=$('#hapticTestBtn');if(test){test.disabled=!supported||!s.haptics;const label=supported?'Otestovat vibrace':'Vibrace nejsou podporovány';if(test.textContent!==label)test.textContent=label}
}
function esc(s){return String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}

async function ensureRankingProfileState(){
 const p=getProfile();if(!p?.token)return p;
 if(Object.prototype.hasOwnProperty.call(p,'publicRankings'))return p;
 try{const fresh=await api('/api/me');updateAccountProfile({...fresh,token:p.token});return getProfile()}catch{return p}
}
function renderRankingPrivacyNote(){
 return rankingsOrchestration().renderRankingPrivacyNote();
}
function openRankingPrivacyModal(){
 return rankingsOrchestration().openRankingPrivacyModal();
}
async function saveRankingVisibility(enabled){
 return rankingsOrchestration().saveRankingVisibility(enabled);
}
function maybeShowRankingPrivacyNotice(){return rankingsOrchestration().maybeShowRankingPrivacyNotice?.()}

function renderLeaderboard(){return rankingsOrchestration().renderLeaderboard()}
function rankingRows(data,scope){return rankingsOrchestration().rankingRows(data,scope)}
function rankingRankBadge(rank){return rankingsOrchestration().rankingRankBadge(rank)}
function renderXpRanking(data){return rankingsOrchestration().renderXpRanking(data)}
function renderDailyRanking(data){return rankingsOrchestration().renderDailyRanking(data)}
function renderRankingTeamCard(){
 return rankingsOrchestration().renderRankingTeamCard();
}

async function renderGlobalLeague(){
 const list=$('#globalLeagueList'),status=$('#globalLeagueStatus');list.innerHTML='<div class="gate card">Načítám Ligu týmů…</div>';status.innerHTML='';
 try{
  const data=await api(`/api/family-league?week_offset=${globalWeekOffset}`);globalLeagueData=data;
  $('#globalLeagueWeekMeta').textContent=`${formatDateCZ(data.weekStart)} – ${formatDateCZ(data.weekEnd)}`;
  const my=data.myFamily,p=getProfile();
  if(my){
   if(my.enabled){status.innerHTML=`<div class="card my-family-world"><div><span class="eyebrow">TVŮJ TÝM</span><strong>${esc(my.publicName)}</strong><small>${my.eligible?(my.rank?`${my.rank}. místo - ${Math.round(my.score)} / 700 bodů`:'Tento týden zatím bez bodů'):'Tým je připravený hrát Ligu týmů.'}</small></div><button id="editFamilyWorldBtn" class="secondary-btn">Upravit</button></div>`}
   else{status.innerHTML=`<div class="card global-optin-card"><div><span class="eyebrow">VÁŠ TÝM JE ZATÍM V HLEDIŠTI</span><strong>Pošlete ${esc(my.leagueName)} do Ligy týmů?</strong><small>Veřejně bude vidět jen zvolený název týmu a společné skóre.</small></div><button id="joinFamilyWorldBtn" class="primary-btn">Zapojit tým 🌍</button></div>`}
  }else if(p?.token&&!p?.familyCode){status.innerHTML='<div class="card global-optin-card"><div><strong>Účet máš. Chybí jen tým.</strong><small>Přidej rodinu nebo partu, pokud chcete soutěžit společně.</small></div><button id="globalTeamBtn" class="secondary-btn">Přidat tým</button></div>'}else if(!p?.token){status.innerHTML='<div class="card global-optin-card"><div><strong>Chceš zapojit vlastní rodinu?</strong><small>Ulož si účet. Samotné pořadí si můžeš prohlížet i bez něj.</small></div><button id="globalLoginBtn" class="secondary-btn">Uložit postup</button></div>'}
  const rows=data.standings||[];
  if(!rows.length){list.innerHTML='<div class="gate card"><strong>Startovní rošt je zatím prázdný.</strong><p class="muted">První rodina, která se přihlásí, bere dočasně zlato. 😄</p></div>'}
  else list.innerHTML=rows.map(r=>`<div class="leader-row family-world-row ${r.isMine?'me':''}"><div class="leader-rank">${r.rank===1?'🥇':r.rank===2?'🥈':r.rank===3?'🥉':r.rank+'.'}</div><div class="leader-name"><strong>${esc(r.name)}</strong><small>${window.PropletRankings.teamMemberCount(r.memberCount||0)}, hráno ${r.daysPlayed}/7 dní</small></div><div class="leader-score"><strong>${Math.round(r.score)}</strong><small>/ 700</small></div></div>`).join('');
  setTimeout(()=>{if($('#editFamilyWorldBtn'))$('#editFamilyWorldBtn').onclick=openFamilyLeagueModal;if($('#joinFamilyWorldBtn'))$('#joinFamilyWorldBtn').onclick=openFamilyLeagueModal;if($('#globalTeamBtn'))$('#globalTeamBtn').onclick=openTeamMembershipModal;if($('#globalLoginBtn'))$('#globalLoginBtn').onclick=()=>openProfileModal('create')},0);
 }catch(e){list.innerHTML=`<div class="gate card"><strong>Liga týmů je zrovna mimo hřiště.</strong><p class="muted">${esc(e.message)}</p></div>`}
}
function openFamilyLeagueModal(){return accountUI().openFamilyLeagueModal()}
function saveFamilyLeagueSettings(enabled){return accountUI().saveFamilyLeagueSettings(enabled)}
function leaveCurrentTeam(){return accountUI().leaveCurrentTeam()}

async function sendPuzzleFeedback(kind,{rating=null,word=null,note=null}={}){
 const g=currentGame;if(!g?.puzzle||g.mode==='rescue')throw new Error('Tuhle úlohu teď nejde hodnotit.');if(CONTENT_PREVIEW_DATE||GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW)throw new Error('V read-only preview hodnocení neodesíláme.');
 return api('/api/feedback',{method:'POST',body:JSON.stringify({puzzle_id:g.puzzle.id,challenge_key:challengeKey(g.mode,g.puzzle,g.dailyDate),kind,rating,word,note})});
}
async function rateDifficulty(rating,btn){
 try{await sendPuzzleFeedback('difficulty',{rating});$$('[data-difficulty-rating]').forEach(b=>b.classList.toggle('selected',b===btn));winFeedbackSent=true;showToast('Díky — pomáháš kalibrovat obtížnost ✓')}catch(e){showToast(e.message)}
}
function openWordReport(){
 const g=currentGame;if(!g?.puzzle)return;const select=$('#reportWordSelect');select.innerHTML=g.puzzle.answers.map(a=>`<option value="${esc(a.word)}">${esc(a.word)}</option>`).join('');$('#reportWordNote').value='';$('#wordReportError').textContent='';$('#wordReportModal').classList.remove('hidden');
}
async function saveWordReport(){
 const word=$('#reportWordSelect').value,note=$('#reportWordNote').value.trim();$('#wordReportError').textContent='';try{await sendPuzzleFeedback('word',{word,note});$('#wordReportModal').classList.add('hidden');showToast('Díky. Slovo je nahlášené ✓')}catch(e){$('#wordReportError').textContent=e.message}
}
function renderWinFeedback(){
 const g=currentGame,show=!!g?.finished&&g.mode!=='rescue'&&!g.postStarterWarmup;$('#winDifficultyFeedback')?.classList.toggle('hidden',!show);$('#reportWordBtn')?.classList.toggle('hidden',!show);$$('[data-difficulty-rating]').forEach(b=>b.classList.remove('selected'));winFeedbackSent=false;
}
function qaFlagLabel(flag){return flag==='too_hard'?'🔴 příliš těžká':flag==='too_easy'?'🟠 příliš lehká':flag==='watch'?'🟡 sledovat':'🟢 OK'}
function qaFmtPct(v){return v==null?'—':`${Math.round(Number(v)*100)} %`}
async function maybeOpenQaDashboard(){
 if(new URLSearchParams(location.search).get('qa')!=='1')return;
 location.replace('/admin');return;
 let root=document.getElementById('qaDashboard');if(!root){root=document.createElement('div');root.id='qaDashboard';root.className='qa-dashboard';document.body.appendChild(root)}
 const p=getProfile();if(!p?.token){root.innerHTML=`<div class="qa-shell"><div class="qa-head"><div><span class="eyebrow">INTERNÍ QA</span><h1>Proplet Quality</h1></div><button id="qaClose">×</button></div><div class="card qa-gate"><strong>Nejdřív se přihlas.</strong><p class="muted">Dashboard používá jen agregovaná data, ale není veřejný.</p><button id="qaLogin" class="primary-btn">Přihlásit hráče</button></div></div>`;document.getElementById('qaClose').onclick=()=>root.remove();document.getElementById('qaLogin').onclick=()=>openProfileModal('login');return}
 root.innerHTML=`<div class="qa-shell"><div class="qa-head"><div><span class="eyebrow">INTERNÍ QA · v2</span><h1>Proplet Quality</h1><p>Načítám první pokusy, nápovědy a Pomocníka…</p></div><button id="qaClose">×</button></div><div class="qa-loading card">Počítám data…</div></div>`;document.getElementById('qaClose').onclick=()=>root.remove();
 try{
  const [r,h]=await Promise.all([api('/api/quality-report'),api('/api/quality-history').catch(()=>({snapshots:[]}))]);const s=r.summary||{},hs=r.hints||{},helper=r.helper||{},funnel=r.funnel||{},dist=hs.firstAttemptDistribution||{},rows=r.rows||[],prior=r.priorities||[];
  const top=rows.filter(x=>x.starts>=5).slice().sort((a,b)=>Math.abs(b.difficultyIndex||0)-Math.abs(a.difficultyIndex||0)).slice(0,18);
  const modes=helper.bySupportMode||{};
  root.querySelector('.qa-shell').innerHTML=`<div class="qa-head"><div><span class="eyebrow">INTERNÍ QA · v2</span><h1>Proplet Quality</h1><p>${r.firstAttempts||0} prvních pokusů · ${r.registeredFirstAttempts||0} hráči + ${r.anonymousFirstAttempts||0} anonymní · ${r.puzzlesMeasured||0} puzzle</p></div><button id="qaClose">×</button></div>
  <div class="qa-kpis"><div class="card"><b>${s.tooHard||0}</b><span>příliš těžké</span></div><div class="card"><b>${s.tooEasy||0}</b><span>příliš lehké</span></div><div class="card"><b>${s.watch||0}</b><span>watchlist</span></div><div class="card"><b>${s.reliable||0}</b><span>20+ pokusů</span></div></div>
  <section class="card qa-section"><span class="eyebrow">ANONYMNÍ FUNNEL</span><h2>První kontakt s Propletem</h2><div class="qa-mini"><span><b>${funnel.app_open||0}</b><small>otevřelo appku</small></span><span><b>${funnel.onboarding_started||0}</b><small>začalo tutorial</small></span><span><b>${funnel.onboarding_completed||0}</b><small>dokončilo tutorial</small></span><span><b>${funnel.starter_completed||0}</b><small>dokončilo první hru</small></span><span><b>${funnel.account_authenticated||0}</b><small>přihlásilo účet</small></span></div><p class="muted compact">Účet celkem: nabídka ${funnel.account_nudge_shown||0} · autentizace ${funnel.account_authenticated||0}<br>1. nabídka ${funnel.account_nudge_1_shown||0} → ${funnel.account_nudge_1_authenticated||0} účtů · 2. ${funnel.account_nudge_2_shown||0} → ${funnel.account_nudge_2_authenticated||0} · 3. ${funnel.account_nudge_3_shown||0} → ${funnel.account_nudge_3_authenticated||0}</p></section>
  <div class="qa-grid"><section class="card qa-section"><div class="section-head"><div><span class="eyebrow">NÁPOVĚDY</span><h2>Jak se používají</h2></div></div><div class="qa-mini"><span><b>${hs.events||0}</b><small>událostí</small></span><span><b>${qaFmtPct(hs.firstAttemptHintRate)}</b><small>1. pokus s hintem</small></span><span><b>${hs.medianFirstHintMs?fmtTime(hs.medianFirstHintMs):'—'}</b><small>medián 1. hintu</small></span><span><b>${hs.complimentary||0}</b><small>bonusových</small></span></div><p class="muted compact">Bez hintu ${dist['0']||0} · 1 hint ${dist['1']||0} · 2 hinty ${dist['2']||0} · 3+ ${dist['3plus']||0}</p><p class="muted compact">Úroveň 1: ${hs.byLevel?.['1']||0} · 2: ${hs.byLevel?.['2']||0} · 3: ${hs.byLevel?.['3']||0}</p></section>
  <section class="card qa-section"><div class="section-head"><div><span class="eyebrow">POMOCNÍK</span><h2>Reakce hráčů</h2></div></div><div class="qa-mini"><span><b>${helper.offers||0}</b><small>nabídek</small></span><span><b>${helper.accepted||0}</b><small>přijato</small></span><span><b>${qaFmtPct(helper.acceptRate)}</b><small>accept rate</small></span><span><b>${helper.medianOfferIdleMs?fmtTime(helper.medianOfferIdleMs):'—'}</b><small>čas zaseknutí</small></span></div><p class="muted compact">🐣 ${modes.beginner?.offers||0}/${modes.beginner?.accepted||0} · 🧒 ${modes.younger?.offers||0}/${modes.younger?.accepted||0} · 🎒 ${modes.older?.offers||0}/${modes.older?.accepted||0}</p></section></div>
  <section class="card qa-section"><div class="section-head"><div><span class="eyebrow">OUTLIERY</span><h2>Co stojí za kontrolu</h2></div><button id="qaCopy" class="secondary-btn">📋 Kopírovat shrnutí</button></div><div class="qa-table">${top.length?top.map(x=>`<div class="qa-row"><div><strong>${esc(x.puzzleId)}</strong><small>${esc(DIFF[x.difficulty]?.label||x.difficulty)} · ${x.starts} prvních pokusů</small></div><b class="qa-index ${x.flag||''}">${x.difficultyIndex==null?'—':Number(x.difficultyIndex).toFixed(2)}</b><span>${qaFlagLabel(x.flag)}</span><small>${x.medianMs?fmtTime(x.medianMs):'—'} · dokončeno ${qaFmtPct(x.completionRate)} · nápovědy ${x.avgHints??'—'} · čistě ${qaFmtPct(x.cleanRate)} · hodnocení ${x.difficultyRating??'—'}</small></div>`).join(''):'<div class="qa-empty">Zatím málo dat. To je v playtestu normální.</div>'}</div></section>
  <section class="card qa-section"><span class="eyebrow">HISTORIE</span><h2>Týdenní snapshoty</h2><p class="muted">${(h.snapshots||[]).length?`${h.snapshots.length} uložených týdnů. Nejnovější: ${esc(h.snapshots[0].week_start||'')}`:'První snapshot se uloží automaticky v pondělí.'}</p></section>`;
  root.querySelector('#qaClose').onclick=()=>root.remove();root.querySelector('#qaCopy').onclick=async()=>{const lines=[`Proplet QA v2 — ${r.firstAttempts||0} prvních pokusů (${r.registeredFirstAttempts||0} přihlášených + ${r.anonymousFirstAttempts||0} anonymních)`,`Funnel: open ${funnel.app_open||0}, tutorial ${funnel.onboarding_completed||0}, účet ${funnel.account_authenticated||0}`,`Alerty: těžké ${s.tooHard||0}, lehké ${s.tooEasy||0}, watch ${s.watch||0}`,`Hint rate: ${qaFmtPct(hs.firstAttemptHintRate)}, medián prvního hintu ${hs.medianFirstHintMs?fmtTime(hs.medianFirstHintMs):'—'}`,`Pomocník: ${helper.offers||0} nabídek, ${helper.accepted||0} přijato (${qaFmtPct(helper.acceptRate)})`,...prior.slice(0,12).map(x=>`${x.puzzleId} ${x.difficultyIndex}: ${x.flag} · n=${x.starts}`)];try{await navigator.clipboard.writeText(lines.join('\n'));showToast('QA shrnutí je ve schránce ✓')}catch{}};
 }catch(e){root.querySelector('.qa-loading').innerHTML=`<strong>QA dashboard se nenačetl.</strong><p class="muted">${esc(e.message)}</p>`}
}

function canAutomaticallyUpdate(){
 return currentScreen!=='game'&&currentScreen!=='spojky'&&currentScreen!=='zapletka'&&document.visibilityState==='visible'&&navigator.onLine!==false&&!openTransientModal()&&!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]');
}
function automaticUpdateAttempt(targetVersion){
 try{
  const raw=sessionStorage.getItem(`proplet-auto-update-${targetVersion}`);
  // The previous marker recorded a reload attempt, not a confirmed update.
  if(raw==='1')return {attempts:1,nextAttemptAt:0};
  const state=JSON.parse(raw||'null');
  if(Number.isInteger(state?.attempts)&&state.attempts>=1&&state.attempts<=3&&Number.isFinite(state.nextAttemptAt)&&state.nextAttemptAt>=0)return state;
 }catch{}
 return {attempts:0,nextAttemptAt:0};
}
function confirmAutomaticUpdate(targetVersion=APP_PREVIEW_RELEASE){
 // Use the release embedded in the executing app, never freshly fetched metadata.
 if(!targetVersion||targetVersion!==APP_PREVIEW_RELEASE)return false;
 try{sessionStorage.removeItem(`proplet-auto-update-${targetVersion}`)}catch{}
 runtimeUpdateRequired=false;automaticUpdateTarget='';
 return true;
}
function showAutomaticUpdateFailure(){
 const banner=$('#updateBanner'),label=banner?.querySelector('span'),button=$('#applyUpdateBtn');
 if(label)label.textContent='Automatická aktualizace se nezdařila. Zkus ji prosím znovu.';
 if(button){button.disabled=false;button.textContent='Aktualizovat'}
 banner?.classList.remove('hidden');
}
function scheduleAutomaticUpdate(targetVersion='',delay=1500){
 runtimeUpdateRequired=true;
 if(targetVersion)automaticUpdateTarget=targetVersion;
 $('#updateBanner')?.classList.add('hidden');
 if(automaticUpdateTimer!==null||runtimeRecoveryBusy)return;
 automaticUpdateTimer=setTimeout(()=>{
  automaticUpdateTimer=null;
  if(!canAutomaticallyUpdate()){scheduleAutomaticUpdate();return}
  recoverRuntimeUpdate({automatic:true,targetVersion:automaticUpdateTarget});
 },delay);
}
function showUpdateBanner(worker,message='✨ Je připravená nová verze Propletu.',action='Aktualizovat'){
 if(worker)pendingSW=worker;
 if(!canonicalUpdateTarget){scheduleAutomaticUpdate();return}
 const banner=$('#updateBanner'),label=banner?.querySelector('span'),button=$('#applyUpdateBtn');
 if(label)label.textContent=message;if(button){button.disabled=false;button.textContent=action}banner?.classList.remove('hidden');
}
async function recoverRuntimeUpdate({automatic=false,targetVersion='',forceReload=false}={}){
 if(automatic&&!canAutomaticallyUpdate()){scheduleAutomaticUpdate(targetVersion);return}
 if(runtimeRecoveryBusy)return;runtimeRecoveryBusy=true;
 if(automatic){
  try{
   const response=await fetch(`/sw.js?auto_update=${Date.now()}`,{cache:'no-store'});
   if(!response.ok)throw new Error('Update unavailable');
   const source=await response.text();
   targetVersion=source.match(/SHELL_CACHE\s*=\s*['"]([^'"]+)['"]/)?.[1];
   if(!targetVersion)throw new Error('Update release missing');
  }catch{runtimeRecoveryBusy=false;scheduleAutomaticUpdate(targetVersion,15000);return}
 }
 const button=$('#applyUpdateBtn');if(button){button.disabled=true;button.textContent='Aktualizuji…'}
 const automaticKey=targetVersion?`proplet-auto-update-${targetVersion}`:'';
 // A current app marker does not prove the contract of its cached modules.
 // Only an explicit module-repair action may reload that same release.
 if(automatic&&!forceReload&&confirmAutomaticUpdate(targetVersion)){runtimeRecoveryBusy=false;return}
 const attempt=automaticUpdateAttempt(targetVersion);
 if(automatic&&attempt.attempts>=3){runtimeRecoveryBusy=false;showAutomaticUpdateFailure();return}
 if(automatic&&attempt.nextAttemptAt>Date.now()){
  runtimeRecoveryBusy=false;scheduleAutomaticUpdate(targetVersion,Math.min(attempt.nextAttemptAt-Date.now(),60000));return;
 }
 const reloadSafely=()=>{
  if(automatic&&!canAutomaticallyUpdate()){runtimeRecoveryBusy=false;scheduleAutomaticUpdate(targetVersion);return}
  if(automatic&&automaticKey){
   try{sessionStorage.setItem(automaticKey,JSON.stringify({attempts:attempt.attempts+1,nextAttemptAt:Date.now()+15000*2**attempt.attempts}))}
   catch{runtimeRecoveryBusy=false;showAutomaticUpdateFailure();return}
  }
  location.reload();
 };
 trackProductEvent('pwa_update_applied');
 if(!automatic)try{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('proplet-v')).map(key=>caches.delete(key)));
 }catch{}
 try{
  const reg=await navigator.serviceWorker?.getRegistration?.();
  await reg?.update?.();
  if(automatic&&(reg?.installing||reg?.waiting||reg?.active?.state==='activating')){
   const worker=reg.installing||reg.waiting||reg.active;
   const activated=await new Promise(resolve=>{
    const timeout=setTimeout(()=>finish(false),15000);
    const finish=ok=>{clearTimeout(timeout);worker.removeEventListener('statechange',check);resolve(ok)};
    const check=()=>{if(worker.state==='activated')finish(true);else if(worker.state==='redundant')finish(false);else if(worker.state==='installed')worker.postMessage({type:'SKIP_WAITING'})};
    worker.addEventListener('statechange',check);check();
   });
   if(!activated){runtimeRecoveryBusy=false;scheduleAutomaticUpdate(targetVersion,15000);return}
  }
  if(!automatic&&reg?.waiting){pendingSW=reg.waiting;reg.waiting.postMessage({type:'SKIP_WAITING'});setTimeout(reloadSafely,1800);return}
 }catch{if(automatic){runtimeRecoveryBusy=false;scheduleAutomaticUpdate(targetVersion,15000);return}}
 reloadSafely();
}
function applyPendingUpdate(){
 if(canonicalUpdateTarget){trackProductEvent('legacy_origin_update_opened');location.assign(canonicalUpdateTarget);return}
 recoverRuntimeUpdate();
}
async function probeCanonicalRelease(force=false){
 const now=Date.now();if(releaseProbeBusy||(!force&&now-lastReleaseProbeAt<60000))return;releaseProbeBusy=true;lastReleaseProbeAt=now;
 try{
  const local=await fetch(`/api/config?release_probe=${now}`,{cache:'no-store'}).then(r=>r.ok?r.json():null);
  if(!local)return;
  acceptRuntimeCapabilities(local);
  const canonicalOrigin=window.PROPLET_RUNTIME_META?.canonicalOrigin||'https://hrajproplet.cz';
  window.PROPLET_RUNTIME_ENV=local.environment;
 if(local.environment==='preview'||location.origin===canonicalOrigin){
   const source=await fetch(`/sw.js?release_probe=${now}`,{cache:'no-store'}).then(r=>r.ok?r.text():'');
   const release=source.match(/SHELL_CACHE\s*=\s*['"]([^'"]+)['"]/)?.[1];
   if(release&&release!==APP_PREVIEW_RELEASE){
    runtimeUpdateRequired=true;
    scheduleAutomaticUpdate(release);
   }
   return;
  }
  const source=await fetch(`${canonicalOrigin}/runtime-meta.js?release_probe=${now}`,{cache:'no-store',mode:'cors'}).then(r=>r.ok?r.text():'');
  const canonicalVersion=source.match(/version:\s*['\"]([^'\"]+)['\"]/)?.[1];if(!canonicalVersion)return;
  if(location.origin!==canonicalOrigin){
   canonicalUpdateTarget=`${canonicalOrigin}${location.pathname}${location.search}${location.hash}`;
   showUpdateBanner(null,'Proplet běží na starší adrese. Otevři aktuální verzi.','Otevřít aktuální');
   try{if(sessionStorage.getItem('proplet-legacy-origin-shown')!=='1'){sessionStorage.setItem('proplet-legacy-origin-shown','1');trackProductEvent('legacy_origin_update_shown')}}catch{}
   return;
  }
  if(canonicalVersion!==APP_VERSION){
   runtimeUpdateRequired=true;
   scheduleAutomaticUpdate(canonicalVersion);
   try{const key=`proplet-update-detected-${canonicalVersion}`;if(sessionStorage.getItem(key)!=='1'){sessionStorage.setItem(key,'1');trackProductEvent('pwa_update_detected')}}catch{}
  }
}catch{}finally{releaseProbeBusy=false}
}
function consumeServiceWorkerUpdateMessage(){
 if(serviceWorkerFirstInstallMessagePending&&!pendingSW&&!runtimeUpdateRequired){serviceWorkerFirstInstallMessagePending=false;return false}
 serviceWorkerFirstInstallMessagePending=false;return true;
}
function registerServiceWorker(){
 if(window.PROPLET_ARCHIVE_PREVIEW)return;
 confirmAutomaticUpdate();
 if(window.PROPLET_MK100_INTEGRATED_PREVIEW===true)return;
 if(!('serviceWorker' in navigator)||!location.protocol.startsWith('http'))return;
 serviceWorkerFirstInstallMessagePending=!navigator.serviceWorker.controller;
 navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
  if(reg.waiting)showUpdateBanner(reg.waiting);
  reg.addEventListener('updatefound',()=>{const w=reg.installing;if(!w)return;w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)showUpdateBanner(w)})});
  const checkForUpdate=()=>Promise.allSettled([reg.update(),probeCanonicalRelease()]),checkWhenVisible=()=>{if(document.visibilityState==='visible')checkForUpdate()};
  checkForUpdate();
  document.addEventListener('visibilitychange',checkWhenVisible);
  window.addEventListener('pageshow',()=>{probeCanonicalRelease(true);checkForUpdate()});
  window.addEventListener('online',()=>{probeCanonicalRelease(true);checkForUpdate()});
  setInterval(checkForUpdate,5*60*1000);
 }).catch(()=>{});
 navigator.serviceWorker.addEventListener('message',event=>{if(event.data?.type!=='PROPLET_SW_UPDATED'||!consumeServiceWorkerUpdateMessage())return;scheduleAutomaticUpdate(event.data.shell||'')});
}

function ensureAudio(){if(!getSettings().sound)return;try{if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume()}catch{}}
function tone(freq,duration=0.06,volume=0.025,delay=0){if(!getSettings().sound)return;ensureAudio();if(!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain(),t=audioCtx.currentTime+delay;o.type='sine';o.frequency.setValueAtTime(freq,t);g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.008);g.gain.exponentialRampToValueAtTime(0.0001,t+duration);o.connect(g);g.connect(audioCtx.destination);o.start(t);o.stop(t+duration+.02)}
function vibrate(pattern){if(!getSettings().haptics||typeof navigator.vibrate!=='function')return false;try{return navigator.vibrate(pattern)}catch{return false}}
function fx(type){if(type==='tap'){tone(300,.035,.012);vibrate(24)}else if(type==='step'){tone(360,.028,.009);vibrate(20)}else if(type==='correct'){tone(520,.07,.025);tone(700,.09,.022,.055);vibrate(52)}else if(type==='wrong'){tone(180,.09,.018);vibrate([42,32,42])}else if(type==='hint'){tone(620,.08,.018);vibrate(34)}else if(type==='win'){tone(520,.09,.028);tone(660,.1,.026,.08);tone(820,.15,.025,.16);vibrate([50,35,70,40,95])}}
function testHaptics(){const s=getSettings();if(!s.haptics){showToast('Nejdřív zapni vibrace.');return}if(typeof navigator.vibrate!=='function'){showToast('Tento prohlížeč vibrace nepodporuje.');return}const ok=vibrate([65,45,105]);showToast(ok===false?'Telefon nebo prohlížeč vibraci odmítl. Zkontroluj systémové vibrace.':'Testovací pulz odeslán 📳 Pokud nic necítíš, zkontroluj systémové vibrace.') }
function confetti(){globalThis.PropletResultPrint?.show(currentGame,COLORS)}
function showToast(text){const t=$('#toast');clearTimeout(toastTimer);t.textContent=text;t.classList.remove('hidden');toastTimer=setTimeout(()=>t.classList.add('hidden'),3300)}



const ONBOARD_STEPS=[
 {title:'Co je Proplet',intro:true,cta:'Jak hrát',html:()=>`<div class="onboard-content onboard-game-intro"><h2>Spojuj písmena do slov</h2><p class="muted">Hledej cesty přes sousední políčka a poskládej slova tak, aby nakonec zaplnila celou mřížku.</p><div class="onboard-game-modes"><div class="onboard-mode-card daily"><div class="onboard-mode-mark daily-mark" aria-hidden="true">☀</div><div><span class="eyebrow">DENNÍ VÝZVA</span><strong>Každý den nový Proplet</strong><small>Jedna nová úroveň pro všechny hráče.</small></div></div><div class="onboard-mode-card free"><div class="onboard-free-icons" aria-hidden="true">${difficultyIconMarkup('easy','onboard-diff-icon')}${difficultyIconMarkup('medium','onboard-diff-icon')}${difficultyIconMarkup('hard','onboard-diff-icon')}${difficultyIconMarkup('hardcore','onboard-diff-icon')}</div><div><span class="eyebrow">VOLNÁ HRA</span><strong>Stovky dalších úrovní</strong><small>Čtyři obtížnosti. Hraj kdykoli a vlastním tempem.</small></div></div></div><p class="onboard-intro-note">Nejdřív si během chvilky ukážeme, jak na to.</p></div>`},
 {title:'Najdi PES',interactive:true,html:`<div class="onboard-content"><span class="eyebrow">ZAČNI ROVNOU HRÁT</span><h2>Najdi PES</h2><p class="muted">Táhni, nebo postupně klepni na <b>P → E → S</b>. Jen přes políčka vedle sebe.</p><div class="tutorial-wrap"><div id="tutorialBoard" class="tutorial-board"><div class="tutorial-cell" data-tidx="0">P</div><div class="tutorial-cell" data-tidx="1">E</div><div class="tutorial-cell" data-tidx="2">L</div><div class="tutorial-cell" data-tidx="3">A</div><div class="tutorial-cell" data-tidx="4">S</div><div class="tutorial-cell" data-tidx="5">K</div><div class="tutorial-cell" data-tidx="6">M</div><div class="tutorial-cell" data-tidx="7">O</div><div class="tutorial-cell" data-tidx="8">C</div></div><div id="tutorialSuccess" class="tutorial-success"></div></div></div>`},
 {title:'Pomocník',support:true,html:()=>`<div class="onboard-content"><span class="eyebrow">POMOC, KDYŽ JI CHCEŠ</span><h2>Kdy ti má Pomocník nabídnout nápovědu?</h2><p class="muted">Když se chvíli nic nového nepodaří, jen nabídne malé postrčení. <b>Bez tvého souhlasu nic neodhalí.</b></p><div class="support-choice-grid onboard-support-grid" aria-label="Čas nabídky Pomocníka">${supportChoicesHtml('onboard')}</div><div id="onboardSupportOutcome" class="support-outcome" aria-live="polite">Vyber si tempo.</div></div>`}
];

function openOnboarding(force=false){
 let seen=false,helperSeen=false;try{seen=!!localStorage.getItem(ONBOARD_KEY);helperSeen=!!localStorage.getItem(HELPER_ONBOARD_KEY)}catch{}if(!force&&seen&&helperSeen)return;onboardingFocusedHelper=!force&&seen&&!helperSeen;onboardingMandatory=!force&&!seen;onboardingStep=onboardingFocusedHelper?ONBOARD_STEPS.length-1:0;tutorialState={dragging:false,path:[],done:false};onboardingTutorialTracked=false;onboardingSupportTracked=false;const stored=localSupportMode(),profileMode=getProfile()?.supportMode;onboardingSupportMode=stored||(validSupportMode(profileMode)?profileMode:null);if(onboardingMandatory&&!stored)onboardingSupportMode=null;$('#skipOnboardingBtn').classList.toggle('hidden',onboardingMandatory);$('#onboardingModal').classList.remove('hidden');if(!force)trackProductEvent(onboardingFocusedHelper?'helper_onboarding_started':'onboarding_started');renderOnboarding();
}
function closeOnboarding(forceClose=false){if(onboardingMandatory&&!forceClose)return;try{localStorage.setItem(ONBOARD_KEY,'done');localStorage.setItem(HELPER_ONBOARD_KEY,'done')}catch{}$('#onboardingModal').classList.add('hidden');tutorialState={dragging:false,path:[],done:false};onboardingMandatory=false;onboardingFocusedHelper=false;if(!forceClose&&pendingSpecialInvitation)setTimeout(resumeSpecialInvitation,0)}
function renderOnboarding(){
 const step=ONBOARD_STEPS[onboardingStep],modal=$('.onboarding-card');
 if(!step.interactive){document._propletTutorialPointerController?.abort();document._propletTutorialPointerController=null}
 $('#onboardDots').innerHTML=onboardingFocusedHelper?'<i class="active"></i>':ONBOARD_STEPS.map((_,i)=>`<i class="${i===onboardingStep?'active':''}"></i>`).join('');
 $('#onboardContent').innerHTML=typeof step.html==='function'?step.html():step.html;const waitingTutorial=!!step.interactive&&!tutorialState.done,waitingSupport=!!step.support&&!onboardingSupportMode;modal.classList.toggle('waiting-interaction',waitingTutorial||waitingSupport);modal.classList.toggle('support-step',!!step.support);
 $('#onboardNextBtn').textContent=step.support?(onboardingSupportMode?(onboardingFocusedHelper?'Uložit a pokračovat':'Jdu na první Proplet 🧩'):'Nejdřív vyber možnost'):(waitingTutorial?'Nejdřív najdi PES':(step.cta||'Pokračovat'));
 if(step.interactive)setTimeout(bindTutorial,0);
 if(step.support)setTimeout(bindOnboardingSupport,0);
}
function onboardingNext(){
 const step=ONBOARD_STEPS[onboardingStep];if(step?.interactive&&!tutorialState.done||step?.support&&!onboardingSupportMode)return;
 if(onboardingStep<ONBOARD_STEPS.length-1){onboardingStep++;renderOnboarding()}else{const launchStarter=onboardingMandatory;if(launchStarter&&!onboardingSupportTracked){onboardingSupportTracked=true;trackProductEvent('onboarding_support_selected');trackProductEvent(`onboarding_support_selected_${onboardingSupportMode}`)}onboardingMandatory=false;trackProductEvent('onboarding_completed');closeOnboarding(true);if(launchStarter)startStarter();else if(!resumeSpecialInvitation())nav('daily')}
}
function bindOnboardingSupport(){
 const root=$('#onboardContent');if(!root)return;renderSupportChoice('#onboardContent',onboardingSupportMode,'#onboardSupportOutcome',true);root.querySelectorAll('[data-onboard-support]').forEach(b=>b.onclick=()=>{const mode=b.dataset.onboardSupport;if(!validSupportMode(mode))return;onboardingSupportMode=mode;rememberSupportMode(mode);renderSupportChoice('#onboardContent',mode,'#onboardSupportOutcome');$('.onboarding-card').classList.remove('waiting-interaction');$('#onboardNextBtn').textContent=onboardingFocusedHelper?'Uložit a pokračovat':'Jdu na první Proplet 🧩';persistSupportMode(mode).catch(e=>showToast(`Nastavení zatím zůstává v telefonu: ${e.message}`))})
}
function tutorialAdj(a,b){const ar=Math.floor(a/3),ac=a%3,br=Math.floor(b/3),bc=b%3;return Math.abs(ar-br)+Math.abs(ac-bc)===1}
function renderTutorialPath(){
 $$('.tutorial-cell').forEach(c=>{const i=+c.dataset.tidx;c.classList.toggle('active',tutorialState.path.includes(i));if(tutorialState.done&&[0,1,4].includes(i)){c.classList.remove('active');c.classList.add('done')}});
}
function bindTutorial(){
 const board=$('#tutorialBoard');if(!board)return;
 document._propletTutorialPointerController?.abort?.();
 const controller=typeof AbortController==='function'?new AbortController():null,events=controller?{signal:controller.signal}:undefined;
 document._propletTutorialPointerController=controller;
 let pointerId=null;
 const add=i=>{const p=tutorialState.path,last=p.at(-1);if(i===last)return;if(p.length>1&&i===p.at(-2)){p.pop();renderTutorialPath();return}if(p.includes(i)||last==null||!tutorialAdj(last,i))return;p.push(i);renderTutorialPath()};
 const complete=()=>{tutorialState.done=true;tutorialState.tapPath=[];if(onboardingMandatory&&!onboardingTutorialTracked){onboardingTutorialTracked=true;trackProductEvent('onboarding_tutorial_completed')}$('#tutorialSuccess').textContent='Jo! 🐶 Slovo může i zatáčet.';fx('correct');renderTutorialPath();$('.onboarding-card').classList.remove('waiting-interaction');$('#onboardNextBtn').textContent='Jo, chápu'};
 const fail=()=>{$('#tutorialSuccess').textContent='Skoro. Zkus P ↓ E a pak doprava na S.';fx('wrong');tutorialState.path=[];tutorialState.tapPath=[];renderTutorialPath()};
 const tap=i=>{
  const owner=window.PropletEngagementOnboarding;
  const progress=owner?.advancePesTapPath?owner.advancePesTapPath(tutorialState.tapPath||[],i):(()=>{const target=[0,1,4],path=tutorialState.tapPath||[];if(i===target[path.length]){const next=[...path,i];return {path:next,done:next.length===target.length,valid:true}}if(i===0)return {path:[0],done:false,valid:true};return {path:[],done:false,valid:false}})();
  tutorialState.tapPath=progress.path;tutorialState.path=[...progress.path];
  if(progress.done){complete();return}
  $('#tutorialSuccess').textContent=progress.valid?(progress.path.length===1?'Super. Teď E.':'Ještě S.'):'Začni písmenem P.';
  if(!progress.valid)fx('wrong');renderTutorialPath();
 };
 board.querySelectorAll('.tutorial-cell').forEach(c=>c.onpointerdown=e=>{if(e.isPrimary===false||tutorialState.done)return;e.preventDefault();pointerId=e.pointerId;tutorialState.dragging=true;tutorialState.path=[+c.dataset.tidx];renderTutorialPath()});
 board.onpointermove=e=>{if(!tutorialState.dragging||e.pointerId!=null&&e.pointerId!==pointerId)return;e.preventDefault?.();const c=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('.tutorial-cell');if(c&&(!board.contains||board.contains(c)))add(+c.dataset.tidx)};
 const finish=e=>{if(!tutorialState.dragging||e?.pointerId!=null&&e.pointerId!==pointerId)return;tutorialState.dragging=false;pointerId=null;if(tutorialState.path.length===1){tap(tutorialState.path[0]);return}tutorialState.tapPath=[];if(tutorialState.path.join(',')==='0,1,4')complete();else fail()};
 const cancel=e=>{if(!tutorialState.dragging||e?.pointerId!=null&&e.pointerId!==pointerId)return;tutorialState.dragging=false;pointerId=null;tutorialState.path=[...(tutorialState.tapPath||[])];renderTutorialPath()};
 board.onpointerup=finish;board.onpointercancel=cancel;
 document.addEventListener?.('pointerup',finish,{capture:true,...events});
 document.addEventListener?.('pointercancel',cancel,{capture:true,...events});
}


function mergePendingPlayedLevels(levels,queued,diff){
 const merged=[...levels],seen=new Set(levels.map(r=>r.puzzleId));
 for(const r of queued||[]){if(r?.mode!=='free'||r.difficulty!==diff||seen.has(r.puzzleId))continue;seen.add(r.puzzleId);merged.push({...r,attempts:1,transferred:false,pendingSync:true})}
 return merged.sort((a,b)=>Number(a.level)-Number(b.level));
}
async function openPlayedLevels(diff){
 if(!DIFF[diff])return;try{localStorage.setItem('proplet:played-levels:difficulty',diff)}catch{}
 const filter=$('#playedLevelsDifficulty');if(filter){filter.value=diff;filter.onchange=()=>openPlayedLevels(filter.value);}
 const progress=$('#playedLevelsProgress'),icon=$('#playedLevelsIcon');
 if(progress){
  progress.innerHTML='<div><strong>…</strong></div>';
  progress.style.setProperty('--progress','0%');
  progress.setAttribute('aria-label','Načítám postup');
 }
 if(icon){
  icon.closest('.played-levels-card').dataset.diff=diff;
  icon.innerHTML=difficultyIconMarkup(diff,'played-levels-difficulty-icon');
 }
 const d=DIFF[diff],modal=$('#playedLevelsModal'),request={};if(modal.classList.contains?.('hidden'))modal.__playedLevelsOpener=document.activeElement;modal.__playedLevelsRequest=request;modal.__playedLevelsDifficulty=diff;$('#playedLevelsTitle').textContent=`${d.label} - tvoje úrovně`;$('#playedLevelsMeta').textContent='Načítám tvůj postup…';$('#playedLevelsList').innerHTML='';modal.classList.remove('hidden');const p=getProfile();let levels=[],legacyLevels=[],summary=null;
 try{if(p?.token){const data=await api(`/api/played-levels?difficulty=${encodeURIComponent(diff)}`);levels=data.levels||[];legacyLevels=data.legacyLevels||[];summary=data}else{const state=getState(),slots=localFreeSlotState(diff),rows=Object.values(state.completed||{}),total=sortedFreeBank(diff).length;levels=sortedFreeBank(diff).map(x=>{const level=Number(x.meta?.level),r=state.completed[`free:${x.id}`];return r?{puzzleId:x.id,level,elapsedMs:r.elapsedMs,moves:r.moves,hintsUsed:r.hintsUsed||0,cleanSolve:r.cleanSolve===true,attempts:1,transferred:false}:slots.transferred.has(level)?{puzzleId:x.id,level,transferred:true,attempts:0}:null}).filter(Boolean);legacyLevels=rows.map(r=>{if(r?.mode!=='free'||r.difficulty!==diff)return null;const info=(Number(r.level)&&Number(r.contentGeneration))?{level:Number(r.level),generation:Number(r.contentGeneration)}:freePuzzleSlot(r.puzzleId,diff);return info&&info.generation<2?{...r,level:info.level,contentGeneration:info.generation}:null}).filter(Boolean).sort((a,b)=>a.level-b.level);summary={actual:slots.actual.size,transferred:slots.transferred.size,total}}}catch(e){if(modal.__playedLevelsRequest===request){$('#playedLevelsMeta').textContent=e.message;progress?.setAttribute('aria-label','Postup není k dispozici')}return false}
 if(modal.__playedLevelsRequest!==request)return false;
 if(p?.token){if(!accountProfileMatches(p))return;levels=mergePendingPlayedLevels(levels,getQueue(p.id),diff)}
 const pendingCount=levels.filter(r=>r.pendingSync).length;
 const actual=summary?.actual??levels.filter(r=>!r.transferred).length,transferred=summary?.transferred??levels.filter(r=>r.transferred).length,total=summary?.total??sortedFreeBank(diff).length;$('#playedLevelsMeta').textContent='';
 if(progress && Number.isInteger(total) && (total>0 || (p?.token && summary?.total===0))){
  const done=levels.filter(row=>!row.transferred).length;
  progress.innerHTML=`<div><strong>${done}</strong><small>z ${total}</small></div>`;
  progress.style.setProperty('--progress',`${total?Math.round(done/total*100):0}%`);
  progress.setAttribute('aria-label',`${done} z ${total} odehraných úrovní`);
 }
 if(pendingCount)$('#playedLevelsMeta').textContent=`${actual} potvrzeno, ${pendingCount} čeká na synchronizaci`;
 const currentHtml=levels.length?levels.map(r=>`<button class="played-level-row ${r.transferred?'transferred':''}" data-level-puzzle="${esc(r.puzzleId)}" data-level-diff="${diff}"><span class="level-index">${r.transferred?'✦':`${r.level}.`}</span><span class="level-history-main">${r.transferred?`<strong>Nová deska - úroveň ${r.level}</strong><small>Dřívější verzi máš splněnou.</small>`:`<strong>${fmtTime(r.elapsedMs)}</strong><small>${r.pendingSync?'Čeká na synchronizaci, ':''}${resultHintPrefix(r)}${countCz(r.moves,'tah','tahy','tahů')}${r.attempts>1?`, hráno ${r.attempts}×`:''}</small>`}</span><span class="played-arrow">›</span></button>`).join(''):`<div class="empty-history"><p>Tady se objeví tvoje dohrané úrovně.</p><button id="playedLevelsStartBtn" type="button" class="primary-btn">${freeProgress(diff).resume?'Pokračovat':'Začít hrát'}</button></div>`;$('#playedLevelsList').innerHTML=currentHtml;
 const start=$('#playedLevelsStartBtn');if(start)start.onclick=()=>{modal.classList.add('hidden');startFree(diff)};
 $$('[data-level-puzzle]').forEach(b=>b.onclick=()=>openLevelDetail(b.dataset.levelDiff,b.dataset.levelPuzzle));
}
function closePlayedLevels(){const modal=$('#playedLevelsModal');modal.classList.add('hidden');const opener=modal.__playedLevelsOpener;modal.__playedLevelsOpener=null;if(opener?.isConnected&&opener.getClientRects().length&&!opener.closest('[hidden],.hidden,[inert]'))opener.focus({preventScroll:true});}
function localLevelResult(puzzleId){return getState().completed[`free:${puzzleId}`]||null}
function transformRankingPayload(data){return window.PropletRankings?.transformRankingPayload?window.PropletRankings.transformRankingPayload(data):data}
async function fetchPuzzleLeaderboard(puzzleId){const p=getProfile();if(!p?.familyCode)return {rows:[],anonymous:true};return api(`/api/puzzle-leaderboard?puzzle_id=${encodeURIComponent(puzzleId)}&family_code=${encodeURIComponent(p.familyCode)}`)}
async function fetchFreeLevelLeaderboards(puzzleId,onUpdate){
 const p=getProfile(),data={world:null,worldPending:true,team:null,teamPending:true,worldError:null,teamError:null};
 const load=async(kind,work)=>{
  try{data[kind]=await work}catch(error){data[kind+'Error']=error?.message||'Pořadí se nepodařilo načíst.'}
  data[kind+'Pending']=false;onUpdate?.(data,kind);
 };
 await Promise.all([load('world',api(`/api/free-global-leaderboard?puzzle_id=${encodeURIComponent(puzzleId)}`).then(transformRankingPayload)),load('team',p?.familyCode?fetchPuzzleLeaderboard(puzzleId):Promise.resolve({rows:[],anonymous:true}))]);
 return data;
}
function rankBadge(rank){
 const value=Number(rank)||0,medals={1:['🥇','Zlatá medaile'],2:['🥈','Stříbrná medaile'],3:['🥉','Bronzová medaile']},medal=medals[value];
 return medal?`<span class="result-medal result-medal-${value}" role="img" aria-label="${medal[1]}">${medal[0]}</span>`:`<span class="result-rank-number">${value}.</span>`;
}
function rankingExpandMarkup(data){
 const total=Number(data?.total||0);if(total<=1||(data?.rows?.length>=total&&data.rows.every((r,i)=>Number(r.rank)===i+1)))return '';
 const rank=Number(data?.myRank||0);
 return `<details class="ranking-expand"><summary>Zobrazit pořadí (${countCz(total,'hráč','hráči','hráčů')})</summary><p class="ranking-expanded-position">${rank?`Tvoje pozice: ${rank}. z ${total}.`:'Celkové pořadí hráčů.'}</p><div class="ranking-expanded-rows"></div><button type="button" class="secondary-btn ranking-more">Načíst pořadí</button></details>`;
}
function rankingExpandedRows(rows){
 return rows.map(r=>`<div class="mini-leader-row result-player-row ${r.isMine?'me':''}" data-patron="${r.patron===true}" data-patron-badge="${r.patron===true?(r.patronBadge==='recurring'?'recurring':'supporter'):''}" ${r.isMine?'aria-label="Tvůj výsledek"':''} data-result-elapsed="${esc(r.elapsedMs??'')}" data-result-moves="${esc(r.moves??'')}" data-result-hints="${esc(r.hintsUsed??'')}" data-result-clean="${typeof r.cleanSolve==='boolean'?String(r.cleanSolve):''}"><b class="result-player-rank">${rankBadge(r.rank)}</b><span class="result-player-avatar" data-player-avatar="${esc(r.avatar||'🎭')}">${esc(r.avatar||'🎭')}</span><span class="result-player-copy"><strong>${r.isMine?'Ty':esc(r.name||'Anonymní propletač')}</strong><small>${resultHintPrefix(r)}${countCz(r.moves,'tah','tahy','tahů')}</small></span><em class="result-player-time">${fmtTime(r.elapsedMs)}</em></div>`).join('');
}

function bindRankingExpansion(container,data){
 const details=container.querySelector('.ranking-expand');if(!details)return;
 const rows=details.querySelector('.ranking-expanded-rows'),button=details.querySelector('.ranking-more');
 const endpoint=data?.challengeKind==='special'&&data?.challengeKey?`/api/rankings/daily-special?challenge_key=${encodeURIComponent(data.challengeKey)}`:data?.date?`/api/daily-global-leaderboard?daily_date=${encodeURIComponent(data.date)}`:data?.puzzleId?`/api/free-global-leaderboard?puzzle_id=${encodeURIComponent(data.puzzleId)}`:null;
 let firstOffset=Math.max(0,(Number(data?.myRank)||1)-26),offset=firstOffset,loading=false,loaded=!!rows?.children.length;
 const before=document.createElement('button');before.type='button';before.className='secondary-btn ranking-before hidden';before.textContent='Předchozí hráči';rows?.before(before);
 const focusMine=()=>requestAnimationFrame(()=>{if(details.open&&rows?.getBoundingClientRect().height>Math.max(240,(details.closest('.modal-card')?.clientHeight||innerHeight)*.65))(rows?.querySelector('.me')||rows?.firstElementChild)?.scrollIntoView({block:'center',behavior:'instant'})});
 const load=async(previous=false)=>{
  if(loading||(!previous&&offset===null)||!endpoint)return;
  const initial=!loaded,anchor=previous?rows.firstElementChild:null,top=anchor?.getBoundingClientRect().top;
  const pageOffset=previous?Math.max(0,firstOffset-50):offset;
  loading=true;button.disabled=true;before.disabled=true;button.textContent='Načítám…';
  try{
   const page=transformRankingPayload(await api(`${endpoint}&offset=${pageOffset}`));
   if(!details.isConnected)return;
   const incoming=previous?(page.rows||[]).filter(r=>Number(r.rank)<=firstOffset):(page.rows||[]);
   rows.insertAdjacentHTML(previous?'afterbegin':'beforeend',rankingExpandedRows(incoming));
   if(previous)firstOffset=pageOffset;else offset=page.nextOffset??null;
   loaded=true;before.classList.toggle('hidden',firstOffset===0);button.classList.toggle('hidden',offset===null);button.textContent='Další hráči';
   if(initial)focusMine();
   else if(anchor){const scroll=details.closest('.win-result-scroll,.modal-card');if(scroll)scroll.scrollTop+=anchor.getBoundingClientRect().top-top}
  }catch{button.textContent='Zkusit načíst znovu'}finally{loading=false;button.disabled=false;before.disabled=false}
 };
 details.addEventListener('toggle',()=>{if(!details.open)return;if(!loaded)load();else focusMine()});
 if(button)button.onclick=()=>load();before.onclick=()=>load(true);
}

function renderFreeWorldBoard(data,error){
 if(error)return `<div class="leaderboard-empty"><strong>Pořadí se teď nepodařilo načíst.</strong><small>${esc(error)} Výsledek tím není ohrožený.</small></div>`;
 const total=Number(data?.total||0),rank=Number(data?.myRank||0),rows=data?.rows||[],minimum=Number(data?.percentileMinimum||10);
 if(!rank){return `<div class="daily-world-head"><strong>🌍 Globální pořadí</strong><span>${countCz(total,'hráč','hráči','hráčů')}</span></div><div class="leaderboard-empty"><strong>${total?'Svět už tuhle úroveň proplétá.':'Zatím čekáš na prvního soupeře.'}</strong><small>${getProfile()?.token?'Tvůj první výsledek zatím není v globálním pořadí.':'Ulož si postup a po synchronizaci uvidíš své přesné místo.'}</small></div>${rows.length?`<div class="daily-world-neighbours">${rows.map(r=>`<div class="mini-leader-row"><b>${rankBadge(r.rank)}</b><span class="leader-name"><strong>${esc(r.avatar||'🎭')} ${esc(r.name||'Anonymní propletač')}</strong><small>${resultHintPrefix(r)}${countCz(r.moves,'tah','tahy','tahů')}</small></span><em>${fmtTime(r.elapsedMs)}</em></div>`).join('')}</div>`:''}${rankingExpandMarkup(data)}<small class="daily-world-privacy">Jméno se ukáže jen po souhlasu, ostatní mají anonymní přezdívku.</small>`}
 const topLine=total===1?'První hráč téhle úrovně. Trůn je zatím celý tvůj.':total>=minimum?`Patříš mezi nejlepších ${data.topPercent} % hráčů této úrovně.`:`Jsi ${rank}. z ${total}. Procenta ukážeme od ${minimum} hráčů.`;
 return `<div class="daily-world-summary"><div><strong>${rank}.</strong><span>místo</span></div><p>${topLine}</p></div><div class="daily-world-neighbours">${rankingExpandedRows(rows)}</div>${rankingExpandMarkup(data)}<small class="daily-world-privacy">Jméno se ukáže jen po souhlasu, ostatní mají anonymní přezdívku. Počítá se první dokončený pokus.</small>`;
}
function renderFreeTeamBoard(data,error,myId){
 if(error)return `<div class="leaderboard-empty"><strong>Týmové pořadí se teď nepodařilo načíst.</strong><small>${esc(error)}</small></div>`;
 if(data?.anonymous)return '<div class="leaderboard-empty"><strong>Ulož si postup a pak se můžeš přidat k týmu.</strong><small>Týmový žebříček srovnává přesně tuhle úroveň.</small></div>';
 const rows=(data?.rows||[]).map(r=>({...r,isMine:r.id===myId}));if(!rows.length)return '<div class="leaderboard-empty">Zatím jsi tady první.</div>';
 const mine=rows.findIndex(r=>r.isMine),start=mine<0?0:Math.max(0,Math.min(mine-1,rows.length-3));
 const compact=rankingExpandedRows(rows.slice(start,start+3));
 if(rows.length<=1)return compact;
 return `<div class="ranking-compact">${compact}</div><details class="ranking-expand"><summary>Zobrazit týmové pořadí (${countCz(rows.length,'hráč','hráči','hráčů')})</summary><p class="ranking-expanded-position">${mine>=0?`Tvoje pozice: ${rows[mine].rank}. z ${rows.length}.`:'Celkové pořadí týmu.'}</p><div class="ranking-expanded-rows">${rankingExpandedRows(rows)}</div></details>`;

}
function renderFreeLeaderboardPanel(container,data,myId,initialTab='world'){
 const resultOnly=container.id==='levelLeaderboardBox';
 const globalRank=Number(data?.world?.myRank||0)||null,teamRank=(data?.team?.rows||[]).find(r=>r.id===myId)?.rank||null;
 const render=tab=>{const active=!resultOnly&&tab==='team'?'team':'world';container.classList.add('free-level-board');container.classList.remove('daily-global-board','hidden');container.innerHTML=`${resultOnly?'':`<div class="free-board-tabs" role="tablist" aria-label="Rozsah pořadí"><button type="button" class="free-board-tab ${active==='world'?'active':''}" data-free-board-tab="world" role="tab" aria-selected="${active==='world'}">🌍 Globálně</button><button type="button" class="free-board-tab ${active==='team'?'active':''}" data-free-board-tab="team" role="tab" aria-selected="${active==='team'}">👥 Můj tým</button></div>`}<div class="free-board-content">${data?.[active+'Pending']?'<div class="leaderboard-empty">Načítám pořadí…</div>':active==='world'?renderFreeWorldBoard(data?.world,data?.worldError):renderFreeTeamBoard(data?.team,data?.teamError,myId)}</div>`;bindRankingExpansion(container,active==='world'?data?.world:null);container.querySelectorAll('[data-free-board-tab]').forEach(button=>button.onclick=()=>render(button.dataset.freeBoardTab))};
 render(initialTab);return {globalRank,teamRank};
}
async function loadWinLevelLeaderboard(puzzle,rec){
 const box=$('#levelLeaderboardBox'),game=currentGame,profile=getProfile();
 if(!box||game?.mode!=='free'||globalThis.PROPLET_LOCAL_BOARD_PREVIEW||isMozkomorQaDifficulty(puzzle?.difficulty)){box?.classList.add('hidden');return}
 const request={};box.postWinRequest=request;box.postWinData=null;box.resultContext=null;
 const valid=()=>box.postWinRequest===request&&currentGame===game&&getProfile()?.id===profile?.id&&getProfile()?.token===profile?.token;
 renderFreeLeaderboardPanel(box,{worldPending:true,teamPending:true},profile?.id);
 await fetchFreeLevelLeaderboards(puzzle.id,(data,kind)=>{
  if(!valid())return;
  box.resultContext=!data.worldPending&&!data.worldError&&data.world?{game,record:rec,profileId:profile?.id}:null;
  const tab=box.querySelector('[aria-selected="true"]')?.dataset.freeBoardTab||'world';
  if(tab===kind||!box.postWinData){renderFreeLeaderboardPanel(box,data,profile?.id,tab);box.postWinData=data}
  levelDetailContext={puzzleId:puzzle.id,difficulty:puzzle.difficulty,level:puzzle.meta?.level,globalRank:Number(data.world?.myRank)||null,teamRank:data.team?.rows?.find(r=>r.id===profile?.id)?.rank||null,result:rec};
 });
}
function renderDailyGlobalLeaderboardBox(container,data){
 const total=Number(data?.total||0),rank=Number(data?.myRank||0),rows=data?.rows||[];container.classList.remove('free-level-board');container.classList.add('daily-global-board');container.classList.remove('hidden');
 const special=data?.challengeKind==='special';
 if(!rank){const record=container.resultContext?.record,game=container.resultContext?.game;const unverified=record?.timingVerified===false||record?.timingUnverified===true||game?.timingVerified===false||game?.timingUnverified===true;const message=unverified?'Čas tohoto výsledku nemá úplné ověření serverem. Tento pokus proto není v časovém pořadí; postup i získané XP zůstávají.':getProfile()?.token?'Tento výsledek není v aktivním globálním pořadí.':'Ulož si postup a po synchronizaci uvidíš své přesné místo.';container.innerHTML=`<div class="daily-world-head"><strong>🌍 ${special?'Pořadí speciálu':'Dnešní globální pořadí'}</strong><span>${countCz(total,'hráč','hráči','hráčů')}</span></div><div class="leaderboard-empty"><strong>${unverified?'Výsledek bez ověřeného času':total?'Svět už proplétá.':'Zatím čekáš na prvního soupeře.'}</strong><small>${message}</small></div>${rankingExpandMarkup(data)}`;bindRankingExpansion(container,data);return}
 const topLine=total===1?(special?'První hráč speciálu. Království je zatím celé tvoje.':'První hráč dne. Království je zatím celé tvoje.'):special?`Patříš mezi nejlepších ${data.topPercent} % hráčů tohoto speciálu.`:`Patříš mezi nejlepších ${data.topPercent} % dnešních hráčů.`;
 container.innerHTML=`<div class="daily-world-summary"><div><strong>${rank}.</strong><span>místo</span></div><p>${topLine}</p></div><div class="daily-world-neighbours">${rankingExpandedRows(rows)}</div>${rankingExpandMarkup(data)}<small class="daily-world-privacy">Jméno se ukáže jen po souhlasu, ostatní mají anonymní přezdívku.</small>`;
 bindRankingExpansion(container,data);
}
async function loadWinDailyGlobalLeaderboard(date,rec){
 const box=$('#levelLeaderboardBox'),game=currentGame,profile=getProfile();if(!box||game?.mode!=='daily')return;
 if(globalThis.PROPLET_LOCAL_BOARD_PREVIEW){box.classList.add('hidden');return}
 const request={};box.postWinRequest=request;box.resultContext=null;box.classList.remove('hidden');box.classList.add('daily-global-board');box.innerHTML='<div class="leaderboard-empty">Načítám globální pořadí…</div>';
 const valid=()=>box.postWinRequest===request&&currentGame===game&&getProfile()?.id===profile?.id&&getProfile()?.token===profile?.token;
 try{const data=transformRankingPayload(await api(`/api/daily-global-leaderboard?daily_date=${encodeURIComponent(date)}`));if(!valid())return;winDailyGlobalData=data;box.resultContext={game,record:rec,profileId:profile?.id};renderDailyGlobalLeaderboardBox(box,data)}
 catch(e){if(valid()){box.resultContext=null;box.innerHTML=`<div class="leaderboard-empty"><strong>Pořadí se teď nepodařilo načíst.</strong><small>${esc(e.message)}. Výsledek tím není ohrožený.</small></div>`}}
}
async function loadWinSpecialLeaderboard(date,rec){
 const box=$('#levelLeaderboardBox'),game=currentGame,profile=getProfile(),key=rec?.challengeKey;
 if(!box||game?.mode!=='daily_special'||!/^daily-special:\d{4}-\d{2}-\d{2}:(hardcore|mozkomor|mozkokalypsa)$/.test(key||''))return;
 box.resultContext=null;
 if(globalThis.PROPLET_LOCAL_BOARD_PREVIEW||rec?.calmMode===true||game.calmMode===true){box.classList.add('hidden');return}
 const request={};box.postWinRequest=request;box.classList.remove('hidden','free-level-board');box.classList.add('daily-global-board');box.innerHTML='<div class="leaderboard-empty">Načítám pořadí speciálu…</div>';
 const current=()=>currentGame===game&&box.postWinRequest===request&&getProfile()?.id===profile?.id&&getProfile()?.token===profile?.token;
 try{const data={...transformRankingPayload(await api(`/api/rankings/daily-special?challenge_key=${encodeURIComponent(key)}`)),challengeKind:'special',challengeKey:key,date};if(!current())return;winDailyGlobalData=data;box.resultContext={game,record:rec,profileId:profile?.id};renderDailyGlobalLeaderboardBox(box,data)}
 catch(error){if(current())box.innerHTML=`<div class="leaderboard-empty"><strong>Pořadí se teď nepodařilo načíst.</strong><small>${esc(error.message)} Výsledek tím není ohrožený.</small></div>`}
}
async function openLevelDetail(diff,puzzleId){
 const puzzle=sortedFreeBank(diff).find(p=>p.id===puzzleId);if(!puzzle)return;const rec=localLevelResult(puzzleId),transferred=!rec&&localFreeSlotState(diff).transferred.has(Number(puzzle.meta?.level)),result=$('#levelDetailResult'),actions=$('.level-detail-actions');levelDetailContext={puzzleId,difficulty:diff,level:puzzle.meta?.level,globalRank:null,teamRank:null,result:rec};$('#levelDetailEyebrow').textContent=`${DIFF[diff].label.toUpperCase()} - ÚROVEŇ ${puzzle.meta?.level||'?'}`;$('#levelDetailTitle').textContent=`${DIFF[diff].label} ${puzzle.meta?.level||''}`.trim();result.classList.toggle('new-board',transferred);result.innerHTML=rec?`<strong>${fmtTime(rec.elapsedMs)}</strong><span>${resultHintPrefix(rec)}${countCz(rec.moves,'tah','tahy','tahů')}</span><small>Do pořadí se počítá první dokončený pokus.</small>`:transferred?`<div class="new-board-visual" aria-hidden="true"><span>✓</span><i>→</i><span>✦</span></div><div class="new-board-copy"><strong>Nová deska čeká</strong><span>Dřívější verzi máš splněnou. Tahle je nová.</span><small>+${DIFF[diff].xp} XP za novou desku</small></div>`:'<span>Výsledek není na tomto zařízení uložený.</span>';$('#levelDetailReplayBtn').textContent=transferred?'Hrát novou desku':rec?'Zahrát znovu (trénink)':'Zahrát úroveň';$('#levelDetailShareBtn').classList.toggle('hidden',!rec);actions.classList.toggle('solo',!rec);$('#levelDetailLeaderboard').innerHTML='<div class="leaderboard-empty">Načítám globální i týmové pořadí…</div>';$('#levelDetailModal').classList.remove('hidden');try{const data=await fetchFreeLevelLeaderboards(puzzleId),ranks=renderFreeLeaderboardPanel($('#levelDetailLeaderboard'),data,getProfile()?.id);levelDetailContext.globalRank=ranks.globalRank;levelDetailContext.teamRank=ranks.teamRank}catch(e){$('#levelDetailLeaderboard').innerHTML=`<div class="leaderboard-empty">${esc(e.message)}</div>`}
}
async function shareLevelDetail(){const c=levelDetailContext;if(!c)return;const p=sortedFreeBank(c.difficulty).find(x=>x.id===c.puzzleId),rec=localLevelResult(c.puzzleId)||c.result;if(!p||!rec)return;const hintPrefix=resultHintPrefix(rec),rank=c.globalRank?`\n🌍 ${c.globalRank}. globálně`:c.teamRank?`\n${c.teamRank}. místo v týmu`:'';const text=`Proplet: ${DIFF[c.difficulty].label} - úroveň ${c.level}${rank}\n⏱ ${fmtTime(rec.elapsedMs)} - ${hintPrefix}${countCz(rec.moves,'tah','tahy','tahů')}\n\nZahraj si taky: ${SHARE_URL}`;await shareProplet(text)
}
function urlBase64ToUint8Array(base64String){const padding='='.repeat((4-base64String.length%4)%4),base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/'),raw=atob(base64),out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out}
async function getPushRegistration(){if(!('serviceWorker' in navigator))throw new Error('Tento prohlížeč neumí oznámení PWA.');return navigator.serviceWorker.ready}
function getInstallNudgeState(){
 try{
  const raw=JSON.parse(localStorage.getItem(INSTALL_NUDGE_KEY)||'{}'),st=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  if(st.campaign===INSTALL_NUDGE_CAMPAIGN)return st;
  // A new benefit earns a fresh offer, while accepted/installed apps stay opted out.
  const next=st.installed||st.accepted||st.iosHintSeen?{...st,campaign:INSTALL_NUDGE_CAMPAIGN}:{campaign:INSTALL_NUDGE_CAMPAIGN,shown:0,declines:0};
  try{saveInstallNudgeState(next)}catch{}
  return next;
 }catch{return {}}
}
function saveInstallNudgeState(v){localStorage.setItem(INSTALL_NUDGE_KEY,JSON.stringify(v))}
function isIosDevice(){if(typeof navigator==='undefined')return false;return /iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)}
function isStandaloneApp(){if(typeof window==='undefined')return false;return window.matchMedia?.('(display-mode: standalone)')?.matches===true||window.navigator?.standalone===true}
function installNudgeDue(){const st=getInstallNudgeState();if(st.installed||st.done)return false;const next=Number(st.nextOfferAt||0);return !next||Date.now()>=next}
function installOfferAvailable(){return !isStandaloneApp()&&(!!deferredInstallPrompt||isIosDevice())}
function renderInstallUI(){
 const card=$('#installAppCard'),btn=$('#installAppBtn'),status=$('#installAppStatus');if(!card||!btn||!status)return;
 if(isStandaloneApp()||getInstallNudgeState().installed){card.classList.add('hidden');return}
 const ios=isIosDevice(),available=!!deferredInstallPrompt||ios;card.classList.toggle('hidden',!available);if(!available)return;
 btn.disabled=false;
 if(ios&&!getProfile()?.token){btn.textContent='☁️ Nejdřív uložit postup';status.textContent='Na iPhonu je bezpečnější přidat Proplet na plochu až po uložení postupu do účtu.';return}
 btn.textContent=ios?'📲 Přidat Proplet na plochu':'📲 Nainstalovat Proplet';
 status.textContent=ios?'Otevře se pak jako samostatná aplikace. Kdyby se po prvním spuštění zeptal, přihlas se stejným účtem.':'Po instalaci ho jednou otevři s internetem. Až uvidíš „Připraveno na hraní offline“, můžeš hrát i bez připojení.';
}
function renderInstallModal(source='daily'){
 const ios=isIosDevice();
 $('#installNudgeTitle').textContent='Chceš hrát i offline?';
 $('#installNudgeCopy').textContent='Nainstaluj si Proplet. Při prvním spuštění s internetem ti automaticky připraví volné desky i Archiv na hraní bez připojení.';
 $('#installIosSteps').classList.toggle('hidden',!ios);
 $('#installNudgeNote').classList.add('hidden');
 $('#installNudgeNote').textContent='';
 const primary=$('#installNudgePrimary');primary.textContent=ios?'Rozumím':'Nainstalovat Proplet';primary.disabled=false;
}

function shouldOfferInstallNudge(source='daily'){
 if(!installOfferAvailable()||!installNudgeDue())return false;
 if(source==='daily'){
  const g=currentGame;if(g?.mode!=='daily'||g?.justCompleted!==true||postWinEngagementNudgeShown)return false;
 }
 if(isIosDevice()&&!getProfile()?.token)return false;
 return true;
}
function maybeOfferInstallNudge(action=null,source='daily'){
 if(window.PropletFirstSteps?.quiet())return false;
 if(!shouldOfferInstallNudge(source))return false;installModalManual=false;pendingInstallPostWinAction=action;const st=getInstallNudgeState();saveInstallNudgeState({...st,shown:(st.shown||0)+1,lastShownAt:new Date().toISOString(),lastSource:source});trackProductEvent('pwa_install_nudge_shown');renderInstallModal(source);$('#winModal')?.classList.add('hidden');$('#installNudgeModal').classList.remove('hidden');return true;
}
function finishInstallNudgeFlow(){
 const action=pendingInstallPostWinAction;pendingInstallPostWinAction=null;installModalManual=false;$('#installNudgeModal').classList.add('hidden');renderInstallUI();if(action)performPostWinAction(action);
}
function dismissInstallNudge(){
 if(installModalManual){trackProductEvent('pwa_install_profile_closed');finishInstallNudgeFlow();return}
 const st=getInstallNudgeState(),declines=(st.declines||0)+1;saveInstallNudgeState({...st,declines,done:declines>=2,nextOfferAt:declines>=2?null:Date.now()+7*24*60*60*1000,lastDeclinedAt:new Date().toISOString()});trackProductEvent('pwa_install_nudge_dismissed');finishInstallNudgeFlow();
}
async function acceptInstallNudge(){
 if(isIosDevice()){
  saveInstallNudgeState({...getInstallNudgeState(),done:true,iosHintSeen:true,iosHintAcceptedAt:new Date().toISOString()});trackProductEvent('pwa_install_ios_hint_ack');finishInstallNudgeFlow();return;
 }
 const prompt=deferredInstallPrompt;if(!prompt){showToast('Instalaci teď prohlížeč nenabízí. Zkus to znovu později.');renderInstallUI();return}
 deferredInstallPrompt=null;const btn=$('#installNudgePrimary');btn.disabled=true;
 try{
  await prompt.prompt();const choice=await prompt.userChoice;
  if(choice.outcome==='accepted'){saveInstallNudgeState({...getInstallNudgeState(),accepted:true,done:true,acceptedAt:new Date().toISOString()});trackProductEvent('pwa_install_native_accepted')}
  else{const st=getInstallNudgeState(),declines=(st.declines||0)+1;saveInstallNudgeState({...st,declines,done:declines>=2,nextOfferAt:declines>=2?null:Date.now()+7*24*60*60*1000,lastDeclinedAt:new Date().toISOString()});trackProductEvent('pwa_install_native_dismissed')}
 }catch(e){showToast('Instalaci se nepodařilo otevřít. Zkus ji později z profilu.')}finally{btn.disabled=false;finishInstallNudgeFlow()}
}
function openInstallFromProfile(){
 if(isStandaloneApp())return;
 if(isIosDevice()&&!getProfile()?.token){openProfileModal('create');return}
 if(!installOfferAvailable()){showToast('Instalaci teď tento prohlížeč nenabízí.');return}
 installModalManual=true;pendingInstallPostWinAction=null;trackProductEvent('pwa_install_profile_opened');renderInstallModal('profile');$('#installNudgeModal').classList.remove('hidden');
}

// Explicit review link: show the real offer without changing install eligibility or cooldowns.
function openInstallPreview(){
 if(window.PROPLET_RUNTIME_META?.environment!=='preview'||new URLSearchParams(location.search).get('review')!=='install')return false;
 transientModals().forEach(modal=>modal.classList.add('hidden'));
 installModalManual=true;pendingInstallPostWinAction=null;renderInstallModal('preview');
 $('#installNudgeModal').classList.remove('hidden');$('#installNudgePrimary').focus();return true;
}

function renderOfflineStatus(value=window.PropletOffline?.getState?.()){
 if(!value)return;
 const installed=isStandaloneApp()||(window.PROPLET_RUNTIME_META?.environment==='preview'&&new URLSearchParams(location.search).get('offline-preview')==='1');
 let strip=$('#offlineConnectionStatus');
 if(!strip){strip=document.createElement('div');strip.id='offlineConnectionStatus';strip.className='offline-connection-status';strip.setAttribute('role','status');strip.setAttribute('aria-live','polite');$('.app-header')?.after(strip);}
 const pending=getQueue().length,offline=navigator.onLine===false;
 const pendingText=getProfile()?.token?`${countCz(pending,'výsledek čeká','výsledky čekají','výsledků čeká')} na odeslání`:`${countCz(pending,'výsledek uložený','výsledky uložené','výsledků uložených')} v tomto zařízení`;
 const count=pending?', '+pendingText:'';
 const text=offline?`Offline${count}`:value.preparing?'Připravuji hraní offline…':pending?pendingText:'';
 strip.textContent=text;strip.hidden=!text||(!installed&&!offline&&!pending);
 let note=$('#offlineAvailability');
 if(!note){note=document.createElement('div');note.id='offlineAvailability';note.className='card settings-card offline-availability';$('#installAppCard')?.after(note);}
 note.hidden=!installed;
 if(!installed)return;
 const label=value.ready?'Připraveno na hraní offline':value.preparing?'Připravuji volné desky a Archiv…':value.contentReady?'Desky jsou stažené. Ještě ověřuji připravenost hry.':offline?'Offline obsah zatím není připravený. Otevři Proplet s připojením.':'Příprava offline hraní se nedokončila.';
 note.replaceChildren();const heading=document.createElement('strong');heading.textContent=label;note.append(heading);
 const detail=document.createElement('span');detail.textContent=value.ready?'Volná hra i Archiv fungují bez internetu. Výsledky odešleme po připojení.':'Příprava probíhá automaticky při připojení k internetu.';note.append(detail);
 if(!offline&&!value.preparing&&!value.ready){const retry=document.createElement('button');retry.className='text-btn';retry.type='button';retry.textContent='Zkusit znovu';retry.onclick=()=>window.PropletOffline?.prepare?.({force:true});note.append(retry);}
}
function installOfflineSupport(){
 window.PropletOffline?.install?.({
  isInstalled:()=>isStandaloneApp()||(window.PROPLET_RUNTIME_META?.environment==='preview'&&new URLSearchParams(location.search).get('offline-preview')==='1'),
  expectedShell:APP_PREVIEW_RELEASE,getProfile,hasCachedProgress:hasCachedAccountProgress,getPendingCount:()=>getQueue().length,onChange:renderOfflineStatus,
 });
 window.addEventListener('offline',()=>{
  const g=currentGame;if(g&&!g.finished){if(g.pausedAt==null)fairPlay().disconnected(g);renderTimingStatus(g);saveGameProgress();}
  renderOfflineStatus();
 });
 window.addEventListener('online',()=>{const g=currentGame;if(g&&(g.serverTimingAnchored||g.mode==='daily_special')&&!g.finished&&g.found?.length===g.puzzle?.answers?.length)fairPlay().resume(g).then(row=>{if(row&&currentGame===g)finishGame()}).catch(()=>{});});
 document.addEventListener('proplet:queue-changed',()=>renderOfflineStatus());
 renderOfflineStatus();
}
function getPushNudgeState(){try{return JSON.parse(localStorage.getItem(PUSH_NUDGE_KEY)||'{}')}catch{return {}}}
function savePushNudgeState(v){localStorage.setItem(PUSH_NUDGE_KEY,JSON.stringify(v))}
let pushConfigPromise=null;
const PUSH_STATE_TTL_MS=5*60*1000;
const pushPreferenceCache=window.PropletApiClient?.createCachedLoader({load:loadBrowserPushState,ttlMs:PUSH_STATE_TTL_MS});
async function loadPushConfig(){
 if(pushConfigPromise)return pushConfigPromise;
 pushConfigPromise=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);let r;
  try{r=await fetch('/api/push/config',{headers:{Accept:'application/json'},signal:controller.signal})}catch(e){if(e.name==='AbortError')throw new Error('Server se neozval včas');throw new Error(navigator.onLine?'Spojení se serverem selhalo':'Telefon je offline')}finally{clearTimeout(timeout)}
  if(!r.ok)throw new Error(`Server vrátil chybu ${r.status}`);return r.json();
 })().catch(e=>{pushConfigPromise=null;throw e});
 return pushConfigPromise;
}
function pushNudgeDue(){
 const st=getPushNudgeState();if(st.accepted||st.done||st.disabledByUser||st.systemDenied)return false;
 if(!st.nextOfferDate)return true;return pragueDateISO()>=st.nextOfferDate;
}
async function loadBrowserPushState(){
 const p=getProfile();
 if(!('Notification' in window)||!('PushManager' in window))return {account:true,unsupported:true,sub:null,dailyEnabled:false,contentEnabled:false,migrationReady:false};
 const cfg=await loadPushConfig();if(!cfg.available)return {account:true,unavailable:true,config:cfg,sub:null,dailyEnabled:false,contentEnabled:false,migrationReady:!!cfg.preferencesReady};
 const reg=await getPushRegistration();let sub=await reg.pushManager.getSubscription(),intent=getPushNudgeState(),deliberatelyOff=!!intent.disabledByUser;
 if(p?.token&&!sub&&Notification.permission==='granted'&&!deliberatelyOff){
  try{const prior=await api('/api/push/account-state');if(prior.enabled){await persistPushEnabled(true);savePushNudgeState({...intent,accepted:true,repairNeeded:false,repairedAt:new Date().toISOString()});trackProductEvent('push_notifications_auto_repaired');sub=await reg.pushManager.getSubscription()}}catch{}
 }
 if(!sub)return {account:true,config:cfg,sub:null,enabled:false,dailyEnabled:false,contentEnabled:false,migrationReady:!!cfg.preferencesReady};
 try{
  let pref=await api(`/api/push/preferences?endpoint=${encodeURIComponent(sub.endpoint)}`);
  if(!pref.subscribed&&Notification.permission==='granted'&&!deliberatelyOff){await sub.unsubscribe();await persistPushEnabled(true);savePushNudgeState({...intent,accepted:true,repairNeeded:false,repairedAt:new Date().toISOString()});trackProductEvent('push_notifications_auto_repaired');sub=await reg.pushManager.getSubscription();pref=await api(`/api/push/preferences?endpoint=${encodeURIComponent(sub.endpoint)}`)}
  const enabled=!!(pref.dailyEnabled||pref.contentEnabled);if(enabled&&(!pref.dailyEnabled||!pref.contentEnabled)){await persistPushEnabled(true);pref={...pref,dailyEnabled:true,contentEnabled:true}}
  return {account:true,config:cfg,sub,enabled,dailyEnabled:!!pref.dailyEnabled,contentEnabled:!!pref.contentEnabled,migrationReady:!!pref.migrationReady}
 }catch{return {account:true,config:cfg,sub,enabled:true,dailyEnabled:true,contentEnabled:true,migrationReady:false}}
}
async function browserPushState(options={}){return pushPreferenceCache?pushPreferenceCache.get(options):loadBrowserPushState()}
function invalidatePushState(){pushPreferenceCache?.invalidate()}
async function persistPushEnabled(enabled){
 const cfg=await loadPushConfig();if(!cfg.available)throw new Error('Push ještě není nakonfigurovaný na serveru.');if(!cfg.preferencesReady)throw new Error('Nové nastavení upozornění čeká na databázovou migraci.');
 const reg=await getPushRegistration();let sub=await reg.pushManager.getSubscription();
 if(!enabled){if(sub){try{await api('/api/push/unsubscribe',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint})})}catch{}await sub.unsubscribe()}invalidatePushState();return {enabled:false,dailyEnabled:false,contentEnabled:false}}
 if(!sub){const permission=await Notification.requestPermission();if(permission!=='granted'){savePushNudgeState({...getPushNudgeState(),done:true,systemDenied:true,deniedAt:new Date().toISOString()});throw new Error('Oznámení nejsou povolená. Později je můžeš zapnout v nastavení webu/prohlížeče.')}sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(cfg.publicKey)})}
 const j=sub.toJSON();await api('/api/push/subscribe',{method:'POST',body:JSON.stringify({endpoint:sub.endpoint,p256dh:j.keys?.p256dh,auth:j.keys?.auth,user_agent:navigator.userAgent.slice(0,240),daily_enabled:true,content_enabled:true})});invalidatePushState();return {enabled:true,dailyEnabled:true,contentEnabled:true}
}
async function shouldOfferPushNudge(){
 const g=currentGame;if(!['daily','free'].includes(g?.mode)||g?.justCompleted!==true||!pushNudgeDue())return false;if(!('Notification' in window)||!('PushManager' in window)||Notification.permission==='denied')return false;
 try{const state=await browserPushState();if(state.enabled){savePushNudgeState({accepted:true,acceptedAt:new Date().toISOString()});return false}return !!state.config?.available}catch{return false}
}
function firstRealGameJustCompleted(){return ['daily','free'].includes(currentGame?.mode)&&currentGame?.justCompleted===true&&completedGameCount()===1}
function renderPushNudge(context='standard'){
 $('#pushNudgeTitle').textContent=context==='first_win'?'Zítra další Proplet?':'Ať nová výzva neuteče';
 $('#pushNudgeCopy').textContent='Připomeneme ti nevyřešenou denní výzvu a pondělní novinky.';
}
async function maybeOfferPushNudge(action,options={}){if(window.PropletFirstSteps?.quiet())return false;if(!(await shouldOfferPushNudge()))return false;postWinEngagementNudgeShown=true;pendingPushPostWinAction=action;pendingPushFollowUp=options.followUp||null;pushNudgeContext=options.context||'standard';renderPushNudge(pushNudgeContext);trackProductEvent('push_nudge_shown');if(pushNudgeContext==='first_win')trackProductEvent('first_win_return_nudge_shown');$('#winModal').classList.add('hidden');$('#pushNudgeModal').classList.remove('hidden');return true}
async function maybeOfferFirstWinReturnNudge(action){return firstRealGameJustCompleted()?maybeOfferPushNudge(action,{context:'first_win',followUp:'account'}):false}
function finishPushNudgeFlow(){const action=pendingPushPostWinAction,followUp=pendingPushFollowUp;pendingPushPostWinAction=null;pendingPushFollowUp=null;$('#pushNudgeModal').classList.add('hidden');if(followUp==='account'&&maybeOfferAccountNudge(action))return;if(action)performPostWinAction(action)}
function dismissPushNudge(){const st=getPushNudgeState(),declines=(st.declines||0)+1,today=pragueDateISO();trackProductEvent('push_nudge_dismissed');if(pushNudgeContext==='first_win')trackProductEvent('first_win_return_nudge_dismissed');if(declines>=3)savePushNudgeState({...st,declines,done:true,lastDeclinedAt:new Date().toISOString()});else savePushNudgeState({...st,declines,nextOfferDate:addDaysISO(today,declines===1?1:7),lastDeclinedAt:new Date().toISOString()});finishPushNudgeFlow()}
async function enablePushReminder(){const result=await persistPushEnabled(true);savePushNudgeState({accepted:true,acceptedAt:new Date().toISOString()});return result}
async function acceptPushNudge(){if(pushUiBusy)return;pushUiBusy=true;$('#pushNudgeEnableBtn').disabled=true;try{await enablePushReminder();trackProductEvent('push_nudge_accepted');if(pushNudgeContext==='first_win')trackProductEvent('first_win_return_nudge_accepted');trackProductEvent('push_notifications_enabled');showToast('Upozornění zapnutá 🔔');finishPushNudgeFlow()}catch(e){if(typeof Notification!=='undefined'&&Notification.permission==='denied')trackProductEvent('push_permission_denied');showToast(e.message)}finally{pushUiBusy=false;$('#pushNudgeEnableBtn').disabled=false;updatePushUI()}}
async function updatePushUI(){
 const btn=$('#pushToggleBtn'),status=$('#pushStatusText');if(!btn||pushUiBusy)return;
 if(!getProfile()?.token){btn.disabled=false;btn.textContent='Přihlásit se';status.textContent='Upozornění zapneš po přihlášení na tomto zařízení.';return}
 if(!('Notification' in window)||!('PushManager' in window)){btn.disabled=true;btn.textContent='🔕 Nepodporováno';status.textContent='Na tomto zařízení/prohlížeči Web Push není dostupný.';return}
 try{const state=await browserPushState();if(state.unavailable){btn.disabled=true;btn.textContent='🔔 Push čeká na server';status.textContent='Hraní funguje normálně. Push není nakonfigurovaný.';return}
  btn.disabled=false;btn.textContent=state.enabled?'Vypnout':'Zapnout';status.textContent=state.enabled?'Zapnuto pro Daily i pondělní novinky.':Notification.permission==='denied'?'Oznámení jsou v prohlížeči zablokovaná.':'Vypnuto.';
 }catch(e){btn.disabled=true;status.textContent=e.message}
}
async function togglePushReminder(){
 if(!getProfile()?.token){openProfileModal('login');return}
 if(pushUiBusy)return;pushUiBusy=true;const btn=$('#pushToggleBtn');btn.disabled=true;
 try{const state=await browserPushState({force:true});if(!state.migrationReady)throw new Error('Nastavení upozornění čeká na databázovou migraci.');const enabled=!state.enabled;await persistPushEnabled(enabled);trackProductEvent(`push_notifications_${enabled?'enabled':'disabled'}`);if(enabled)savePushNudgeState({accepted:true,acceptedAt:new Date().toISOString()});else savePushNudgeState({...getPushNudgeState(),accepted:false,done:true,disabledByUser:true,disabledAt:new Date().toISOString()});showToast(enabled?'Upozornění zapnutá 🔔':'Upozornění vypnutá.')}catch(e){if(typeof Notification!=='undefined'&&Notification.permission==='denied')trackProductEvent('push_permission_denied');showToast(e.message)}finally{pushUiBusy=false;updatePushUI()}
}


function bind(){
 document.addEventListener('proplet:ready',refreshKdoNotice,{once:true});
 document.addEventListener('proplet:account-changed',refreshKdoNotice);
 document.addEventListener('proplet:account-changed',refreshTajenkaPlayer);
 document.addEventListener('proplet:profile-refreshed',hideClaimedKdoNotice);
 document.addEventListener('proplet:profile-refreshed',syncTajenkaProgress);
 window.addEventListener('focus',syncTajenkaProgress);
 window.addEventListener('pageshow',syncTajenkaProgress);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncTajenkaProgress()});
 window.addEventListener('online',()=>{
  const game=currentGame;
  if(currentScreen==='game'&&game?.mode==='tajenka'&&game.pausedAt==null&&game.found.length<game.puzzle.answers.length)
   fairPlay().checkpointTajenka?.(game);
  else syncTajenkaProgress({reconnect:true});
 });
 window.addEventListener('online',refreshKdoNotice);
 window.addEventListener('storage',event=>{if(event.key===PROFILE_KEY||event.key===null)refreshTajenkaPlayer();if(event.key===tajenkaStateKey())hideClaimedKdoNotice()});

 const starterModalObserver=new MutationObserver(()=>{if(currentGame?.mode==='starter'&&currentGame.path?.length)gameInputController?.resetStarter()});
 $$('.modal').forEach(modal=>starterModalObserver.observe(modal,{attributes:true,attributeFilter:['class']}));
 $('#board').addEventListener('pointerdown',e=>{const g=currentGame;if(g?.mode==='starter'&&!g.finished&&g.pausedAt==null&&e.target.closest('.cell'))trackStarterPhase(g.starterTrace,'interaction')},{capture:true});
 $$('[data-nav]').forEach(b=>b.addEventListener('click',()=>b.dataset.nav==='leaderboard'?rankingsOrchestration().openLastView():nav(b.dataset.nav)));$('#playDailyBtn').onclick=startSelectedDaily;$('#shareDailyBtn').onclick=()=>{if(typeof isSpecialDailySelected==='function'&&isSpecialDailySelected()){shareSelectedDaily();return}const date=pragueDateISO(),daily=dailyResultState(date),rec=daily.active;if(!rec)return;currentGame=dailyResultSnapshot(daily.puzzle,date,rec);shareDaily()};
 $('#backFromGame').onclick=goBackFromGame;$('#hintBtn').onclick=openHintModal;$('#starterHintNudgeBtn').onclick=acceptStarterHintNudge;$('#starterHintNudgeDismiss').onclick=dismissStarterHintNudge;$('#winPrimaryBtn').onclick=closeWinAndContinue;$('#winExtraBtn').onclick=playExtraFromWin;$('#winAccountBtn').onclick=openAccountFromWin;$('#winReplayBtn').onclick=replayDailyFromWin;$('#winMenuBtn').onclick=closeWinToMenu;$('#winShareBtn').onclick=shareDaily;$('#starterWarmupBtn').onclick=()=>{trackProductEvent('starter_easy_warmup_selected');startStarterWarmup()};$('#starterHardDailyBtn').onclick=()=>{trackProductEvent('starter_hard_direct_selected');startDaily({starterHardDirect:true})};
 $('#closeProfileModal').onclick=()=>{ $('#profileModal').classList.add('hidden');if(profileModalFromWin)restoreWinAfterAccountModal();else if(profileModalFromNudge)resumeAfterAccountNudge() };$('#skipProfileBtn').onclick=()=>{ $('#profileModal').classList.add('hidden');if(profileModalFromWin)restoreWinAfterAccountModal();else if(profileModalFromNudge)resumeAfterAccountNudge() };$('#saveProfileBtn').onclick=saveNewProfile;$('#profileModeLogin').onclick=()=>setAccountMode('login');$('#profileModeCreate').onclick=()=>setAccountMode('create');$('#legacyTeamLoginToggle').onclick=toggleLegacyTeamLogin;$('#joinLeagueModeBtn').onclick=()=>setLeagueCreateMode('join');$('#newLeagueModeBtn').onclick=()=>setLeagueCreateMode('new');$('#leagueSelect').onchange=renderLeaguePinField;$('#profilePasswordToggle').onclick=()=>togglePassword('playerPasswordInput',$('#profilePasswordToggle'));
 $('#nudgeCreateBtn').onclick=()=>openAccountFromNudge('create');$('#nudgeBonusBtn').onclick=()=>openAccountFromNudge('create');$('#nudgeLoginBtn').onclick=()=>openAccountFromNudge('login');$('#nudgeSkipBtn').onclick=dismissAccountNudge;
 $('#progressGuardGoogleBtn').onclick=openProgressGuardGoogle;$('#progressGuardCreateBtn').onclick=openProgressGuardAccount;$('#progressGuardBonusBtn').onclick=openProgressGuardAccount;$('#progressGuardDismissBtn').onclick=dismissProgressGuard;$('#closeProgressGuardModal').onclick=dismissProgressGuard;$('#progressGuardModal').onclick=e=>{if(e.target===$('#progressGuardModal'))dismissProgressGuard()};bindProgressGuard();
 $('#closePasswordModal').onclick=()=>$('#passwordModal').classList.add('hidden');$('#savePasswordBtn').onclick=savePassword;$('#setPasswordToggle').onclick=()=>togglePassword(['setPasswordInput','setPasswordConfirmInput'],$('#setPasswordToggle'));
 $('#closeTeamPinModal').onclick=()=>$('#teamPinModal').classList.add('hidden');$('#saveTeamPinBtn').onclick=saveTeamPin;$('#teamPinToggle').onclick=()=>togglePassword('teamPinInput',$('#teamPinToggle'));$('#closeTeamMembershipModal').onclick=()=>$('#teamMembershipModal').classList.add('hidden');$('#teamMembershipJoinTab').onclick=()=>setTeamMembershipMode('join');$('#teamMembershipNewTab').onclick=()=>setTeamMembershipMode('new');$('#saveTeamMembershipBtn').onclick=saveTeamMembership;
 $('#closeHintModal').onclick=()=>{closeHintModal();if(currentGame)currentGame.nextHintSource='manual'};$$('[data-hint-level]').forEach(b=>b.onclick=()=>applySmartHint(+b.dataset.hintLevel));$('#closeSupportModeModal').onclick=()=>$('#supportModeModal').classList.add('hidden');$('#supportModeModal').querySelectorAll('[data-support-mode]').forEach(b=>b.onclick=()=>selectSupportModeDraft(b.dataset.supportMode));$('#saveSupportModeBtn').onclick=saveSupportMode;$('#helperAcceptBtn').onclick=acceptHelperOffer;$('#helperDismissBtn').onclick=dismissHelperOffer;
 $('#rescueBtn').onclick=openRescueOffer;$('#confirmRescueBtn').onclick=beginRescue;$('#cancelRescueBtn').onclick=()=>$('#rescueOfferModal').classList.add('hidden');
 $('#skipOnboardingBtn').onclick=()=>closeOnboarding(false);$('#onboardNextBtn').onclick=onboardingNext;
 $$('.leader-tab').forEach(b=>b.onclick=()=>{leaderTab=b.dataset.leaderTab;$$('.leader-tab').forEach(x=>x.classList.toggle('active',x===b));renderLeaderboard()});
 $$('.league-scope-tab').forEach(b=>b.onclick=()=>{leagueScope=b.dataset.leagueScope;renderLeaderboard()});$$('.global-week-tab').forEach(b=>b.onclick=()=>{globalWeekOffset=Number(b.dataset.weekOffset||0);$$('.global-week-tab').forEach(x=>x.classList.toggle('active',x===b));renderGlobalLeague()});$('#familyLeagueSettingsBtn').onclick=openFamilyLeagueModal;$('#closeFamilyLeagueModal').onclick=()=>$('#familyLeagueModal').classList.add('hidden');$('#enableFamilyLeagueBtn').onclick=()=>saveFamilyLeagueSettings(true);$('#disableFamilyLeagueBtn').onclick=()=>saveFamilyLeagueSettings(false);$('#leaveTeamBtn').onclick=leaveCurrentTeam;$('#closeRankingPrivacyModal').onclick=()=>$('#rankingPrivacyModal').classList.add('hidden');$('#acceptRankingPrivacyBtn').onclick=()=>saveRankingVisibility(true);$('#hideRankingPrivacyBtn').onclick=()=>saveRankingVisibility(false);
 $('#pushToggleBtn').onclick=togglePushReminder;$('#pushNudgeEnableBtn').onclick=acceptPushNudge;$('#pushNudgeLaterBtn').onclick=dismissPushNudge;$('#installAppBtn').onclick=openInstallFromProfile;$('#installNudgePrimary').onclick=acceptInstallNudge;$('#installNudgeLater').onclick=dismissInstallNudge;$('#closePlayedLevelsModal').onclick=closePlayedLevels;$('#closeLevelDetailModal').onclick=()=>$('#levelDetailModal').classList.add('hidden');$('#levelDetailReplayBtn').onclick=()=>{const c=levelDetailContext;if(!c)return;const p=sortedFreeBank(c.difficulty).find(x=>x.id===c.puzzleId);if(!p)return;$('#levelDetailModal').classList.add('hidden');$('#playedLevelsModal').classList.add('hidden');startGame(p,'free')};$('#levelDetailShareBtn').onclick=shareLevelDetail;
 $$('[data-difficulty-rating]').forEach(b=>b.onclick=()=>rateDifficulty(+b.dataset.difficultyRating,b));$('#reportWordBtn').onclick=openWordReport;$('#closeWordReportModal').onclick=()=>$('#wordReportModal').classList.add('hidden');$('#saveWordReportBtn').onclick=saveWordReport;$('#applyUpdateBtn').onclick=applyPendingUpdate;
 $('#reportIssueBtn').onclick=openSupportReport;$('#closeSupportReportModal').onclick=()=>$('#supportReportModal').classList.add('hidden');$('#saveSupportReportBtn').onclick=saveSupportReport;$('#supportReportModal').onclick=e=>{if(e.target===$('#supportReportModal'))$('#supportReportModal').classList.add('hidden')};$('#exportDataBtn').onclick=exportAccountData;$('#deleteAccountBtn').onclick=openDeleteAccount;$('#closeDeleteAccountModal').onclick=()=>$('#deleteAccountModal').classList.add('hidden');$('#cancelDeleteAccountBtn').onclick=()=>$('#deleteAccountModal').classList.add('hidden');$('#confirmDeleteAccountBtn').onclick=deleteAccount;$('#deleteAccountModal').onclick=e=>{if(e.target===$('#deleteAccountModal'))$('#deleteAccountModal').classList.add('hidden')};
 document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!$('#tajenkaRulesModal').classList.contains('hidden')){closeTajenkaRules();return}const guard=$('#progressGuardModal'),support=$('#supportReportModal'),deletion=$('#deleteAccountModal');if(guard&&!guard.classList.contains('hidden')){dismissProgressGuard();return}if(support&&!support.classList.contains('hidden')){support.classList.add('hidden');return}if(deletion&&!deletion.classList.contains('hidden'))deletion.classList.add('hidden')});
 $$('[data-theme-mode]').forEach(b=>b.onclick=()=>applyTheme(b.dataset.themeMode,{persist:true}));
 $('#gameMotionToggle').onclick=()=>{
  const settings=getSettings();
  settings.gameMotion=settings.gameMotion===false;
  saveSettings(settings);
  renderSettings();
 };
 window.matchMedia?.('(prefers-reduced-motion: reduce)')?.addEventListener?.('change',renderSettings);
 $('#soundToggle').onclick=()=>{const s=getSettings();s.sound=!s.sound;saveSettings(s);renderSettings();if(s.sound){ensureAudio();tone(620,.08,.02)}};$('#hapticToggle').onclick=()=>{const s=getSettings();s.haptics=!s.haptics;saveSettings(s);renderSettings();if(s.haptics)vibrate(45)};$('#magnifierQuickBtn').onclick=toggleMagnifierPreference;$('#tajenkaRulesBtn').onclick=openTajenkaRules;$('#tajenkaRulesDone').onclick=closeTajenkaRules;$('#tajenkaRulesModal').addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();$('#tajenkaRulesDone').focus()}});$('#wakeLockToggle').onclick=()=>{const s=getSettings();s.wakeLock=!s.wakeLock;saveSettings(s);syncGameWakeLock();renderSettings()};$('#hapticTestBtn').onclick=testHaptics;$('#replayIntroBtn').onclick=()=>openOnboarding(true);
 $('#board').addEventListener('pointermove',pointerMove);window.addEventListener('pointerup',pointerUp);window.addEventListener('pointercancel',pointerCancel);
 const handleViewportChange=()=>{fitGameBoard();drawPaths();if(currentScreen==='profile')focusProfileRoadmap()};
 const settleViewportChange=()=>{handleViewportChange();[60,180,420].forEach(ms=>setTimeout(handleViewportChange,ms))};
 window.addEventListener('resize',settleViewportChange);window.addEventListener('orientationchange',settleViewportChange);window.visualViewport?.addEventListener?.('resize',settleViewportChange);navigator.devicePosture?.addEventListener?.('change',settleViewportChange);
 const colorSchemeQuery=window.matchMedia?.('(prefers-color-scheme: dark)');const handleSystemThemeChange=()=>{if(getSettings().theme==='auto')applyTheme('auto')};colorSchemeQuery?.addEventListener?.('change',handleSystemThemeChange);
 window.addEventListener('storage',e=>{if(e.key===SETTINGS_KEY){applyTheme(getSettings().theme);renderSettings();renderMagnifierControls();if(getSettings().magnifier===false)hideTouchMagnifier()}});
 if(typeof ResizeObserver!=='undefined'){const stage=$('#boardStage');if(stage){const ro=new ResizeObserver(()=>{if(currentScreen==='game')requestAnimationFrame(()=>{fitGameBoard();drawPaths()})});ro.observe(stage);window.__propletBoardResizeObserver=ro}}
 window.addEventListener('online',()=>{syncQueue({announce:false});refreshRollingContent().catch(()=>{});if(!tajenkaPuzzle)loadTajenkaFixture().finally(renderTajenkaEntry)});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){window.PropletFirstSteps?.interrupt?.(currentGame,'hidden');if(!currentGame?.finished)trackStarterPhase(currentGame?.starterTrace,'hidden','visibility');productAnalytics()?.flush({leaving:true});releaseGameWakeLock();pauseGameClock('hidden');sendAttemptCheckpoint('leave')}else{trackAppSession();productAnalytics()?.flush();resumeGameClock();syncGameWakeLock();if(getQueue().length)syncQueue({announce:false})}});window.addEventListener('blur',()=>{releaseGameWakeLock();pauseGameClock('blur')});window.addEventListener('focus',()=>{resumeGameClock();syncGameWakeLock()});window.addEventListener('pagehide',()=>{window.PropletFirstSteps?.interrupt?.(currentGame,'pagehide');productAnalytics()?.flush({leaving:true});releaseGameWakeLock();pauseGameClock('pagehide');trackTajenkaAbandon();sendAttemptCheckpoint('leave')});
}

const EXPECTED_PUZZLE_DB_VERSION=11;
const COMPATIBLE_PUZZLE_DB_VERSIONS=new Set([9,10,EXPECTED_PUZZLE_DB_VERSION]);
function compatiblePuzzleDatabase(data){const cutover=window.PROPLET_RUNTIME_META?.datedDailyCutover;return (!cutover||data?.datedDaily?.cutover===cutover)&&COMPATIBLE_PUZZLE_DB_VERSIONS.has(Number(data?.version||0))&&Number(data?.contentGeneration||0)===4&&Number(data?.dailyGeneration||0)===4}
const requestedContentPreview=new URLSearchParams(location.search).get('content_preview')||'';
let CONTENT_PREVIEW_DATE=location.hostname.endsWith('.vercel.app')&&/^\d{4}-\d{2}-\d{2}$/.test(requestedContentPreview)?requestedContentPreview:'';
const TAJENKA_PRODUCTION_HOSTS=new Set(['hrajproplet.cz','www.hrajproplet.cz','proplet-nine.vercel.app','proplet-pavel-prouzas-projects.vercel.app','proplet-git-main-pavel-prouzas-projects.vercel.app']);
const TAJENKA_PREVIEW_ORIGIN=location.hostname==='localhost'||location.hostname==='127.0.0.1'||location.hostname.endsWith('.vercel.app');
let TAJENKA_PREVIEW=new URLSearchParams(location.search).get('tajenka')==='1'&&TAJENKA_PREVIEW_ORIGIN&&!TAJENKA_PRODUCTION_HOSTS.has(location.hostname);
const TAJENKA_RELEASE_ENABLED=window.PROPLET_RUNTIME_META?.capabilities?.tajenkaReleaseEnabled===true;
const requestedTajenkaWeek=Math.max(1,Number.parseInt(new URLSearchParams(location.search).get('tajenka_week')||'1',10)||1);
const TAJENKA_FIRST_SATURDAY=window.PROPLET_RUNTIME_META?.capabilities?.tajenkaFirstSaturday||'2026-08-29';
const TAJENKA_TWICE_WEEKLY_START=window.PROPLET_RUNTIME_META?.capabilities?.tajenkaTwiceWeeklyStart||'2026-09-12';
const TAJENKA_DAILY_START='2026-11-27';
const TAJENKA_NOVEMBER_BRIDGE=[63,65,66];
let activeTajenkaWeek=null;
let TAJENKA_AVAILABLE=false;
let tajenkaPuzzle=null;
let tajenkaRecapOpen=false,tajenkaRecapPuzzle=null,tajenkaRecapFromEditions=false,tajenkaRecapScope=null;
let tajenkaLoadSerial=0,tajenkaReviewState={},tajenkaReviewRules=false;

function tajenkaReleaseSlotForISO(iso=pragueDateISO()){
 if(iso>=TAJENKA_DAILY_START){
  const offset=dayOffsetISO(iso,TAJENKA_DAILY_START);
  if(offset===0)return 25;
  if(offset<=TAJENKA_NOVEMBER_BRIDGE.length)return TAJENKA_NOVEMBER_BRIDGE[offset-1];
  let week=25+offset-TAJENKA_NOVEMBER_BRIDGE.length;
  for(const released of TAJENKA_NOVEMBER_BRIDGE)if(week>=released)week++;
  return week;
 }
 const initialOffset=dayOffsetISO(iso,TAJENKA_FIRST_SATURDAY);
 if(initialOffset<0)return null;
 const cadenceOffset=dayOffsetISO(iso,TAJENKA_TWICE_WEEKLY_START);
 if(cadenceOffset<0)return Math.floor(initialOffset/7)+1;
 return 3+Math.floor(cadenceOffset/7)*2+(cadenceOffset%7>=4?1:0);
}
function refreshTajenkaAvailability(iso=window.PropletArchiveReview?.contentDate?.()||pragueDateISO()){
 const week=tajenkaReleaseSlotForISO(iso);
 activeTajenkaWeek=TAJENKA_PREVIEW?requestedTajenkaWeek:(week>=1?week:null);
 TAJENKA_AVAILABLE=TAJENKA_PREVIEW||Boolean(TAJENKA_RELEASE_ENABLED&&activeTajenkaWeek);
 return TAJENKA_AVAILABLE;
}
refreshTajenkaAvailability();

function tajenkaFixtureValid(data){
 if(!data||data.version!==2||!/^tajenka-v2-week-\d{2,}$/.test(data.id)||data.kind!=='weekend_bonus'||data.meta?.previewOnly!==true||Number(data.meta?.rewardXp)!==TAJENKA_REWARD_XP)return false;
 if(!Number.isInteger(data.rows)||!Number.isInteger(data.cols)||!Array.isArray(data.mask)||!Array.isArray(data.letters)||!Array.isArray(data.answers))return false;
 if(data.letters.length!==data.rows*data.cols||data.mask.length!==Number(data.meta?.cells)||data.answers.length<1)return false;
 const mask=new Set(data.mask);if(mask.size!==data.mask.length||data.mask.some(i=>!Number.isInteger(i)||i<0||i>=data.letters.length))return false;
 for(const answer of data.answers){if(!answer?.word||!Array.isArray(answer.path)||answer.path.length!==answer.word.length)return false;const seen=new Set();for(let i=0;i<answer.path.length;i++){const cell=answer.path[i];if(!mask.has(cell)||seen.has(cell)||i>0&&!adjacentPuzzleCells(answer.path[i-1],cell,data.cols))return false;seen.add(cell)}if(answer.path.map(i=>data.letters[i]).join('')!==answer.word)return false}
 const order=data.tajenka?.answerOrder;return Array.isArray(order)&&order.length===data.answers.length&&new Set(order).size===order.length&&order.every(i=>Number.isInteger(i)&&i>=0&&i<data.answers.length);
}
function playableTajenkaPuzzle(puzzle){
 const answers=[],indices=new Map();
 puzzle.answers.forEach((answer,index)=>{
  if([...answer.word].length>=4){indices.set(index,answers.length);answers.push(answer)}
 });
 if(answers.length===puzzle.answers.length)return puzzle;
 const answerOrder=puzzle.tajenka.answerOrder.filter(index=>indices.has(index)).map(index=>indices.get(index));
 return {...puzzle,answers,tajenka:{...puzzle.tajenka,answerOrder}};
}
function adjacentPuzzleCells(a,b,cols){return Math.abs(a-b)===1&&Math.floor(a/cols)===Math.floor(b/cols)||Math.abs(a-b)===cols}
let tajenkaSyncController=null;
function syncTajenkaProgress({reconnect=false}={}){
 if(!window.PropletTajenkaStorage?.createSync||!TAJENKA_RELEASE_ENABLED||TAJENKA_PREVIEW)return;
 if(!tajenkaSyncController)tajenkaSyncController=window.PropletTajenkaStorage.createSync({
  profile:getProfile,matches:accountProfileMatches,api,storage:tajenkaStorage(),
  enabled:()=>navigator.onLine!==false&&!window.PropletDailyTajenka?.isReview()&&accountProgressAvailable(),
  activeId:()=>currentScreen==='game'&&currentGame?.mode==='tajenka'&&
   (currentGame.pausedAt==null||!currentGame.disconnected)?currentGame.puzzle.id:null,
  puzzleFor:id=>id===tajenkaPuzzle?.id?tajenkaPuzzle:window.PropletDailyTajenka?.cached(id),
  render:()=>{renderTajenkaEntry();window.PropletDailyTajenka?.refreshStatus?.()},
 });
 return tajenkaSyncController({reconnect});
}
function tajenkaStateKey(scope=playerScope()){return scopedStorageKey(TAJENKA_STATE_KEY,scope)}
function tajenkaState(scope=playerScope()){if(window.PropletDailyTajenka?.isReview())return tajenkaReviewState;const core=tajenkaStorage();if(core)return core.read(scope);try{const raw=JSON.parse(localStorage.getItem(tajenkaStateKey(scope))||'{}');return raw&&typeof raw==='object'?raw:{}}catch{return {}}}
function saveTajenkaState(state,scope=playerScope()){if(window.PropletDailyTajenka?.isReview()){tajenkaReviewState=state;return}const core=tajenkaStorage();if(core)return core.write(state,scope);try{localStorage.setItem(tajenkaStateKey(scope),JSON.stringify(state))}catch{}}
function mergeRemoteTajenkaProgress(rows,scope=playerScope()){
 if(window.PropletDailyTajenka?.isReview())return false;
 const core=tajenkaStorage();if(core)return core.mergeRemote(rows,scope);
 const completed=(rows||[]).filter(row=>row?.mode==='tajenka'&&row.puzzleId);if(!completed.length)return false;
 const state=tajenkaState(scope);state.completions={...(state.completions||{})};
 for(const row of completed){
  const old=state.completions[row.puzzleId]||(state.completed?.puzzleId===row.puzzleId?state.completed:null);
  state.completions[row.puzzleId]={...row,found:Array.isArray(old?.found)?old.found:[],hints:Math.max(0,Number(row.hintsUsed??old?.hints)||0),elapsedMs:Math.max(0,Number(row.elapsedMs??old?.elapsedMs)||0),moves:Math.max(0,Number(row.moves??old?.moves)||0),completedAt:row.completedAt||old?.completedAt||null,rewarded:true,rewardXp:Math.max(0,Number(row.points??old?.rewardXp)||TAJENKA_REWARD_XP),remote:true};
  if(state.inProgress?.puzzleId===row.puzzleId)delete state.inProgress;
  if(state.progressByPuzzle)delete state.progressByPuzzle[row.puzzleId];
 }
 saveTajenkaState(state,scope);return true;
}
function tajenkaCompletion(puzzle=tajenkaPuzzle,state=tajenkaState()){if(!puzzle)return null;return state.completions?.[puzzle.id]||(state.completed?.puzzleId===puzzle.id?state.completed:null)}
function tajenkaFoundFromState(puzzle,row){
 if(!row||row.puzzleId!==puzzle.id)return [];
 const found=[];const seen=new Set();
 for(const f of row.found||[]){
  // Older saves include short answers in their numbering. The word and path are stable.
  const answerIndex=puzzle.answers.findIndex(a=>a.word===f?.word&&samePath(a.path,f.path||[]));
  if(answerIndex<0||seen.has(answerIndex))continue;
  seen.add(answerIndex);
  const colorIndex=Number.isInteger(f.colorIndex)&&!found.some(w=>w.colorIndex===f.colorIndex)?f.colorIndex:
   COLORS.findIndex((_,index)=>!found.some(w=>w.colorIndex===index));
  found.push({answerIndex,word:f.word,colorIndex:colorIndex<0?found.length%COLORS.length:colorIndex,path:[...f.path]});
 }
 return found;
}
function tajenkaProgressRow(puzzle,state=tajenkaState()){
 if(!puzzle||tajenkaCompletion(puzzle,state))return null;
 return state.progressByPuzzle?.[puzzle.id]||(state.inProgress?.puzzleId===puzzle.id?state.inProgress:null);
}
function savedTajenkaProgress(puzzle){const row=tajenkaProgressRow(puzzle);const found=tajenkaFoundFromState(puzzle,row);if(!row||row.puzzleId!==puzzle.id)return null;return {...row,found,moves:Math.max(0,Number(row.moves)||0),hints:Math.max(0,Number(row.hints)||0),wrongAttempts:Math.max(0,Number(row.wrongAttempts)||0),maxHintLevel:Math.max(0,Number(row.maxHintLevel)||0),elapsedMs:Math.max(0,Number(row.elapsedMs)||0)} }
function tajenkaPhraseWords(puzzle=tajenkaPuzzle){return (puzzle?.tajenka?.answerOrder||[]).map(i=>puzzle.answers[i]).filter(Boolean)}
function tajenkaPhraseTokens(puzzle=tajenkaPuzzle){
 const display=String(puzzle?.tajenka?.displayText||puzzle?.tajenka?.phrase||'');
 const parts=display.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu)||[display];
 const tokens=parts.map((text,index)=>({text,index,isWord:/^[\p{L}\p{N}]+$/u.test(text),answerIndex:null}));
 const words=tokens.filter(token=>token.isWord);const used=new Set();
 const norm=value=>String(value||'').toLocaleUpperCase('cs-CZ');
 for(let answerIndex=0;answerIndex<(puzzle?.answers||[]).length;answerIndex++){
  const answer=puzzle.answers[answerIndex];const token=words.find(word=>!used.has(word.index)&&norm(word.text)===norm(answer.word));
  if(token){token.answerIndex=answerIndex;used.add(token.index)}
 }
 for(const companion of (puzzle?.tajenka?.companions||[])){
  const wanted=(String(companion?.text||'').match(/[\p{L}\p{N}]+/gu)||[]).map(norm);if(!wanted.length)continue;
  const revealIndex=(puzzle?.answers||[]).findIndex(answer=>norm(answer.word)===norm(companion?.revealWith));if(revealIndex<0)continue;
  for(let i=0;i<=words.length-wanted.length;i++){
   const slice=words.slice(i,i+wanted.length);if(slice.some(word=>used.has(word.index)))continue;
   if(slice.every((word,j)=>norm(word.text)===wanted[j])){slice.forEach(word=>{word.answerIndex=revealIndex;used.add(word.index)});break}
  }
 }
 return tokens;
}
function trackTajenkaAbandon(g=currentGame){if(!TAJENKA_AVAILABLE||!g||g.mode!=='tajenka'||g.finished||g.tajenkaAbandonTracked)return;g.tajenkaAbandonTracked=true;trackProductEvent('tajenka_abandoned')}
function trackTajenkaView(){if(!TAJENKA_AVAILABLE||window.PropletDailyTajenka?.isReview())return;try{const key=`${TAJENKA_VIEW_KEY}:${tajenkaPuzzle?.id||'unknown'}`;if(sessionStorage.getItem(key)==='1')return;sessionStorage.setItem(key,'1')}catch{}trackProductEvent('tajenka_viewed')}
const KDO_PUZZLE_ID='tajenka-v2-week-18';
const KDO_FIX_LIVE_AT=1793795842701;
let recoveryRequest=0,recoveryPuzzle=null;
function possibleKdoSave(row){
 return row?.puzzleId===KDO_PUZZLE_ID&&row.savedAt>0&&row.savedAt<=KDO_FIX_LIVE_AT&&row.found?.length===4;
}
async function loadKdoPuzzle(){
 if(tajenkaPuzzle?.id===KDO_PUZZLE_ID)return tajenkaPuzzle;
 const {puzzle}=await api('/api/shared-puzzle?kind=tajenka&puzzle_id='+KDO_PUZZLE_ID);
 if(puzzle?.id!==KDO_PUZZLE_ID||!tajenkaFixtureValid(puzzle))throw Error('kdo-puzzle');
 return playableTajenkaPuzzle(puzzle);
}
async function refreshKdoNotice(){
 const request=++recoveryRequest,scope=playerScope(),notice=$('#tajenkaRecoveryNotice'),button=$('#tajenkaRecoveryBtn');
 if(!notice||!button)return;
 notice.classList.add('hidden');recoveryPuzzle=null;
 const state=tajenkaState(),row=tajenkaProgressRow({id:KDO_PUZZLE_ID},state),localCandidate=possibleKdoSave(row);
 if(!TAJENKA_RELEASE_ENABLED||tajenkaCompletion({id:KDO_PUZZLE_ID},state)||(!localCandidate&&!getProfile()?.token))return;
 try{
  const statusUrl='/api/tajenka/recovery'+(localCandidate?'?check_completion=true':'');
  const status=getProfile()?.token?await api(statusUrl):{eligible:false};
  if(status.completed||(!status.eligible&&!localCandidate))return;
  const puzzle=await loadKdoPuzzle();
  if(!status.eligible&&tajenkaFoundFromState(puzzle,row).length!==puzzle.answers.length)return;
  if(request!==recoveryRequest||scope!==playerScope()||tajenkaCompletion(puzzle))return;
  recoveryPuzzle=puzzle;button.disabled=false;notice.classList.remove('hidden');
  button.onclick=async()=>{
   if(button.disabled||scope!==playerScope()||recoveryPuzzle!==puzzle)return;
   button.disabled=true;
   try{
    if(getProfile()?.token){
     const latest=await api(statusUrl);
     if(scope!==playerScope()||request!==recoveryRequest)return;
     if(latest.completed||(!latest.eligible&&!localCandidate)){notice.classList.add('hidden');return}
    }
    if(!tajenkaCompletion(puzzle))await startGame(puzzle,'tajenka',null,{kdoRecovery:true});
   }catch{if(scope===playerScope())showToast('Tajenku se nepodařilo načíst. Zkus to znovu.')}
   finally{button.disabled=false}
  };
 }catch{/* Retry on the next visit or reconnection. */}
}
function hideClaimedKdoNotice(){
 if(recoveryPuzzle&&tajenkaCompletion(recoveryPuzzle)){
  recoveryRequest++;recoveryPuzzle=null;$('#tajenkaRecoveryNotice')?.classList.add('hidden');
 }
}
function refreshTajenkaPlayer(){
 const scope=playerScope(),g=currentGame;
 if(currentScreen==='game'&&g?.tajenkaScope&&g.tajenkaScope!==scope){
  g.fairPlay=false;clearTimeout(g.finishRetryTimer);fairPlay().stop();
  $('#winModal')?.classList.add('hidden');$('#tajenkaRulesModal')?.classList.add('hidden');
  nav(g.tajenkaEditionsScreen||'daily',{replace:true});showToast('Účet se změnil. Tajenku otevři znovu.');return;
 }
 if(tajenkaRecapOpen&&tajenkaRecapScope!==scope){
  tajenkaRecapOpen=false;$('#winModal')?.classList.add('hidden');
  if(tajenkaRecapFromEditions)window.PropletDailyTajenka?.open();
 }else if(document.querySelector('#tajenkaEditionsDialog[open]'))window.PropletDailyTajenka?.open();
}
function showTajenkaRecap(completion=tajenkaCompletion(),puzzle=tajenkaPuzzle,fromEditions=false){
 if(!puzzle||!completion||completion.puzzleId!==puzzle.id)return;
 globalThis.PropletResultPrint?.clear();
 tajenkaRecapOpen=true;tajenkaRecapPuzzle=puzzle;tajenkaRecapFromEditions=fromEditions;tajenkaRecapScope=playerScope();trackProductEvent('tajenka_recap_opened');
 $('#winModal').classList.remove('starter-win','hidden');$('#starterHardActions')?.classList.add('hidden');$('#levelLeaderboardBox')?.classList.add('hidden');$('#winAccountBtn')?.classList.add('hidden');renderWinBadges();$('#winFeedback')?.classList.add('hidden');$('#winDetails')?.classList.add('hidden');
 $('#winBadge').textContent='✦';$('#winTitle').textContent='Tajenka odhalena';$('#winPraise').classList.add('hidden');$('#winText').textContent=`${fmtTime(Number(completion.elapsedMs)||0)} - ${countCz(Number(completion.moves)||0,'tah','tahy','tahů')}`;setWinXpDisplay('Vyřešeno');$('#winClean').classList.add('hidden');
 const phrase=$('#tajenkaWinPhrase');if(phrase){phrase.classList.remove('hidden');phrase.innerHTML=`<strong>${esc(puzzle.tajenka.phrase)}</strong>`}
 $('#winWords').innerHTML='';$('#winShareBtn').classList.add('hidden');$('#winMenuBtn').classList.add('hidden');$('#winReplayBtn').classList.remove('hidden');$('#winReplayBtn').textContent='↻ Zahrát znovu (bez XP)';$('#winPrimaryBtn').classList.remove('hidden');$('#winPrimaryBtn').textContent='Zavřít';
}
function renderTajenkaEntry(){
 const root=$('#tajenkaPreviewCard');if(!root)return;
 const editions=window.PropletDailyTajenka;
 editions?.syncPlayEntry();
 const browsing=editions?.available();
 if(browsing&&(!TAJENKA_AVAILABLE||!tajenkaPuzzle)){
  root.classList.remove('hidden','completed');root.classList.add('tajenka-archive-only');
  root.innerHTML='<div class="tajenka-entry-icon" aria-hidden="true">✦</div><div class="tajenka-entry-copy"><h2>Tajenky</h2></div><button type="button" id="tajenkaPreviewBtn" class="secondary-btn" data-tajenka-editions>Poslední vydání</button>';
  root.querySelector('button').onclick=()=>editions.open();return;
 }
 root.classList.remove('tajenka-archive-only');
 if(!TAJENKA_AVAILABLE||!tajenkaPuzzle){root.classList.add('hidden');root.classList.remove('completed');root.removeAttribute('role');root.removeAttribute('tabindex');root.removeAttribute('aria-label');root.onclick=null;root.onkeydown=null;root.innerHTML='';return}
 const state=tajenkaState(),inProgress=tajenkaProgressRow(tajenkaPuzzle,state),completion=tajenkaCompletion(tajenkaPuzzle,state),completed=!!completion;
 const recentButton=browsing?'<button type="button" class="secondary-btn" data-tajenka-editions>Posledních 7</button>':'';
 $('#screen-daily')?.appendChild(root);
 root.classList.toggle('completed',completed);
 if(completed){
  root.removeAttribute('role');root.removeAttribute('tabindex');root.removeAttribute('aria-label');root.onclick=null;root.onkeydown=null;
  root.innerHTML=`<div class="tajenka-entry-icon" aria-hidden="true">✓</div><div class="tajenka-entry-copy"><h2>Tajenka odhalena</h2><strong class="tajenka-revealed-phrase">${esc(tajenkaPuzzle.tajenka.phrase)}</strong><small class="tajenka-entry-next">${browsing?'Další Tajenka vyjde zítra.':'Další vydání už se chystá.'}</small></div><div class="tajenka-home-actions"><button type="button" class="secondary-btn" data-tajenka-recap>Zobrazit výsledek</button><button type="button" class="secondary-btn" data-tajenka-share>Sdílet Tajenku</button>${recentButton}</div>`;
  root.querySelector('[data-tajenka-recap]').onclick=()=>showTajenkaRecap(completion);
  root.querySelector('[data-tajenka-share]').onclick=()=>window.PropletSharing?.shareTajenka(tajenkaPuzzle,completion);
  if(browsing)root.querySelector('[data-tajenka-editions]').onclick=()=>editions.open();
  root.classList.remove('hidden');trackTajenkaView();return;
 }
 root.removeAttribute('role');root.removeAttribute('tabindex');root.removeAttribute('aria-label');root.onclick=null;root.onkeydown=null;
 const progress=inProgress?tajenkaFoundFromState(tajenkaPuzzle,inProgress).length:0,total=tajenkaPhraseWords(tajenkaPuzzle).length,reward=Number(tajenkaPuzzle.meta?.rewardXp)||TAJENKA_REWARD_XP;
 root.innerHTML=`<div class="tajenka-entry-icon" aria-hidden="true">✦</div><div class="tajenka-entry-copy"><h2>Tajenka</h2>${inProgress?`<p>${progress}/${total} slov, pokračuj v hledání.</p>`:''}<span class="tajenka-entry-reward">+${reward} XP</span></div><button id="tajenkaPreviewBtn" class="primary-btn">${inProgress?'Pokračovat':'Hrát'}</button>`;
 root.classList.remove('hidden');root.querySelector('#tajenkaPreviewBtn').onclick=()=>startTajenka();
 if(browsing){root.insertAdjacentHTML('beforeend',recentButton);root.querySelector('[data-tajenka-editions]').onclick=()=>editions.open()}trackTajenkaView();
}
const dailyTajenkaUI=window.PropletDailyTajenka;
dailyTajenkaUI?.configure({
 today:()=>pragueDateISO(),dailyFrom:TAJENKA_DAILY_START,
 enabled:()=>TAJENKA_RELEASE_ENABLED,previewHost:()=>tajenkaIsolatedRuntime&&TAJENKA_PREVIEW_ORIGIN&&!TAJENKA_PRODUCTION_HOSTS.has(location.hostname),
 current:()=>tajenkaPuzzle,slotForDate:tajenkaReleaseSlotForISO,valid:tajenkaFixtureValid,scope:playerScope,
 status:id=>{const p={id},s=tajenkaState();return tajenkaCompletion(p,s)?'done':tajenkaProgressRow(p,s)?'started':'new'},
 openPuzzle:async (p,fromEditions=false)=>{
  if(!dailyTajenkaUI.isReview()&&!allowAccountGameStart())return false;
  const completed=tajenkaCompletion(p);
  if(completed){showTajenkaRecap(completed,p,fromEditions);return true}
  return startTajenka(p,fromEditions?currentScreen:null);
 },
 fetchRecent:review=>fetch('/api/tajenka/recent'+(review?'?review=true':''),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('editions');return r.json()}),
 fetchPuzzle:(id,review)=>fetch(review?'/api/tajenka?week='+Number(id.split('-').pop()):'/api/shared-puzzle?kind=tajenka&puzzle_id='+encodeURIComponent(id),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('edition');return r.json()}).then(r=>review?r:r.puzzle),
});
async function loadTajenkaFixture(){
 const serial=++tajenkaLoadSerial;
 const ready=refreshTajenkaAvailability(),week=activeTajenkaWeek,review=dailyTajenkaUI?.isReview();
 if(!ready&&!review){tajenkaPuzzle=null;return null}
 const expected='tajenka-v2-week-'+String(week).padStart(2,'0');
 const fallback=()=>!review&&!TAJENKA_PREVIEW&&dailyTajenkaUI?.cached(expected);
 let puzzle=null;
 try{
  if(review&&TAJENKA_PREVIEW)puzzle=await dailyTajenkaUI.load(expected);
  else if(review){const listing=await dailyTajenkaUI.list();puzzle=listing.editions.length?await dailyTajenkaUI.load(listing.editions[0].id):null}
  else if(navigator.onLine===false)puzzle=fallback();
  else{
   const url=TAJENKA_PREVIEW?`/api/tajenka?week=${week}`:'/api/tajenka',response=await fetch(url,{cache:'no-store'});
   if(response.status===404)puzzle=null;
   else if(!response.ok)throw Error('tajenka-fixture');
   else {puzzle=await response.json();if(!tajenkaFixtureValid(puzzle)||puzzle.id!==expected)throw Error('tajenka-fixture-invalid')}
  }
 }catch(error){puzzle=fallback();console.warn('Tajenka fixture unavailable',error)}
 if(serial!==tajenkaLoadSerial)return tajenkaPuzzle;
 if(review)TAJENKA_AVAILABLE=!!puzzle;
 if(puzzle&&!TAJENKA_PREVIEW&&!review)dailyTajenkaUI?.remember(puzzle);
 tajenkaPuzzle=puzzle?playableTajenkaPuzzle(puzzle):null;
 document.dispatchEvent(new CustomEvent('proplet:tajenka-ready'));
 return tajenkaPuzzle;
}
function contentWeekKey(iso=CONTENT_PREVIEW_DATE||pragueDateISO()){return addDaysISO(iso,-mondayWeekdayIndex(iso))}
function rollingContentUrl(){const asOf=CONTENT_PREVIEW_DATE||pragueDateISO(),week=contentWeekKey(asOf),q=new URLSearchParams({week});if(CONTENT_PREVIEW_DATE)q.set('preview_as_of',CONTENT_PREVIEW_DATE);return `/api/rolling-content?${q.toString()}`}
function showPuzzleBootLoading(){
 const dailyMeta=$('#dailyMeta');if(dailyMeta&&!dailyMeta.textContent)dailyMeta.textContent='Načítám dnešní výzvu…';
 const grid=$('#difficultyCards');if(grid&&!grid.children.length)grid.innerHTML='<div class="card" style="grid-column:1/-1;padding:24px"><strong>Načítám úrovně…</strong><p class="muted" style="margin:6px 0 0">Připravuju herní banku.</p></div>';
}
async function loadPuzzleDatabase(){
 if(navigator.onLine===false){const cached=await window.PropletOffline?.getPuzzleDatabase?.();if(compatiblePuzzleDatabase(cached))return cached;}
 let url='/puzzles.json';
 GEN4_CANDIDATE_PREVIEW=!livePlayerPreview()&&window.PROPLET_RUNTIME_META?.gen4CandidatePreview===true;
 GEN5_CANDIDATE_PREVIEW=!livePlayerPreview()&&window.PROPLET_RUNTIME_META?.gen5CandidatePreview===true;
 if(GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW)url='/api/puzzle-database';
 if(GEN4_CANDIDATE_PREVIEW||GEN5_CANDIDATE_PREVIEW){
  const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw new Error('candidate-preview-db');const data=await r.json();if(!compatiblePuzzleDatabase(data)||Number(data?.contentGeneration)!==4)throw new Error('candidate-preview-db-version');if(GEN5_CANDIDATE_PREVIEW&&(data?.release?.seriesId!=='g5-r1'||Number(data?.release?.totalNewLevels)!==450))throw new Error('gen5-preview-content-missing');return data;
 }
 if('caches' in window){
  try{const cached=await caches.match(url,{ignoreSearch:true});if(cached){const data=await cached.clone().json();if(compatiblePuzzleDatabase(data)){fetch(url,{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(fresh=>{if(compatiblePuzzleDatabase(fresh)){const content=puzzleDB?.contentStatus,rolling=puzzleDB?.rollingContent,extras=Object.fromEntries(Object.keys(DIFF).map(d=>[d,(puzzleDB?.free?.[d]||[]).filter(p=>p.meta?.rollingContent)]));puzzleDB=fresh;for(const d of Object.keys(DIFF)){const seen=new Set((puzzleDB.free?.[d]||[]).map(p=>p.id));for(const p of extras[d]||[])if(!seen.has(p.id)){puzzleDB.free[d].push(p);seen.add(p.id)}}if(rolling)puzzleDB.rollingContent=rolling;if(content)puzzleDB.contentStatus=content;renderDaily();renderFree();document.dispatchEvent(new CustomEvent('proplet:content-ready'))}}).catch(()=>{});return data}}}catch{}
 }
 const r=await fetch(url,{cache:'no-cache'});if(!r.ok)throw new Error(`puzzle-db-http-${r.status}`);const data=await r.json();if(!compatiblePuzzleDatabase(data))throw new Error('puzzle-db-version');return data;
}
async function loadPuzzleDatabaseWithRecovery(){
 // A failed cold request must not strand a visitor arriving from an ad.
 // Two bounded attempts only; no page reload loop or discarded consent state.
 for(let attempt=0;attempt<2;attempt++){
  let timer;
  try{
   return await Promise.race([loadPuzzleDatabase(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('puzzle-db-timeout')),15000)})]);
  }catch(error){
   if(attempt===1)throw error;
   // Only fixed diagnostic labels, never URLs, ad identifiers or response bodies.
   const reason=/^puzzle-db-(http-\d{3}|version|timeout)$/.test(error?.message||'')?error.message:error?.name==='SyntaxError'?'puzzle-db-json':'puzzle-db-network';
   try{reportClientError('puzzle_boot_retry',reason)}catch{}
   await new Promise(resolve=>setTimeout(resolve,500));
  }finally{clearTimeout(timer)}
 }
}
function showPuzzleBootError(){
 // Fatal data errors must remain actionable even if home cannot be projected.
 window.__PROPLET_REVEAL_CURRENT_UI?.(true);
 document.querySelectorAll('.app-shell,.bottom-nav').forEach(element=>{element.inert=true;element.setAttribute('aria-hidden','true')});
 const panel=document.createElement('main');panel.id='puzzleBootError';
 panel.style.cssText='position:fixed;inset:0;z-index:350;overflow:auto;background:var(--bg,#f7f2e8);color:var(--ink,#332d28);padding: max(48px,env(safe-area-inset-top)) 24px 200px;font:16px/1.5 system-ui;text-align:center';
 panel.innerHTML='<div style="max-width:420px;margin:8vh auto 0"><h1 style="font-size:32px">Proplet</h1><p role="alert">Hru se zatím nepodařilo načíst.</p><p>Zkus to prosím znovu. Tvůj uložený postup zůstává zachovaný.</p><button type="button" style="min-height:48px;padding:12px 24px;border:0;border-radius:12px;background:#365447;color:white;font:700 17px system-ui;cursor:pointer">Zkusit znovu</button></div>';
 panel.querySelector('button').addEventListener('click',()=>location.reload());
 document.body.appendChild(panel);panel.querySelector('button').focus();
}
function mergeRollingContent(delta){
 if(!puzzleDB||![1,2].includes(Number(delta?.version||0)))return false;
 for(const diff of Object.keys(DIFF)){
  const base=puzzleDB.free?.[diff]||[],incoming=delta.puzzles?.[diff]||[],seen=new Set(base.map(p=>p.id));
  for(const p of incoming)if(!seen.has(p.id)){base.push(p);seen.add(p.id)}
  base.sort((a,b)=>(Number(a.meta?.level)||9999)-(Number(b.meta?.level)||9999));puzzleDB.free[diff]=base;
 }
 puzzleDB.rollingContent={...(puzzleDB.rollingContent||{}),...(delta.meta||{})};
 puzzleDB.contentStatus={asOf:delta.asOf,latestBatch:delta.latestBatch||null,nextRelease:delta.nextRelease||null,availableFreeCounts:delta.availableFreeCounts||{}};
 return true;
}
function renderAfterRollingContent(){renderDaily();renderFree();renderProfile();globalThis.PropletArchiveContinuation?.refresh()}
async function refreshRollingContent(){
 const url=rollingContentUrl(),headers=CONTENT_PREVIEW_DATE?{'X-Proplet-Preview-As-Of':CONTENT_PREVIEW_DATE}:{};
 if('caches' in window){
  try{
   const exact=await caches.match(url);
   if(exact){const data=await exact.clone().json();if(mergeRollingContent(data))renderAfterRollingContent()}
   else if(!CONTENT_PREVIEW_DATE){
    const previous=await caches.match('/api/rolling-content',{ignoreSearch:true});
    if(previous){const data=await previous.clone().json(),safeAsOf=data?.asOf;if((!safeAsOf||safeAsOf<=pragueDateISO())&&mergeRollingContent(data))renderAfterRollingContent()}
   }
  }catch{}
 }
 if(navigator.onLine===false)return null;
 try{const r=await fetch(url,{cache:'no-store',headers});if(!r.ok)throw new Error('rolling-content');const fresh=await r.json();if(mergeRollingContent(fresh))renderAfterRollingContent();return fresh}catch{return null}
}

function requestedGuideMode(params){
 // Invitations, auth callbacks and explicit previews retain their own entry flows.
 if(location.hash||params.size!==2||params.get('via')!=='pruvodce')return null;
 const mode=params.get('open');
 return mode==='daily'||mode==='tajenka'?mode:null;
}
function openGuideGame(mode){
 if(currentScreen!=='daily'||openTransientModal())return;
 history.replaceState(history.state,'',location.pathname);
 if(!allowAccountGameStart())return;
 if(mode==='daily'){startDaily();return}
 if(!TAJENKA_AVAILABLE||!tajenkaPuzzle){showToast('Tajenka teď není k dispozici. Můžeš si zahrát dnešní výzvu.');return}
 const completion=tajenkaCompletion();
 if(completion)showTajenkaRecap(completion);
 else startTajenka();
}

async function openLastMoveSample(){
 try{
  if(getProfile()?.id)return;
  const board=globalThis.PROPLET_LAST_MOVE_BOARD;
  if(!board?.answers?.length)throw new Error('sample-unavailable');
  if(await startGame(board,'free',null,{lastMoveSample:true})&&currentGame?.puzzle===board)
   message(`Zbývá doplést slovo ${board.answers.at(-1).word}.`);
 }catch{showToast('Ukázku se nepodařilo načíst. Zkus ji otevřít znovu.')}
}

async function boot(){
 // An explicit board has one owner. The sharing module can load either side
 // of proplet:ready. It must not race the experiment, training or navigation.
 const linkParams=new URLSearchParams(location.search);
 const boardLink=!!linkParams.get('play')?.trim()&&['free','daily','tajenka'].includes(linkParams.get('kind')??'free');
 const extraLink=linkParams.get('open')==='daily-special'&&!!linkParams.get('puzzle');
 const boardBoot=window.PropletBoardEntry={ready:false,pending:false};
 // Install reporting before boot awaits; errors in startup must retain their producer.
 bindClientErrorReporting();
 // Resolve the capability before content selection, auth-return sync or the first render.
 if(previewRuntime()&&navigator.onLine!==false)await loadRuntimeCapabilities();
 try{await ensureFirstStepsRuntime()}catch{reportClientError('first_steps_module_unavailable','first-steps-contract')}
 applyTheme(getSettings().theme);showPuzzleBootLoading();
 if(!dailyTajenkaUI?.isReview()){migrateScopedStorage();migrateTajenkaStorage()}
 globalThis.PropletArchiveExperience?.configure();
 const entryParams=new URLSearchParams(location.search),forcedTutorial=entryParams.get('tutorial')==='1';
 const lastMoveSample=globalThis.PROPLET_LOCAL_BOARD_PREVIEW===true&&entryParams.get('ukazka')==='posledni-tah'&&!getProfile()?.id;
 if(lastMoveSample)globalThis.PROPLET_LAST_MOVE_SAMPLE=true;
 const guideMode=requestedGuideMode(entryParams),tajenkaReview=dailyTajenkaUI?.isReview();
 const stampPreview=previewRuntime()&&['dar','prosba'].includes(entryParams.get('pet_otisku'));
 const restoreSpojky=history.state?.proplet===true&&history.state.screen==='spojky';
 const spojkyEntry=!forcedTutorial&&(entryParams.get('open')==='spojky'||restoreSpojky||spojkyScorePreviewRoute(entryParams));
 const spojkyReview=window.PROPLET_RUNTIME_META?.environment==='preview'&&/^\d{4}-\d{2}-\d{2}$/.test(entryParams.get('spojkyReview')||'');
 const restoreZapletka=history.state?.proplet===true&&history.state.screen==='zapletka'&&!entryParams.has('open');
 const zapletkaEntry=!!window.PropletZapletka&&!forcedTutorial&&!guideMode&&!tajenkaReview&&!stampPreview&&!lastMoveSample&&!entryParams.has('auth')&&!entryParams.has('play')&&!entryParams.has('invite')&&(entryParams.get('open')==='zapletka'||restoreZapletka);
 const reserved=guideMode||tajenkaReview||stampPreview||spojkyEntry||spojkyReview||lastMoveSample||zapletkaEntry;
 const sharedEntry=!reserved&&!forcedTutorial&&!entryParams.has('auth')&&(boardLink||extraLink);
 const standaloneEntry=reserved||sharedEntry;
 if(navigator.onLine!==false&&freshStarterVisit()&&!forcedTutorial)await loadRuntimeCapabilities();
 try{
  // A slow config is not an explicit opt-out. Only the server can enroll
  // a fresh production visitor. It returns variant:null when enrollment is off.
  const unknownEntry=!runtimeCapabilitiesChecked&&window.PROPLET_RUNTIME_META?.environment==='production'&&freshStarterVisit();
  if(navigator.onLine!==false&&!standaloneEntry&&!forcedTutorial)await window.PropletFirstSteps.prepareEntry(entryExperimentEnabled||unknownEntry,entryExperimentTest);
 }catch{reportClientError('entry_assignment_failed','entry-contract');showPuzzleBootError();return}
 if(!sharedEntry&&!guideMode&&!tajenkaReview&&!spojkyEntry&&!spojkyReview&&!zapletkaEntry&&freshStarterVisit()&&!window.PropletFirstSteps?.directEntryPending()){starterBootTrace=createStarterTrace();trackStarterPhase(starterBootTrace,'requested')}
 try{puzzleDB=await loadPuzzleDatabaseWithRecovery();trackStarterPhase(starterBootTrace,'data_ready')}catch{if(!guideMode)window.PropletFirstSteps?.recordEntryLoadFailure?.();trackStarterPhase(starterBootTrace,'failed','data');try{reportClientError('puzzle_boot_failed','both-attempts-failed')}catch{}showPuzzleBootError();return}
 // A fresh direct visit needs just the assigned board. The hydrator checks
 // its provenance again and still falls back to the full bank if necessary.
 const directVisit=!standaloneEntry&&!forcedTutorial&&window.PropletFirstSteps?.directEntryPending();
 const quickEntry=directVisit&&window.PropletFirstSteps.entryHeaders?.()['X-Proplet-Entry-Variant']==='B'&&
  !location.hash&&!['open','play','invite','auth','via','review','ref'].some(k=>entryParams.has(k));
 if(puzzleDB.bootstrapSchema===1&&navigator.onLine!==false&&directVisit&&!(quickEntry&&puzzleDB.directEntryPuzzle?.id==='g4-e-009')){
  window.__PROPLET_FETCH_FULL_PUZZLE_DATA?.().catch(()=>{});
 }
 const requestedOpen=entryParams.get('open');
 // The installed game's ordinary launch can render the saved bank and account
 // history immediately. Explicit connected entry links keep their published content gates.
 const localLaunch=navigator.onLine===false||(isStandaloneApp()&&!puzzleDB.bootstrapSchema&&!location.hash&&!guideMode&&(!requestedOpen||requestedOpen==='free')&&!entryParams.has('play')&&!forcedTutorial);
 let lastKnownDate=pragueDateISO();
 const refreshDailyAfterResume=async()=>{
  const now=pragueDateISO();
  if(now!==lastKnownDate){
   lastKnownDate=now;
   // Expire last week's entry on both screens even if the device wakes up offline.
   renderNewContentBanner('#todayNewContentBanner');renderNewContentBanner();
   refreshRollingContent().catch(()=>{});
   loadTajenkaFixture().finally(renderTajenkaEntry);
  }
  if(navigator.onLine===false)return;
  await Promise.allSettled([refreshDatedDaily(),refreshDatedSpecial()]);
  if(currentScreen!=='game')renderDaily();
 };
 if(!localLaunch&&!quickEntry){
  await Promise.allSettled([refreshDatedDaily(),refreshDatedSpecial()]);
  await loadTajenkaFixture();
  await freeOrder().configure();freeOrderLastRefreshAt=Date.now();
 }
 document.body.classList.remove('landscape-game-blocked');if(!tajenkaReview)reconcileLocalGen4Rewards();
 // Archive also installs on proplet:ready and retries on reconnection.
 if(!localLaunch)await globalThis.PropletArchiveExperience?.install();
 bind();bindClientErrorReporting();initNavigation();
 if(requestedOpen==='free')nav('free',{replace:true});
 updateProfileChip();const footerVersion=$('#appVersionFooter');if(footerVersion)footerVersion.textContent=`Proplet v${APP_VERSION}`;
 claimTelemetryAfterAuth();trackProductEvent('app_open');trackInboundCampaign();trackAppSession();
 renderDaily();renderFree();renderProfile();renderInstallUI();
 if(localLaunch&&navigator.onLine===false)loadTajenkaFixture().then(renderTajenkaEntry);
 if((localLaunch||quickEntry)&&navigator.onLine!==false){
  refreshDailyAfterResume().catch(()=>{});
  loadTajenkaFixture().then(renderTajenkaEntry);
  refreshFreeOrder();
 }
 if(!guideMode&&requestedOpen==='tajenka'&&!entryParams.has('play')&&TAJENKA_AVAILABLE)setTimeout(startTajenka,0);
 refreshRollingContent().catch(()=>null);syncQueue({announce:false});refreshRescueStatus();
 setTimeout(()=>{
  const installPreview=openInstallPreview();
  const directEntry=!standaloneEntry&&!installPreview&&!forcedTutorial&&window.PropletFirstSteps?.openDirectEntry();
  if(lastMoveSample)openLastMoveSample();
  else if(guideMode)openGuideGame(guideMode);
  else if(zapletkaEntry)window.PropletZapletka.openEntry(restoreZapletka);
  else if(spojkyEntry){
   const open=()=>window.PropletSpojky?.openEntry(restoreSpojky);
   if(window.PropletSpojky)open();else document.addEventListener('proplet:spojky-ready',open,{once:true});
  }
  else if(!standaloneEntry&&!directEntry&&!installPreview&&!(!livePlayerPreview()&&window.PROPLET_RUNTIME_META?.gen5CandidatePreview&&entryParams.get('releasePreview')==='1'))openOnboarding(forcedTutorial);
  const screen=currentScreen,sequence=gameLaunchSequence;
  boardBoot.pending=sharedEntry&&!installPreview;
  boardBoot.isCurrent=()=>boardBoot.pending&&currentScreen===screen&&gameLaunchSequence===sequence;
  boardBoot.ready=true;
  document.dispatchEvent(new CustomEvent('proplet:ready',{detail:{localLaunch}}));
  if(boardBoot.pending&&extraLink&&!boardLink){
   openSpecialInvitation(boardBoot).finally(()=>{boardBoot.pending=false});
  }else if(!standaloneEntry&&!installPreview&&!directEntry)openSpecialInvitation().catch(()=>{});
 },80);
 window.addEventListener('online',refreshDailyAfterResume);window.addEventListener('focus',refreshDailyAfterResume);window.addEventListener('pageshow',refreshDailyAfterResume);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshDailyAfterResume()});
 const refreshFreeOrderAfterResume=()=>refreshFreeOrder({forceConfig:true,minAgeMs:0});
 window.addEventListener('online',()=>refreshFreeOrder({forceConfig:true,minAgeMs:0}));
 window.addEventListener('focus',refreshFreeOrderAfterResume);
 window.addEventListener('pageshow',refreshFreeOrderAfterResume);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshFreeOrderAfterResume()});
 window.addEventListener('storage',()=>{renderFree();renderQuickPlay();if(currentScreen!=='game'){renderDaily();renderProfile()}});
 registerServiceWorker();installOfflineSupport();setTimeout(updatePushUI,700);setTimeout(maybeOpenQaDashboard,900);
 setInterval(()=>{if(pragueDateISO()!==lastKnownDate)refreshDailyAfterResume();if(navigator.onLine){productAnalytics()?.flush();if(getQueue().length)syncQueue({announce:false})}},60000);
}
function installEngagementModules(){
 window.PropletEngagementOnboarding?.install();
 window.PropletEngagementNudges?.install({
  maybeOfferFirstWinReturnNudge,maybeOfferAccountNudge,maybeOfferPushNudge,maybeOfferInstallNudge,
  hideWin:()=>$('#winModal')?.classList.add('hidden'),performPostWinAction,
  onBeforeInstallPrompt:event=>{event.preventDefault();deferredInstallPrompt=event;renderInstallUI()},
  onAppInstalled:()=>{deferredInstallPrompt=null;saveInstallNudgeState({...getInstallNudgeState(),installed:true,done:true,installedAt:new Date().toISOString()});trackProductEvent('pwa_installed');renderInstallUI()}
 });
}
function installContentModules(){dailyOrchestration().install();rankingsOrchestration().install()}
if(typeof window!=='undefined'&&typeof document!=='undefined'){installEngagementModules();installContentModules();boot()}
if(typeof module!=='undefined'&&module.exports)module.exports={WIN_PRAISE,stableTextIndex,completionPraise};
