'use strict';
const assert = require('node:assert/strict');
const {create, merge, ranges} = require('../../public/app/game/zapletka-sync.js');
const id = 'z-easy-001';
const board = {id, answer:'Fiktivní', rows:[['Most. SaMO STaví.'],['KrásA NIC neznamená.']]};
const user = {id:'A', token:'first-session'};
const one = {first:true, solved:{0:'MOST'}, h:[1,0,0,0,1], guesses:1, blocked:1, blockedRows:[0],
  groups:[0], pad:[[0,2],[],[],[]], alt:'', win:false};
const two = {...one, solved:{1:'ANIC'}, h:[0,1,1,0,0], blockedRows:[1], groups:[1], pad:[[],[1,2],[],[]]};
const win = {...one, win:true, guesses:2, winAt:{early:true,found:1,assisted:true}};

function device(api, saved = one) {
  let profile = user, online = true, state = {rounds:saved ? {[id]:saved} : {}, revisions:{},
    pending:saved ? [id] : [], order:saved ? [id] : []};
  const receipts = [];
  const ctrl = create({api, profile:()=>profile, scope:()=>profile?.id || 'guest', online:()=>online,
    read:()=>structuredClone(state), apply:(owner,next)=>{assert.equal(owner,profile.id);state=next;},
    boards:()=>[board], roundOf:r=>r && structuredClone(r), receipt:(owner,row)=>!!receipts.push(row)});
  return {sync:ctrl.sync, profile:p=>{profile=p;}, online:v=>{online=v;},
    state:()=>state, receipts, save:round=>{state.rounds[id]=round;state.pending=[id];}};
}
const response = (round, revision=1) => ({rounds:[{boardId:id, revision, round}], awards:[]});

(async () => {
  assert.deepEqual(ranges(board,one.solved),[[0,6,9]],'skip the earlier occurrence inside a single word');
  assert.equal(ranges(board,{0:'NENÍ'}),null);
  const both = merge(one,two);
  assert.equal(both.blocked,2,'two mistakes on separate finds do not unlock another guess');
  assert.deepEqual(both.blockedRows,[0,1]);
  assert.deepEqual(both.h,[1,1,1,0,1]);
  assert.deepEqual(both.pad,[[0,2],[1,2],[],[]]);
  assert.equal(merge(one,one).blocked,1);
  assert.equal(merge(one,{...two,blocked:0,blockedRows:[]}).blocked,1);
  assert.deepEqual(merge(win,two).winAt,win.winAt);

  let reply;
  const calls=[];
  const phone = device(async (path,options) => {
    assert.equal(path,'/api/zapletka/progress');
    assert.equal(options.authProfile.token,user.token);
    assert.equal(options.keepalive,true);
    const data=JSON.parse(options.body);calls.push(data);
    assert.equal(data.rounds.length,1);
    assert(!/MOST|ANIC|Fiktivní|first-session|draft/.test(options.body),'no raw words, answers or drafts in ongoing progress');
    if(calls.length===1)return new Promise(resolve=>{reply=resolve;});
    return response(both,2);
  },{...one,draft:'never-upload-this'});
  const request=phone.sync('save');
  await Promise.resolve();
  phone.save(both);
  const next=phone.sync('save');
  reply(response(one));
  await Promise.all([request,next]);
  assert.equal(calls.length,2);
  assert.equal(calls[1].rounds[0].revision,1);
  assert.equal(calls[1].rounds[0].finds.length,2);
  assert.deepEqual(phone.state().rounds[id],both,'late reply lost a newer find');
  assert.deepEqual(phone.state().pending,[]);

  const other = device(()=>new Promise(resolve=>{reply=resolve;}),null);
  const old=other.sync();await Promise.resolve();
  other.profile({id:'B',token:'new-session'});
  reply(response(win));await old;
  assert.deepEqual(other.state().rounds,{},'old profile leaked into another account');
  const guest = device(()=>assert.fail('guest or offline data was sent'));
  guest.profile(null);await guest.sync('save');
  guest.profile(user);guest.online(false);await guest.sync('save');
  assert.deepEqual(guest.state().pending,[id]);

  const award={boardId:id,points:100,newlyGranted:false};
  const legacy=device(async()=>({rounds:[],awards:[award]}),null);
  await legacy.sync();
  const prior=legacy.state().rounds[id];
  assert(prior.win && prior.receiptOnly && !prior.winAt);
  assert.deepEqual(prior.solved,{},'an old receipt is not a record of four discoveries');
  assert.deepEqual(legacy.state().pending,[]);
  assert.deepEqual(merge(prior,win).winAt,win.winAt,'the original device can still import the first win');
  console.log('PASS Zápletka two devices, busy writes, privacy, wrong guesses, scratchpad and old awards');
})().catch(error=>{console.error(error);process.exitCode=1;});
