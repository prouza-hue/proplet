const SHELL_CACHE='proplet-v4.14.7-giftjan1';
const DATA_CACHE='proplet-data-v12-dated-daily';
const CACHE_PREFIX='proplet-';
const SHELL=['/app/game/zapletka-award.js?v=zs4145r1','/app/engagement/zapletka-launch.css?v=pozvanka4142r1','/app/engagement/zapletka-launch.js?v=pozvanka4142r1','/app/game/zapletka-sync.js?v=zs4145r1','/app/game/zapletka.js?v=zpoll4146r1','/zapletka/hra.js?v=zs4145r1','/zapletka/odpoved.js?v=zap4140r1','/zapletka/hra.css?v=zap4140r1','/zapletka/kocka.svg?v=zap4140r1','/zapletka/host.css?v=zap4140r1','/app/engagement/spojky-poll.css?v=zpoll4146r1','/app/game/spojky-survey-activity.js?v=poll4134r1','/app/engagement/spojky-poll-ui.js?v=zpoll4146r1','/app/engagement/spojky-poll.js?v=zpoll4146r1','/app/game/board-motion.css?v=game-feel3','/app/game/result-print.css?v=press-ui4124r2','/app/game/result-print.js?v=game-feel1','/design/spojky/result.css?v=spojky4141r1','/app/game/spojky-score.js?v=spojky-result1','/app/game/spojky.js?v=pozvanka4142r1','/app/game/spojky-award.js','/design/spojky/game.js?v=spojky4141r1','/design/spojky/clock.js?v=spojky-score1','/design/spojky/scorecard.js?v=spojky4141r1','/design/spojky/ink.js','/design/spojky/tutorial.js?v=spojky4141r1','/design/spojky/game.css?v=spojky4141r1','/design/spojky/tutorial.css?v=spojky4141r1','/design/spojky/ptacci-v1.webp','/design/spojky/spojky-print.svg','/app/content/tajenka-editions.js?v=taj4144r1','/tajenka-editions.css?v=press-ui4124r2','/app/engagement/daily-tajenka-news.js?v=pozvanka4142r1','/app/engagement/daily-tajenka-news.css?v=3','/assets/announcements/tajenka-denne.webp','/app/engagement/pet-otisku.css?v=1','/app/game/pet-otisku.css?v=game-feel3','/app/game/pet-otisku.js?v=giftjan1','/app/engagement/pet-otisku.js?v=giftjan1','/app/content/pet-otisku.json?v=2','/assets/avatars/exclusive/datel-zdenek-v2.webp','/today-palette.css?v=zap4140r1','/app/content/free-expansion-release.js?v=winter4130r1','/free-expansion-release.css?v=winter4130r1','/app/patrons.js?v=perf4123','/patrons.css?v=press-ui4124r2','/assets/support/patron-letterpress-v1.webp','/assets/hints/printshop/bonus-words-v1.webp','/release-news.js?v=denni-tajenka2','/release-news.css?v=3','/assets/navigation/competitions-v1.webp','/assets/navigation/monday-five-v1.webp','/rewards/monthly/collections.json?v=weekly-press1','/rewards/monthly/2026-11/king-v1.webp','/rewards/monthly/2026-11/knight-v1.webp','/rewards/monthly/2026-11/prince-v1.webp','/rewards/monthly/2026-12/king-v1.webp','/rewards/monthly/2026-12/knight-v1.webp','/rewards/monthly/2026-12/prince-v1.webp','/app/monthly/competition.js?v=zap4140r1','/monthly-competition.css?v=weekly-press1','/weekly-competition.css?v=weekly-press1','/visual-playtest.css?v=1','/visual-playtest.js?v=1','/home-layout.js?v=perf4123','/ui-playtest-preview.css?v=1','/ui-playtest-preview.js?v=1','/today-one-screen.js?v=domu4143r4','/today-one-screen.css?v=domu4143r4','/studio-edition.css?v=winter4130r1','/studio-shell.js?v=1','/rewards/printshop/symbol-daily.svg','/rewards/printshop/symbol-streak.svg','/recognition/lexicon.js?v=bonuscs1','/recognition/bonus-cs-v1.dawg','/recognition/manifest.json','/hints-printshop.css?v=ui-refinement4','/ranking-navigation.css?v=press-ui4124r2','/assets/hints/printshop/gentle-v1.webp','/assets/hints/printshop/steps-v1.webp','/assets/hints/printshop/reveal-v1.webp','/rewards/printshop/offline-wifi-v1.webp','/app/offline.js?v=offline-start1','/offline.css?v=fold-sync1','/offline-assets.json','/app/weekly/competition.js?v=press-ui4124r2','/assets/archive/archive-letterpress-v2.webp','/continuation.css?v=1','/app/account/continuation.js?v=gameplay-copy1','/rewards/continuation/chapter-chronicle.webp','/rewards/continuation/xp-compass.webp','/rewards/continuation/xp-astrolabe.webp','/rewards/continuation/xp-lighthouse.webp','/rewards/continuation/xp-gateway.webp','/app/engagement/announcements.js?v=pozvanka4142r1','/app/archive/solution-contract.js','/app/archive/experience.js?v=archive4125r1','/app/archive/continuation.js?v=zap4140r1','/app/archive/experience.css?v=archive4125r1','/app/archive/discovery.css?v=ui-refinement5','/referral-transport.js?v=growth4137r1','/friend-comparison.js?v=growth4137r1','/friend-round.js?v=growth4137r1','/friend-entry.js?v=growth4137r1','/referral-funnel.js?v=growth4137r1','/referrals.js?v=growth4137r1','/referrals.css?v=growth4137r1','/result-refresh.css?v=press-ui4124r2','/assets/avatars/referral-jezek.webp','/assets/avatars/referral-liska.webp','/app/content/daily-special.js?v=daily-specials1','/app/content/daily-special-ui.js?v=zap4140r1','/daily-specials.css?v=2','/app/account/statistics.js?v=gameplay-copy1','/profile-statistics.css?v=press-ui4124r2','/app/client-diagnostics.js?v=actor-context1','/app/content/daily-dated.js?v=dailygen6-20261008','/achievement-stories.js?v=1','/achievement-details.js?v=gameplay-copy1','/achievement-details.css?v=rank-details1','/mozkokalypsa-achievements.css?v=2','/rewards/printshop/achievement-mozkokalypsa-1.webp?v=4','/rewards/printshop/achievement-mozkokalypsa-5.webp?v=4','/rewards/printshop/achievement-mozkokalypsa-10.webp?v=4','/rewards/printshop/achievement-mozkokalypsa-25.webp?v=4','/rewards/printshop/achievement-mozkokalypsa-50.webp?v=4','/rewards/printshop/achievement-mozkokalypsa-75.webp?v=4','/rewards/printshop/achievement-mozkokalypsa-100.webp?v=4','/in-app-browser-help.css?v=1','/app/account/in-app-browser-help.js?v=1','/content/free-order/shared-pestre-v3.js?v=winter4130r1','/refresh-release.css?v=refresh300','/app/content/refresh-ui.js?v=gameplay-copy1','/app/content/refresh-release.js?v=archive-release1','/mozkokalypsa-difficulty-preview.css?v=mk100-mobile1','/difficulty/printshop/mozkokalypsa-series-ochre.svg','/team-victories.js?v=gameplay-copy1','/team-victories.css?v=personal1','/first-steps.css?v=trace4138r1','/app/engagement/first-steps.js?v=trace4138r1','/difficulty/printshop/mozkokalypsa-v2.svg?v=1','/free-order.css?v=shared3','/app/content/free-order-engine.js?v=3','/app/content/free-order-store.js?v=perf4123','/app/content/free-order-ui.js?v=ui-refinement5','/app/marketing.js?v=zap4140r1','/marketing-consent.css?v=consent4133r1','/app/game/fair-play.js?v=taj4144r1','/compact-difficulties.css?v=ui-refinement1','/runtime-meta.js?v=giftjan1','/account-auth.js?v=woodpecker1','/account-bonus-v3331.js?v=gameplay-copy1','/account-conversion-v3331.css?v=ui-refinement1','/account-conversion-v3331.js?v=gameplay-copy1','/account-team-v33210.js?v=3','/analytics-init.js?v=guide-seo1','/app-onboarding.css?v=40140-s13b','/app-play.css?v=gameplay-copy1','/app-profile-settings.css?v=press-ui4124r2','/auth-recovery-guard-v3326.js?v=2','/brand-wordmark-fraunces.css?v=offline1','/challenge-cta-v3333.css?v=ui-refinement1','/challenge-cta-v3333.js?v=zap4140r1','/competitive-sharing-v3331.css?v=growth4137r1','/competitive-sharing-v3331.js?v=postwin4139r1','/copy-density-v3327.css?v=ui-refinement1','/copy-density-v3327.js?v=gameplay-copy1','/desktop-layout-v3330.css?v=3','/difficulty-nudge.css?v=2','/game-release-polish.css?v=press-ui4124r2','/gesture-guard-v3325.css?v=1','/onboarding-return-v3332.css?v=1','/printshop-release-polish.js?v=press-ui4124r2','/push-retention-v3329.css?v=1','/push-retention-v3329.js?v=settingssimple1','/ranking-polish.css?v=5','/ranking-polish.js?v=3','/results.css?v=weekly3','/settings-ia-v40122.js?v=zap4140r1','/settings-polish-v40122.js?v=gameplay-copy1','/tajenka-cadence-copy.js?v=denni-tajenka2','/tajenka-card-polish.css?v=2','/tajenka-card-polish.js?v=result-heading2','/tajenka-release-fix.css?v=uipolish1','/tajenka-release-fix.js?v=game-feel1','/tajenka-runtime-polish.css?v=press-ui4124r2','/tajenka-runtime-polish.js?v=idleoffline1','/typography-readability-v1.css?v=uipolish1','/valid-word-feedback-v3330.js?v=entry4135r1','/version.js?v=3','/bootstrap-hydrator.js?v=entry4135r1','/tajenka-rules.css?v=press-ui4124r2','/game.css?v=control-side2','/game-layout-v3330.js?v=game-hints2','/training-layout.css?v=2','/rewards/printshop/pulmesic.svg?v=icons1','/rewards/printshop/challenge.svg?v=icons1','/rewards/printshop/calm.svg?v=icons1','/gesture-guard-v3325.js?v=clienterrors2','/brand/wordmark.svg?v=brand1','/brand/mark-16.png?v=brand1','/manifest.webmanifest?v=share20260912','/favicon.svg?v=brand1','/favicon-32.png?v=brand1','/apple-touch-icon.png?v=brand1','/icon.svg?v=brand1','/icon-192.png?v=brand1','/icon-512.png?v=brand1','/icon-maskable-192.png?v=brand1','/icon-maskable-512.png?v=brand1','/brand/mark.svg?v=brand1','/','/printshop-ui.css?v=press-ui4124r2','/ribbon-ui.css?v=press-ui4124r2','/ribbon-catalog.js?v=mk-achievements1','/ribbon-ui.js?v=gameplay-copy1','/organic-ui-v4023.css?v=press-ui4124r2','/organic-ui-v4023.js?v=gameplay-copy1','/styles.css?v=press-ui4124r2','/app/acquisition.js?v=consent4133r1','/app.js?v=giftjan1','/app/mozkokalypsa.js?v=gameplay-copy1','/mozkokalypsa.css?v=mk3release1','/app/engagement/onboarding.js?v=boardintro3','/app/engagement/nudges.js?v=archive4125r1','/app/content/progression.js?v=winter4130r1','/app/content/daily.js?v=gameplay-copy1','/app/rankings/rankings.js?v=gameplay-copy1','/app/core/api-client.js?v=gameplay-copy1','/app/analytics.js?v=trace4138r1','/app/core/storage.js?v=offline-timing1','/app/account/session.js','/app/account/tajenka-storage.js?v=taj4144r1','/app/account/account.js?v=press-ui4124r2','/app/game/state.js?v=winter4130r1','/app/game/board.js?v=perf4123','/app/game/input.js?v=touch4135r2','/app/game/hints.js?v=ui-refinement4','/app/core/completion-pipeline.js?v=telemetry1','/app/core/result-queue.js?v=retry-reset1','/theme-init.js?v=giftjan1','/footer-hotfix-v40120.js?v=gameplay-copy1','/quality-v334.css?v=4','/quality-v334.js?v=gameplay-copy1','/quality-v334-core-v40114.js?v=gameplay-copy1','/rank-spotlight.css?v=2','/engagement-polish.css?v=press-ui4124r2','/app/mozkokalypsa-launch.js?v=archive-release1','/mozkokalypsa-launch-preview.css?v=mk100','/app/content/2026-12.json?v=2','/app/content/2027-01.json?v=1'];
/* Loaded only by the service worker. Personal API responses are never cached. */
const OFFLINE_INDEX_CACHE='proplet-offline-index-v1';
const OFFLINE_ASSET_CACHE='proplet-offline-assets-v1';
let offlineAssetsJob=null;

