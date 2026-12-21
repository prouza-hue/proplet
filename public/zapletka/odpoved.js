'use strict';
// Preserve word boundaries. Missing Czech accents are optional, but do not trim
// longer words to a root or remove arbitrary prepositions from a sentence.
const ZapletkaAnswers=(()=>{
 const text=v=>v.normalize('NFC').trim().toUpperCase()
  .replace(/[\s\u00A0.!?…‚„“”’'":;–—,\-]+/gu,' ').trim();
 const fold=v=>v.normalize('NFD').replace(/\p{M}/gu,'');
 // If the player typed a marked letter, it should agree with the intended form.
 const compatible=(input,expected)=>input.length===expected.length&&
  [...input].every((letter,i)=>letter===expected[i]||letter===fold(expected[i]));
 const built=new WeakMap();
 function indexOf(e){
  if(built.has(e))return built.get(e);
  const words=new Map(),hints=new Map();
  function add(store,raw,result){
   const exact=text(raw),plain=fold(exact);
   if(!store.has(plain))store.set(plain,[]);
   if(!store.get(plain).some(x=>x.exact===exact))store.get(plain).push({exact,result});
  }
  for(const [label,variants] of Object.entries(e.forms||{}))
   for(const v of variants)add(words,v,{yes:true,label});
  for(const v of e.accept)add(words,v,{yes:true});
  for(const [variants,message] of e.nudges||[])
   for(const v of variants)add(hints,v,{tip:message});
  const table={words,hints};built.set(e,table);return table
 }
 function adjudicate(e,raw){
  const literal=text(raw),guess=literal.replace(/^JE TO /u,'');
  const key=fold(guess),{words,hints}=indexOf(e);
  if(!/^[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ0-9 ]+$/u.test(literal)||key.replace(/ /g,'').length<2||(/\d/.test(key)&&!hints.has(key))){
   return {tip:'Napiš odpověď slovy. Háčky a čárky můžeš vynechat.'}
  }
  for(const store of [words,hints]){
   const match=store.get(key)?.find(entry=>compatible(guess,entry.exact));
   if(match)return match.result
  }
  if(words.has(key))return {tip:'Zkontroluj háčky a čárky. Můžeš je i vynechat. Pokus ti zůstává.'};
  const shape=key.replace(/ /g,'');
  for(const choice of words.keys()){
   if(shape===choice.replace(/ /g,''))return {tip:'Mrkni na mezery mezi slovy. Pokus ti zůstává.'};
   if(choice.length<4||choice.length!==key.length||choice.includes(' '))continue;
   const mistakes=[];
   for(let j=0;j<key.length&&mistakes.length<3;j++)if(key[j]!==choice[j])mistakes.push(j);
   if(mistakes.length===2){
    const [a,b]=mistakes;
    if(key[b]===choice[a]&&key[a]===choice[b])return {tip:'Zkontroluj pořadí písmen. Pokus ti zůstává.'}
   }
  }
  if(e.kind==='legs'){
   const parts=key.split(' ');
   if(parts.length===5&&parts[3]==='A')parts.splice(3,1);
   const names=e.reveal.map(row=>fold(row[0]));
   if(parts.length===4&&names.every(w=>parts.includes(w)))return {tip:'Zvířata máš správně. Zkus je ještě seřadit podle počtu nohou.'};
   if(parts.length===4&&names.every(w=>parts.some(x=>x.replaceAll('I','Y')===w)))return {tip:'Přečti si diktát ještě jednou. Pozor na i a y.'}
  }
  return {yes:false}
 }
 return {adjudicate,text}
})();