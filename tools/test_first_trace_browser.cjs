'use strict';
// Fresh profiles, real browser touches and in-memory onboarding fixture APIs only.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {origin,hostname,protocol}=new URL(process.env.TEST_URL||'http://127.0.0.1:8765');
assert(protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(hostname));
const read=async(path,options={})=>{
  const response=await fetch(origin+path,{...options,redirect:'error'});
  assert(response.ok,path);
  return response.json();
};
const demo='first_steps_v1_demo_',direct='first_steps_v1_direct_';
const board='g4-e-009',phone={width:390,height:844};
const noInput=['touch','link','drag','move','correct','invalid','short','repeat_tap'].map(name=>direct+name);

async function traceWord(page,path,interrupt=false){
  // The consent strip can return its reserved space after pointerup.
  // Wait for the next tile to be stationary before taking its coordinates.
  await page.locator('#board .cell[data-index="'+path[0]+'"]').click({trial:true});
  const points=await page.evaluate(indices=>indices.map(index=>{
    const r=document.querySelector('#board .cell[data-index="'+index+'"]').getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2,id:1};
  }),path);
  const session=await page.context().newCDPSession(page);
  try{
    for(const [i,p] of points.entries()){
      await session.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[p]});
      if(interrupt&&!i){
        assert.deepEqual(await page.evaluate(()=>[!!document.querySelector('#directTrace'),currentGame.dragging,currentGame.path]),
          [false,true,[path[0]]],'the very first touch starts a genuine path');
      }
      await page.waitForTimeout(50);
    }
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }finally{await session.detach()}
}

