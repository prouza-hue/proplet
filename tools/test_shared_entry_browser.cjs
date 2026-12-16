// Real route, game and input with an isolated server. The first-visit arm must
// not claim a shared link even when the response arrives after app startup.
'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=new URL(process.env.TEST_URL||'http://127.0.0.1:8765').origin;
assert(['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname));
async function exercise(browser,kind){
 const control=await fetch(origin+'/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:'challenger_rollout_20261007',entryVariant:'B'})});
 assert(control.ok);
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
 try{
  const errors=[],calls=[],id='g4-e-002';
  await ctx.addInitScript(()=>localStorage.setItem('proplet-marketing-consent-v1',JSON.stringify({value:'denied',at:Date.now()})));
  await ctx.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.origin!==origin)return r.abort();
    calls.push(url.pathname);
    if(url.pathname==='/api/shared-puzzle'){
      const puzzle=require('../public/puzzles.json').free.easy.find(x=>x.id===id);
      await new Promise(resolve=>setTimeout(resolve,950));
      return r.fulfill({json:{puzzle}});
    }
    return r.continue();
  });
  const page=await ctx.newPage();page.setDefaultTimeout(15000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(origin+'/?play='+id+'&t=162000&h=0&m=12'+(kind==='daily'?'&kind=daily&date=2026-09-10&open=daily&via=share-daily':''));
  await page.waitForFunction(id=>window.currentGame?.puzzle?.id===id&&currentGame.sharedChallenge?.puzzleId===id,id);
  await page.locator('#propletBootScreen').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>currentGame.mode),kind);
  assert(!calls.includes('/api/entry-experiment/assignment'));
  assert(!new URL(page.url()).searchParams.has('play'));
  const flush=async()=>{
    await page.evaluate(async()=>{await productAnalytics().flush();await productAnalytics().flush()});
    const {events}=await fetch(origin+'/__fixture/events').then(r=>r.json());
    return events.filter(e=>e.event.startsWith('growth_link_'));
  };
  const entry=await flush();
  assert.equal(entry.filter(e=>e.event==='growth_link_opened').length,1);
  assert.equal(entry.filter(e=>e.event==='growth_link_started').length,1);
  assert(!entry.some(e=>e.event==='growth_link_played'||e.event==='growth_link_engaged'));
  const paths=await page.evaluate(()=>currentGame.puzzle.answers.map(a=>a.path));
  const touch=await ctx.newCDPSession(page);
  for(const [n,path] of paths.entries()){
    const points=await page.evaluate(p=>p.map(i=>{
      const r=document.querySelector('#board .cell[data-index="'+i+'"]').getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2,id:1,radiusX:2,radiusY:2,force:1};
    }),path);
    for(const [i,point] of points.entries()){
      await touch.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[point]});
      await page.waitForTimeout(60);
    }
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await page.waitForFunction(n=>currentGame.found.length===n,n+1);
  }
  await page.locator('#sharedChallengeResult').waitFor({state:'visible'});
  await page.waitForFunction(()=>currentGame.sharedChallenge.completedTracked);
  const rows=await flush();
  assert.deepEqual(rows.map(e=>e.event).sort(),['completed','engaged','opened','played','started'].map(x=>'growth_link_'+x));
  for(const {headers} of rows){
    assert.equal(headers['x-proplet-growth-placement'],'landing');
    assert.equal(headers['x-proplet-growth-channel'],'board');
    assert.equal(headers['x-proplet-growth-mode'],kind);
    assert.equal(headers['x-proplet-growth-variant'],'classic_v1');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',kind,'exact new guest board, five unique stages, no assignment or premature interaction');
 }finally{await ctx.close()}
}
// Server validation can finish after the game is already playable. A bad
// invitation must not receive credit for the subsequent ordinary game.
async function exerciseReward(browser,valid){
 const reset=await fetch(origin+'/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:'challenger_rollout_20261007',entryVariant:'B'})});
 assert(reset.ok);
 const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'});
 let release;
 const gate=new Promise(resolve=>{release=resolve});
 try{
  await ctx.addInitScript(()=>localStorage.setItem('proplet-marketing-consent-v1',JSON.stringify({value:'denied',at:Date.now()})));
  const code='TESTONLY0001';
  await ctx.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if(url.origin!==origin)return r.abort();
    if(url.pathname==='/api/referrals/invite/'+code){
      await gate;
      return r.fulfill(valid?{json:{enabled:true,inviter:{name:'Demo'}}}:{status:404,json:{detail:'unavailable'}});
    }
    return r.continue();
  });
  const page=await ctx.newPage();page.setDefaultTimeout(15000);
  await page.goto(origin+'/?invite='+code,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.currentGame?.puzzle.id==='g4-e-009');
  await page.locator('#board .cell[data-index]').first().tap();
  release();
  await page.waitForFunction(valid=>valid?PropletReferrals.model.ready:!PropletReferrals.pendingCode(),valid);
  await page.evaluate(async()=>{await productAnalytics().flush();await productAnalytics().flush()});
  const rows=(await fetch(origin+'/__fixture/events').then(r=>r.json())).events.filter(e=>e.event.startsWith('growth_link_'));
  assert.equal(rows.filter(r=>r.event==='growth_link_opened').length,1);
  assert.equal(rows.filter(r=>r.event==='growth_link_played').length,Number(valid));
  assert.equal(rows.filter(r=>r.event==='growth_link_started').length,Number(valid));
  for(const row of rows){
   assert.equal(row.headers['x-proplet-growth-channel'],'reward');
   assert(!Object.entries(row.headers).filter(([k])=>k.startsWith('x-proplet-')).some(([,v])=>String(v).includes(code)));
  }
  console.log('PASS delayed invitation',valid?'valid':'invalid','attribution and privacy');
 }finally{release();await ctx.close()}
}
(async()=>{
 const health=await fetch(origin+'/api/health').then(r=>r.json());
 assert(health.isolatedFixture&&!health.database);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 try{await exercise(browser,'free');await exercise(browser,'daily');await exerciseReward(browser,true);await exerciseReward(browser,false)}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
