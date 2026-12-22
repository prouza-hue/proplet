// Two consecutive, independently receipted introductions. The existing announcement queue owns the
// session budget, onboarding and the order in which dialogs may open.
(() => {
  'use strict';
  const queue = window.PropletAnnouncements;
  const game = window.PropletZapletka;
  if (!queue || !game?.launchStatus) return;

  const gift = 'zapletka-launch-2026';
  const birds = 'spojky-redesign-20261222';
  const campaigns = [birds, gift];
  const key = (who, id) => 'proplet:announcement:' + id + ':' + (who === 'guest' ? 'guest' : 'account:' + who);
  const shown = new Set();
  function player() {
    try { return window.playerScope?.(); } catch { return null; }
  }
  const onHome = () => !!document.querySelector('#screen-daily.active');
  // Capture the original intention before the router or the sign-in flow consumes it.
  const params = new URLSearchParams(location.search);
  const directed = ['open', 'play', 'invite', 'auth', 'tutorial', 'review', 'spojkyReview',
    'spojkySample', 'spojkyPlaytest', 'pet_otisku', 'ukazka'].some(k => params.has(k)) ||
    !!location.hash || (history.state?.proplet && ['game', 'spojky', 'zapletka'].includes(history.state.screen));
  let ready = false, dialog, opener, owner;

  function seen(who, id) {
    const k = key(who, id);
    if (shown.has(k)) return true;
    try { return localStorage.getItem(k) === '1'; } catch { return false; }
  }
  function remember(who, id) {
    if (!who || seen(who, id)) return;
    const k = key(who, id);
    shown.add(k);
    try { localStorage.setItem(k, '1'); } catch { /* The tab still remembers. */ }
  }
  function removeAccount(who) {
    if (owner === who) close(false);
    for (const id of campaigns) {
      shown.delete(key(who, id));
      try { localStorage.removeItem(key(who, id)); } catch {}
    }
  }
  function adoptGuest(who) {
    if (!who || who === 'guest') return;
    for (const id of campaigns) if (seen('guest', id)) remember(who, id);
    removeAccount('guest');
  }

  function edition(id) {
    const day = game.launchStatus().serverToday;
    if (id === birds) return day === '2026-12-22' || day === '2026-12-23' ? 'spojky' : '';
    if (!day || day < '2026-12-24' || day > '2027-01-03') return '';
    return day <= '2026-12-26' ? 'christmas' : 'winter';
  }
  function eligible(context, id) {
    if (!ready || directed || context.screen !== 'daily' || context.firstStepsPending ||
        !onHome() || window.PROPLET_LAST_MOVE_SAMPLE || window.PropletDailyTajenka?.isReview() ||
        document.body.classList.contains('playing') || document.body.classList.contains('account-progress-pending') ||
        document.querySelector('.marketing-consent:not([hidden]), #rankSpotlight:not(.hidden), #screen-daily .account-progress-status:not([hidden])') ||
        document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return false;
    const who = context.account || 'guest';
    if (player() !== who || seen(who, id)) return false;
    if (game.launchStatus().pending) return true;
    if (!edition(id)) return false;
    if (id === birds) {
      const sj = window.PropletSpojky;
      return !!sj && (!sj.settled() || sj.available());
    }
    if (!game.available()) return false;
    return game.snapshot().state === 'new';
  }

  let expires;
  function close(restore = true) {
    if (!dialog?.open) return;
    clearTimeout(expires);
    dialog.close();
    if (restore && onHome()) {
      const tile = dialog.id === 'spojkyLaunch' ? document.getElementById('spojkyWeeklyBtn')
        : document.querySelector('#oneScreenToday [data-os-key="zapletka"]');
      (opener?.isConnected && opener.getClientRects().length ? opener : tile)?.focus({ preventScroll: true });
    }
    owner = opener = null;
  }
  function build(variant) {
    const christmas = variant === 'christmas', redesign = variant === 'spojky';
    const name = redesign ? 'spojky' : 'zapletka';
    const node = document.createElement('dialog');
    node.id = name + 'Launch';
    node.dataset.edition = variant;
    node.setAttribute('aria-labelledby', node.id + 'Title');
    node.setAttribute('aria-describedby', node.id + 'Intro ' + node.id + 'Rules');
    node.innerHTML = `
      <div class="zl-sheet">
        <button type="button" data-${name}-close aria-label="Zavřít pozvánku">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <div class="zl-picture" aria-hidden="true">
          ${redesign ? '<img src="/design/spojky/ptacci-v1.webp" alt="">' : `<svg class="zl-print" viewBox="0 0 340 142" fill="none" stroke-linecap="round" stroke-linejoin="round">
            <g stroke="currentColor" stroke-width="2">
              <path d="M37 74v26m-11-19 22 12m0-12L26 93m7-16 4 4 4-4m-8 20 4-4 4 4m-15-11 5-1-1-5m18 6-5-1 1-5M26 88l5 1-1 5m18-6-5 1 1 5"/>
              <path d="M303 27v18m-8-14 16 10m0-10-16 10m5-12 3 3 3-3m-6 14 3-3 3 3"/>
            </g>
            <g fill="currentColor"><circle cx="64" cy="106" r="2"/><circle cx="55" cy="55" r="2.6"/><circle cx="283" cy="72" r="2.5"/><circle cx="302" cy="58" r="1.7"/></g>
            <path d="M65 23q1 10 10 11-9 2-10 11-2-9-11-11 10-1 11-11Zm222 62q2 13 14 15-12 2-14 14-2-12-14-14 12-2 14-15Z" fill="#efb333" stroke="#573d26" stroke-width="1.6"/>
          </svg>
          <img src="/zapletka/kocka.svg?v=zap4140r1" alt="" width="360" height="250">`}
        </div>
        <h2 id="${node.id}Title" tabindex="-1" autofocus>${redesign ? 'Spojky <span>v novém kabátě!</span>' :
          christmas ? 'Zápletka <span>pod stromeček</span>' : 'Zkusíš <span>Zápletku?</span>'}</h2>
        <p id="${node.id}Intro">${redesign
          ? 'Dali jsme Spojkám novou podobu a trochu si pohráli i s tím, jak se hrají.'
          : christmas ? 'Na Štědrý den jsme všem nadělili <strong>šest partií ve třech obtížnostech.</strong>'
          : 'Vyber si jednu ze <strong>tří&nbsp;obtížností</strong> a pusť se do luštění.'}</p>
        <p id="${node.id}Rules">${redesign
          ? 'Začni slovem v mřížce, nebo si nejdřív vyber dvě kartičky. Co ti půjde líp?&nbsp;<svg class="zl-smile" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="#ffcf61" stroke="#764221"/><g fill="#4a2f1e"><circle cx="8.5" cy="10" r="1.25"/><circle cx="15.5" cy="10" r="1.25"/></g><path d="M7.5 14q4.5 5 9 0" fill="none" stroke="#4a2f1e" stroke-width="1.6" stroke-linecap="round"/></svg>'
          : 'Ve čtyřech větách se schovala čtyři slova. Přijdeš na to, co je spojuje?'}</p>
        <div class="zl-actions">
          <button type="button" data-${name}-play>${redesign ? 'Vyzkoušet Spojky' : christmas ? 'Rozbalit Zápletku' : 'Hrát Zápletku'}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
          </button>
          <button type="button" data-${name}-later>Teď ne</button>
        </div>
      </div>`;
    node.addEventListener('cancel', event => { event.preventDefault(); close(); });
    node.addEventListener('click', event => {
      if (event.target === node || event.target.closest(`[data-${name}-close], [data-${name}-later]`)) close();
      else if (event.target.closest(`[data-${name}-play]`)) {
        const target = redesign ? window.PropletSpojky : game;
        const valid = player() === owner && onHome() && target?.available() && edition(redesign ? birds : gift);
        close(false);
        if (valid) target.open();
      }
    });
    return node;
  }

  // Use only the existing calendar and game requests. Never block the queue
  // indefinitely if the optional game module fails to load.
  async function show(permit, id) {
    if (game.launchStatus().pending) await new Promise(resolve => {
      document.addEventListener('proplet:zapletka-calendar', resolve, { once: true });
    });
    if (id === birds && edition(id) && window.PropletSpojky && !window.PropletSpojky.settled()) {
      await new Promise(resolve => {
        const done = () => {
          clearTimeout(timer);
          document.removeEventListener('proplet:spojky-ready', done);
          resolve();
        };
        const timer = setTimeout(done, 6700);
        document.addEventListener('proplet:spojky-ready', done, { once: true });
      });
    }
    const variant = edition(id);
    if (!variant || !permit.isCurrent() || (id === birds && !window.PropletSpojky?.available())) return false;
    dialog?.remove();
    dialog = build(variant);
    opener = document.activeElement !== document.body ? document.activeElement : null;
    owner = permit.account || 'guest';
    document.body.append(dialog);
    dialog.showModal();
    remember(owner, id);
    if (id === birds) {
      const remaining = Date.parse('2026-12-24T00:00:00+01:00') - Date.now();
      if (remaining > 0) expires = setTimeout(() => close(false), Math.min(remaining, 2147483647));
    }
    return true;
  }
  function refresh() {
    if (!ready) return;
    const who = player();
    const expired = dialog?.id === 'spojkyLaunch' && !game.launchStatus().pending && !edition(birds);
    if (dialog?.open && (!onHome() || owner !== who || expired)) close(false);
    if (document.querySelector('#screen-zapletka.active') && game.available()) remember(who, gift);
    queue.kick();
  }
  window.PropletZapletkaLaunch = { close, adoptGuest, removeAccount };
  for (const id of campaigns) queue.register({
    id, priority: id === gift ? 130 : 129, minimumCompleted: 0, allowGuest: true, repeatable: true,
    ...(id === gift ? { followsSessionTag: birds } : { sessionTag: birds }),
    eligible: context => eligible(context, id), show: permit => show(permit, id), close: () => close(false)
  });
  document.addEventListener('proplet:ready', () => { ready = true; refresh(); }, { once: true });
  for (const event of ['proplet:zapletka-calendar', 'proplet:spojky-ready', 'proplet:screen-changed', 'proplet:account-changed'])
    document.addEventListener(event, refresh);
  window.addEventListener('storage', event => {
    if (event.key === 'proplet-v2-profile' || event.key === null) refresh();
  });
})();
