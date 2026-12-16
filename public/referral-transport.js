/* Real referral transport. No local game or reward simulation. */
(()=>{
'use strict';
const key='proplet:pending-referral:v1';
const valid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(s);
const preferences={getItem(k){try{return localStorage.getItem(k)}catch{return null}},setItem(k,v){try{localStorage.setItem(k,v)}catch{}}};
// Keep the existing registration contract tab-scoped. A recent, validated
// invitation in another window is only an offer to accept explicitly on Today.
const resumeKey='proplet:referral-resume:v1',resumeTtl=30*60000;
let handoffSaved=false;
function guestScope(){try{return typeof getAnonymousId==='function'?getAnonymousId():null}catch{return null}}
function readCode(storageKey,ttl){
 try{
  const store=storageKey===key?sessionStorage:localStorage;
  const record=JSON.parse(store.getItem(storageKey)||'null');
  if(!record)return null;
  const age=Date.now()-record.at;
  const scoped=(storageKey===key&&!record.guest)||(record.guest&&record.guest===guestScope());
  if(scoped&&valid(record.code)&&age>=0&&age<ttl)return record.code;
  store.removeItem(storageKey);
 }catch{}
 return null;
}
function pendingCode(){return readCode(key,30*86400000)}
function offeredCode(){return pendingCode()||readCode(resumeKey,resumeTtl)}
function clearGuest(code){
 try{if(!code||pendingCode()===code)sessionStorage.removeItem(key)}catch{}
 try{if(!code||readCode(resumeKey,resumeTtl)===code)localStorage.removeItem(resumeKey)}catch{}
}
function acceptOffer(code){
 if(profile()?.id||!model.ready||model.accepted||!valid(code)||code!==model.inviterCode||code!==offeredCode())return false;
 if(pendingCode()===code)return true;
 try{sessionStorage.setItem(key,JSON.stringify({code,at:Date.now(),guest:guestScope()}))}catch{return false}
 return pendingCode()===code;
}
const inbound=new URLSearchParams(location.search).get('invite');
if(valid(inbound)){try{sessionStorage.setItem(key,JSON.stringify({code:inbound,at:Date.now()}))}catch{}}
function profile(){try{return typeof getProfile==='function'?getProfile():null}catch{return null}}
const emptyModel=availability=>({availability,ready:false,incoming:false,accepted:false,paid:false,count:0,inviterName:'',inviterCode:'',referrals:[],inviteUrl:'',rewardDismissed:false});
const model=emptyModel('idle');
let flight=null,preparing=null,loadedAt=0,owner,ownerCode=null,generation=0,invalidNoticeShown=false;
function resetOwner(identity,code){
 owner=identity;ownerCode=code;generation++;flight=null;preparing=null;loadedAt=0;
 Object.assign(model,emptyModel('idle'));
}
async function load(force=false,{afterResult=false}={}){
 const identity=profile()?.id||null,code=identity?null:offeredCode();
 if(identity)clearGuest();
 if(owner!==identity||ownerCode!==code)resetOwner(identity,code);
 if(!identity&&!code){Object.assign(model,emptyModel('guest'));return model}
 // A status request started before the result reached the server cannot
 // confirm the fifth board. Wait for it, then fetch one post-write snapshot.
 if(flight&&afterResult&&identity){
  const before=generation;
  await flight;
  if(generation!==before||profile()?.id!==identity)return flight||model;
 }
 if(flight)return flight;
 if(!force&&loadedAt&&Date.now()-loadedAt<30000)return model;
 const requestOwner=identity,requestCode=code,requestGeneration=++generation;
 const isCurrent=()=>owner===requestOwner&&generation===requestGeneration&&(profile()?.id||null)===requestOwner;
 model.availability='loading';
 flight=(async()=>{
  try{
   let d;
   if(identity){d=await api('/api/referrals');if(!isCurrent())return model;
    if(d.enabled===false){Object.assign(model,emptyModel('disabled'));loadedAt=Date.now();return model}
    const i=d.incoming;
    Object.assign(model,{availability:'ready',ready:true,incoming:!!i,accepted:!!i,paid:!!i?.paid,count:i?.completedBoards||0,inviterName:i?.inviter?.name||'',inviterCode:i?.id||'',rewardDismissed:!!i?.rewardDismissed,inviteUrl:d.invite?.url||'',referrals:(d.referrals||[]).map(r=>({...r,count:r.completedBoards||0,accepted:true}))});
   }else{
    const code=requestCode;
    d=await api('/api/referrals/invite/'+encodeURIComponent(code));
    if(!isCurrent())return model;
    if(offeredCode()!==requestCode){resetOwner(null,null);return model}
    if(d.enabled===false){Object.assign(model,emptyModel('disabled'));loadedAt=Date.now();return model}
    Object.assign(model,{availability:'ready',ready:true,incoming:true,accepted:false,paid:false,count:0,inviterName:d.inviter?.name||'Kamarád',inviterCode:code,referrals:[],inviteUrl:'',rewardDismissed:false});
    // Never refresh the 30-minute handoff or count another visit on a
    // background status check, a Google callback, or a new window.
    const landingKey='proplet:referral-landing-seen:v1:'+code;
    const guest=guestScope();
    if(guest&&inbound===code&&!handoffSaved){
     handoffSaved=true;
     const scoped=JSON.stringify({code,at:Date.now(),guest});
     // If a second window signs in and out, even this tab must respect
     // the new local guest identity before it can register another player.
     try{sessionStorage.setItem(key,scoped)}catch{}
     preferences.setItem(resumeKey,scoped);
    }
    try{if(inbound===code&&(window.PROPLET_RUNTIME_ENV||window.PROPLET_RUNTIME_META?.environment)==='production'&&!sessionStorage.getItem(landingKey)&&typeof trackProductEvent==='function'){
     sessionStorage.setItem(landingKey,'1');trackProductEvent('referral_landing_validated',{entry_source:'landing'});
    }}catch{}
   }
   loadedAt=Date.now();
  }catch(e){
   if(isCurrent()){
    // Keep this owner's confirmed progress/history available through transient outages.
    // A first load remains not ready; another identity never inherits these fields.
    model.availability='error';loadedAt=0;
    if(Number(e.status)===404&&!requestOwner&&requestCode){
     clearGuest(requestCode);
     Object.assign(model,emptyModel('error'));
     if(inbound===requestCode&&!invalidNoticeShown&&typeof showToast==='function'){
      invalidNoticeShown=true;showToast('Tahle pozvánka už není dostupná. Proplet si můžeš zahrát i bez ní.');
     }
    }
   }
  }
  return model;
 })().finally(()=>{if(owner===requestOwner&&generation===requestGeneration)flight=null});
 return flight;
}
async function ensureInvite(){
 if(!profile()?.id)throw new Error('Nejdřív si vytvoř účet nebo se přihlas.');
 const identity=profile().id;
 if(owner!==identity)resetOwner(identity,null);
 if(preparing)return preparing;
 const request=api('/api/referrals/invite',{method:'POST',body:'{}'}).then(d=>{
  if(preparing!==request||profile()?.id!==identity)throw new Error('Účet se mezitím změnil.');
  if(!d.url)throw new Error('Pozvánku se nepodařilo připravit.');
  model.inviteUrl=d.url;return d.url;
 }).finally(()=>{if(preparing===request)preparing=null});
 preparing=request;return request;
}
async function dismiss(){const identity=profile()?.id;if(!identity)throw new Error('Nejdřív se přihlas.');await api('/api/referrals/dismiss',{method:'POST',body:'{}'});if(profile()?.id!==identity)throw new Error('Účet se mezitím změnil.');model.rewardDismissed=true}
window.PropletReferrals={model,profile,preferences,pendingCode,acceptOffer,load,ensureInvite,dismiss};
document.addEventListener('proplet:account-changed',()=>{
 const identity=profile()?.id||null,code=identity?null:offeredCode();
 if(identity)clearGuest();
 if(owner!==identity||ownerCode!==code)resetOwner(identity,code);
});
})();
