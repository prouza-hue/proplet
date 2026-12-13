/* This finite expansion has its own receipt. Scheduled Mondays never trigger it. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root?.document)root.PropletFreeExpansionRelease=api.install(root);
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const id='winter-20261213';
  const series=[
    ['hardcore','Mozkožrout','hardcore.webp'],['mozkomor','Mozkomor','mozkomor.webp'],
    ['mozkokalypsa','Mozkokalypsa','mozkokalypsa-series-ochre.svg']
  ];
  // Both the lightweight startup catalogue and the full offline bank have IDs.
  // Never announce an incomplete download or count a Monday as part of this batch.
  function edition(db){
    const release=db?.freeWinterRelease;
    if(release?.batchId!==id||!/^\d{4}-\d{2}-\d{2}$/.test(release.availableFrom))return null;
    const ids=[];
    for(const [difficulty] of series){
      const expected=release.newLevelCounts?.[difficulty],bank=db.free?.[difficulty];
      if(!Number.isInteger(expected)||expected<1||!Array.isArray(bank))return null;
      const prefix='g6-winter-'+difficulty+'-';
      const found=bank.filter(p=>p?.id?.startsWith(prefix)).map(p=>p.id);
      if(found.length!==expected||new Set(found).size!==expected)return null;
      if(!found.sort().every((key,i)=>key===prefix+String(i+1).padStart(3,'0')))return null;
      ids.push(...found);
    }
    return ids.length===release.totalNewLevels?{release,ids}:null;
  }
  function install(root){
    const doc=root.document;
    let ready=!!root.__PROPLET_CURRENT_UI_READY,registered=false,dialog=null,opener=null;
    const queue=()=>root.PropletAnnouncements;
    const bank=()=>{try{return typeof puzzleDB!=='undefined'?puzzleDB:root.puzzleDB}catch{return null}};
    const screen=()=>{try{return typeof currentScreen!=='undefined'?currentScreen:root.currentScreen}catch{return ''}};
    let catalogue,current;
    function available(){
      const db=bank();
      if(catalogue!==db){catalogue=db;current=edition(db)}
      return current;
    }
    function recent(){
      const today=root.pragueDateISO(),from=available().release.availableFrom;
      return today>=from&&today<root.addDaysISO(from,30);
    }
    function clearMoment(){
      return ready&&!doc.hidden&&!doc.body.classList.contains('playing')
        &&['daily','free'].includes(screen())
        &&!!available()
        &&!doc.querySelector('dialog[open],.modal:not(.hidden),.quality-modal:not(.hidden)');
    }
    function close(restore=true){
      if(dialog?.open)dialog.close();
      if(restore&&opener?.isConnected&&opener.getClientRects().length)opener.focus({preventScroll:true});
      opener=null;
    }
    function mount(){
      if(dialog)return;
      dialog=doc.createElement('dialog');dialog.id='freeExpansionRelease';
      dialog.setAttribute('aria-labelledby','freeExpansionTitle');
      dialog.setAttribute('aria-describedby','freeExpansionCopy');
      const {release}=available();
      dialog.innerHTML='<button type="button" class="expansion-close" data-expansion-close aria-label="Zavřít oznámení">×</button>'
        +'<h2 id="freeExpansionTitle" tabindex="-1">'+release.totalNewLevels+' nových desek</h2>'
        +'<p id="freeExpansionCopy">Ve Volné hře můžeš pokračovat i tam, kde už bylo hotovo.</p>'
        +'<ul class="expansion-series">'+series.map(([difficulty,label,image])=>
          '<li><button type="button" class="expansion-series-card '+difficulty+'" data-expansion-choice="'+difficulty+'">'
            +'<img src="/difficulty/printshop/'+image+'" width="64" height="64" alt=""><strong>'+label+'</strong>'
            +'<b>+'+release.newLevelCounts[difficulty]+'</b><span>Hrát <span aria-hidden="true">→</span></span></button></li>').join('')+'</ul>'
        +'<button type="button" class="expansion-play" data-expansion-play>Všechny obtížnosti <span aria-hidden="true">→</span></button>'
        +'<button type="button" class="expansion-later" data-expansion-close>Teď ne</button>';
      doc.body.append(dialog);
      dialog.querySelectorAll('[data-expansion-close]').forEach(button=>button.addEventListener('click',()=>close()));
      dialog.addEventListener('cancel',event=>{event.preventDefault();close()});
      dialog.addEventListener('click',event=>{
        if(event.target===dialog){close();return}
        const difficulty=event.target.closest?.('[data-expansion-choice]')?.dataset.expansionChoice;
        if(!dialog.open||!difficulty||typeof root.startFree!=='function')return;
        // The usual tile action resolves the player's exact save or next board.
        close(false);root.startFree(difficulty);
      });
      dialog.querySelector('[data-expansion-play]').addEventListener('click',()=>{
        if(typeof root.nav!=='function')return;
        close(false);root.nav('free',{replace:true});
        doc.querySelector('#difficultyCards [data-play-free="hardcore"]')?.focus();
      });
    }
    function show(){
      if(!clearMoment()||typeof root.nav!=='function')return false;
      mount();opener=doc.activeElement===doc.body?null:doc.activeElement;
      dialog.showModal();dialog.querySelector('h2').focus({preventScroll:true});return true;
    }
    function register(){
      if(registered||!queue())return;
      registered=true;
      queue().register({id,priority:-30,eligible:()=>clearMoment()&&recent(),
        show:async({isCurrent,account})=>{
          if(!isCurrent())return false;
          // Resolve the existing Patron state first. A newly pending thanks or
          // eligible support offer keeps its higher priority in the same queue.
          try{await root.PropletPatrons?.refresh?.()}catch{return false}
          if(!isCurrent())return false;
          // A synced save can arrive while a different offer has priority. Once a
          // player knows this edition, don't spend the tab's one automatic dialog.
          const state=root.getState?.();
          if(available().ids.some(key=>state?.completed?.['free:'+key]||state?.inProgress?.['free:'+key])){
            queue().acknowledge(id,account);
            return false;
          }
          return show();
        },close:()=>close(false)});
    }
    function refresh(){register();queue()?.kick()}
    doc.addEventListener('proplet:ready',()=>{ready=true;refresh()},{once:true});
    doc.addEventListener('proplet:content-ready',()=>{catalogue=undefined;refresh()});
    doc.addEventListener('proplet:account-changed',()=>{close(false);refresh()});
    doc.addEventListener('proplet:screen-changed',()=>{if(!['daily','free'].includes(screen()))close(false);refresh()});
    register();if(ready)refresh();
    return Object.freeze({id,open:()=>{register();if(!show())return false;queue()?.acknowledge(id);return true},close});
  }
  return {id,install};
});
