const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const runtime={window:{addEventListener(){}},document:{readyState:'loading'},location:{hostname:'hrajproplet.cz',origin:'https://hrajproplet.cz'}};
vm.runInNewContext(fs.readFileSync('public/runtime-meta.js','utf8'),runtime);
assert.equal(runtime.window.PROPLET_RUNTIME_META.capabilities.wordDiscoveryBoardXpLimit,null);
assert.equal(runtime.window.PROPLET_RUNTIME_META.capabilities.wordDiscoveryDailyXpLimit,null);
const source=fs.readFileSync('public/valid-word-feedback-v3330.js','utf8');
const code=source.slice(source.indexOf('  const awardDiscovery='),source.indexOf('  const resetForGame='));
let loggedIn=false,online=true,awarded=0,requests=0;
const stores={guest:{entries:{}},alice:{entries:{}},bob:{entries:{}}};let owner='alice';
const c={RECOGNITION_VERSION:7,DISCOVERY_CLAIM_VERSION:2,rewardDisabled:()=>false,patchEffectiveStats(){},discoveryRewardKey:(p,w)=>p+':'+w,scope:()=>loggedIn?owner:'guest',
 readDiscoveryStore:s=>stores[s],writeDiscoveryStore:(value,s)=>stores[s]=value,profile:()=>loggedIn?{id:owner,token:'synthetic'}:null,
 normalize:w=>w,localDay:()=> '2026-10-21',navigator:{get onLine(){return online}},setTimeout(){},syncDiscoveries(){},
 creditRunXp:(_,n)=>awarded+=n,showXpPop(){},refreshVisibleUi(){},activeAccountScope:null,discoveryKnownKeys:new Set(),claimPayload:x=>x,
 api:async()=>{requests++;return {newlyGranted:true,awardedPoints:1,totalDiscoveryXp:requests}},markServerState(){},permanentClaimError:()=>false};
vm.createContext(c);vm.runInContext(code+';globalThis.award=awardDiscovery;',c);
const word=n=>({puzzleId:'board',mode:'free',difficulty:'easy',word:'word'+n,path:[0,1,2,3]});
(async()=>{
 for(let i=0;i<65;i++)assert.equal(await c.award(word(i)),'awarded');
 assert.equal(awarded,65);assert.equal(await c.award(word(64)),'duplicate');assert.equal(awarded,65);
 loggedIn=true;awarded=0;for(let i=0;i<65;i++)assert.equal(await c.award(word(i)),'awarded');
 assert.equal(requests,65);assert.equal(awarded,65);assert.equal(await c.award(word(64)),'duplicate');assert.equal(requests,65);
 online=false;assert.equal(await c.award(word(66)),'pending');assert.equal(awarded,65,'offline signed-in claim does not invent confirmed XP');assert.equal(stores.alice.entries['board:word66'].status,'pending');
 online=true;stores.alice.entries['board:word67']={status:'capped',limitReason:'daily_limit'};
 assert.equal(await c.award(word(67)),'awarded','a newly rediscovered formerly capped word may now earn XP');
 stores.alice.entries['board:word68']={status:'rejected',rejectedStatus:400,rejectedReason:'Slovo není v recognition lexikonu',recognitionVersion:6};
 assert.equal(await c.award(word(68)),'awarded','expanded dictionary can retry an earlier lexicon rejection');
 stores.alice.entries['board:word69']={status:'rejected',rejectedStatus:400,rejectedReason:'Slovo neodpovídá platné vedlejší cestě této desky',recognitionVersion:6};
 const beforeInvalid=requests;assert.equal(await c.award(word(69)),'duplicate');assert.equal(requests,beforeInvalid,'invalid trace rejections do not become automatic rewards');
 owner='bob';assert.equal(await c.award(word(0)),'awarded','another account has its own ledger');
 assert.equal(await c.award({...word(99),mode:'playtest'}),'disabled');
 // A late response from the previous account must not replace the new
 // account's XP or submit an old queued discovery under the new account.
 const storage=new Map(),doc=new EventTarget();
 const isolated={window:new EventTarget(),document:doc,setTimeout(){},
  localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  effectiveStats:()=>({points:15}),api:async()=>({totalDiscoveryXp:27,rewardKeys:[]})};
 vm.createContext(isolated);
 vm.runInContext(fs.readFileSync('public/app/account/session.js','utf8'),isolated);
 const session=isolated.window.PropletAccountSession.create({storage:isolated.localStorage,profileKey:'profile',
  onChange:()=>doc.dispatchEvent(new Event('proplet:account-changed'))});
 const alice={id:'a',token:'fixture-A'},bob={id:'b',token:'fixture-B'};
 isolated.getProfile=session.get;
 session.accept(alice);
 vm.runInContext(source,isolated);
 const discovery=isolated.window.PROPLET_WORD_DISCOVERY_API;
 await discovery.sync();
 assert.equal(discovery.xp(),27);
 session.clear();
 assert.equal(discovery.xp(),0);
 const guestLedger='proplet-v4-word-discovery-v1:guest';
 storage.set(guestLedger,JSON.stringify({entries:{valid:{status:'local'},invalid:{status:'rejected'},limited:{status:'capped'}}}));
 assert.equal(discovery.xp(),1,'rejected and capped discoveries must not inflate guest XP');
 storage.delete(guestLedger);
 session.accept(bob);
 assert.equal(isolated.effectiveStats().points,15,'before the first snapshot, B must not display A’s XP');
 const ledger='proplet-v4-word-discovery-v1:a';
 for(const delayed of ['status','claim']){
  const entries={first:{status:'pending',puzzleId:'old1'},second:{status:'pending',puzzleId:'old2'}};
  storage.set(ledger,JSON.stringify({entries}));
  session.accept(alice);
  let deliver;
  const attempts=[];
  isolated.api=async url=>{
   if(url.endsWith('/claim'))attempts.push(session.get().id);
   if(session.get().id==='b')return {totalDiscoveryXp:3,rewardKeys:[]};
   if(url.endsWith('/'+delayed))return new Promise(resolve=>{deliver=resolve});
   return {totalDiscoveryXp:27,rewardKeys:[]};
  };
  const old=discovery.sync();
  await new Promise(setImmediate);
  assert.equal(typeof deliver,'function');
  session.clear();session.accept(bob);
  await discovery.sync();
  assert.equal(discovery.xp(),3,'B can sync while A is awaiting a reply');
  deliver({totalDiscoveryXp:28,rewardKeys:[]});
  await old;
  assert.equal(discovery.xp(),3,'ignore late '+delayed);
  assert.deepEqual(attempts,delayed==='claim'?['a']:[]);
  assert.deepEqual(JSON.parse(storage.get(ledger)).entries,entries);
 }
 console.log('PASS guest/server >50 XP, exact deduplication, offline pending, former cap rediscovery and account isolation');
})().catch(e=>{console.error(e);process.exitCode=1});
