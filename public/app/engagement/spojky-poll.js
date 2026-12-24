// Shared one-off survey flow. Each campaign has separate tickets and a server-enforced window.
(() => {
  'use strict';
  const queue = window.PropletAnnouncements;
  if (!queue || window.PROPLET_RUNTIME_META?.environment !== 'production' || !window.crypto?.randomUUID) return;

  function register({id, endpoint, ui, startsAt = 0, sunset, zapletka = false}) {
    if (!ui || Date.now() >= sunset) return;
    function inWindow() {
      if (Date.now() < startsAt || Date.now() >= sunset) return false;
      if (!zapletka) return true;
      const day = window.PropletZapletka?.launchStatus().serverToday;
      return !!day && day >= '2026-12-27' && day < '2027-01-03';
    }
    const key = id + ':guest';
    const read = name => { try { return localStorage.getItem(name); } catch { return null; } };
    const write = (name, value) => { try { localStorage.setItem(name, value); } catch {} };
    const seen = account => id + ':seen:' + (account || 'guest');
    const profile = () => window.getProfile?.()?.token ? window.getProfile() : null;
    const accountId = () => String(profile()?.id || '');
    const guestId = () => {
      const guest = read(key) || crypto.randomUUID();
      write(key, guest);
      return guest;
    };
    const post = (who, data) => window.api(endpoint, {
      authProfile: who, method: 'POST', body: JSON.stringify(data), keepalive: true
    });
    let dialog, timer, adoption, checked = null, retryAt = 0, lastScreen = '';
    let guestPending;
    // A ticket, not the answers, follows a guest through sign-in.
    async function adopt() {
      const who = profile(), ticket = read(seen('')), guest = read(key);
      if (!who || !ticket || !guest || read(key + ':adopted') || adoption ||
          navigator.onLine === false || !inWindow()) return;
      adoption = true;
      try {
        await guestPending;
        const result = await post(who, {action:'adopt', ticket, guest});
        if (result.state === 'seen') {
          write(seen(who.id), ticket);
          write(key + ':adopted', '1');
        }
      } catch { /* Retry on reconnect or the next visit. */ }
      finally { adoption = false; queue.kick(); }
    }
    function refresh() {
      const screen = document.querySelector('#screen-daily.active') ? 'daily' : 'away';
      if (dialog?.open && (screen !== 'daily' || dialog.dataset.account !== accountId() || Date.now() >= sunset)) dialog.close('silent');
      if (screen !== lastScreen || checked !== accountId()) checked = null;
      lastScreen = screen;
      if (screen === 'daily' && inWindow()) { void adopt(); queue.kick(); }
    }
    function postpone(ms) {
      retryAt = Date.now() + ms;
      clearTimeout(timer);
      timer = setTimeout(queue.kick, ms + 50);
      queue.kick();
    }
    queue.register({
      id, priority: 125, minimumCompleted: 0, allowGuest: true,
      eligible: c => c.screen === 'daily' && !document.body.classList.contains('playing') &&
        !window.PropletDailyTajenka?.isReview() && !window.PROPLET_LAST_MOVE_SAMPLE &&
        navigator.onLine !== false && !adoption && inWindow() && Date.now() >= retryAt &&
        (!zapletka || (window.PropletZapletka?.hasWon() && !document.body.classList.contains('account-progress-pending') &&
          !document.querySelector('.marketing-consent:not([hidden]), #rankSpotlight:not(.hidden)'))) &&
        checked !== c.account && !read(seen(c.account)),
      async show(permit) {
        const account = permit.account;
        if (!permit.isCurrent() || accountId() !== account) return false;
        const local = zapletka ? {eligible:true, completed:true} : window.spojkySurveyActivity();
        if (!account && !local.eligible) {
          checked = account;
          queue.kick();
          return false;
        }
        const who = profile(), ticket = crypto.randomUUID();
        const identity = account ? {ticket} : {ticket, guest: guestId()};
        const send = (action, extra = {}) => post(who, {...identity, action, ...extra});
        let result;
        try {
          result = await send('claim', {activity:local.completed ? 'completed' : local.eligible ? 'played' : 'none'});
        } catch { postpone(60000); return false; }
        if (result.state !== 'claimed') {
          if (result.state === 'busy' || result.state === 'closed') postpone(result.state === 'busy' ? 32000 : 600000);
          else {
            if (result.state === 'seen') write(seen(account), '1');
            checked = account;
            queue.kick();
          }
          return false;
        }
        // A stale claim expires in 30s. It does not count as an impression.
        if (!permit.isCurrent() || accountId() !== account) return false;
        const end = Date.parse(result.endsAt);
        if (!Number.isFinite(end) || end <= Date.now() || !inWindow()) { postpone(600000); return false; }
        const opener = document.activeElement;
        const finish = (action, answers) => {
          const task = send(action, answers ? {answers} : {}).then(r => {
            if (r.state !== 'ok') throw Error('poll unavailable');
          });
          if (!account) guestPending = task.catch(() => {});
          return task;
        };
        dialog = ui.open({
          submit: answers => finish('submit', answers),
          dismiss: () => { void finish('dismiss').catch(() => {}); },
          closed: () => {
            clearTimeout(timer);
            dialog = null;
            if (opener?.isConnected && !opener.closest('[hidden],.hidden,[inert]')) opener.focus({preventScroll:true});
          }
        });
        dialog.dataset.account = account;
        write(seen(account), ticket);
        clearTimeout(timer);
        timer = setTimeout(() => dialog?.close('silent'), end - Date.now());
        void finish('shown').catch(() => {});
        return true;
      },
      close: () => dialog?.close('silent')
    });
    for (const event of ['proplet:ready','proplet:account-changed','proplet:screen-changed'])
      document.addEventListener(event, refresh);
    if (zapletka) {
      // A win or its receipt may arrive after an ineligible check at sign-in.
      for (const event of ['proplet:zapletka-award','proplet:zapletka-progress','proplet:zapletka-calendar'])
        document.addEventListener(event, () => { checked = null; refresh(); });
      const delay = startsAt - Date.now();
      if (delay > 0 && delay < 2147483647) setTimeout(refresh, delay + 50);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    }
    window.addEventListener('online', refresh);
    window.addEventListener('storage', event => { if (event.key === 'proplet-v2-profile') refresh(); });
  }

  register({
    id:'spojky-poll-202612', endpoint:'/api/spojky/poll', ui:window.PropletSpojkyPollUI,
    sunset:Date.parse('2026-12-23T00:00:00Z')
  });
  register({
    id:'zapletka-poll-202612', endpoint:'/api/zapletka/poll', ui:window.PropletZapletkaPollUI, zapletka:true,
    startsAt:Date.parse('2026-12-27T00:00:00+01:00'), sunset:Date.parse('2027-01-03T00:00:00+01:00')
  });
})();
