'use strict';
// Actual unchanged browser client against loopback-only synthetic HTTP APIs.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const url=process.env.TEST_URL||'http://127.0.0.1:18768';
assert(['127.0.0.1','localhost'].includes(new URL(url).hostname));
const policy='challenger_rollout_20261007';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 try{
  for(const {mobile,variant,width} of [
   {mobile:false,variant:null,width:1440},{mobile:true,variant:null,width:390},
   {mobile:true,variant:'A',width:390},{mobile:true,variant:'B',width:320},{mobile:true,variant:'B',width:344},
   {mobile:true,variant:'B',width:390},{mobile:true,variant:'B',width:768},{mobile:false,variant:'B',width:1440}
  ]){
   await fetch(url+'/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:policy,entryVariant:variant})});
   const cold=width===320;
   const fixtureRun=crypto.randomUUID();
   const ctx=await browser.newContext({viewport:mobile?{width,height:cold?568:844}:{width:1440,height:variant==='B'?900:1000},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',extraHTTPHeaders:{'X-Proplet-Fixture-Run':fixtureRun}});
   // The smallest viewport must work before the optional cookie choice,
   // even with the canonical bank unavailable and no prior browser state.
   if(!cold)await ctx.addInitScript(()=>{if(!localStorage.getItem('proplet-v3-15-anonymous-id'))localStorage.setItem('proplet-v3-15-anonymous-id','synthetic-2');localStorage.setItem('proplet-marketing-consent-v1',JSON.stringify({value:'denied',at:Date.parse('2026-09-15T09:00:00Z')}));});
   await ctx.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
   if(cold)await ctx.route('**/puzzles.json*',r=>r.abort());
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const today=cold?require('../public/puzzles-bootstrap.json').bootstrapValidFrom:'2026-10-07';
   await page.clock.setFixedTime(new Date(today+'T00:00:00Z'));
   await page.goto(url);if(variant!=='B')await page.waitForFunction(()=>typeof currentGame!=='undefined'&&currentGame?.mode==='starter'&&document.querySelectorAll('#board .cell').length===9);
   async function drag(path){
      await page.locator('#board .cell[data-index="'+path[0]+'"]').click({trial:true});
      const points=[];
      for(const index of path){const b=await page.locator('#board .cell[data-index="'+index+'"]').boundingBox();points.push({x:b.x+b.width/2,y:b.y+b.height/2});}
      if(mobile){
       const cdp=await ctx.newCDPSession(page);
       await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...points[0],id:1,radiusX:3,radiusY:3,force:1}]});
       for(const p of points.slice(1)){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...p,id:1,radiusX:3,radiusY:3,force:1}]});await page.waitForTimeout(45);}
       await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
      }else{await page.mouse.move(points[0].x,points[0].y);await page.mouse.down();for(const p of points.slice(1)){await page.mouse.move(p.x,p.y,{steps:3});await page.waitForTimeout(45);}await page.mouse.up();}
   }
   async function solve(start=0,end){
    const paths=await page.evaluate(()=>currentGame.puzzle.answers.map(a=>a.path));
    const isStarter=await page.evaluate(()=>currentGame.mode==='starter');
    for(let i=start;i<(end??paths.length);i++){
     if(isStarter){for(const index of paths[i])await page.locator('#board .cell[data-index="'+index+'"]').click();}
     else await drag(paths[i]);
     await page.waitForFunction(n=>currentGame.found.length===n,i+1);
    }
    if(end===undefined)await page.locator('#winModal').waitFor({state:'visible'});
   }
   if(variant!=='B'){assert.equal(await page.locator('#directEntryCoach').count(),0);await solve();assert.equal(await page.locator('#firstStepsAccount').isVisible(),false);
   await page.getByRole('button',{name:'Hrát dál',exact:true}).click();}
   await page.waitForFunction(()=>currentGame?.mode==='free'&&currentGame.puzzle.id==='g4-e-009'&&!currentGame.finished);
   await page.locator('#winModal').waitFor({state:'hidden'});
   await page.locator('#hintBtn').waitFor({state:'visible'});
   const coach=page.locator('#directEntryCoach');
   if(variant==='B'){
    assert.equal(await page.locator('#firstStepsAccount').isVisible(),false);
    const original=await page.evaluate(()=>currentGame.attemptId);
    const pair=await page.evaluate(()=>currentGame.puzzle.answers[0].path.slice(0,2));
    await coach.waitFor({state:'visible'});
    assert.equal(await coach.innerText(),'Táhni přes sousední písmena.');
    const type=await coach.evaluate(el=>{const css=getComputedStyle(el);return [parseFloat(css.fontSize),parseFloat(css.lineHeight)]});
    assert(type[0]>=(mobile?15:14)&&type[1]/type[0]>=1.35,'legible gesture instruction');
    assert.equal(await page.evaluate(()=>openTransientModal()?.id||null),null);
    assert.equal(await page.evaluate(()=>localStorage.getItem(HELPER_ONBOARD_KEY)),null);
    if(cold){
     await page.locator('#propletBootScreen').waitFor({state:'detached'});
     await page.waitForTimeout(950); // Past the normal consent timer.
     const optional=page.locator('.marketing-consent:visible');
     assert.equal(await optional.count(),1,'Offer the optional choice on the first direct board');
     const choices=await optional.locator('[data-choice]').evaluateAll(nodes=>nodes.map(el=>{
       const b=el.getBoundingClientRect();
       return [el.dataset.choice,b.width,b.height,el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))];
     }));
     assert.deepEqual(choices.map(row=>row[0]),['granted','denied']);
     assert(Math.abs(choices[0][1]-choices[1][1])<=1 && choices.every(([,w,h,hit])=>w>=90&&h>=44&&hit));
     assert(await page.locator('#board .cell[data-index]').evaluateAll(cells=>cells.length>0&&cells.every(el=>{
       const b=el.getBoundingClientRect();
       return b.width>=38&&el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
     })),'All first-board letters remain playable before the choice');
     assert.equal(await page.evaluate(()=>localStorage.getItem('proplet-marketing-consent-v1')),null);
     await page.locator('#hintBtn').click({trial:true});
     await solve(0,1);
     await optional.waitFor({state:'hidden'});
     assert.equal(await page.evaluate(()=>localStorage.getItem('proplet-marketing-consent-v1')),null,'Playing is not consent');
     assert.equal(await page.evaluate(()=>typeof window.fbq),'undefined');
     await page.locator('#backFromGame').click();
     await page.locator('.marketing-consent [data-choice=denied]').click({timeout:5000});
     assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('proplet-marketing-consent-v1')).value),'denied');
     assert.deepEqual(errors,[]);
     console.log('PASS small direct entry, unblocked first word and deferred choice');
     await ctx.close();continue;
    }
    if(width===344||width===768){
     await page.locator('#hintBtn').click();
     await page.locator('#hintModal').waitFor({state:'visible'});
     assert.match(await page.locator('#hintConsequence').innerText(),/stejné XP/);
     await page.locator('[data-hint-level="1"]').click();
     assert(await coach.isVisible(),'the standard hint keeps the coach pending');
     const status=page.locator('#gameMessage');
     assert.match(await status.innerText(),/Hledáš|Začni|Začíná|začíná/);
     assert(await status.evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1),'gesture and real hint fit in the existing message panel');
    }
    await page.locator('#board .cell[data-index="'+pair[0]+'"]').click();
    assert(await coach.isVisible(),'a single tap leaves the gesture pending');
    await page.reload();
    await coach.waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>currentGame.attemptId),original);
    if(width===390){
     await page.locator('#backFromGame').click();
     await page.waitForFunction(()=>currentScreen!=='game');
     await page.evaluate(()=>startFree('easy'));
     await coach.waitFor({state:'visible'});
     assert.equal(await page.evaluate(()=>currentGame.attemptId),original,'ordinary resume continues the coached attempt');
    }
    let otherTab;
    if(width===768){
     const stored=await ctx.storageState(),records=stored.origins[0].localStorage;
     const row=records.find(item=>item.name.startsWith('proplet-first-steps-v1:'));
     const flow=JSON.parse(row.value);delete flow.gesturePending;delete flow.gestureAttemptId;
     flow.events=flow.events.filter(name=>name!=='first_steps_v1_direct_coach');
     row.value=JSON.stringify(flow);records.push({name:'proplet-v3-16-2-helper-onboarding',value:'done'});
     const previous=await browser.newContext({storageState:stored,serviceWorkers:'block'});
     await previous.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
     const old=await previous.newPage();await old.goto(url);
     await old.waitForFunction(()=>typeof currentGame!=='undefined'&&currentGame?.mode==='free');
     assert.equal(await old.evaluate(()=>currentGame.attemptId),original);
     assert.equal(await old.locator('#directEntryCoach').count(),0,'saved board from before the rollout stays untouched');
     await previous.close();
     otherTab=await ctx.newPage();await otherTab.goto(url);
     await otherTab.locator('#directEntryCoach').waitFor({state:'visible'});
     await page.bringToFront();
    }
    if(process.env.GESTURE_SMOKE_DIR)await page.screenshot({animations:'disabled',path:require('node:path').join(process.env.GESTURE_SMOKE_DIR,'coach-'+width+'.png')});
    await drag(pair);
    await coach.waitFor({state:'detached'});
    if(otherTab){
     await otherTab.locator('#directEntryCoach').waitFor({state:'detached'});
     await otherTab.close();
    }
    assert.equal(await page.evaluate(()=>currentGame.found.length),0,'a two-cell gesture suffices before a valid word');
    assert.equal(await page.evaluate(()=>localStorage.getItem(HELPER_ONBOARD_KEY)),'done');
    if(width!==344){
     await page.reload();
     await page.waitForFunction(()=>typeof currentGame!=='undefined'&&currentGame?.mode==='free');
     assert.equal(await page.evaluate(()=>currentGame.attemptId),original);
     assert.equal(await coach.count(),0);
     assert.deepEqual(errors,[]);console.log('PASS direct gesture and refresh at '+width+'px');
     await ctx.close();continue;
    }
    await solve(0,1);
    const attempt=await page.evaluate(()=>currentGame.attemptId);
    // Turning off recruitment must not switch returning B into training.
    await fetch(url+'/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({entryVariant:null})});
    await page.clock.setFixedTime(new Date('2026-10-08T00:01:00Z'));
    await page.reload();
    await page.waitForFunction(()=>currentGame?.mode==='free'&&currentGame.puzzle.id==='g4-e-009');
    await page.locator('#hintBtn').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>currentGame.attemptId),attempt);
    assert.equal(await page.evaluate(()=>currentGame.found.length),1);
    assert.equal(await coach.count(),0,'refresh after recognition never restores the coach');
    const fresh=await browser.newContext({serviceWorkers:'block'});
    await fresh.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
    const newcomer=await fresh.newPage();
    await newcomer.goto(url);
    await newcomer.waitForFunction(()=>currentGame?.mode==='starter'&&currentGame.puzzle.answers.length===3);
    await fresh.close();
   }else assert.equal(await coach.count(),0,'post-training real board keeps its existing instructions');
   await solve(variant==='B'?1:0);
   await page.locator('#firstStepsGoogle').waitFor({state:'visible'});
   // Poll the awaited server response: async predicates passed to browser
   // waitForFunction can appear truthy before their HTTP result is available.
   const deadline=Date.now()+15000;let ev=[];
   do{
    ev=(await fetch(url+'/__fixture/events').then(r=>r.json())).events.filter(e=>e.headers['x-proplet-fixture-run']===fixtureRun);
    if(ev.some(e=>e.event==='first_steps_v1_offer')&&ev.filter(e=>e.event.startsWith('first_board_experiment_')).length===3)break;
    await new Promise(resolve=>setTimeout(resolve,100));
   }while(Date.now()<deadline);
   const phases=ev.filter(e=>e.event.startsWith('first_board_experiment_'));
   assert.equal(phases.length,3);assert(phases.every(e=>e.headers['x-proplet-puzzle']==='g4-e-009'&&e.headers['x-proplet-experiment-variant']==='challenger_e009'&&e.headers['x-proplet-experiment-policy']===policy));
   assert.equal(new Set(phases.map(e=>e.headers['x-proplet-first-steps-run'])).size,1);
   assert.equal(ev.filter(e=>e.event==='first_steps_v1_offer').length,1);
   for(const event of ['first_steps_v1_direct_coach','first_steps_v1_direct_drag']){
    const gestures=ev.filter(e=>e.event===event);
    assert.equal(gestures.length,variant==='B'?1:0,event+' is emitted once across refreshes');
    if(gestures.length)assert.equal(gestures[0].headers['x-proplet-first-steps-run'],phases[0].headers['x-proplet-first-steps-run']);
   }
   if(variant){
    const tracked=ev.filter(e=>['first_board_experiment_started','first_board_experiment_completed','first_steps_v1_offer'].includes(e.event));
    assert(tracked.every(e=>e.headers['x-proplet-entry-variant']===variant));
    assert.equal(ev.some(e=>e.event.startsWith('starter_v1_')),variant==='A');
    assert.equal(ev.some(e=>e.event==='onboarding_started'||e.event==='starter_started'||e.event==='starter_completed'),variant==='A');
    const firstAttempt=await page.evaluate(()=>currentGame.attemptId);
    assert(tracked.every(e=>e.headers['x-proplet-run']===firstAttempt));
    assert.equal(await page.evaluate(()=>!!getState().completed['starter:starter-v1']),variant==='A');
    await page.locator('#firstStepsManual').click();
    await page.locator('#playerNameInput').fill('Entry fixture');
    await page.locator('#playerPasswordInput').fill('fixture-password');
    await page.locator('#saveProfileBtn').click();
    await page.getByText('Postup je uložený v účtu. Můžeš hrát dál.',{exact:true}).waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>getQueue().length),0);
   }
   assert.deepEqual(errors,[]);console.log('PASS '+(mobile?'mobile':'desktop')+' '+(variant||'ordinary flow')+' -> e009 -> account offer, consistent rollout telemetry');
   await ctx.close();
  }
  await fetch(url+'/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:policy,entryVariant:'B'})});
  for(const query of ['?open=free','?review=archive','?play=g4-e-002&kind=free']){
   const ctx=await browser.newContext({serviceWorkers:'block'});
   await ctx.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
   await ctx.addInitScript(()=>document.addEventListener('proplet:ready',()=>{window.fixtureReady=true},{once:true}));
   const page=await ctx.newPage();await page.goto(url+'/'+query);
   await page.waitForFunction(()=>window.fixtureReady);
   assert.equal(await page.locator('#directEntryCoach').count(),0,query);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('proplet-first-steps-v1:'+getAnonymousId()))?.gesturePending===true),false,query+' stays outside the gesture cohort');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

