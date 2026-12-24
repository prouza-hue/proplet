'use strict';
// A survey may only use the normal announcement slot, on Home, after a win.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {randomUUID} = require('node:crypto');
const {create} = require('../../public/app/engagement/announcements.js');
const source = fs.readFileSync('public/app/engagement/spojky-poll.js','utf8');
const storage = () => {
  const values = new Map();
  return {values,getItem:k => values.get(k),setItem:(k,v) => values.set(k,v)};
};
function client(time='2026-12-27T18:00:00Z', guest=false) {
  const state = {ready:true,screen:'daily',completed:0,onboarded:true,account:guest?'':'player',authenticated:!guest};
  const localStorage = storage(), sessionStorage = storage();
  const queue = create({context:()=>state,storage:localStorage,sessionStorage});
  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague'}).format(new Date(time));
  const calls = [];
  let won = false, opens = 0, dialog, submitted;
  const ui = {open({submit}) {
    opens++;
    submitted=submit;
    dialog={dataset:{},open:true,close(){this.open=false;}};
    return dialog;
  }};
  const document = {addEventListener(){},body:{classList:{contains:()=>false}},querySelector:()=>null};
  const window = {document,addEventListener(){},crypto:{randomUUID},PROPLET_RUNTIME_META:{environment:'production'},
    PropletAnnouncements:queue,PropletZapletkaPollUI:ui,PropletSpojkyPollUI:ui,
    getProfile:()=>guest?null:{id:state.account,token:'synthetic'},
    PropletZapletka:{hasWon:()=>won,launchStatus:()=>({serverToday:day})},
    async api(route,opts){
      assert.equal(route,'/api/zapletka/poll');
      const body=JSON.parse(opts.body);
      calls.push(body);
      return body.action==='claim'?{state:'claimed',endsAt:'2027-01-03T00:00:00+01:00'}:{state:'ok'};
    }};
  const context={window,crypto:window.crypto,document,localStorage,navigator:{onLine:true},
    Date:class extends Date {static now(){return Date.parse(time);}},setTimeout(){},clearTimeout(){}};
  vm.runInNewContext(source,context);
  return {queue,state,calls,win:()=>{won=true;},opens:()=>opens,submit:data=>submitted(data),localStorage};
}
(async()=>{
  for(const stamp of ['2026-12-26T22:59:59Z','2027-01-02T23:00:00Z']){
    const c=client(stamp);c.win();await c.queue.kick();
    assert.equal(c.calls.length,0,'no claim outside the Prague window');
  }
  for(const guest of [true,false]){
    const c=client(guest?'2026-12-26T23:00:00Z':'2027-01-02T22:59:59Z',guest);
    await c.queue.kick();assert.equal(c.calls.length,0,'a partial board cannot qualify');
    c.win();c.state.screen='free';await c.queue.kick();
    c.state.screen='daily';c.state.blocked=true;await c.queue.kick();
    assert.equal(c.calls.length,0,'wait for an unobstructed Home screen');
    c.state.blocked=false;await c.queue.kick();
    assert.equal(c.opens(),1);assert.deepEqual(c.calls.map(c=>c.action),['claim','shown']);
    assert.equal(c.calls[0].activity,'completed');assert.equal(!!c.calls[0].guest,guest);
    await c.submit({rating:4,difficulty:3,frequency:'alternate',note:'Private note'});
    assert.equal(c.calls[0].ticket,c.calls[2].ticket);
    assert(!JSON.stringify([...c.localStorage.values]).includes('Private note'));
    await c.queue.kick();assert.equal(c.opens(),1);
  }
  const gift=client();gift.win();
  gift.queue.register({id:'holiday',priority:130,minimumCompleted:0,eligible:()=>true,show:()=>true});
  await gift.queue.kick();await gift.queue.kick();
  assert.equal(gift.calls.length,0,'an earlier invitation still owns the tab session');
  console.log('PASS Zápletka survey window, eligibility, priority, single display and privacy');
})().catch(error=>{console.error(error);process.exitCode=1;});