async function scenario(browser,name){
  await read('/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:'challenger_rollout_20261007',entryVariant:'B'})});
  const id=crypto.randomUUID();
  const context=await browser.newContext({viewport:phone,hasTouch:true,isMobile:true,serviceWorkers:'block',
    reducedMotion:name==='reduced'?'reduce':'no-preference',colorScheme:name==='idle'?'dark':'light',
    extraHTTPHeaders:{'X-Proplet-Fixture-Run':id,'X-Proplet-Test':'1'}});
  try{
    const starts=[],errors=[],requests=[];
    await context.route('**/*',route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin)return route.abort();
      if(name==='stale'&&url.pathname==='/first-steps.css')return route.abort();
      requests.push(url.pathname);
      if(url.pathname==='/api/attempt/start')starts.push(request.postDataJSON().attempt_id);
      return route.continue();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message));
    // Detect even short reappearances between assertions without modifying game state.
    await page.addInitScript(()=>{
      window.traceMounts=[];
      new MutationObserver(records=>{
        for(const row of records)for(const node of row.addedNodes)
          if(node.id==='directTrace')window.traceMounts.push(performance.now());
      }).observe(document,{childList:true,subtree:true});
    });
    if(name==='navigation')await page.clock.setFixedTime(new Date('2026-09-15T12:00:00Z')); // fixture Daily
    const ready=()=>page.waitForFunction(expected=>window.currentGame?.mode==='free'&&currentGame.puzzle.id===expected&&
      document.querySelectorAll('#board .cell').length===currentGame.puzzle.mask.length&&!document.querySelector('#propletBootScreen'),board);
    await page.goto(origin);
    await ready();
    const trace=page.locator('#directTrace');
    const visibleTrace=()=>page.waitForFunction(()=>{
      const svg=document.querySelector('#directTrace');
      return svg&&Number(getComputedStyle(svg).opacity)>.8;
    });
    const {attempt,flow,release,answers,xp}=await page.evaluate(()=>({
      attempt:currentGame.attemptId,flow:currentGame.firstStepsTelemetry.provenance.firstStepsRunId,
      release:APP_PREVIEW_RELEASE,answers:currentGame.puzzle.answers,xp:pointsFor('free',currentGame.puzzle.difficulty,currentGame.puzzle)
    }));
    const bobr=answers.find(a=>a.word==='BOBR');
    const events=async()=>{
      await page.evaluate(()=>productAnalytics().flush());
      const data=await read('/__fixture/events');
      return data.events.filter(row=>row.headers['x-proplet-fixture-run']===id);
    };
    const verifyEvents=async(expected,played=[])=>{
      const rows=await events();
      const animations=rows.filter(e=>e.event.startsWith(demo));
      assert.deepEqual(animations.map(e=>e.event.slice(demo.length)).sort(),[...expected].sort(),name+' demo milestones');
      for(const row of animations){
        const h=row.headers;
        assert.deepEqual([h['x-proplet-first-steps-run'],h['x-proplet-run'],h['x-proplet-puzzle'],h['x-proplet-client-release']],
          [flow,attempt,board,release],row.event);
      }
      for(const key of noInput)assert.equal(rows.filter(e=>e.event===key).length,Number(played.includes(key.slice(direct.length))),key);
      assert(!rows.some(e=>e.event.startsWith('starter_')));
      return rows;
    };
    const snapshot=()=>page.evaluate(()=>{
      const g=currentGame,stats=effectiveStats();
      return {elapsed:gameElapsed(g),now:performance.now(),state:{
        attempt:g.attemptId,found:g.found.length,used:g.used.size,path:g.path,moves:g.moves,hints:g.hints,
        wrong:g.wrongAttempts,maxHint:g.maxHintLevel,clean:g.cleanSolve,paused:g.pausedAt,finished:g.finished,
        discovery:g.wordDiscoveryXpAwarded,points:stats.points,earned:ACHIEVEMENTS.filter(a=>a.test(stats)).map(a=>a.id),
        completed:Object.keys(getState().completed),queued:getQueue().length
      }};
    });
    const assertQuiet=async(total,ms=2400)=>{
      await page.waitForTimeout(ms);
      assert.equal(await trace.count(),0,name+' no active trace');
      assert.equal(await page.evaluate(()=>window.traceMounts.length),total,name+' no extra demonstration');
    };
    if(name==='idle'){
      const before=await snapshot();
      await visibleTrace();
      assert(await trace.evaluate(el=>el instanceof SVGSVGElement&&el.getAttribute('aria-hidden')==='true'&&
        getComputedStyle(el).pointerEvents==='none'&&[...document.querySelectorAll('#board .cell')].every(cell=>{
          const r=cell.getBoundingClientRect();
          return cell.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        })),'non-interactive illustration leaves every letter reachable');
      await page.waitForFunction(()=>window.traceMounts.length===2);
      await trace.waitFor({state:'detached'});
      await assertQuiet(2,3600);
      const after=await snapshot();
      assert.deepEqual(after.state,before.state,'illustration cannot play, award XP or spend a hint');
      assert(Math.abs((after.elapsed-before.elapsed)-(after.now-before.now))<50,'the game timer runs normally');
      assert.deepEqual(starts,[attempt]);
      assert(!requests.includes('/api/attempt/finish'));
      await verifyEvents(['eligible','shown','ended','repeated']);
      await page.reload();await ready();
      assert.equal(await page.evaluate(()=>currentGame.attemptId),attempt);
      await assertQuiet(0);
      await verifyEvents(['eligible','shown','ended','repeated']);
    }else if(name==='interrupt'){
      await visibleTrace();
      await traceWord(page,bobr.path,true);
      assert.deepEqual(await page.evaluate(()=>[currentGame.found.map(f=>f.word),currentGame.moves,currentGame.hints,effectiveStats().points]),
        [['BOBR'],1,0,0]);
      for(const answer of answers.filter(a=>a!==bobr)){
        await traceWord(page,answer.path);
        assert(await page.evaluate(word=>currentGame.found.some(item=>item.word===word),answer.word),answer.word);
      }
      await page.locator('#firstStepsGoogle').waitFor({state:'visible'});
      const result=await page.evaluate(()=>currentGame.resultRecord);
      assert.deepEqual([result.attemptId,result.moves,result.wrongAttempts,result.hintsUsed,result.cleanSolve,result.points,result.wordDiscoveryXpAwarded],
        [attempt,answers.length,0,0,true,xp,0]);
      assert(result.elapsedMs>0&&xp>0);
      assert.deepEqual(starts,[attempt]);
      const expected=['eligible','shown','interrupted'],played=['touch','drag','move','correct'];
      const rows=await verifyEvents(expected,played);
      assert.equal(rows.filter(e=>e.event==='first_board_experiment_completed').length,1);
      // The fixture returns a same-origin synthetic callback, never a real login.
      await page.locator('#firstStepsGoogle').click();
      await page.getByText('Postup je uložený v účtu. Můžeš hrát dál.',{exact:true}).waitFor({state:'visible',timeout:20000});
      assert(requests.includes('/api/anonymous/claim'));
      await page.locator('#firstStepsContinue').click();
      await page.waitForFunction(previous=>currentGame?.mode==='free'&&currentGame.puzzle.id!==previous&&!currentGame.finished,board);
      await assertQuiet(0);
      await page.goto(origin);
      await page.waitForFunction(()=>window.__PROPLET_CURRENT_UI_READY&&getProfile()?.token);
      await assertQuiet(0);
      await verifyEvents(expected,played);
      assert.equal(requests.filter(p=>p==='/api/entry-experiment/assignment').length,1);
    }else if(name==='early'){
      await page.locator('#board .cell[data-index="'+bobr.path[0]+'"]').tap();
      await assertQuiet(0);
      await verifyEvents(['eligible'],['touch']);
    }else if(name==='stale'){
      await page.waitForTimeout(2600);
      assert.equal(await trace.count(),0);
      await verifyEvents(['eligible']);
      await traceWord(page,bobr.path);
      assert.equal(await page.evaluate(()=>currentGame.found.length),1);
    }else if(name==='reduced'){
      await assertQuiet(0);
      await verifyEvents([]);
    }else if(name==='rotate'){
      await visibleTrace();
      await page.setViewportSize({width:phone.height,height:phone.width});
      await page.waitForFunction(()=>currentGame.pausedAt!=null);
      assert.equal(await trace.count(),0,'rotation into a paused layout cancels the animation');
      await page.setViewportSize(phone);
      await page.waitForFunction(()=>currentGame.pausedAt==null);
      await assertQuiet(1,3700);
      assert.equal(await page.evaluate(()=>currentGame.attemptId),attempt);
      await verifyEvents(['eligible','shown']);
    }else if(name==='navigation'){
      await visibleTrace();
      await page.locator('#backFromGame').click();
      await page.waitForFunction(()=>currentScreen!=='game');
      assert.equal(await trace.count(),0);
      await page.locator('.bottom-nav [data-nav="daily"]').click();
      await page.locator('[data-os-key="feature"]:visible, #playDailyBtn:visible').first().click();
      await page.waitForFunction(()=>currentGame?.mode==='daily');
      await assertQuiet(1,3700);
      await verifyEvents(['eligible','shown']);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS first trace / '+name);
  }finally{await context.close()}
}

(async()=>{
  const health=await read('/api/health');
  assert(health.isolatedFixture&&!health.database);
  if(process.env.EXPECTED_SHA)assert.equal(health.sha,process.env.EXPECTED_SHA);
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
  try{
    const cases=['early','interrupt','reduced','rotate','navigation','idle','stale'];
    for(const name of process.argv.length>2?process.argv.slice(2):cases){
      assert(cases.includes(name));await scenario(browser,name);
    }
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