async function activeOfflineResponse(path){
 try{
  const index=await (await caches.open(OFFLINE_INDEX_CACHE)).match('/__proplet-offline__/active');
  if(!index?.ok)return null;
  const active=await index.json();
  if(!String(active.cacheName||'').startsWith('proplet-offline-content-v1-'))return null;
  return (await caches.open(active.cacheName)).match(path);
 }catch{return null}
}

async function ensureOfflineAssets(){
 if(offlineAssetsJob)return offlineAssetsJob;
 offlineAssetsJob=(async()=>{
  const shell=await caches.open(SHELL_CACHE);
  const manifestResponse=await shell.match('/offline-assets.json');
  if(!manifestResponse?.ok)throw Error('offline-assets-manifest-missing');
  const manifest=await manifestResponse.json();
  if(manifest.schemaVersion!==1||!Array.isArray(manifest.assets)||manifest.assets.length>300)throw Error('offline-assets-manifest-invalid');
  const cache=await caches.open(OFFLINE_ASSET_CACHE);
  let cursor=0;
  await Promise.all(Array.from({length:5},async()=>{
   while(cursor<manifest.assets.length){
    const path=manifest.assets[cursor++],url=new URL(path,self.location.origin);
    if(url.origin!==self.location.origin||!path.startsWith('/')||url.pathname.startsWith('/api/'))throw Error('offline-asset-invalid');
    if((await cache.match(path))?.ok||(await shell.match(path))?.ok)continue;
    const response=await fetch(path,{cache:'no-cache'});
    if(!response.ok)throw Error('offline-asset-download-failed');
    await cache.put(path,response);
   }
  }));
  // Ready refers to the current release's complete shell, never an older worker.
  for(const path of SHELL)if(!(await shell.match(path))?.ok)throw Error('offline-shell-incomplete');
  return {ready:true,shell:SHELL_CACHE};
 })().finally(()=>{offlineAssetsJob=null});
 return offlineAssetsJob;
}

