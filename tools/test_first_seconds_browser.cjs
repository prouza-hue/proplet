// Browser-to-loopback regression for direct entry. No storage seed, onboarding URL
// parameters, external requests or script-dispatched input events.
'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=new URL(process.env.TEST_URL||'http://127.0.0.1:8765').origin;
assert(['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname));
const direct=name=>'first_steps_v1_direct_'+name;
const started='first_board_experiment_started',completed='first_board_experiment_completed';
const dictionary='valid_nonsolution_detected';
const rows=(events,name)=>events.filter(e=>e.event===name);
function once(events,name){
 const found=rows(events,name);
 assert.equal(found.length,1,name+' exactly once');
 return found[0].headers;
}
async function run(browser,obstruct){
 const runId=crypto.randomUUID();
 const control=await fetch(origin+'/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:'challenger_rollout_20261007',entryVariant:'B'})});
 assert(control.ok);
 const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',
  extraHTTPHeaders:{'X-Proplet-Test':'1','X-Proplet-Fixture-Run':runId}});
 try{
  const starts=[],errors=[];
  let recognitions=0;
  await ctx.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/api/attempt/start')starts.push(request.postDataJSON().attempt_id);
   if(url.pathname==='/api/word-recognition'){
    // A transport failure is not a negative dictionary result.
    return ++recognitions===1?route.abort():route.fulfill({json:{recognized:false}});
   }
   return route.continue();
  });
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const events=async()=>{
   await page.evaluate(()=>productAnalytics().flush());
   const body=await fetch(origin+'/__fixture/events').then(r=>r.json());
   return body.events.filter(e=>e.headers['x-proplet-fixture-run']===runId);
  };
  async function wait(name,timeout=6000){
   const deadline=Date.now()+timeout;
   for(;;){
    const recorded=await events();
    if(rows(recorded,name).length)return recorded;
    assert(Date.now()<deadline,'Missing '+name+' among '+recorded.map(e=>e.event));
    await page.waitForTimeout(300);
   }
  }
  async function ready(){
   await page.waitForFunction(()=>typeof currentGame!=='undefined'&&currentGame?.mode==='free'&&currentGame.puzzle.id==='g4-e-009'&&
    document.querySelectorAll('#board .cell[data-index]').length===currentGame.puzzle.mask.length&&!document.querySelector('#propletBootScreen'));
  }
  async function drag(indices){
   await page.waitForFunction(()=>!currentGame.wrongPath?.length);
   const points=await page.evaluate(path=>path.map(i=>{
    const b=document.querySelector('#board .cell[data-index="'+i+'"]').getBoundingClientRect();
    return {x:b.x+b.width/2,y:b.y+b.height/2,id:1};
   }),indices);
   const cdp=await ctx.newCDPSession(page);
   try{
    for(const [i,p] of points.entries()){
     await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[p]});
     await page.waitForTimeout(50);
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }finally{await cdp.detach()}
  }
  if(obstruct)await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
   const cover=document.createElement('div');cover.id='testCover';
   cover.style.cssText='position:fixed;inset:0;z-index:2147483647;background:white';
   document.body.append(cover);
  }));
  await page.goto(origin);
  await ready();
  const {attempt,release,paths}=await page.evaluate(()=>({attempt:currentGame.attemptId,release:APP_PREVIEW_RELEASE,paths:currentGame.puzzle.answers.map(a=>a.path)}));
  assert(attempt);
  const expected=['requested','data_ready','rendered','available','touch','drag','move','correct'].map(direct);
  expected.push(started);
  if(obstruct){
   await page.waitForTimeout(5500);
   const blocked=await events();
   once(blocked,direct('rendered'));
   const obscured=rows(blocked,direct('interrupted')).filter(e=>e.headers['x-proplet-direct-reason']==='obscured');
   assert.equal(obscured.length,1,'confirmed obstruction is reported once');
   for(const name of ['available','idle_5','idle_15','touch'])assert.equal(rows(blocked,direct(name)).length,0,name);
   await page.locator('#testCover').evaluate(node=>node.remove());
   const idle=await wait(direct('idle_15'),20000);
   for(const name of ['touch','drag','move','correct'])assert.equal(rows(idle,direct(name)).length,0,name);
   const cell=page.locator('#board .cell[data-index="'+paths[0][0]+'"]');
   await cell.tap();await cell.tap();
   const taps=await wait(direct('repeat_tap'));
   for(const name of ['drag','move','short','invalid'])assert.equal(rows(taps,direct(name)).length,0,name);
   await drag(paths[0].slice(0,2));
   const short=await wait(direct('short'));
   assert.equal(rows(short,direct('invalid')).length,0);
   // SÍTĚ on the published g4-e-009 is recognized by the local dictionary.
   await drag([16,15,14,13]);
   await wait(dictionary);
   const missing=page.waitForEvent('requestfailed',{timeout:5000,predicate:r=>new URL(r.url()).pathname==='/api/word-recognition'});
   await drag([30,31,32,33]);
   await missing;
   assert.equal(rows(await events(),direct('invalid')).length,0);
   await drag([30,31,32,33]);
   await wait(direct('invalid'));
   assert.equal(recognitions,2);
   expected.push(dictionary,...['repeat_tap','short','invalid','idle_5','idle_15'].map(direct));
   await drag(paths[0]);
   await page.waitForFunction(()=>currentGame.found.length===1);
  }else{
   // Play immediately without a cookie choice. A refresh must resume the same
   // attempt and must not emit a second initial touch, move or correct answer.
   await drag(paths[0]);
   await page.waitForFunction(()=>currentGame.found.length===1);
   await wait(direct('correct'));
   await page.reload();await ready();
   assert.equal(await page.evaluate(()=>currentGame.attemptId),attempt);
   for(let i=1;i<paths.length;i++){
    await drag(paths[i]);
    await page.waitForFunction(n=>currentGame.found.length===n,i+1);
   }
   await page.locator('#firstStepsContinue').waitFor({state:'visible'});
   expected.push(completed);
  }
  const recorded=await wait(expected.at(-1)===completed?completed:direct('correct'));
  const flow=once(recorded,'first_board_experiment_assigned')['x-proplet-first-steps-run'];
  assert(flow);assert.deepEqual([...new Set(starts)],[attempt]);
  for(const name of expected){
   const h=once(recorded,name);
   assert.equal(h['x-proplet-first-steps-run'],flow,name+' flow');
   assert.equal(h['x-proplet-client-release'],release,name+' client');
   assert.equal(h['x-proplet-puzzle'],'g4-e-009',name+' board');
   const pre=[direct('requested'),direct('data_ready')].includes(name);
   assert.equal(h['x-proplet-run']||'',pre?'':attempt,name+' attempt');
  }
  assert(Number(once(recorded,direct('available'))['x-proplet-open-ms'])>0);
  let previous=0;
  for(const name of [direct('touch'),direct('move'),direct('correct'),...(!obstruct?[completed]:[])]){
   const t=Number(once(recorded,name)['x-proplet-since-available-ms']);
   assert(Number.isInteger(t)&&t>=previous,name+' after availability');previous=t;
  }
  if(!obstruct)for(const name of ['idle_5','idle_15','invalid','repeat_tap','short'])assert.equal(rows(recorded,direct(name)).length,0,name);
  assert.deepEqual(errors,[]);
  console.log('PASS direct entry '+(obstruct?'obstruction, idle, taps and dictionary outcomes':'early touch, refresh, completion and attempt linkage'));
 }finally{await ctx.close()}
}
(async()=>{
 const health=await fetch(origin+'/api/health').then(r=>r.json());
 assert(health.isolatedFixture&&!health.database);
 if(process.env.EXPECTED_SHA)assert.equal(health.sha,process.env.EXPECTED_SHA);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 try{await run(browser,false);await run(browser,true)}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
