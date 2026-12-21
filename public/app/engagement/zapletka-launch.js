// One invitation to the new game. The existing announcement queue owns the
// session budget, onboarding and the order in which dialogs may open.
(() => {
  'use strict';
  const queue = window.PropletAnnouncements;
  const game = window.PropletZapletka;
  if (!queue || !game?.launchStatus) return;

  const id = 'zapletka-launch-2026';
  const prefix = 'proplet:announcement:' + id + ':';
  const key = owner => prefix + (owner === 'guest' ? 'guest' : 'account:' + owner);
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

  function seen(who) {
    if (shown.has(who)) return true;
    try { return localStorage.getItem(key(who)) === '1'; } catch { return false; }
  }
  function remember(who) {
    if (!who || seen(who)) return;
    shown.add(who);
    try { localStorage.setItem(key(who), '1'); } catch { /* The tab still remembers. */ }
  }
  function removeAccount(who) {
    if (owner === who) close(false);
    shown.delete(who);
    try { localStorage.removeItem(key(who)); } catch {}
  }
  function adoptGuest(who) {
    if (!who || who === 'guest' || !seen('guest')) return;
    remember(who);
    removeAccount('guest');
  }

  function edition() {
    const day = game.launchStatus().serverToday;
    if (!day || day < '2026-12-24' || day > '2027-01-03') return '';
    return day <= '2026-12-26' ? 'christmas' : 'winter';
  }
  function eligible(context) {
    if (!ready || directed || context.screen !== 'daily' || context.firstStepsPending ||
        !onHome() || window.PROPLET_LAST_MOVE_SAMPLE || window.PropletDailyTajenka?.isReview() ||
        document.body.classList.contains('playing') || document.body.classList.contains('account-progress-pending') ||
        document.querySelector('.marketing-consent:not([hidden]), #rankSpotlight:not(.hidden), #screen-daily .account-progress-status:not([hidden])') ||
        document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return false;
    const who = context.account || 'guest';
    if (player() !== who || seen(who)) return false;
    if (game.launchStatus().pending) return true;
    if (!edition() || !game.available()) return false;
    return game.snapshot().state === 'new';
  }

  function close(restore = true) {
    if (!dialog?.open) return;
    dialog.close();
    if (restore && onHome()) {
      const tile = document.querySelector('#oneScreenToday [data-os-key="zapletka"]');
      (opener?.isConnected && opener.getClientRects().length ? opener : tile)?.focus({ preventScroll: true });
    }
    owner = opener = null;
  }
  function build(variant) {
    const christmas = variant === 'christmas';
    const node = document.createElement('dialog');
    node.id = 'zapletkaLaunch';
    node.dataset.edition = variant;
    node.setAttribute('aria-labelledby', 'zapletkaLaunchTitle');
    node.setAttribute('aria-describedby', 'zapletkaLaunchIntro zapletkaLaunchRules');
    node.innerHTML = `
      <div class="zl-sheet">
        <button type="button" data-zapletka-close aria-label="Zavřít pozvánku">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <div class="zl-picture" aria-hidden="true">
          <svg class="zl-print" viewBox="0 0 340 142" fill="none" stroke-linecap="round" stroke-linejoin="round">
            <g stroke="currentColor" stroke-width="2">
              <path d="M37 74v26m-11-19 22 12m0-12L26 93m7-16 4 4 4-4m-8 20 4-4 4 4m-15-11 5-1-1-5m18 6-5-1 1-5M26 88l5 1-1 5m18-6-5 1 1 5"/>
              <path d="M303 27v18m-8-14 16 10m0-10-16 10m5-12 3 3 3-3m-6 14 3-3 3 3"/>
            </g>
            <g fill="currentColor"><circle cx="64" cy="106" r="2"/><circle cx="55" cy="55" r="2.6"/><circle cx="283" cy="72" r="2.5"/><circle cx="302" cy="58" r="1.7"/></g>
            <path d="M65 23q1 10 10 11-9 2-10 11-2-9-11-11 10-1 11-11Zm222 62q2 13 14 15-12 2-14 14-2-12-14-14 12-2 14-15Z" fill="#efb333" stroke="#573d26" stroke-width="1.6"/>
          </svg>
          <img src="/zapletka/kocka.svg?v=zap4140r1" alt="" width="360" height="250">
        </div>
        <h2 id="zapletkaLaunchTitle" tabindex="-1" autofocus>${christmas ? 'Zápletka <span>pod stromeček</span>' : 'Zkusíš <span>Zápletku?</span>'}</h2>
        <p id="zapletkaLaunchIntro">${christmas
          ? 'Na Štědrý den jsme všem nadělili <strong>šest partií ve třech obtížnostech.</strong>'
          : 'Vyber si jednu ze <strong>tří&nbsp;obtížností</strong> a pusť se do luštění.'}</p>
        <p id="zapletkaLaunchRules">Ve čtyřech větách se schovala čtyři slova. Přijdeš na to, co je spojuje?</p>
        <div class="zl-actions">
          <button type="button" data-zapletka-play>${christmas ? 'Rozbalit Zápletku' : 'Hrát Zápletku'}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
          </button>
          <button type="button" data-zapletka-later>Teď ne</button>
        </div>
      </div>`;
    node.addEventListener('cancel', event => { event.preventDefault(); close(); });
    node.addEventListener('click', event => {
      if (event.target === node || event.target.closest('[data-zapletka-close], [data-zapletka-later]')) close();
      else if (event.target.closest('[data-zapletka-play]')) {
        const valid = player() === owner && onHome() && game.available();
        close(false);
        if (valid) game.open();
      }
    });
    return node;
  }

  // Hold our place in the queue while the game's single, bounded fetch settles.
  // An old offline catalogue is still playable, but never announces a premiere.
  async function show(permit) {
    if (game.launchStatus().pending) await new Promise(resolve => {
      document.addEventListener('proplet:zapletka-calendar', resolve, { once: true });
    });
    const variant = edition();
    if (!variant || !permit.isCurrent()) return false;
    dialog?.remove();
    dialog = build(variant);
    opener = document.activeElement !== document.body ? document.activeElement : null;
    owner = permit.account || 'guest';
    document.body.append(dialog);
    dialog.showModal();
    remember(owner);
    return true;
  }
  function refresh() {
    if (!ready) return;
    const who = player();
    if (dialog?.open && (!onHome() || owner !== who)) close(false);
    // A direct link and an ordinary tile visit have already introduced the game.
    if (document.querySelector('#screen-zapletka.active') && game.available()) remember(who);
    queue.kick();
  }
  window.PropletZapletkaLaunch = { close, adoptGuest, removeAccount };
  queue.register({
    id, priority: 130, minimumCompleted: 0, allowGuest: true, repeatable: true,
    eligible, show, close: () => close(false)
  });
  document.addEventListener('proplet:ready', () => { ready = true; refresh(); }, { once: true });
  for (const event of ['proplet:zapletka-calendar', 'proplet:screen-changed', 'proplet:account-changed'])
    document.addEventListener(event, refresh);
  window.addEventListener('storage', event => {
    if (event.key === 'proplet-v2-profile' || event.key === null) refresh();
  });
})();
