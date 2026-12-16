// Two guest profiles, the real app and actual touch input. All replies come
// from the loopback fixture. Neither OS sharing nor a real clipboard is used.
'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {origin,hostname,protocol}=new URL(process.env.TEST_URL||'http://127.0.0.1:8765');
assert(protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(hostname));
const board='g4-e-002';
const inviteButton='#winModal[data-board-invite] #winReferralBonusBtn';

async function fixture(path,options){
  const res=await fetch(origin+path,{...options,redirect:'error'});
  assert(res.ok,path);
  return res.json();
}

async function player(browser,sender){
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,
    isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[],calls=[];
  ctx.on('page',page=>{
    page.setDefaultTimeout(15000);
    page.on('pageerror',err=>errors.push(err.message));
  });
  await ctx.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin)return route.abort();
    if(u.pathname.startsWith('/api/')){
      calls.push(u.pathname);
      if(JSON.stringify([req.headers(),req.postData()]).includes('#spolu='))errors.push('Fragment in API request');
    }
    return route.continue();
  });
  await ctx.addInitScript(({sender,origin})=>{
    if(location.origin!==origin)return; // don't initialize the transient about:blank page
    localStorage.setItem('proplet-marketing-consent-v1',JSON.stringify({value:'denied',at:Date.now()}));
    // Only the sender knows the game. Do not seed any plays, account or XP.
    if(sender){
      localStorage.setItem('proplet-v3-7-required-onboarding','done');
      localStorage.setItem('proplet-v3-16-2-helper-onboarding','done');
      localStorage.setItem('proplet-v3-32-8-rule-principle-seen','1');
    }
    window.transfers=[];
    Object.defineProperty(navigator,'share',{configurable:true,value:sender
      ?async payload=>{window.transfers.push({via:'share',...payload})}:undefined});
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async text=>{window.transfers.push({via:'clipboard',text})}
    }});
  },{sender,origin});
  return {ctx,errors,calls};
}

async function capture(page,selector,via,id){
  assert.equal(await page.evaluate(()=>transfers.length),0,'never send automatically');
  await page.locator(selector).click();
  await page.waitForFunction(()=>transfers.length>0);
  const items=await page.evaluate(()=>transfers);
  assert.equal(items.length,1);
  const [message]=items;
  assert.equal(message.via,via==='friend-word'?'share':'clipboard');
  const href=message.url||message.text.match(/https?:\/\/[^\s]+/u)?.[0];
  assert(href,'handoff includes an actionable URL');
  const link=new URL(href);
  assert.equal(link.pathname,'/vyzva.html');
  assert.equal(link.searchParams.get('play'),id);
  assert.equal(link.searchParams.get('via'),via);
  assert(!link.searchParams.has('invite'),'a game challenge must not issue an XP invitation');
  assert.match(link.hash,/^#spolu=[A-Za-z0-9_-]+$/);
  if(via==='friend-word'&&id===board){
    const text=decodeURIComponent(message.text+' '+link.pathname+link.search).normalize('NFC').toLocaleUpperCase('cs-CZ');
    assert(!text.includes('KLUK'),'the first word is not exposed as plain text in the challenge');
  }
  // Never visit a share destination. Keep the exact path, query and fragment.
  return origin+link.pathname+link.search+link.hash;
}

async function play(page,first){
  await page.locator('#propletBootScreen').waitFor({state:'detached'});
  await page.locator('#screen-game.active #board .cell').first().waitFor();
  const answers=await page.evaluate(()=>currentGame.puzzle.answers.map(({word,path})=>({word,path})));
  if(first){
    const index=answers.findIndex(a=>a.word===first);
    assert(index>=0,'chosen first word exists');
    answers.unshift(...answers.splice(index,1));
  }
  const touch=await page.context().newCDPSession(page);
  try{
    for(const [n,answer] of answers.entries()){
      await page.locator('#board .cell[data-index="'+answer.path[0]+'"]').click({trial:true});
      const points=await page.evaluate(path=>path.map(i=>{
        const r=document.querySelector('#board .cell[data-index="'+i+'"]').getBoundingClientRect();
        return {x:r.x+r.width/2,y:r.y+r.height/2,id:1,radiusX:2,radiusY:2,force:1};
      }),answer.path);
      for(const [i,p] of points.entries()){
        await touch.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[p]});
        await page.waitForTimeout(55);
      }
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.waitForFunction(count=>currentGame.found.length===count,n+1);
    }
  }finally{await touch.detach()}
  await page.waitForFunction(()=>currentGame.finished&&!!currentGame.resultRecord);
  if(first)assert.equal(await page.evaluate(()=>currentGame.found[0].word),first);
}

async function score(page){
  return page.evaluate(()=>({
    rows:Object.values(getState().completed).map(({puzzleId,attemptId,points,elapsedMs,moves,completedAt})=>
      ({puzzleId,attemptId,points,elapsedMs,moves,completedAt})),
    points:effectiveStats().points,
    pending:getQueue().map(r=>r.attemptId),
    signed:!!getProfile()?.id
  }));
}

