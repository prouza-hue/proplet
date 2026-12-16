/* A private, voluntary exchange between two players. No account identifiers,
   words or paths in the message. This keeps casual spoilers out of previews.
   The game already ships the board to the client: this is not authentication.
   Shared performance must never be used for rewards, ranking or game state. */
(()=>{
 'use strict';
 const $=s=>document.querySelector(s);
 const keyFor=(p,ctx)=>challengeKey(ctx.kind,p,ctx.dailyDate);
 const scope=()=>getProfile()?.id||getAnonymousId();
 const today=()=>Date.now();
 const contacts=new WeakMap();
 const maxAge=30*86400000;
 const slot=()=> 'proplet:friend-boards:v1:'+scope();
 function historyRows(){
  try{
   return JSON.parse(localStorage.getItem(slot())||'[]').filter(x=>x?.at>today()-maxAge).slice(0,32);
  }catch{return []}
 }
 function remember(p,ctx,record){
  try{
   const key=keyFor(p,ctx),rows=historyRows().filter(x=>x.key!==key);
   localStorage.setItem(slot(),JSON.stringify([{key,id:p.id,record,at:today()},...rows].slice(0,32)));
  }catch{/* Old results still allow a time-only comparison. */}
 }
 function pack(game){
  const first=game.found?.[0],position=game.puzzle?.answers?.findIndex(a=>a.word===first?.word);
  return [position>=0?position:-1,game.calmMode?0:Math.max(1,Math.floor(game.elapsedMs/1000)),
          Math.max(1,game.moves||1),game.hints||game.hintsUsed||0,
          game.calmMode?1:0,game.disconnected||game.mergedAttempts||game.friendInterrupted||game.timingUnverified?1:0];
 }
 function valid(p,a){
  return Array.isArray(a)&&a.length===6&&a.every(Number.isSafeInteger)&&a[0]>=-1&&a[0]<p.answers.length&&
    a[1]>=0&&a[1]<=604800&&a[2]>=1&&a[2]<1000000&&a[3]>=0&&a[3]<10000&&[0,1].includes(a[4])&&[0,1].includes(a[5]);
 }
 function view(p,a,avatar){
  return {word:p.answers[a[0]]?.word||null,elapsedMs:a[1]*1000,moves:a[2],hints:a[3],calm:!!a[4],interrupted:!!a[5],avatar};
 }
 function previous(p,ctx){
  const key=keyFor(p,ctx),saved=getState().completed?.[key];
  if(!saved||saved.puzzleId!==p.id)return null;
  const row=historyRows().find(x=>x.key===key&&x.id===p.id);
  if(row&&valid(p,row.record))return row.record;
  const partial=pack({...saved,puzzle:p});
  return valid(p,partial)?partial:null;
 }
 // Only derive an opening key on a completed local board. Bind ciphertext
 // to its board, edition and mode. Never trust a field coming from a link.
 async function materials(p,ctx){
  const utf8=new TextEncoder(),subtle=crypto.subtle;
  const keyBytes=await subtle.digest('SHA-256',utf8.encode(JSON.stringify(['proplet-friend-v1',p.id,
    p.answers.map(a=>[a.word,a.path])])));
  const key=await subtle.importKey('raw',keyBytes,'AES-GCM',false,['encrypt','decrypt']);
  return {key,additionalData:utf8.encode(keyFor(p,ctx))};
 }
 async function seal(p,ctx,scores){
  if(!scores.every(a=>valid(p,a)))throw Error('score');
  const {key,additionalData}=await materials(p,ctx),iv=crypto.getRandomValues(new Uint8Array(12));
  const clear=new TextEncoder().encode(JSON.stringify(scores));
  const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,clear));
  return btoa(String.fromCharCode(...iv,...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 }
 async function unseal(p,ctx){
  const token=ctx.envelope;
  if(!/^[a-zA-Z0-9_-]{48,300}$/.test(token))throw Error('format');
  const bytes=Uint8Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const {key,additionalData}=await materials(p,ctx);
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData},key,bytes.slice(12));
  const scores=JSON.parse(new TextDecoder().decode(clear));
  if(!Array.isArray(scores)||scores.length!==(ctx.reply?2:1)||!scores.every(a=>valid(p,a)))throw Error('scores');
  return scores;
 }
 function address(p,ctx,token,reply){
  const url=new URL('/vyzva.html',SHARE_URL);
  url.searchParams.set('play',p.id);
  url.searchParams.set('kind',ctx.kind);
  if(ctx.kind==='daily')url.searchParams.set('date',ctx.dailyDate);
  url.searchParams.set('via',reply?'friend-reply':'friend-word');
  url.hash='spolu='+token;
  return url.href;
 }
 async function prepare(g){
  if(!g.finished||g.isReplay||!['daily','free'].includes(g.mode))return null;
  const p=g.puzzle,ctx={kind:g.mode,dailyDate:g.dailyDate};
  const score=pack(g);
  if(score[0]<0)return null;
  const owner=scope();
  const token=await seal(p,ctx,[score]);
  if(owner!==scope()||g!==currentGame)return null;
  remember(p,ctx,score);
  return address(p,ctx,token,false);
 }
 // Start preparation before the physical share click. A network or crypto
 // await inside that click can consume transient activation on mobile.
 function preload(g){
  if(!contacts.has(g))contacts.set(g,prepare(g).catch(()=>null));
  return contacts.get(g);
 }
 function measure(event,ctx){
  window.PropletGrowth?.emit(event,{placement:ctx.reply?'friend_reply':'landing',channel:ctx.reply?'reply':'board',mode:ctx.kind,variant:'first_word_v1'});
 }
 let active=null;
 function close(){
  const dialog=$('#friendModal');
  if(!dialog)return;
  const old=active;active=null;dialog.remove();
  if(old?.origin?.isConnected)old.origin.focus({preventScroll:true});
  if($('#winModal:not(.hidden)'))$('#winPrimaryBtn')?.focus({preventScroll:true});
 }
 function nextPuzzle(p){
  const run=freeProgress('easy'),state=getState();
  return [run.nextUnsolved,...(run.list||[])].find(q=>q?.id&&q.id!==p.id&&!state.completed?.['free:'+q.id]
    &&!state.inProgress?.['free:'+q.id]&&!q.meta?.archiveExperience);
 }
 async function compare(p,ctx,mine,isCurrent){
  const owner=scope();
  let pair;
  try{pair=await unseal(p,ctx)}catch{return false}
  if(!isCurrent()||owner!==scope()||!window.PropletFriendView)return false;
  const mineCard=ctx.reply&&mine[0]===-1?pair[0]:mine;
  const other=pair.at(-1),same=mineCard[0]>=0&&mineCard[0]===other[0];
  const response=ctx.reply?null:await seal(p,ctx,[other,mineCard]);
  if(!isCurrent()||owner!==scope())return false;
  close();
  const dialog=document.createElement('div');
  dialog.className='modal';dialog.id='friendModal';dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','friendTitle');
  const sheet=document.createElement('div');sheet.className='modal-card friend-sheet';
  dialog.append(sheet);
  const status=document.createElement('p'),manual=document.createElement('textarea');
  status.id='friendStatus';status.setAttribute('role','status');
  manual.hidden=true;manual.id='friendManual';manual.readOnly=true;manual.setAttribute('aria-label','Odpověď ke zkopírování');
  const current=()=>active?.dialog===dialog&&owner===scope()&&dialog.isConnected;
  let busy=false;
  async function onReply(){
   if(busy||!response||!current())return;
   busy=true;status.textContent='';manual.hidden=true;
   const lead=mineCard[0]<0||other[0]<0?'Mám dohráno!':same?'První slovo máme stejné!':'Každý jsme začali jinak!';
   const text=lead+(mineCard[4]?' Díky za výzvu!':' Můj čas je '+fmtTime(mineCard[1]*1000).replace(/^0(?=\d:)/,'')+'.');
   const url=address(p,ctx,response,true),body=text+'\n'+url;
   const reply={...ctx,reply:true};
   try{
    if(navigator.share){
     measure('growth_native_requested',reply);
     try{
      await navigator.share({title:'Proplet',text,url});
      if(current()){status.textContent='Odpověď předána ke sdílení.';measure('growth_reply_shared',reply)}
      return;
     }catch(error){if(!current()||error?.name==='AbortError')return}
    }
    measure('growth_copy_requested',reply);
    await navigator.clipboard.writeText(body);
    if(current()){status.textContent='Odpověď i odkaz jsou ve schránce.';measure('growth_reply_shared',reply)}
   }catch{
    if(current()){
     status.textContent='Označenou odpověď zkopíruj ručně.';
     manual.value=body;manual.hidden=false;manual.focus();manual.select();
    }
   }finally{busy=false}
  }
  async function onRematch(){
   if(busy||!current())return;
   busy=true;
   try{
    await window.__PROPLET_ENSURE_FULL_PUZZLE_DB?.();
    if(!current())return;
    const target=nextPuzzle(p);
    if(!target){status.textContent='Nová snadná deska teď není k dispozici.';return}
    const ok=await startGame(target,'free',null,{friendRematch:true});
    if(currentGame?.puzzle?.id===target.id&&ok!==false&&owner===scope()){
     currentGame.friendRematch=true;
     $('#winModal')?.classList.add('hidden');
     close();measure('growth_rematch_started',ctx);
    }else if(current())status.textContent='Další desku se nepodařilo otevřít.';
   }catch{if(current())status.textContent='Zkus další kolo za chvíli.'}
   finally{busy=false}
  }
  window.PropletFriendView.render(sheet,{mine:view(p,mineCard,ctx.reply?0:1),other:view(p,other,ctx.reply?1:0),
    canReply:!!response,canRematch:true,onReply,onRematch,onContinue:close});
  sheet.append(status,manual);
  active={dialog,origin:document.activeElement};
  dialog.addEventListener('click',event=>{if(event.target===dialog)close()});
  document.body.append(dialog);$('#friendTitle')?.focus({preventScroll:true});
  measure(ctx.reply?'growth_reply_opened':'growth_compare_opened',ctx);
  return true;
 }
 async function reopen(p,ctx,ready){
  try{
   const record=previous(p,ctx);
   if(!record)return false;
   if(!ctx.envelope){
    if(ready())showToast('Desku už máš hotovou. Pro porovnání otevři celý odkaz.');
    return true;
   }
   if(!await compare(p,ctx,record,ready)&&ready())showToast('Desku už máš hotovou. Porovnání se nepodařilo načíst.');
   return true;
  }catch{return false}
 }
 async function finished(g,ctx){
  if(!ctx.envelope||g.isReplay||!g.finished||!g.puzzle)return false;
  try{
   const record=pack(g);
   remember(g.puzzle,ctx,record);
   return await compare(g.puzzle,ctx,record,()=>currentGame===g&&!!$('#winModal:not(.hidden)'));
  }catch{return false}
 }
 document.addEventListener('proplet:account-changed',close);
 document.addEventListener('proplet:screen-changed',()=>{if(active)close()});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&window.currentGame?.sharedChallenge?.envelope&&!currentGame.finished)currentGame.friendInterrupted=true;
 });
 document.addEventListener('keydown',e=>{
  if(!active)return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return}
  if(e.key!=='Tab')return;
  const items=[...active.dialog.querySelectorAll('button,textarea')].filter(el=>!el.hidden&&!el.disabled);
  if(!items.length)return;
  if(e.shiftKey&&(document.activeElement===items[0]||document.activeElement===$('#friendTitle'))){e.preventDefault();items.at(-1).focus()}
  else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus()}
 },true);
 window.PropletFriendRound={preload,reopen,finished,close};
})();
