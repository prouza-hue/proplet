(function (global) {
  'use strict';
  const CONSENT_KEY = 'proplet-marketing-consent-v1';
  const EVENTS_KEY = 'proplet-marketing-events-v1';
  const MAX_AGE = 180 * 86400000;
  // Dedicated Proplet dataset; never reuse the historical client pixel.
  const PIXEL_ID = '1379409957596561';
  const MARKETING_GATES = new Set(['eligible', 'unknown_parameter', 'auth_url', 'nonproduction', 'non_game_path']);
  const PIXEL_URL_PARAMS = new Set(['fbclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'open', 'styleRetry']);
  // Leave application deep links and QA controls intact rather than stripping them.
  const APP_URL_PARAMS = new Set(['play', 'kind', 'date', 't', 'h', 'm', 'via', 'tutorial', 'qa', 'content_preview', 'releasePreview']);

  function pixelGate(href, {environment, candidatePreview, pixelId = PIXEL_ID} = {}) {
    try {
      const url = new URL(href);
      if (!/^\d+$/.test(pixelId) || url.protocol !== 'https:' || url.hostname !== 'hrajproplet.cz' || environment === 'preview' || candidatePreview) return 'nonproduction';
      if (!['/', '/index.html'].includes(url.pathname)) return 'non_game_path';
      if (url.hash || [...url.searchParams.keys()].some(key => ['auth', 'challenge', 'access_token', 'refresh_token', 'id_token', 'token', 'code', 'state', 'password'].includes(key.toLowerCase()))) return 'auth_url';
      if (url.searchParams.getAll('styleRetry').some(value => !/^[1-9]\d{0,2}$/.test(value))) return 'unknown_parameter';
      if ([...url.searchParams.keys()].some(key => !PIXEL_URL_PARAMS.has(key))) return 'unknown_parameter';
      return 'eligible';
    } catch {return 'nonproduction';}
  }

  function cleanPixelLanding(href, options) {
    const state = pixelGate(href, options);
    if (!['eligible', 'unknown_parameter'].includes(state)) return null;
    const url = new URL(href);
    if (url.searchParams.getAll('styleRetry').some(value => !/^[1-9]\d{0,2}$/.test(value))) return null;
    if ([...url.searchParams.keys()].some(key => APP_URL_PARAMS.has(key))) return null;
    for (const key of [...url.searchParams.keys()]) if (!PIXEL_URL_PARAMS.has(key)) url.searchParams.delete(key);
    return url.href;
  }

  // The offline product queue is shared by guests and accounts. Strip only
  // advertising data, preserving ordinary events, their IDs, order and times.
  function clearQueuedMarketing(storage) {
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith('proplet-events-v2:')) continue;
        try {
          const raw = storage.getItem(key);
          if (!/marketing_|x-proplet-(acquisition-|marketing-gate)/i.test(raw)) continue;
          const rows = JSON.parse(raw);
          if (!Array.isArray(rows)) continue;
          const keep = rows.filter(row => !String(row?.event).startsWith('marketing_'));
          let changed = keep.length !== rows.length;
          for (const row of keep) {
            for (const name of Object.keys(row?.headers || {})) {
              if (!/^x-proplet-(acquisition-|marketing-gate$)/i.test(name)) continue;
              delete row.headers[name]; changed = true;
            }
          }
          if (changed && storage.getItem(key) === raw) storage.setItem(key, JSON.stringify(keep));
        } catch { /* Leave an unreadable queue untouched. */ }
      }
    } catch { /* Storage can be blocked. */ }
  }

  function create({storage, now = Date.now, enabled = () => false, gate = () => enabled() ? 'eligible' : 'nonproduction', diagnose = () => {}, load, send, revoke}) {
    let loaded = false, pageViewed = false, measurementNoted = false;
    const sentRegistrations = new Set();
    const read = key => {try {return JSON.parse(storage.getItem(key));} catch {return null;}};
    const remove = key => {try {storage.removeItem(key);} catch {}};
    const write = (key, value) => {
      try {storage.setItem(key, JSON.stringify(value));}
      catch {if (key === CONSENT_KEY && value.value === 'denied') remove(key);}
    };
    let consent = read(CONSENT_KEY);
    function clearMarketing(keepLanding = false) {
      loaded = false;
      sentRegistrations.clear();
      remove(EVENTS_KEY);
      clearQueuedMarketing(storage);
      try {revoke({keepLanding});} catch {}
    }
    function status(initial = false) {
      if (!consent) return null;
      const age = now() - consent.at;
      if (Number.isFinite(consent.at) && age >= 0 && age < MAX_AGE && ['granted', 'denied'].includes(consent.value)) return consent.value;
      const saved = read(CONSENT_KEY);
      if (saved?.at === consent.at && saved?.value === consent.value) remove(CONSENT_KEY);
      consent = null;
      clearMarketing(initial);
      return null;
    }
    status(true);
    function consented() {return status() === 'granted';}
    function allowed() {return consented() && enabled();}
    function diagnostic(name) {
      if (!consented()) return;
      try {const state = gate(); diagnose(name, MARKETING_GATES.has(state) ? state : 'nonproduction');} catch {}
    }
    function start() {
      // Prepare the public landing URL only after consent, before diagnostics/SDK.
      const isAllowed = allowed();
      // This first-party signal records an opted-in visit, not Meta receipt.
      if (consented() && !measurementNoted) {measurementNoted = true; diagnostic('marketing_measurement_ready');}
      if (!isAllowed) return;
      try {
        load(); loaded = true;
        if (!pageViewed) {send('PageView', {}, true); pageViewed = true;}
      } catch { /* A blocked advertising script must never interrupt play. */ }
    }
    function choose(value) {
      if (!['granted', 'denied'].includes(value)) return;
      status();
      consent = {value, at: now()}; write(CONSENT_KEY, consent);
      if (value === 'denied') clearMarketing();
      else start();
    }
    function event(name, game) {
      if (!allowed() || !game?.puzzle?.id || game.isReplay || !['starter', 'daily', 'free', 'tajenka'].includes(game.mode)) return;
      if (!['GameStarted', 'GameCompleted'].includes(name)) return;
      if (name === 'GameCompleted' && !game.finished) return;
      start();
      if (!loaded) return;
      const key = `${name}:${game.mode}:${game.puzzle.id}:${game.dailyDate || ''}`;
      const storedRows = read(EVENTS_KEY);
      const rows = (Array.isArray(storedRows) ? storedRows : []).filter(row => Array.isArray(row) && now() - row[1] < MAX_AGE);
      if (rows.some(row => row[0] === key)) return;
      try {
        send(name, {game_mode: game.mode}, false);
        if (name === 'GameCompleted' && game.mode === 'starter') send('CompleteTutorial', {}, false);
        write(EVENTS_KEY, [...rows, [key, now()]].slice(-1000));
      } catch {}
    }
    function registration(result) {
      // The server flag denotes a newly inserted player, not a login/link.
      if (!allowed() || result?.accountCreated !== true || !/^[a-zA-Z0-9-]{1,64}$/.test(result.id || '')) return;
      start();
      if (!loaded) return;
      const key = `CompleteRegistration:${result.id}`;
      const saved = read(EVENTS_KEY);
      const rows = (Array.isArray(saved) ? saved : []).filter(row => Array.isArray(row) && now() - row[1] < MAX_AGE);
      if (sentRegistrations.has(key) || rows.some(row => row[0] === key)) return;
      try {
        // No account ID, name, email, token or submitted form data goes to Meta.
        send('CompleteRegistration', {}, true);
        sentRegistrations.add(key);
        write(EVENTS_KEY, [...rows, [key, now()]].slice(-1000));
      } catch {}
    }
    return {start, choose, event, registration, allowed, consented, status: () => status()};
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {create, pixelGate, cleanPixelLanding, CONSENT_KEY, EVENTS_KEY};
  if (!global?.document) return;
  const doc = global.document;
  let storage;
  try {storage = global.localStorage;} catch {storage = {getItem: () => null, setItem() {}, removeItem() {}};}
  function gate() {
    return pixelGate(global.location.href, {environment:global.PROPLET_RUNTIME_ENV, candidatePreview:global.PROPLET_RUNTIME_META?.gen5CandidatePreview});
  }
  function enabled() {
    if (gate() === 'eligible') return true;
    const clean = cleanPixelLanding(global.location.href, {environment:global.PROPLET_RUNTIME_ENV, candidatePreview:global.PROPLET_RUNTIME_META?.gen5CandidatePreview});
    if (!clean) return false;
    try {
      // Pixel reads location itself. Never enable it against the unfiltered URL.
      global.history.replaceState(global.history.state, '', clean);
      return gate() === 'eligible';
    } catch {return false;}
  }
  function diagnose(name, state) {
    try {if (typeof global.trackProductEvent === 'function') global.trackProductEvent(name, {marketingGate:state});} catch {}
  }
  const sdkDiagnostics = new Set();
  function sdkDiagnostic(name) {
    if (!controller.consented() || sdkDiagnostics.has(name)) return;
    sdkDiagnostics.add(name); diagnose(name, gate());
  }
  function load() {
    if (!global.fbq) {
      const fbq = function () {fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);};
      fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = []; fbq.disablePushState = true;
      global.fbq = fbq; global._fbq = fbq;
      const script = doc.createElement('script'); script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      script.onload = () => sdkDiagnostic('marketing_sdk_loaded');
      script.onerror = () => sdkDiagnostic('marketing_sdk_failed');
      doc.head.appendChild(script);
      fbq('set', 'autoConfig', false, PIXEL_ID);
      fbq('init', PIXEL_ID);
    }
    global.fbq('consent', 'grant');
  }
  function revoke(options) {
    // The standalone privacy page has no game or acquisition module.
    try {
      if (global.PropletAcquisition?.clear) global.PropletAcquisition.clear(options);
      else global.sessionStorage?.removeItem('proplet-acquisition-v1');
    } catch {}
    try {
      const fbq = global.fbq;
      if (fbq && !fbq.callMethod && Array.isArray(fbq.queue)) {
        // The script may still be downloading. Do not execute queued sends
        // before the revocation when it finally runs.
        fbq.queue = fbq.queue.filter(args => args[0] !== 'consent' && !String(args[0]).startsWith('track'));
        fbq.queue.unshift(['consent', 'revoke']);
      } else if (fbq) fbq('consent', 'revoke');
    } catch {}
    for (const name of ['_fbp', '_fbc']) {
      for (const domain of ['', `; Domain=${global.location.hostname}`, '; Domain=.hrajproplet.cz']) {
        try {doc.cookie = `${name}=; Max-Age=0; Path=/${domain}; SameSite=Lax; Secure`;} catch {}
      }
    }
  }
  const controller = create({storage, enabled, gate, diagnose, load, revoke,
    send: (name, data, standard) => {
      // Re-grant handles an explicit opt-in after a previous revocation.
      global.fbq('consent', 'grant');
      global.fbq(standard ? 'trackSingle' : 'trackSingleCustom', PIXEL_ID, name, data);
    }});
  global.PropletMarketing = controller;
  const screen = () => typeof currentScreen === 'string' ? currentScreen : global.history?.state?.screen;
  const playing = () => ['game', 'spojky', 'zapletka'].includes(screen());
  const gamePage = ['/', '/index.html'].includes(global.location.pathname) &&
    !(global.PROPLET_RUNTIME_META?.environment === 'preview' &&
      new URLSearchParams(global.location.search).get('ukazka') === 'posledni-tah');
  let banner, showTimer, resize, opener, onBoard = false, dismissed = false, offered = false;
  function cancelTimer() {
    if (showTimer) global.clearTimeout(showTimer);
    showTimer = null;
  }
  function hide() {
    cancelTimer();
    if (!banner || banner.hidden) return;
    banner.hidden = true;
    if (onBoard) {
      onBoard = false;
      resize?.disconnect();
      doc.documentElement.style.removeProperty('--meta-notice-space');
      doc.documentElement.classList.remove('meta-first-board');
    }
    if (opener && opener.isConnected && opener.getClientRects().length) opener.focus({preventScroll:true});
    opener = null;
  }
  function dismiss() {
    dismissed = true; // Close for this page only. No decision or tracking.
    hide();
  }
  function reserveSpace() {
    if (!onBoard || global.currentGame?.dragging) return;
    const h = Math.ceil(banner.getBoundingClientRect().height);
    // Keep an accessible board on short viewports, landscape and enlarged text.
    if (!h || h > global.innerHeight * .26 || global.innerHeight < 555 || global.innerWidth < 315) {
      hide();
      return;
    }
    doc.documentElement.style.setProperty('--meta-notice-space', h+'px');
    doc.documentElement.classList.add('meta-first-board');
  }
  function show(board = false, from = null) {
    cancelTimer();
    if (!banner) {
      banner = doc.createElement('section');
      banner.setAttribute('role', 'region');
      banner.setAttribute('aria-labelledby', 'marketingTitle');
      banner.innerHTML = `
        <div class="marketing-copy">
          <strong id="marketingTitle">Můžeme měřit reklamu?</strong>
          <p><span class="marketing-full">Cookies od Mety nám ukážou, které reklamy přivádějí hráče.</span><span class="marketing-short">Můžeme pomocí cookies od Mety měřit reklamu?</span> <a href="/privacy.html#marketing" target="_blank" rel="noopener noreferrer">Podrobnosti</a></p>
        </div>
        <div class="marketing-consent-actions">
          <button type="button" data-choice="granted">Povolit</button>
          <button type="button" data-choice="denied">Odmítnout</button>
        </div>
        <button type="button" class="marketing-close" aria-label="Zavřít bez změny nastavení" data-marketing-close>×</button>`;
      doc.body.appendChild(banner);
      banner.addEventListener('click', event => {
        if (event.target.closest('[data-marketing-close]')) return dismiss();
        const choice = event.target.closest('[data-choice]')?.dataset.choice;
        if (!choice) return;
        // A decision in Settings is never a start of a parked game.
        const active = onBoard && screen() === 'game' && global.currentGame && !global.currentGame.finished;
        controller.choose(choice);
        if (choice === 'granted' && active) controller.event('GameStarted', global.currentGame);
        hide();
      });
      doc.addEventListener?.('keydown', event => {
        if (event.key === 'Escape' && !banner.hidden && !global.openTransientModal?.()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          dismiss();
        }
      }, true);
    }
    opener = from;
    onBoard = board;
    banner.className = board ? 'marketing-consent on-first-board' : 'marketing-consent';
    const value = controller.status();
    const title = banner.querySelector?.('#marketingTitle');
    if (title) title.textContent = !value ? 'Můžeme měřit reklamu?' :
      value === 'granted' ? 'Měření je povolené' : 'Měření je vypnuté';
    banner.hidden = false;
    if (from) banner.querySelector('.marketing-close').focus({preventScroll:true});
    if (board) {
      reserveSpace();
      if (onBoard && global.ResizeObserver) {
        resize ||= new global.ResizeObserver(reserveSpace);
        resize.observe(banner);
      }
    }
  }
  doc.querySelectorAll('[data-marketing-settings]').forEach(button => button.addEventListener('click', () => show(false,button)));
  function offerOnBoard() {
    const game = global.currentGame;
    if (offered || dismissed || controller.status() || screen() !== 'game' ||
        !game?.directEntryCoach || game.dragging || game.finished || game.found?.length ||
        !doc.querySelector?.('#screen-game.active #directEntryCoach') || global.openTransientModal?.()) return;
    offered = true;
    show(true);
  }
  function updateNotice() {
    hide();
    if (dismissed || controller.status()) return;
    // The game draws its coach synchronously after the screen change. Reserve
    // space before first paint, never when the player is already tracing a word.
    if (playing()) {
      if (screen() === 'game') queueMicrotask(offerOnBoard);
      return;
    }
    showTimer = global.setTimeout(() => {
      if (!playing() && !dismissed && !controller.status() && !global.openTransientModal?.()) show();
    }, 800);
  }
  if (typeof global.registerGameSessionHook === 'function') global.registerGameSessionHook({
    id: 'meta-marketing', afterStart: ({game}) => controller.event('GameStarted', game)
  });
  if (typeof global.registerGameCompletionHook === 'function') global.registerGameCompletionHook({
    id: 'meta-marketing', after: ({game}) => controller.event('GameCompleted', game)
  });
  if (controller.status()) {
    controller.start();
    if (screen() === 'game' && global.currentGame && !global.currentGame.finished) controller.event('GameStarted', global.currentGame);
  }
  if (gamePage) {
    let ready = false;
    const schedule = () => {
      if (ready) return;
      ready = true;
      doc.addEventListener?.('proplet:screen-changed', updateNotice);
      if (playing() || !global.PropletFirstSteps?.directEntryPending?.()) updateNotice();
    };
    const waitForUi = () => {
      if (global.__PROPLET_CURRENT_UI_READY) schedule();
      else global.addEventListener('proplet-ui-ready', schedule, {once:true});
    };
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', waitForUi, {once:true});
    else waitForUi();
    // An ignored prompt must never shift the grid during the first gesture.
    const afterPointer = () => {
      if (!onBoard) return;
      global.requestAnimationFrame(() => {
        if (!onBoard || global.currentGame?.dragging) return;
        if (!global.currentGame?.directEntryCoach) hide();
        else reserveSpace();
      });
    };
    doc.addEventListener?.('pointerup', afterPointer, true);
    doc.addEventListener?.('pointercancel', afterPointer, true);
    global.addEventListener('resize', reserveSpace);
  }
  global.addEventListener('storage', event => {
    if (event.key !== CONSENT_KEY && event.key !== null) return;
    if (event.storageArea && event.storageArea !== storage) return;
    if (readStoredConsent(event.newValue) !== 'granted') revoke();
    global.location.reload();
  });
  function readStoredConsent(raw) {
    try {
      const row = JSON.parse(raw);
      const age = Date.now() - row.at;
      if (Number.isFinite(row.at) && age >= 0 && age < MAX_AGE) return row.value;
    } catch {}
    return null;
  }
})(typeof window !== 'undefined' ? window : null);