async function compare(page,mine,other){
  await page.locator('#propletBootScreen').waitFor({state:'detached'});
  const sheet=page.locator('#friendModal .friend-sheet');
  await sheet.waitFor({state:'visible'});
  assert.equal(await sheet.locator('[data-friend-mine] .friend-name').innerText(),'Ty');
  assert.equal(await sheet.locator('[data-friend-mine] .friend-word').innerText(),mine);
  assert.equal(await sheet.locator('[data-friend-other] .friend-word').innerText(),other);
}

(async()=>{
  const health=await fixture('/api/health');
  assert(health.isolatedFixture&&!health.database);
  if(process.env.EXPECTED_SHA)assert.equal(health.sha,process.env.EXPECTED_SHA);
  await fixture('/__fixture/control',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({reset:true,firstSteps:true,firstBoardPolicy:'challenger_rollout_20261007',entryVariant:'B'})});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
  try{
    const sender=await player(browser,true),guest=await player(browser,false);
    const a=await sender.ctx.newPage();
    await a.goto(origin+'/?open=free');
    await a.waitForFunction(()=>window.__PROPLET_CURRENT_UI_READY&&window.PropletSharing?.friendMessage);
    // Launch the requested easy level through the regular game entry point.
    await a.evaluate(async id=>{
      await window.__PROPLET_ENSURE_FULL_PUZZLE_DB?.();
      await startGame(sortedFreeBank('easy').find(p=>p.id===id),'free');
    },board);
    await play(a,'KLUK');
    await a.locator(inviteButton).click();
    const challenge=await capture(a,'#refSendBoard','friend-word',board);
    const original=await score(a);
    assert.equal(original.rows.length,1);
    assert(original.points>0&&original.points===original.rows[0].points);
    assert(!original.signed);
    const b=await guest.ctx.newPage();
    await b.goto(challenge);
    await b.waitForFunction(id=>window.currentGame?.puzzle?.id===id&&!currentGame.finished,board);
    assert(!await b.locator('#friendModal').isVisible(),'no reveal before completion');
    assert.equal((await score(b)).rows.length,0);
    await play(b,'ZVUK');
    await compare(b,'ZVUK','KLUK');
    const guestResult=await score(b);
    assert.equal(guestResult.rows.length,1);
    assert(!guestResult.signed&&guestResult.points===guestResult.rows[0].points);
    const response=await capture(b,'#friendReply','friend-reply',board);
    await b.locator('#friendContinue').click();
    await b.locator('#friendModal').waitFor({state:'hidden'});
    await b.locator('#winModal').waitFor({state:'visible'});
    assert.deepEqual(await score(b),guestResult);
    const starts=()=>sender.calls.filter(p=>p==='/api/attempt/start').length;
    const beforeReply=starts();
    await a.goto(response);
    await compare(a,'KLUK','ZVUK');
    await a.locator('#friendContinue').click();
    await a.locator('#friendModal').waitFor({state:'hidden'});
    await a.locator('#screen-daily.active').waitFor({state:'visible'});
    assert.deepEqual(await score(a),original,'a reply does not overwrite the original result');
    // A chat app may remove the fragment entirely, or alter one character.
    // Neither case should gift a new attempt or a fabricated comparison.
    const damaged=new URL(response);
    damaged.hash='#spolu='+(damaged.hash[7]==='a'?'b':'a')+damaged.hash.slice(8);
    for(const url of [response.split('#')[0],damaged.href]){
      const incomplete=await sender.ctx.newPage();
      await incomplete.goto(url);
      await incomplete.waitForFunction(()=>window.PropletBoardEntry?.ready&&!PropletBoardEntry.pending);
      assert.equal(await incomplete.locator('#friendModal').count(),0);
      assert.deepEqual(await score(incomplete),original);
      await incomplete.close();
    }
    const reopened=await sender.ctx.newPage();
    await reopened.goto(response);
    await compare(reopened,'KLUK','ZVUK');
    assert.deepEqual(await score(reopened),original,'reopening must not award XP again');
    assert.equal(starts(),beforeReply,'no new attempt for viewing a comparison');
    await reopened.locator('#friendRematch').click();
    await reopened.waitForFunction(id=>window.currentGame?.mode==='free'&&!currentGame.finished&&
      currentGame.puzzle.difficulty==='easy'&&currentGame.puzzle.id!==id,board);
    const next=await reopened.evaluate(()=>currentGame.puzzle.id);
    assert.deepEqual(await score(reopened),original,'starting a rematch does not award XP');
    await play(reopened);
    await reopened.locator(inviteButton).click();
    await capture(reopened,'#refSendBoard','friend-word',next);
    const later=await score(reopened);
    assert.equal(later.rows.length,2);
    assert.deepEqual(later.rows.find(r=>r.puzzleId===board),original.rows[0]);
    assert.equal(later.points,original.points+later.rows.find(r=>r.puzzleId===next).points);
    for(const {calls,errors} of [sender,guest]){
      assert.deepEqual(errors,[]);
      assert(!calls.some(path=>['/api/entry-experiment/assignment','/api/player','/api/referrals/invite','/api/result'].includes(path)));
    }
    console.log('PASS guest challenge, two different first words, clipboard reply, reversed roles, new tab, rematch and no duplicate XP');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
