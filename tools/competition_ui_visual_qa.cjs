const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const repo=path.resolve(__dirname,'..'),out=path.join(repo,'artifacts/competition-ui');
if(process.env.BASELINE==='1')throw new Error('Live viewport matrices are disabled. Use the bounded check_live_release.py and a single scoped browser smoke.');
const base='http://127.0.0.1:8894';
const names=['Zvídavá sova','Klidný jezevec','Tajemná volavka','Propletený mýval','Hbitá vydra','Pavel'];
const teams=['Slovní sokoli','Propletení','Noční sovy','Řeporyjští propletači','Písmenka'];
const ranked=names.map((name,i)=>({rank:i+1,name,avatar:'🦊',isMine:i===5,xp:1700-i*183,lifetimePoints:15000,memberCount:3,players:3,score:100-i*3,moves:10,cleanSolve:true,elapsedMs:27000+i*1000}));
const tr=teams.map((name,i)=>({name,rank:i+1,xp:5600-i*670,memberCount:3+i,isMine:i===1}));
const monthlyRows=ranked.map((r,i)=>({...r,points:1530-i*110,dailyPoints:1300-i*90,otherPoints:230-i*20,countedDays:16,validDays:16}));
const report={checks:[],errors:[],production:null};let browser,server;
async function settle(page){await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});}
async function run(viewport,signed){
 const ctx=await browser.newContext({viewport,serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.addInitScript(signed=>{document.addEventListener('proplet:ready',()=>window.__ready=true,{once:true});localStorage.setItem('proplet-v3-7-required-onboarding','done');localStorage.setItem('proplet-v3-16-2-helper-onboarding','done');localStorage.setItem('proplet-v3-32-8-rule-principle-seen','1');sessionStorage.setItem('proplet-gen4-release-modal-v1','1');for(const k of ['g5-r1','mk100-v2','refresh300-v1'])localStorage.setItem('proplet:content-release:'+k,'1');localStorage.setItem('proplet-marketing-consent-v1',JSON.stringify({value:'denied',at:Date.parse('2026-11-01T12:00:00+01:00')}));if(signed)localStorage.setItem('proplet-v2-profile',JSON.stringify({id:'qa-competition',token:'synthetic-local-only',name:'Pavel',avatar:'🦊',familyCode:'QA-TEAM',supportMode:'none',stats:{totalPoints:0}}));},signed);
 const page=await ctx.newPage();if(process.env.BASELINE!=='1')await page.clock.setFixedTime(new Date('2026-11-02T12:00:00+01:00'));page.setDefaultTimeout(25000);page.on('pageerror',e=>report.errors.push(e.message));
 await page.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==new URL(base).origin)return route.abort();if(!['GET','HEAD'].includes(req.method()))return route.fulfill({status:503,json:{detail:'QA writes blocked'}});if(process.env.BASELINE==='1')return route.continue();
 const answer=x=>route.fulfill({json:x});
 if(u.pathname==='/api/rankings/xp'||u.pathname==='/api/rankings/daily')return answer({players:ranked,teams:tr,visibilityReady:true});
 if(u.pathname==='/api/competition/monthly')return answer({enabled:true,scoringVersion:3,rulesVersion:'monthly-independence-v3',month:u.searchParams.get('month')||'2026-11',status:'open',standings:monthlyRows,me:signed?{...monthlyRows[5],days:[],otherEarnedXp:1560}:null,previousPodium:[],badges:[]});
 if(u.pathname==='/api/team-victories/competition'){
  const weeks=[{start:'2026-10-26',end:'2026-11-02'},{start:'2026-10-19',end:'2026-10-26'}];
  const week=u.searchParams.get('week'),selectedWeek=weeks.find(item=>item.start===week)||null;
  if(week&&!selectedWeek)return route.fulfill({status:404,json:{detail:'Unknown fixture week'}});
  const bonus=week==='2026-10-19'?456:123;
  const snapshot=selectedWeek?tr.map(({memberCount,...team})=>({...team,xp:team.xp+bonus})):[];
  return answer({enabled:true,weeks,selectedWeek,teams:snapshot,goldTeams:tr.slice(0,3).map((r,i)=>({name:r.name,rank:i+1,gold:7-i*2,isMine:r.isMine}))});
 }
 if(u.pathname==='/api/team-victories')return answer({enabled:true,team:{name:'Propletení',totalGold:5,competitionEligible:true,nextMilestone:{threshold:10,name:'Mistři dílny'}},history:[{weekStart:'2026-10-26',weekEnd:'2026-11-02',xp:7200}]});
 if(u.pathname==='/api/patrons')return answer({enabled:false,authenticated:signed,offersDisabled:true,canOffer:false});return route.continue();});
 await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__ready&&typeof rankingsOrchestration==='function');
 await page.evaluate(()=>{if(typeof closeOnboarding==='function')closeOnboarding(true);window.PropletRefreshRelease?.close();window.PropletContentRelease?.close();document.querySelectorAll('.modal').forEach(el=>el.classList.add('hidden'));document.querySelector('.release-notes-v3331-backdrop')?.remove();});
 await page.locator('#propletBootScreen').waitFor({state:'detached'});assert(await page.locator('.marketing-consent').count()===0,'valid saved consent must suppress cookie prompt');
 for(const view of ['daily','xp','weekly','monthly']){await page.evaluate(view=>rankingsOrchestration().openView(view),view);if(view==='monthly')await page.locator('#screen-monthly #content[aria-busy=false]').waitFor();else if(view==='weekly')await page.waitForFunction(()=>!document.querySelector('#screen-weekly').shadowRoot.querySelector('#teamCard').textContent.includes('Načítám'));else await page.waitForSelector(view==='daily'?'#dailyLeaderboardList .ranking-row':'#xpLeaderboardList .ranking-row');await page.waitForTimeout(250);await settle(page);await page.evaluate(()=>scrollTo(0,0));const filename=`${process.env.BASELINE==='1'?'before':'after'}-${viewport.width}-${signed?'account':'guest'}-${view}.png`;await page.screenshot({path:path.join(out,filename),fullPage:true});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);report.checks.push({viewport,view,signed,overflow,screenshot:filename});if(overflow)throw Error('overflow '+filename);}
 if(process.env.BASELINE!=='1'){
  const monthly=page.locator('#screen-monthly');assert(await monthly.locator('.month-nav').isHidden(),'November has no month arrows');assert(!await monthly.locator('#status').innerText(),'open month has no redundant status');
  await monthly.locator('[data-breakdown]').click();assert.equal(await monthly.locator('[data-breakdown]').getAttribute('aria-pressed'),'true');assert(await monthly.locator('.player-meta').first().isVisible());await monthly.locator('[data-breakdown]').click();assert(await monthly.locator('.player-meta').first().isHidden());
  await monthly.locator('[data-monthly-panel="awards"]').click();await monthly.locator('.collection-award').first().waitFor();assert(await monthly.locator('.month-nav').isHidden());await monthly.locator('.collection-award').first().click();assert(await monthly.locator('#awardDetail').isVisible());await monthly.locator('#awardDetailClose').click();
  await page.evaluate(()=>rankingsOrchestration().openView('weekly'));
  const weekly=page.locator('#screen-weekly'),previous=weekly.locator('#previousWeek'),next=weekly.locator('#nextWeek');
  async function expectWeek(title,leaderPoints){
   await weekly.locator('#weekLabel').filter({hasText:title}).waitFor();
   const leaderXp=await weekly.locator('#week .rank-list li .xp').first().innerText();
   assert.equal(leaderXp.replace(/\s+/g,''),leaderPoints+'XP','The first team has the points from the selected week');
  }
  const octoberFinal=/^26\.\s*října\s*–\s*1\.\s*listopadu$/;
  await weekly.locator('#previousWeek:not([disabled])').waitFor();
  await previous.click();
  await expectWeek(octoberFinal,5723);
  assert(await weekly.locator('#teamCard').isHidden());
  await previous.click();
  await expectWeek(/^19\.\s*–\s*25\.\s*října$/,6056);
  assert(await previous.isDisabled());
  await next.click();
  await expectWeek(octoberFinal,5723);
  await next.click();
  await expectWeek(/^2\.\s*–\s*8\.\s*listopadu$/,5600);
  assert(await next.isDisabled());
  await weekly.locator('#medalsTab').click();assert.equal(await weekly.locator('#medalList li').count(),3);await page.screenshot({path:path.join(out,`after-${viewport.width}-${signed?'account':'guest'}-gold.png`),fullPage:true});await weekly.locator('#medalsTab').press('ArrowRight');assert.equal(await weekly.locator('#cabinetTab').getAttribute('aria-selected'),'true');await weekly.locator('#cabinetTab').press('Home');assert.equal(await weekly.locator('#weekTab').getAttribute('aria-selected'),'true');
  for(const button of await weekly.locator('.ranking-view-tabs button').all()){const b=await button.boundingBox();assert(b.height>=44&&b.width>=42);}
  report.checks.push({viewport,signed,behavior:'November arrows/awards hidden; source disclosure; award dialog; past weeks bounds and return current; gold standings; keyboard tabs; hit targets'});
 }
 await ctx.close();
}
(async()=>{fs.mkdirSync(out,{recursive:true});if(process.env.BASELINE!=='1'){server=spawn(process.execPath,[path.join(__dirname,'browser_fixture_server.cjs')],{cwd:repo,env:{...process.env,PORT:'8894'},stdio:['ignore','pipe','inherit']});await new Promise((r,j)=>{server.stdout.once('data',r);server.once('error',j)});}else{const health=await fetch(base+'/api/health').then(r=>r.json()),config=await fetch(base+'/api/config').then(r=>r.json());report.production={health:{ok:health.ok,database:health.database,version:health.version},environment:config.environment,livePlayerPreview:config.livePlayerPreview};}
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});for(const viewport of [{width:390,height:844},{width:690,height:900},{width:1440,height:1000}].filter(v=>!process.env.QA_WIDTH||v.width===Number(process.env.QA_WIDTH))){await run(viewport,false);if(process.env.BASELINE!=='1')await run(viewport,true);}assert.deepEqual(report.errors,[],'browser JavaScript errors');fs.writeFileSync(path.join(out,process.env.BASELINE==='1'?'baseline.json':process.env.QA_WIDTH?'report-'+process.env.QA_WIDTH+'.json':'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server?.kill()});
