// Real runtime and real clicks, synthetic local-only API and progress.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const url=process.env.TEST_URL;assert(url&&['127.0.0.1','localhost'].includes(new URL(url).hostname));
 const health=await fetch(url+'/api/health').then(r=>r.json());assert(health.isolatedFixture&&health.database===false);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 const report={sha:health.sha,checks:[],screenshots:[]};fs.mkdirSync('artifacts/extra-entry',{recursive:true});
 try{
  for(const [label,viewport] of [['mobile',{width:390,height:844}],['fold',{width:768,height:1000}]]){
   const context=await browser.newContext({serviceWorkers:'block',viewport});const page=await context.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
   await page.clock.setFixedTime(new Date('2026-10-21T10:00:00Z'));
   await context.addInitScript(()=>{
    for(const key of ['proplet-v3-7-required-onboarding','proplet-v3-16-2-helper-onboarding'])localStorage.setItem(key,'done');
    localStorage.setItem('proplet-v3-32-8-rule-principle-seen','1');
    for(const key of ['g5-r1','mk100-v2','refresh300-v1'])localStorage.setItem('proplet:content-release:'+key,'1');
    localStorage.setItem('proplet-marketing-consent-v1',JSON.stringify({value:'denied',at:Date.parse('2026-10-21T09:00:00Z')}));
   });
   await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
   const config=JSON.parse(fs.readFileSync('tests/fixtures/browser/config.json','utf8'));
   await page.route('**/api/config',r=>r.fulfill({json:{...config,archiveEnabled:true}}));
   await page.route('**/api/play-session/config',r=>r.fulfill({json:{enabled:false}}));
   const bank=JSON.parse(fs.readFileSync('public/puzzles.json','utf8')),dailyPuzzle=bank.daily[0];
   const specialPuzzle=structuredClone(bank.free.hardcore[0]);specialPuzzle.id='synthetic-extra-entry';
   const dailyDescriptor={schemaVersion:1,serverToday:'2026-10-21',validUntil:'2026-10-21T22:00:00Z',dailyDate:'2026-10-21',bankVersion:'synthetic-daily',contentHash:'b'.repeat(64),challengeKey:'daily:2026-10-21',puzzleId:dailyPuzzle.id,puzzle:dailyPuzzle,official:true,rewardEligible:true};
   await page.route('**/api/daily',r=>r.fulfill({json:dailyDescriptor}));
   // Publish a single immutable server binding from the first request. A pending
   // boot refresh returning special:null must not race later fixture injection.
   const descriptor={schemaVersion:1,serverToday:'2026-10-21',validUntil:'2026-10-21T22:00:00Z',dailyDate:'2026-10-21',difficulty:'hardcore',bankVersion:'synthetic-extra',contentHash:'a'.repeat(64),challengeKey:'daily-special:2026-10-21:hardcore',puzzleId:specialPuzzle.id,puzzle:specialPuzzle,official:true,rewardEligible:true};
   const schedule=[{dailyDate:descriptor.dailyDate,difficulty:descriptor.difficulty}];
   await page.route('**/api/daily-special*',r=>r.fulfill({json:{schemaVersion:1,serverToday:'2026-10-21',validUntil:'2026-10-21T22:00:00Z',special:descriptor,schedule}}));
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>typeof puzzleDB!=='undefined'&&puzzleDB&&document.querySelectorAll('#difficultyCards [data-play-free]').length>=4&&window.PropletArchiveExperience?.isEnabled());
   await page.waitForFunction(()=>window.__PROPLET_ONBOARDING_MODEL_V3328__&&window.__PROPLET_ONBOARDING_RETURN_V3332__);
   await page.evaluate(async()=>{
    closeOnboarding(true);closeTransientModals();window.PropletRefreshRelease?.close();window.PropletContentRelease?.close();
    await window.__PROPLET_ENSURE_FULL_PUZZLE_DB?.();
    await refreshDatedSpecial();nav('daily');renderDaily();closeTransientModals();
   });
   const ready=await page.evaluate(()=>({today:pragueDateISO(),special:dailySpecialResultState().descriptor?.puzzleId,active:!!dailySpecialResultState().active,daily:dailyPuzzleFor(pragueDateISO()).id}));
   assert.deepEqual(ready,{today:'2026-10-21',special:descriptor.puzzleId,active:false,daily:dailyDescriptor.puzzleId},'real native controllers must accept the immutable synthetic API bindings before play');
   const week=page.getByRole('button',{name:'Týdenní rozvrh výzev'});
   await page.locator('#oneScreenToday .os-bonus').waitFor();
   await page.evaluate(()=>document.fonts.ready);
   assert.equal(await week.locator('.os-day:visible').count(),label==='mobile'?0:7);
   if(label==='fold'){
    const today=week.locator('.is-today');
    assert.equal(await today.innerText(),'St');
    assert.equal(await today.locator('img').count(),2,'both Daily and Extra appear today');
    const strip=await week.boundingBox(),extra=await page.locator('#oneScreenToday .os-bonus').boundingBox();
    assert(strip.x+strip.width<=extra.x,'weekly preview must leave Extra clickable');
    await today.click();
   }else await week.click();
   await page.locator('#dailyWeekDialog').waitFor();
   await page.keyboard.press('Escape');
   await page.locator('#dailyWeekDialog').waitFor({state:'hidden'});
   assert(await week.evaluate(el=>document.activeElement===el),'closing the schedule returns to its trigger');
   assert.equal(await page.evaluate(()=>currentScreen),'daily');
   await page.evaluate(async()=>{
    nav('daily');const p=dailyPuzzleFor(pragueDateISO());await startGame(p,'daily',pragueDateISO());
    currentGame.found=p.answers.map((a,i)=>({...a,answerIndex:i,colorIndex:i%COLORS.length}));currentGame.moves=p.answers.length;
    await finishGame();
   });
   await page.waitForFunction(()=>!document.querySelector('#winModal').classList.contains('hidden')&&!document.querySelector('#winExtraBtn').classList.contains('hidden')).catch(async error=>{console.error('Extra result diagnostics',JSON.stringify(await page.evaluate(()=>({today:pragueDateISO(),game:currentGame&&{mode:currentGame.mode,date:currentGame.dailyDate,finished:currentGame.finished,finishing:currentGame.finishing},special:dailySpecialResultState(),available:winExtraAvailable(),modal:document.querySelector('#winModal').className,button:document.querySelector('#winExtraBtn').className})),null,2));throw error;});
   assert.equal(await page.locator('#winExtraBtn').textContent(),'Hraj Extra');
   assert.equal(await page.locator('#winPrimaryBtn').textContent(),'Zpět domů');
   assert.equal(await page.locator('#winExtraBtn').evaluate(el=>el.parentElement.id),'winResultActions');
   assert.equal(await page.locator('#winPrimaryBtn').evaluate(el=>el.parentElement.classList.contains('win-secondary-actions')),true,'Daily back action is secondary to Extra');
   const screenshot=`artifacts/extra-entry/${label}-daily-result.png`;await page.locator('#winModal .win-card').screenshot({path:screenshot});report.screenshots.push(screenshot);
   await page.locator('#winExtraBtn').click();await page.waitForFunction(()=>currentScreen==='game'&&currentGame?.mode==='daily_special');
   assert.equal(await page.locator('#winModal').evaluate(el=>el.classList.contains('hidden')),true);
   await page.evaluate(()=>{saveGameProgress();stopTimer();nav('daily');closeTransientModals()});
   assert.equal(await page.locator('.daily-hero').evaluate(el=>el.classList.contains('daily-special-selected')),true,'completed Daily automatically promotes unfinished Extra');
   assert.equal(await page.locator('#dailyHeroTitle').textContent(),'Extra výzva');
   assert.equal(await page.locator('#playDailyBtn').textContent(),'Pokračovat ve speciálu');
   assert.match(await page.locator('#dailyMeta').textContent(),/Mozkožrout.*200 XP/);
   assert(!(await page.locator('#playDailyBtn').textContent()).includes('Sérii neovlivní'));
   assert.equal(await page.locator('#playDailyBtn small').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.deepEqual(errors,[]);report.checks.push(label+': actual Daily finish -> Extra, automatic promotion and native resume state, no overflow/errors');
   await context.close();
  }
  fs.writeFileSync('artifacts/extra-entry/report.json',JSON.stringify(report,null,2));console.log('PASS '+report.checks.join('; '));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