self.addEventListener('message',event=>{
 if(event.data?.type!=='GET_OFFLINE_STATUS')return;
 event.waitUntil(ensureOfflineAssets().then(value=>event.ports?.[0]?.postMessage(value)).catch(()=>event.ports?.[0]?.postMessage({ready:false})));
});


async function putIfOk(cacheName,request,response){
  if(!response?.ok)return response;
  const cache=await caches.open(cacheName);
  await cache.put(request,response.clone());
  return response;
}

async function precacheShell(){
  const cache=await caches.open(SHELL_CACHE);
  const results=await Promise.allSettled([...new Set(SHELL)].map(async path=>{
    // Every listed shell asset is required. Reject installation on any failure
    // so the previous worker and its complete offline cache remain active.
    // Always revalidate. A 304 reuses HTTP bytes, never an unchecked old shell.
    const response=await fetch(path,{cache:'no-cache'});
    if(!response.ok)throw new Error(`shell-precache-${response.status}: ${path}`);
    await cache.put(path,response);
  }));
  const failed=results.find(result=>result.status==='rejected');
  if(failed){
    // Wait for every writer before deleting this candidate; late writes must
    // not recreate a partial shell. Never touch the previous release here.
    await caches.delete(SHELL_CACHE);
    throw failed.reason;
  }
}

