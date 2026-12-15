'use strict';
// Start tools/onboarding_fixture_server.cjs on the loopback TEST_URL first.
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=new URL(process.env.TEST_URL||'http://127.0.0.1:18768');
assert(['127.0.0.1','localhost'].includes(origin.hostname)&&origin.protocol==='http:');
const bootstrap=require('../public/puzzles-bootstrap.json');

async function check(browser,{name,hydrator,slowConfig=false,disabled=false}){
  const control=await fetch(origin.origin+'/__fixture/control',{
    method:'POST',redirect:'error',headers:{'content-type':'application/json'},
    body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:'challenger_rollout_20261007',entryVariant:disabled?null:'B'})
  });
  assert(control.ok);
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const requests=[],errors=[];
  const fallback=hydrator==='blocked'||hydrator==='incomplete';
  try{
    await ctx.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin.origin)return route.abort();
      requests.push(url.pathname);
      if(url.pathname==='/bootstrap-hydrator.js'){
        if(hydrator==='blocked')return route.abort();
        if(hydrator==='incomplete')return route.fulfill({contentType:'text/javascript',body:'/* missing installer */'});
        if(hydrator==='slow')await delay(3100);
      }
      if(url.pathname==='/puzzles.json'&&!fallback)return route.abort();
      if(slowConfig&&url.pathname==='/api/config')await delay(3600);
      return route.continue();
    });
    const page=await ctx.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date(bootstrap.bootstrapValidFrom+'T12:00:00Z'));
    await page.goto(origin.origin);
    await page.locator('#propletBootScreen').waitFor({state:'detached'});
    await page.locator('#screen-game.active #board .cell').first().waitFor({state:'visible',timeout:12000});
    const count=path=>requests.filter(p=>p===path).length;
    assert(count('/api/config')>0);
    assert.equal(count('/api/entry-experiment/assignment'),disabled?0:1);
    assert.equal(count('/api/first-board/assignment'),disabled?0:1);
    if(disabled){
      assert.equal(await page.evaluate(()=>currentGame.mode),'starter','respect an explicit server opt-out');
    }else{
      assert.equal(count('/bootstrap-hydrator.js'),1);
      assert.equal(count('/puzzles.json'),fallback?1:0,'use the complete bank only if the loader is unavailable');
      assert.deepEqual(await page.evaluate(()=>[currentGame.mode,currentGame.puzzle.id]),['free',bootstrap.directEntryPuzzle.id]);
      assert.equal(await page.locator('#board .cell').count(),bootstrap.directEntryPuzzle.mask.length);
      // Exercise the real pointer path. A descriptor with only an ID cannot be played.
      const path=bootstrap.directEntryPuzzle.answers[0].path;
      for(const [step,index] of path.entries()){
        const cell=page.locator('#board .cell[data-index="'+index+'"]');
        const box=await cell.boundingBox();
        await page.mouse.move(box.x+box.width/2,box.y+box.height/2,{steps:4});
        if(!step)await page.mouse.down();
      }
      await page.mouse.up();
      await page.waitForFunction(()=>currentGame.found.length===1,null,{timeout:3000});
      assert.equal(count('/api/attempt/start'),1);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS direct startup / '+name);
  }finally{await ctx.close()}
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
  try{
    for(const scenario of [
      {name:'delayed loader, no full bank',hydrator:'slow'},
      {name:'loader network failure',hydrator:'blocked'},
      {name:'loader without start gate',hydrator:'incomplete'},
      {name:'config timeout, server decides',slowConfig:true},
      {name:'config explicitly disabled',disabled:true},
    ])await check(browser,scenario);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
