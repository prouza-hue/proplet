/* Fixtures for this standalone static preview. No backend is deployed here. */
(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  if (!params.has('open')) {
    params.set('open', 'weekly');
    history.replaceState(null, '', location.pathname + '?' + params + location.hash);
  }

  const signed = params.get('view') !== 'guest';
  const player = {id:'preview-weekly-player',token:'static-preview-only',name:'Ukázka',avatar:'🦊',
    familyCode:'sazeci',supportMode:'none',stats:{totalPoints:4820}};
  const flags = {
    'proplet-v3-7-required-onboarding':'done','proplet-v3-16-2-helper-onboarding':'done',
    'proplet:content-release:refresh300-v1':'1','proplet:content-release:mk100-v2':'1',
    'proplet-marketing-consent-v1':JSON.stringify({value:'denied',at:Date.now()})
  };
  Object.entries(flags).forEach(([key,value]) => localStorage.setItem(key,value));
  if (signed) localStorage.setItem('proplet-v2-profile', JSON.stringify(player));
  else localStorage.removeItem('proplet-v2-profile');

  if (params.get('open') === 'monthly' && params.get('month') === '2027-01') {
    document.addEventListener('proplet:ready', () => {
      window.monthlyPreviewNow = () => new Date('2027-01-08T12:00:00+01:00');
    }, {capture:true,once:true});
  }
  const names = ['Písmenková parta','Mistři sazeči','Papíroví draci','Noční směna','Tiskařští učni','Ostříži'];
  const weeklyXP = [15640,13920,10380,7640,6210,4920];
  const teamSizes = [9,7,5,4,8,2];
  const teamKey = i => i === 1 && signed;
  const currentTeams = names.map((name,i) => ({rank:i+1,name,xp:weeklyXP[i],memberCount:teamSizes[i],isMine:teamKey(i)}));
  const goldTeams = [0,1,2,3].map((i) => ({rank:i+1,name:names[i],gold:[8,5,3,1][i],isMine:teamKey(i)}));
  const pragueToday = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const monday = new Date(pragueToday+'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const day = offset => new Date(monday.getTime()+offset*86400000).toISOString().slice(0,10);
  const weeks = [1,2,3].map(i => ({start:day(-7*i),end:day(-7*i+7)}));
  function archive(start) {
    const k=weeks.findIndex(w=>w.start===start);
    const order=k===0?[1,0,2,4,3]:k===1?[2,0,1,3,4]:[0,2,1,4,3];
    return {enabled:true,selectedWeek:weeks[k],teams:order.map((i,idx)=>({
      rank:idx+1,name:names[i],xp:(17420-idx*1325)-(Math.max(k,0)*90),isMine:teamKey(i)
    }))};
  }
  const victories = {enabled:true,team:signed?{code:'sazeci',name:names[1],competitionEligible:true,totalGold:5,
    nextMilestone:{name:'Mistři dílny',threshold:10}}:null,history:signed?[{weekStart:weeks[0].start,weekEnd:weeks[0].end,
    teamName:names[1],xp:17420,sharedFirst:false}]:[]};
  const monthlyNames = ['Lískový oříšek','Tichá sova','Javorový list','Lesní ježek','Tiskařka','Zrzavá veverka'];
  function monthly(month) {
    const dec=month==='2026-12',past=month==='2026-11';
    const standings=monthlyNames.map((name,i)=>({name,avatar:['🦊','🦉','🐻','🦔','🐼','🐿️'][i],
      rank:i+1,points:1480-90*i,dailyPoints:1230-75*i,otherPoints:250-15*i,validDays:15-i,countedDays:15-i,
      isMine:signed&&i===2,cleanCount:11-i,hintCount:4,verifiedTimeMs:641000,tieBreakReason:'points',
      ...(dec?{editionPoints:0,stampPoints:0,featurePoints:0}:{})}));
    return {enabled:true,month,competitionDate:month+'-'+(dec?'11':'08'),status:past?'closed':'open',
      scoringVersion:dec?4:3,rulesVersion:dec?'monthly-editions-v4':'monthly-independence-v3',
      revision:1,standings,me:signed?{...standings[2],days:[],...(dec?{decemberRounds:[]}:{})}:null,
      previousPodium:[],badges:past&&signed?[{month,rank:3}]:[],totalPlayers:standings.length,truncated:false,limit:100};
  }
  const nativeFetch = window.fetch.bind(window);
  const json = (v,status=200) => new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  window.fetch = async (input, options) => {
    const u = new URL(typeof input==='object'&&'url' in input?input.url:input,location.href);
    if(u.origin!==location.origin) return json({},403);
    if(!u.pathname.startsWith('/api/')) return nativeFetch(input,options);
    const method=(options?.method || (typeof input==='object'&&input.method) || 'GET').toUpperCase();
    if(method!=='GET'&&method!=='HEAD') return json({enabled:false});
    switch (u.pathname) {
      case '/api/config': return json({version:window.PROPLET_VERSION,environment:'preview',entryExperimentEnabled:false});
      case '/api/account/snapshot': return json(signed?{id:player.id,name:player.name,avatar:player.avatar,
        familyCode:player.familyCode,stats:player.stats,completed:[]}: {});
      case '/api/rankings/xp': return json({teams:currentTeams,players:[]});
      case '/api/team-victories': return json(victories);
      case '/api/team-victories/competition': return json(u.searchParams.has('week')?archive(u.searchParams.get('week')):
        {enabled:true,weeks,goldTeams,teams:[],selectedWeek:null});
      case '/api/competition/monthly': return json(monthly(u.searchParams.get('month')||'2026-12'));
      default: return json({enabled:false});
    }
  };
  if (navigator.sendBeacon) navigator.sendBeacon=()=>true;
})();
