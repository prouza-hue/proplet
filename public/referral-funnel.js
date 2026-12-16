/* No invitation codes, URLs, scores, names or fingerprints in telemetry.
   The queue supplies actor, capture time, UUID, release and test provenance. */
(()=>{
  'use strict';
  const production=()=> (window.PROPLET_RUNTIME_ENV||window.PROPLET_RUNTIME_META?.environment)==='production';
  const $=selector=>document.querySelector(selector);
  const modes=['daily','daily_special','free','tajenka'];
  const game=()=>typeof currentGame!=='undefined'?currentGame:null;
  const actor=()=>window.PropletReferrals?.profile()?.id||'guest';
  const mode=()=>$('#winModal.tajenka-daily-result:not(.hidden)')?'tajenka':game()?.mode;
  function emit(name,props){
    if(!production())return;
    try{trackProductEvent(name,props)}catch{/* No user action depends on analytics. */}
  }
  function context(placement,channel='reward',gameMode='none'){
    return {placement,channel,mode:gameMode==='spojky'||modes.includes(gameMode)?gameMode:'none'};
  }
  function rewardContext(source){
    if(source==='win')return context($('#winReferralBonusBtn:not([hidden])')?'daily_bonus':'bonus_choice','reward',mode());
    return context(source||'home');
  }
  function boardContext(gameMode){
    const place=gameMode==='spojky'?'result_share':$('#levelDetailModal:not(.hidden)')?'detail':$('#winModal:not(.hidden)')?
      ($('#winShareBtn.challenge-share-cta')?'board_choice':'result_share'):'home';
    return context(place,'board',gameMode);
  }
  const allowed={"placement":["daily_bonus","friend_result","friend_reply","result_choice","result_share","profile","profile_guest","announcement","bonus_choice","board_choice","landing","detail","home"],"mode":["daily","daily_special","free","tajenka","spojky","none"],"variant":["classic_v1","first_word_v1"],"channel":["reward","board","chooser","combined","result_only","reply"],"display":["standalone","browser"]};
  function headers(name,props){
    if(!production()||!name)return {};
    let data;
    if(name.startsWith('growth_'))data=props;
    else if(name.startsWith('referral_'))data=props?.growth||rewardContext(props?.entry_source);
    else if(/^(shared_|(daily|level|tajenka)_share_)/.test(name)){
      const kind=name.includes('daily')?'daily':name.includes('tajenka')?'tajenka':'free';
      data=props?.growth||(name.startsWith('shared_')?context('landing','board',kind):boardContext(kind));
    }else return {};
    const pilot=data?.placement==='friend_result'||data?.placement==='friend_reply'||
      data?.placement==='landing'&&['friend-word','friend-reply'].includes(q.get('via'));
    const values={...data,variant:pilot?'first_word_v1':'classic_v1',display:matchMedia('(display-mode: standalone)').matches||navigator.standalone?'standalone':'browser'};
    const result={};
    for(const [field,choices] of Object.entries(allowed)){
      if(choices.includes(values[field]))result['X-Proplet-Growth-'+field[0].toUpperCase()+field.slice(1)]=values[field];
    }
    return result;
  }

  // Deduplicate opportunities per local account, tab, Prague day and placement.
  // Never poll players or re-read histories. Only currently actionable controls are observed.
  const counted=new Set(), watching=new Map();
  function once(event,record){
    if(!production())return;
    const key='proplet:growth:v1:'+record.owner+':'+record.props.placement+':'+record.props.mode+':'+event;
    const day=pragueDateISO();
    if(counted.has(key+day))return;
    counted.add(key+day);
    try{if(sessionStorage.getItem(key)===day)return;sessionStorage.setItem(key,day)}catch{}
    emit(event,record.props);
  }
  function unblocked(el){
    if(document.hidden||!el.isConnected||el.disabled||el.closest('.hidden,[hidden],[inert]'))return false;
    const r=el.getBoundingClientRect();
    if(!r.width||!r.height)return false;
    return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
  }
  function reset(record){
    clearTimeout(record.timer);
    record.timer=0;
    record.since=null;
  }
  function sample(el,r){
    if(r.done||!r.intersects||watching.get(el)!==r||r.owner!==actor()||document.hidden)return;
    if(!unblocked(el)){reset(r);return}
    const now=performance.now();
    r.since??=now;
    if(now-r.since>=1000){
      r.done=true;
      r.confirm?.();
      once('growth_offer_seen',r);
      observer?.unobserve(el);
      return;
    }
    r.timer=setTimeout(()=>{r.timer=0;sample(el,r)},250);
  }
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const e of entries){
      const r=watching.get(e.target);
      if(!r||r.done)continue;
      r.intersects=e.isIntersecting&&e.intersectionRatio>=0.5;
      if(!r.intersects)reset(r);
      else if(!r.timer)sample(e.target,r);
    }
  },{threshold:[0,0.5]}):null;
  function scan(){
    const next=new Map();
    function add(el,props,confirm){
      if(!el||el.disabled||el.closest('[hidden],.hidden')||(!production()&&!confirm))return;
      const owner=actor(),previous=watching.get(el);
      if(previous&&previous.owner===owner&&previous.props.placement===props.placement&&previous.props.mode===props.mode&&previous.confirm===confirm){
        next.set(el,previous);
        return;
      }
      const r={owner,props,confirm};
      next.set(el,r);
      once('growth_offer_eligible',r);
      observer?.observe(el);
    }
    const result=$('#winModal:not(.hidden):not(.starter-win):not(.first-steps-win)');
    if(result&&modes.includes(mode())){
      const share=$('#winShareBtn'),choice=share?.classList.contains('challenge-share-cta');
      const main=$('#winReferralBonusBtn'),pilot=result.hasAttribute('data-board-invite');
      add(main,pilot?context('friend_result','board',mode()):context('daily_bonus','reward','daily'),main?.confirmExposure);
      if(!pilot)add(share,context(choice?'result_choice':'result_share',choice?'chooser':'board',mode()));
    }
    if($('#screen-profile.active:not(.settings-open)'))add($('#referralProfile [data-ref-open]'),context(actor()==='guest'?'profile_guest':'profile'));
    add($('#referralDialog:not(.hidden) .ref-announcement [data-ref-open]'),context('announcement'));
    add($('#referralDialog:not(.hidden) .ref-choice [data-ref-open]'),context('bonus_choice','reward',mode()));
    add($('#referralDialog:not(.hidden) #refShareBoard'),context('board_choice','board',mode()));
    add($('#levelDetailModal:not(.hidden) #levelDetailShareBtn'),context('detail','board','free'));
    for(const [el,r] of watching){
      if(next.get(el)===r)continue;
      reset(r);
      observer?.unobserve(el);
      if(next.has(el))observer?.observe(el);
    }
    watching.clear();
    for(const [el,r] of next){
      watching.set(el,r);
      if(r.intersects&&!r.done&&!r.timer)sample(el,r);
    }
  }
  let frame=0;
  function schedule(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;scan()});
  }
  document.addEventListener('click',event=>{
    if(!event.isTrusted)return; // chooser re-dispatches a synthetic click
    const el=event.target.closest?.('button');
    if(!el)return;
    if(!watching.has(el)&&el.matches('#winReferralBonusBtn,#winShareBtn,[data-ref-open],#refShareBoard,#levelDetailShareBtn'))scan();
    const r=watching.get(el);
    if(!r||el.disabled||el.getAttribute('aria-busy')==='true'||actor()!==r.owner)return;
    r.confirm?.(); // an immediate click consumes the cooldown, not the 1 s impression
    emit('growth_offer_clicked',r.props);
  },true);
  document.addEventListener('visibilitychange',()=>{
    for(const r of watching.values())reset(r);
    schedule();
  });
  const visibility=new MutationObserver(schedule);
  visibility.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  visibility.observe(document.body,{childList:true});
  for(const el of document.querySelectorAll('.modal,dialog,#screen-profile,#winShareBtn,#winReferralBonusBtn')){
    visibility.observe(el,{attributes:true,attributeFilter:['class','hidden','open','disabled']});
  }
  for(const name of ['proplet:ready','proplet:referrals-updated','proplet:screen-changed','proplet:account-changed'])document.addEventListener(name,schedule);
  window.addEventListener('pageshow',schedule);

  // Separate client arrivals from a trusted gesture and actual play. Only the
  // requested puzzle qualifies on a board link. A referral permits any real board.
  const q=new URLSearchParams(location.search);
  const spojky=q.get('open')==='spojky'&&q.get('via')==='share-spojky';
  let onSpojky=null;
  const watchDialog=el=>visibility.observe(el,{attributes:true,attributeFilter:['class'],childList:true,subtree:true});
  window.PropletGrowth={headers,spojky:phase=>onSpojky?.(phase),scan:schedule,rewardContext,boardContext,watchDialog,emit};
  const extra=q.get('open')==='daily-special'&&q.has('puzzle');
  const requested=extra?q.get('puzzle'):q.get('play');
  const invite=/^[A-Za-z0-9_-]{8,80}$/.test(q.get('invite')||'');
  const kind=spojky?'spojky':extra?'daily_special':!requested&&q.get('via')==='share-daily'?'daily':requested?(['daily','tajenka'].includes(q.get('kind'))?q.get('kind'):'free'):'none';
  const channel=invite&&requested?'combined':invite?'reward':q.get('via')==='friend-reply'?'reply':'board';
  if(production()&&(spojky||invite||requested||q.get('via')==='share-daily')){
    const arrived=Date.now(),sent=new Set(),owner=actor(),waiting=new Map();
    let closed=false;
    const validReward=()=>{
      const m=window.PropletReferrals?.model;
      return owner==='guest'&&m?.ready&&m.incoming&&!m.accepted&&m.inviterCode===q.get('invite');
    };
    document.addEventListener('proplet:account-changed',()=>{
      if(actor()!==owner){closed=true;waiting.clear()}
    });
    if(invite)document.addEventListener('proplet:referrals-updated',()=>{
      if(!validReward())return;
      for(const [name,value] of waiting)step(name,value);
      waiting.clear();
    });
    function step(event,gameMode=kind){
      if(closed||owner!==actor()||sent.has(event)||Date.now()-arrived>86400000)return;
      if(invite&&!['opened','engaged'].includes(event)&&!validReward()){
        if(!waiting.has(event))waiting.set(event,gameMode);
        return;
      }
      sent.add(event);
      emit('growth_link_'+event,context('landing',channel,gameMode));
    }
    const matches=g=>!spojky&&modes.includes(g?.mode)&&!g.isReplay&&(!requested?kind==='none'||g.mode===kind:g.puzzle?.id===requested&&g.mode===kind);
    step('opened');
    if(spojky)onSpojky=phase=>{
      if(phase==='started')step('started');
      if(phase==='played')step('played');
      if(phase==='completed')step('completed');
    };
    function action(e){
      if(!e.isTrusted||document.hidden)return;
      step('engaged');
      const g=game();
      if(matches(g)&&!g.finished&&e.target.closest?.('#screen-game.active .cell')){
        step('played',g.mode);
        document.removeEventListener('pointerdown',action,true);
        document.removeEventListener('keydown',action,true);
      }
    }
    document.addEventListener('pointerdown',action,true);
    document.addEventListener('keydown',action,true);
    registerGameSessionHook({id:'growth-entry',priority:35,afterStart:({game:g})=>{if(matches(g))step('started',g.mode)}});
    registerGameCompletionHook({id:'growth-entry',priority:35,after:({game:g})=>{
      if(matches(g)&&g.finished)step('completed',g.mode);
    }});
  }
  schedule();
})();
