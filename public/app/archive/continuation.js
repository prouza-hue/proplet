// The catalogue owns eligibility and board selection. These shortcuts never award XP.
(() => {
 'use strict';
 const archive=()=>window.PropletArchiveExperience;
 const seen=new Set();
 let result=null, observer=[], visit=0, bootWatch=null;
 function once(event,source,diff){
   const key=[playerScope(),event,source,diff].join('/');
   if(seen.has(key))return;
   seen.add(key);
   trackProductEvent(event,{archiveSource:source,archiveDifficulty:diff});
 }
 function observe(button,source,diff){
   if(!button||document.hidden||typeof IntersectionObserver==='undefined')return;
   const loader=$('#propletBootScreen');
   if(loader){
     if(!bootWatch){
       bootWatch=new MutationObserver(()=>{
         if(loader.isConnected)return;
         bootWatch.disconnect();bootWatch=null;refresh();
       });
       bootWatch.observe(loader.parentNode,{childList:true});
     }
     return;
   }
   const epoch=visit;
   const navBar=currentScreen==='free'?$('.bottom-nav'):null;
   const inset=navBar&&getComputedStyle(navBar).position==='fixed'?Math.max(0,innerHeight-navBar.getBoundingClientRect().top):0;
   const watcher=new IntersectionObserver(entries=>{
     for(const entry of entries){
       if(epoch!==visit||document.hidden||entry.intersectionRatio<0.5||!entry.target.isConnected)continue;
       if(source==='result'||source==='next'){
         if(!visibleResult()||!result.direct)continue;
       }else if(currentScreen!=='free')continue;
       const rect=entry.boundingClientRect;
       if(rect&&!entry.target.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)))continue;
       once('archive_offer_shown',source,diff);
       watcher.disconnect();
     }
   },{threshold:[0.5,0.75,1],rootMargin:'0px 0px -'+inset+'px 0px'});
   observer.push(watcher);
   watcher.observe(button);
 }
 function resetObservers(){
   for(const watcher of observer)watcher.disconnect();
   observer=[];
 }
 function screen(name,previous){
   if(name===previous)return;
   // renderFree ran before this hook. Leave its observers attached on entry.
   if(name!=='free'){resetObservers();visit++;seen.clear()}
   result=null;
   if(name==='archive'&&(previous==='free'||previous==='daily'))once('archive_opened',previous==='free'?'free':'catalog');
 }
 function bankReady(diff,total){
   if(!total||puzzleDB.bootstrapSchema||!accountProgressAvailable())return false;
   if(diff==='mozkomor'||diff==='mozkokalypsa')return true;
   const status=puzzleDB.contentStatus;
   return status?.asOf===pragueDateISO()&&status.availableFreeCounts?.[diff]===total;
 }
 function count(n){return countCz(n,'deska','desky','desek')}
 function start(diff,source){
   const epoch=visit,game=currentGame;
   const isCurrent=()=>visit===epoch&&currentGame===game&&
      (source==='return'?currentScreen==='free':visibleResult());
   void archive().startNext(diff,{source,isCurrent});
 }
 function tiles(state){
   if(currentScreen!=='free')return;
   resetObservers();
   observe($('#axPlayArchive button'),'free');
   for(const tile of $$('#difficultyCards [data-free-complete]')){
     const diff=tile.dataset.diff,button=tile.querySelector('[data-play-free]');
     if(!bankReady(diff,puzzleDB.free[diff]?.length))continue;
     once('free_exhausted','return',diff);
     const n=archive()?.remaining(diff,state),action=tile.querySelector('.play-tile-action');
     let replay=tile.querySelector('.ax-replay');
     if(!n&&!replay)continue;
     if(!n){
       replay.remove();
       button.setAttribute('aria-label',button.dataset.replayLabel);
       button.onclick=()=>startFree(diff);
       action.innerHTML='Znovu <span aria-hidden="true">→</span>';
       continue;
     }
     if(!replay){
       replay=document.createElement('button');
       replay.type='button';
       replay.className='ax-replay';
       replay.textContent='Znovu';
       button.dataset.replayLabel=button.getAttribute('aria-label');
       replay.setAttribute('aria-label',button.dataset.replayLabel);
       replay.onclick=()=>startFree(diff);
       tile.append(replay);
     }
     action.innerHTML='Archiv ('+n+') <span aria-hidden="true">→</span>';
     button.setAttribute('aria-label',DIFF[diff].label+' hotová. Pokračovat v Archivu. '+count(n)+'.');
     button.onclick=()=>start(diff,'return');
     observe(button,'return',diff);
   }
 }
 function visibleResult(){
   return result&&currentGame===result.game&&currentScreen==='game'&&!$('#winModal').classList.contains('hidden');
 }
 function paint(){
   if(!visibleResult())return;
   resetObservers();
   const {game,diff,archived}=result,source=archived?'next':'result';
   const primary=$('#winPrimaryBtn'),menu=$('#winMenuBtn');
   const state=getState(),progress=archived?null:freeProgress(diff,state);
   if(progress&&(!bankReady(diff,progress.total)||progress.done<progress.total||progress.resume)){
     $('#axContinuation')?.remove();
     primary.textContent=progress.nextUnsolved||progress.resume?'Hraj další úroveň':'Vybrat obtížnost';
     menu.textContent='← Menu';
     result=null;
     return;
   }
   if(!archived&&!game.isReplay){
     once('free_exhausted','result',diff);
     $('#winTitle').textContent='Klobouk dolů!';
   }
   const n=archive()?.remaining(diff,state);
   result.direct=n>0;
   let note=$('#axContinuation');
   if(!note){
     note=document.createElement('span');
     note.id='axContinuation';
     note.setAttribute('role','status');
     $('#winText').append(note);
   }
   const more=n>0?(n>1&&n<5?'Zbývají ':'Zbývá ')+count(n)+' stejné obtížnosti.':'';
   note.textContent=archived?(n===0?'I v Archivu máš tuhle obtížnost hotovou!':more):
     'Tuhle obtížnost máš hotovou.'+(n>0?'\nV Archivu '+(n>1&&n<5?'zbývají ':'zbývá ')+count(n)+'.':'');
   primary.textContent=result.direct?(archived?'Další archivní deska':'Pokračovat v Archivu'):'Vybrat jinou obtížnost';
   menu.textContent=archived?'Zpět do Archivu':result.direct?'Jiná obtížnost':'Zpět na Dnes';
   if(result.direct)observe(primary,source,diff);
 }
 function win(game){
   if(currentGame!==game||game.mode!=='free'||game.postStarterWarmup||
      $('#winModal').classList.contains('first-steps-win')||document.body.classList.contains('game-shared-challenge'))return;
   const archived=!!game.puzzle.meta?.archiveExperience,diff=game.puzzle.difficulty;
   if(!archived){
     const progress=freeProgress(diff);
     if(progress.nextUnsolved||progress.resume||!progress.total||(game.contentBatchId&&latestContentUnplayed().length))return;
   }
   visit++;seen.clear();
   result={game,diff,archived,direct:false};
   paint();
   if(result&&archive()?.isEnabled()&&archive().remaining(diff)!==0)void archive().prepareContinuation({force:!archived});
 }
 function exit(screen){
   $('#winModal').classList.add('hidden');
   $('#winModal').classList.remove('ax-archive-result');
   nav(screen,{replace:true});
   return true;
 }
 function continueWin(){
   if(!visibleResult())return false;
   if(!result.direct)return exit('free');
   start(result.diff,result.archived?'next':'result');
   return true;
 }
 function menuWin(){
   if(!visibleResult()||result.archived)return false;
   return exit(result.direct?'free':'daily');
 }
 function refresh(){
   if(currentScreen==='free')tiles(getState());
   else paint();
 }
 document.addEventListener('proplet:archive-progress',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 window.PropletArchiveContinuation={screen,tiles,win,continueWin,menuWin,refresh};
})();