async function preserveExistingPuzzleDatabase(){
  try{
    const existing=await caches.match('/puzzles.json',{ignoreSearch:true});
    if(existing?.ok){const data=await existing.clone().json();if(Number(data?.contentGeneration)===4&&Number(data?.dailyGeneration)===4&&data?.datedDaily?.cutover==='2026-10-08')await (await caches.open(DATA_CACHE)).put('/puzzles.json',existing.clone())}
  }catch{}
}

self.addEventListener('install',e=>{
  e.waitUntil(Promise.all([precacheShell(),preserveExistingPuzzleDatabase()]).then(()=>self.skipWaiting()));
});
self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const keep=new Set([SHELL_CACHE,DATA_CACHE]);
  await caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(CACHE_PREFIX)&&!keep.has(k)&&!k.startsWith('proplet-offline-')).map(k=>caches.delete(k))));
  await self.clients.claim();
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  // Activation must not reboot a game or discard its in-memory/local state.
  // Each page applies the update automatically when its own game and
  // dialogs are closed; background/offline pages wait until they return.
  clients.forEach(client=>client.postMessage({type:'PROPLET_SW_UPDATED',shell:SHELL_CACHE}));
})()));

async function networkFirst(request,cacheName,fallback){
  try{return await putIfOk(cacheName,request,await fetch(request))}
  catch{
    const offline=new URL(request.url).pathname==='/puzzles.json'?await activeOfflineResponse('/puzzles.json'):null;
    if(offline)return offline;
    const cached=await caches.match(request,{ignoreSearch:request.mode==='navigate'});
    if(cached)return cached;
    if(fallback)return (await caches.match(fallback))||Response.error();
    return Response.error();
  }
}

