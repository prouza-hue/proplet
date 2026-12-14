const assert=require('node:assert/strict');
const {create:marketing,CONSENT_KEY}=require('../../public/app/marketing.js');
const {create:acquisition,parse,KEY}=require('../../public/app/acquisition.js');
const memory=new Map(), storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
let now=1e12;const sent=[];
const make=()=>marketing({storage,now:()=>now,enabled:()=>true,load(){},send:(...args)=>sent.push(args),revoke(){}});
let m=make();
const result={id:'new-account',accountCreated:true,email:'private@example.invalid',token:'secret'};
m.registration(result);assert.equal(sent.length,0,'No registration without consent');
m.choose('granted');m.registration({...result,accountCreated:false});
assert.equal(sent.filter(e=>e[0]==='CompleteRegistration').length,0,'Login/link must not be a signup');
m.registration(result);m.registration(result);m=make();m.registration(result);
assert.deepEqual(sent.filter(e=>e[0]==='CompleteRegistration'),[['CompleteRegistration',{},true]],'Standard event once across callback retries and reload, without personal data');
m.choose('denied');m.registration({id:'other',accountCreated:true});
assert.equal(sent.filter(e=>e[0]==='CompleteRegistration').length,1);
const url='https://hrajproplet.cz/?utm_source=ig&utm_medium=paid_social&utm_campaign=52512345&utm_content=52523456&utm_term=52534567&fbclid=not-to-store';
let allowed=false;const a=acquisition({storage,url,allowed:()=>allowed,now:()=>now});
assert.deepEqual(a.headers(),{});assert.equal(memory.has(KEY),false);
allowed=true;const headers=a.headers();assert.equal(headers['X-Proplet-Acquisition-ad'],'52523456');
assert.ok(!memory.get(KEY).includes('fbclid'));
const oauth=acquisition({storage,url:'https://hrajproplet.cz/?auth=google#access_token=secret',allowed:()=>allowed,now:()=>now});
assert.deepEqual(oauth.headers(),headers,'Attribution survives same-tab OAuth without storing its tokens');
now+=8*86400000;assert.deepEqual(oauth.headers(),{},'Seven day expiry');
allowed=false;a.headers();assert.equal(memory.has(KEY),false,'Revocation clears attribution');
for(const bad of [url.replace('52523456','person@example.com'),url.replace('paid_social','email'),url.replace('utm_source=ig','utm_source=unknown')])assert.equal(parse(bad),null);
const disabled=marketing({storage,enabled:()=>false,load(){throw Error('must not load')},send(){throw Error('must not send')},revoke(){}});disabled.choose('granted');disabled.registration(result);
console.log('PASS new-account conversion, consent, PII isolation, callback dedup, campaign IDs, OAuth and expiry');

allowed=true;const queueHeaders={...headers,'X-Proplet-Auth-At-Event':'anonymous'};
assert.deepEqual(a.filterHeaders(queueHeaders),queueHeaders);
allowed=false;assert.deepEqual(a.filterHeaders(queueHeaders),{'X-Proplet-Auth-At-Event':'anonymous'},'Queued attribution is removed on withdrawal; analytics context remains');
const fs=require('node:fs'),vm=require('node:vm'),app=fs.readFileSync('public/app.js','utf8');
const ctx={window:{PropletMarketing:{},PropletAcquisition:{headers:()=>headers}},currentGame:null,getProfile:()=>null,APP_PREVIEW_RELEASE:'test',URLSearchParams,location:{search:''}};
vm.createContext(ctx);vm.runInContext(app.slice(app.indexOf('function analyticsHeaders('),app.indexOf('function productAnalytics()')),ctx);
assert.equal(ctx.analyticsHeaders('app_session_started')['X-Proplet-Acquisition-ad'],'52523456');
assert.equal(ctx.analyticsHeaders()['X-Proplet-Acquisition-ad'],undefined,'Transport never attributes old queued events to current campaign');

const callbackConsent=marketing({storage,now:()=>now,enabled:()=>false,load(){throw Error('OAuth must not load Pixel')},send(){throw Error('OAuth must not send Pixel')},revoke(){}});
callbackConsent.choose('granted');assert.equal(callbackConsent.consented(),true);assert.equal(callbackConsent.allowed(),false,'Consent survives OAuth while Pixel waits for URL cleanup');

