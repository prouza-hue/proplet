// Preserve the fragment for the game, including when a chat adds tracking parameters.
(()=>{
 const params=new URLSearchParams(location.search),destination=new URL('/',location.origin);
 for(const key of ['play','kind','date','via']){
  if(params.has(key))destination.searchParams.set(key,params.get(key));
 }
 if(/^#spolu=[A-Za-z0-9_-]{48,300}$/.test(location.hash))destination.hash=location.hash;
 document.getElementById('openBoard').href=destination.href;
 location.replace(destination.href);
})();
