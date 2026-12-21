'use strict';
// This suite needs only the public calendar and the numbered training cards.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const repo=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const {version,boards}=JSON.parse(read('tests/fixtures/zapletka/bank.json'));
const calendar=JSON.parse(read('content/zapletka/vydani.json'));
const pack=key=>boards.filter(b=>b.pack===key).sort((a,b)=>a.sourceIndex-b.sourceIndex);
const easy=pack('easy'),middle=pack('hard'),master=pack('master');
const check=vm.runInNewContext(read('public/zapletka/odpoved.js')+'\n;ZapletkaAnswers.adjudicate');
const letters=v=>v.normalize('NFC').toUpperCase().replace(/[^\p{L}]/gu,'');
assert.equal(version,1);
assert.equal(boards.length,18);
assert.deepEqual(boards.map(({pack,sourceIndex,published})=>({published,pack,sourceIndex})),calendar);
assert.equal(new Set(boards.map(b=>b.id)).size,boards.length);
for(const set of [easy,middle,master]){
 assert.deepEqual(set.map(b=>b.sourceIndex),[0,1,2,3,4,5]);
 assert.equal(set.filter(b=>b.published===calendar[0].published).length,2);
}
let previous='';
for(const b of boards){
 const {id,pack,sourceIndex,published}=b;
 assert.equal(id,'z-'+pack+'-'+String(sourceIndex+1).padStart(3,'0'));
 assert.equal(new Date(published).toISOString().slice(0,10),published);
 assert(published>=previous,id);previous=published;
 assert(b.title&&b.question&&b.answer&&b.accept.length&&b.rows.length===4&&b.hints.length===3,id);
 for(const row of b.rows){
  assert(row.length===5&&row.every(s=>typeof s==='string'&&s.trim()),id);
  const [sentence,,word]=row, text=letters(sentence),at=text.indexOf(word);
  assert(at>=0&&text.lastIndexOf(word)===at&&!sentence.toUpperCase().includes(word),id+' / '+word);
 }
 if(pack==='master')assert.deepEqual([...b.order].sort(),[0,1,2,3],id);
 assert(check(b,b.answer).yes,id);
 for(const answer of b.accept)assert(check(b,answer).yes,id+' failed a curated answer');
 for(const [label,variants] of Object.entries(b.forms||{}))for(const raw of variants){
  const value=check(b,raw);
  assert(value.yes&&value.label===label,id+' failed a curated variant');
 }
 for(const [variants,message] of b.nudges||[])for(const raw of variants)assert.equal(check(b,raw).tip,message,id);
}

let valid=0,rejected=0,prompted=0;
function yes(e,forms,name){
 for(const f of forms.split('|')){
  const result=check(e,f);assert(result.yes,f+' not accepted');
  if(name)assert.equal(result.label,name,f);valid++;
 }
}
function no(e,forms){
 for(const f of forms.split('|')){
  assert(!check(e,f).yes,f+' incorrectly won');rejected++;
 }
}
function maybe(e,...forms){
 for(const f of forms){
  const result=check(e,f);assert(result.tip&&!result.yes,'expected a hint for '+f);prompted++;
 }
}
yes(easy[5],'peče|pečou|peču|pecou|pečeš|PECE|pečeme|pečte|pečme|peč|pekla|pekl|pekli|pekly|pekl jsem|pečete| PEČOU! |PEC\u030cOU|peče se|pečou se|se peče|pečou je|v troubě peče|peče v troubě|pečení','Péct');
yes(easy[5],'upéct|upeč|upečte|upečeme|upečou|upekl|upekli|upeče|upéci','Upéct');
yes(easy[5],'připraví|připravili|připravují','Připravit');
no(easy[5],'pečivo|péče|péct dort|pekárna|pečlivě|předpéct|dopeč|v péct|pe če|na upéct|opečení|nepečou|pečeníčko|péct navíc|upečeme vše');
assert.equal(check(easy[5],'pečivo').yes,false,'the browser exercises a spent guess');
yes(easy[1],'kreslí|kreslit|kreslila|kreslíme','Kreslí');
yes(easy[1],'malují|maloval|maluji|MALUJE','Maluje');
yes(easy[1],'tvořím|tvoří|tvoříte','Tvoří');
yes(easy[1],'čmárali|čmárá','Čmárá');
no(easy[1],'na tvořit|tvoří se|malba|kreslíř');
yes(easy[0],'řeky|řekou|řekami|řece|je to reka');no(easy[0],'řeka voda|řeka люк|říční|ře ka');
maybe(easy[0],'řkea','řéka','ře ka');
yes(easy[2],'v knihovně|v obecní knihovně|v dětské knihovně|v čítárně|v prodejně knih|v antikvariátu');
no(easy[2],'v knihovna|do knihovně');maybe(easy[2],'v budově','na regálu','regál');
yes(easy[3],'jelenovi|JELENOVI PIVO NELEJ!');no(easy[3],'jelen ovi|j e l e n o v i|jelení');
yes(easy[4],'modré|modrou|modrému|modrými');no(easy[4],'modrat|modře');
yes(middle[0],'smát se|smáli se|smějí se|se směje|směje se|smějeme se');no(middle[0],'smích|na smát se|směje se dál');
yes(middle[1],'Přerov|Přerovem|v Přerově');no(middle[1],'Přerovsko');maybe(middle[1],'obce');
yes(middle[2],'horou|na hoře');no(middle[2],'horaření|horažďovice|horská');
yes(middle[3],'chrt pln skvrn prchl!');no(middle[3],'o chrt pln skvrn prchl');maybe(middle[3],'chrt plný skvrn prchl');
yes(middle[4],'kloboukům|klobouků');no(middle[4],'kloboučník');
yes(middle[5],'drakem|draku');no(middle[5],'dračice');
const board=kind=>master.find(b=>b.kind===kind);
yes(board('tails'),'kroj|krojem');no(board('tails'),'krojení');
yes(board('pairs'),'hráli jsme si s ohněm|hrají si s ohněm|s ohněm si hraješ');
no(board('pairs'),'nehraje si s ohněm|oheň');maybe(board('pairs'),'hrát a oheň');
yes(board('bridge'),'malou rybou|Malé rybě');no(board('bridge'),'malý ryba');maybe(board('bridge'),'ryba');
yes(board('legs'),'Ryba, sykora, rys a beruska!');no(board('legs'),'a ryba a sýkora a rys a beruška a');
maybe(board('legs'),'rys ryba sýkora beruška','riba sikora ris beruška');
yes(board('circle'),'kolotočů');no(board('circle'),'kolotoč');
yes(board('numbers'),'HEZKÝ DEN!');no(board('numbers'),'o hezký den');maybe(board('numbers'),'2 3 2 4','2324','2,3,2,4');
console.log('PASS',boards.length,'training boards,',valid,'positive forms,',rejected,'nearby non-solutions,',prompted,'prompts and all curated answers.');