// A later explicit campaign cannot borrow the previous ad's identity in a reused tab.
const root='https://hrajproplet.cz/';
const visit=(href,store=storage)=>acquisition({storage:store,url:href,allowed:()=>allowed,now:()=>now});
allowed=true;
for(const next of [url.replace('utm_source=ig','utm_source=reddit'),url.replace('paid_social','email'),
    url.replace('52523456','{ad.id}'),root+'?utm_source=fb',root+'?UTM_Campaign=other',
    root+'?fbclid=another-click',url+'&utm_term=12345',url+'&UTM_SOURCE=fb']){
  assert.deepEqual(visit(url).headers(),headers);
  const second=visit(next);
  assert.equal(parse(next),null);
  assert.deepEqual(second.headers(),{});
  assert.equal(memory.has(KEY),false);
  assert.deepEqual(visit(root).headers(),{},'Clean navigation cannot restore a discarded attribution');
  assert.deepEqual(second.filterHeaders(queueHeaders),queueHeaders,'Respect captured events from before the change of source');
}
assert.deepEqual(visit(url).headers(),headers);
const unavailable=visit(root+'?utm_source=reddit',{...storage,removeItem(){throw Error('Storage unavailable')}});
assert.deepEqual(unavailable.headers(),{});
assert.deepEqual(unavailable.headers(),{},'Never fall back to a stale ad after a failed removal');
const nextAd=url.replace('utm_source=ig','utm_source=fb').replace('52523456','52523457');
const updated=visit(nextAd).headers();
assert.equal(updated['X-Proplet-Acquisition-source'],'fb');
assert.equal(updated['X-Proplet-Acquisition-ad'],'52523457');
now+=86400000;
assert.deepEqual(visit(nextAd).headers(),updated,'Reload preserves the original touch');
assert.deepEqual(visit(root+'?auth=google&code=temporary&state=state').headers(),updated);
assert.deepEqual(visit(root).headers(),updated,'Untagged same-tab navigation keeps the existing seven-day policy');
now+=6*86400000;
assert.deepEqual(visit(root).headers(),{},'A reload does not extend the seven-day attribution window');

// The browser module must leave the active tab untouched until the visit is activated.
const landingWindow={document:{prerendering:true},sessionStorage:storage,PropletMarketing:{consented:()=>true},
  location:{href:root+'?utm_source=reddit',hostname:'hrajproplet.cz'}};
vm.runInNewContext(fs.readFileSync(require.resolve('../../public/app/acquisition.js'),'utf8'),{window:landingWindow,URL});
const previous=memory.get(KEY);
assert.equal(Object.keys(landingWindow.PropletAcquisition.headers()).length,0);
assert.equal(memory.get(KEY),previous);
landingWindow.document.prerendering=false;
assert.equal(Object.keys(landingWindow.PropletAcquisition.headers()).length,0);
assert.equal(memory.has(KEY),false);
console.log('PASS explicit campaign change, stale storage, prerender, same-tab continuation, OAuth and expiry');

// Use both browser adapters. No scripts or analytics ever leave this fixture.
const cookieStore = new Map(), local = {getItem:k=>cookieStore.get(k),setItem:(k,v)=>cookieStore.set(k,v),removeItem:k=>cookieStore.delete(k)};
const client = {localStorage:local,sessionStorage:storage,location:new URL(url),addEventListener(){},
  document:{querySelectorAll:()=>[],createElement:()=>({}),head:{appendChild(){}}}};
const run = name=>vm.runInNewContext(fs.readFileSync(require.resolve('../../public/app/'+name+'.js'),'utf8'),{window:client,URL,Date});
local.setItem(CONSENT_KEY,JSON.stringify({value:'granted',at:1}));
run('acquisition');run('marketing');
assert.equal(client.PropletMarketing.status(),null);
client.PropletMarketing.choose('granted');
assert.equal(client.PropletAcquisition.headers()['X-Proplet-Acquisition-ad'],'52523456','A new paid landing can obtain fresh consent');
client.PropletMarketing.choose('denied');
assert.equal(memory.has(KEY),false,'Withdraw immediately even when no further events occur');
client.PropletMarketing.choose('granted');
assert.equal(Object.keys(client.PropletAcquisition.headers()).length,0,'Regrant alone cannot revive the previous landing');
assert.equal(memory.has(KEY),false);
client.location=new URL('https://hrajproplet.cz/privacy.html');
delete client.PropletAcquisition;
storage.setItem(KEY,'cached');
run('marketing');
client.PropletMarketing.choose('denied');
assert.equal(memory.has(KEY),false,'Privacy settings revoke the stored campaign without loading the game');
console.log('PASS immediate same-tab and privacy-page attribution revocation');