async function gameNavigation(request){
  // An installed worker owns a complete, version-matched shell for the manifest
  // start URL. Deep links into a prepared game use the same HTML; the page
  // still receives the original URL and handles its invitation or launch mode.
  const url=new URL(request.url);
  try{
    const localEntry=!url.search||self.navigator?.onLine===false||
      await caches.match('/__proplet-offline__/active',{cacheName:OFFLINE_INDEX_CACHE});
    if(localEntry){
      const home=await caches.match('/',{cacheName:SHELL_CACHE});
      if(home?.ok)return home;
    }
  }catch{/* A cleared or unavailable cache can still recover online. */}
  return networkFirst(request,SHELL_CACHE,'/');
}

async function cacheFirst(request){
  const cached=await caches.match(request);
  if(cached)return cached;
  const url=new URL(request.url);
  if(/\.(svg|webp|png|woff2?|ttf|txt)$/.test(url.pathname)){const offline=await (await caches.open(OFFLINE_ASSET_CACHE)).match(url.pathname)||await caches.match(url.pathname);if(offline)return offline}
  return putIfOk(SHELL_CACHE,request,await fetch(request));
}

async function staleWhileRevalidate(event){
  const cached=await caches.match(event.request);
  const refresh=fetch(event.request,{cache:'no-store'}).then(r=>putIfOk(DATA_CACHE,event.request,r));
  if(cached){event.waitUntil(refresh.catch(()=>{}));return cached}
  return refresh;
}

self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  if(u.origin!==self.location.origin)return;
  if(u.pathname.startsWith('/_vercel/'))return;
  // Administration is an online-only, separately authenticated workspace.
  // Never serve its shell/modules from a gameplay cache or fall back to '/'.
  if(/^\/admin(?:\/|\.|$)/.test(u.pathname))return;
  if(u.pathname==='/api/rolling-content'){
    // A package manifest can announce a new release within the same week.
    // Never bind yesterday's cached delta to that fresh manifest. The app
    // already reads its previous cached delta before requesting an update.
    if(e.request.cache==='no-store'){
      e.respondWith(fetch(e.request).then(r=>putIfOk(DATA_CACHE,e.request,r)));
      return;
    }
    e.respondWith(staleWhileRevalidate(e).catch(async()=>await caches.match(e.request)||Response.error()));
    return;
  }
  if(u.pathname==='/rewards/monthly/collections.json'){
    e.respondWith(networkFirst(e.request,SHELL_CACHE));
    return;
  }
  if(u.pathname==='/puzzles.json'){
    e.respondWith(networkFirst(e.request,DATA_CACHE));
    return;
  }
  if(u.pathname.startsWith('/api/'))return;
  if(e.request.mode==='navigate'){
    e.respondWith(u.pathname==='/'?gameNavigation(e.request):networkFirst(e.request,SHELL_CACHE,'/'));
    return;
  }
  e.respondWith(cacheFirst(e.request).catch(async()=>await caches.match(e.request)||Response.error()));
});

self.addEventListener('push',event=>{
  let data={};
  try{data=event.data?.json?.()||{}}catch{try{data={body:event.data?.text?.()||''}}catch{}}
  const title=data.title||'☀️ Nový Proplet je tady';
  const options={
    body:data.body||'Dnešní výzva čeká.',
    icon:'/icon.svg',
    badge:'/icon.svg',
    tag:data.tag||'proplet-daily',
    renotify:false,
    data:{url:data.url||'/?open=daily',deliveryId:data.deliveryId||null}
  };
  event.waitUntil(self.registration.showNotification(title,options));
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||'/?open=daily',self.location.origin).href;
  const deliveryId=event.notification.data?.deliveryId;
  const trackOpen=deliveryId
    ?fetch(`https://hrajproplet.cz/api/push/open?delivery_id=${encodeURIComponent(deliveryId)}`,{method:'POST',mode:'no-cors',keepalive:true}).catch(()=>null)
    :Promise.resolve(null);
  const openTarget=(async()=>{
    const clientsList=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of clientsList){
      try{
        let targetClient=client;
        if('navigate' in client){
          const navigatedClient=await client.navigate(target);
          if(!navigatedClient)continue;
          targetClient=navigatedClient;
        }
        if('focus' in targetClient){
          const focusedClient=await targetClient.focus();
          if(focusedClient)return focusedClient;
        }
      }catch{}
    }
    return self.clients.openWindow(target);
  })();
  event.waitUntil(Promise.all([trackOpen,openTarget]));
});








