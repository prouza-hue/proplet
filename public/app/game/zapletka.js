(function installZapletka(global) {
  'use strict';

  const packs = ['easy', 'hard', 'master'];
  const cacheKey = 'proplet.zapletka.catalogue.v1';
  const progressKey = owner => 'proplet.zapletka.progress.v1:' + owner;
  function scope() {
    try { return global.playerScope() || null; }
    catch { return null; } // Never silently fall back to another player's guest slot.
  }
  const host = document.getElementById('screen-zapletka');
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const integer = (n, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  const text = value => typeof value === 'string' && !!value.trim();
  const validId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,119}$/.test(id);
  const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const boards = catalogue => packs.flatMap(pack => catalogue.decks[pack]);

  // Only a server response may publish a board. The device clock just schedules a new request.
  function validCatalogue(data) {
    if (!day(data?.serverToday) || !record(data.decks) || Object.keys(data.decks).length !== packs.length ||
        !(data.next === null || (day(data.next) && data.next > data.serverToday))) return false;
    const ids = new Set();
    let latest = null;
    for (const pack of packs) {
      if (!Array.isArray(data.decks[pack])) return false;
      const slots = new Set();
      for (const board of data.decks[pack]) {
        if (!validId(board?.id) || ids.has(board.id) || board.pack !== pack ||
            !integer(board.sourceIndex) || slots.has(board.sourceIndex) ||
            !day(board.published) || board.published > data.serverToday ||
            !text(board.title) || !text(board.question) || !text(board.answer) ||
            !Array.isArray(board.accept) || !board.accept.length || !board.accept.every(text) ||
            !Array.isArray(board.hints) || board.hints.length !== 3 || !board.hints.every(text) ||
            !Array.isArray(board.rows) || board.rows.length !== 4 ||
            !board.rows.every(row => Array.isArray(row) && row.length === 5 && row.every(text)) ||
            (pack === 'master' && (!indices(board.order, 4) || board.order.length !== 4)) ||
            JSON.stringify(board).includes('<')) return false;
        ids.add(board.id);
        slots.add(board.sourceIndex);
        if (!latest || board.published > latest) latest = board.published;
      }
    }
    return data.available === !!ids.size && data.latest === latest;
  }

  // Keep the current session playable when the browser refuses local persistence.
  const volatile = new Map();
  function read(key) {
    try { return JSON.parse(volatile.has(key) ? volatile.get(key) : localStorage.getItem(key)); }
    catch { return null; }
  }
  function write(key, value) {
    const raw = value === null ? null : JSON.stringify(value);
    try {
      if (raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
      volatile.delete(key);
      return true;
    } catch { volatile.set(key, raw); return false; }
  }

  const indices = (list, size) => Array.isArray(list) && list.length <= size &&
    list.every(n => integer(n, size - 1)) && new Set(list).size === list.length;
  const cached = read(cacheKey);
  let catalogue = validCatalogue(cached) && cached.available ? cached : null;
  let session = null;
  const available = () => !!catalogue?.available;

  // Adoption can run before the first fetch. Check the word identities again before
  // exposing any stored text to a board, including a board published in a later edition.
  function roundOf(value, board) {
    if (!record(value) || !record(value.solved)) return null;
    const { solved, h, blocked, win, first, guesses, alt, pad, groups, winAt } = value;
    const found = Object.keys(solved).length;
    if (typeof win !== 'boolean' || typeof first !== 'boolean' || !integer(guesses) ||
        !integer(blocked, found) || (!first && (found || guesses)) || (win && (!found || !guesses)) ||
        typeof alt !== 'string' || alt.length > 120 || (alt && (!win || /[<>]/.test(alt))) ||
        !Array.isArray(h) || h.length !== 5 || !h.every(n => integer(n, 3)) ||
        !Array.isArray(pad) || pad.length !== 4 || !indices(groups, 4) || groups.some(i => !solved[i])) return null;
    for (const [i, word] of Object.entries(solved)) {
      const alternatives = board?.alternatives?.[i];
      if (!/^[0-3]$/.test(i) || typeof word !== 'string' || !/^\p{L}{1,80}$/u.test(word) ||
          (board && board.rows[i][2] !== word && !(Array.isArray(alternatives) && alternatives.includes(word)))) return null;
    }
    if (!pad.every((row, i) => indices(row, solved[i]?.length || 0))) return null;
    if (board && alt && alt !== board.answer && !(record(board.forms) && Object.hasOwn(board.forms, alt))) return null;
    const round = { solved, h, blocked, win, first, guesses, alt, pad, groups };
    if (winAt !== undefined) {
      if (!win || !record(winAt) || !integer(winAt.found, found) || !winAt.found ||
          winAt.early !== (winAt.found < 4) || typeof winAt.assisted !== 'boolean') return null;
      round.winAt = { early: winAt.early, found: winAt.found, assisted: winAt.assisted };
    }
    return round;
  }

  // A second tab or an account transfer must not undo a find or change the first win.
  function merge(old, incoming) {
    if (!old) return incoming;
    const result = old.win ? old : incoming;
    const solved = { ...old.solved, ...incoming.solved };
    return { ...result, solved, first: old.first || incoming.first,
      h: old.h.map((n, i) => Math.max(n, incoming.h[i])),
      blocked: Math.max(old.blocked, incoming.blocked), guesses: Math.max(old.guesses, incoming.guesses),
      groups: incoming.groups, pad: incoming.pad.map((row, i) => incoming.solved[i] ? row : old.pad[i]) };
  }

  function progress(owner) {
    const value = read(progressKey(owner));
    const rounds = Object.create(null);
    if (record(value?.rounds)) for (const [id, raw] of Object.entries(value.rounds)) {
      const round = validId(id) && roundOf(raw);
      if (round) rounds[id] = round;
    }
    const order = Array.isArray(value?.order) ? value.order.filter(id => validId(id) && rounds[id]) : [];
    return { rounds, order, pack: packs.includes(value?.pack) ? value.pack : null };
  }
  function summary(owner, data) {
    const saved = progress(owner), unfinished = new Map();
    let won = 0;
    for (const board of boards(data)) {
      const round = roundOf(saved.rounds[board.id], board);
      if (round?.win) won++;
      else if (round?.first) unfinished.set(board.id, board.pack);
    }
    const id = saved.order.find(key => unfinished.has(key)) || unfinished.keys().next().value || null;
    return { id, pack: unfinished.get(id) || saved.pack || 'easy', won,
      hasNew: boards(data).some(board => board.published < data.latest) &&
        boards(data).some(board => board.published === data.latest && !saved.rounds[board.id]?.first) };
  }
  function snapshot() {
    const owner = scope();
    if (!available() || !owner) return { available: false, state: 'new', detail: '' };
    const { id, won, hasNew } = summary(owner, catalogue);
    if (id) return { available: true, state: 'started', detail: 'Pokračovat' };
    if (won === boards(catalogue).length) return { available: true, state: 'done', detail: 'Hotovo' };
    const gift = catalogue.serverToday >= '2026-12-24' && catalogue.serverToday <= '2026-12-25';
    return { available: true, state: 'new', detail: hasNew ? 'Nová partie' : gift && !won ? 'Dárek pro všechny' : '3 obtížnosti' };
  }
  let lastSnapshot = '';
  function announce() {
    const next = JSON.stringify(snapshot());
    if (lastSnapshot === next) return;
    lastSnapshot = next;
    document.dispatchEvent(new CustomEvent('proplet:zapletka-changed'));
  }
  function adoptGuest(owner) {
    if (!owner || owner === 'guest') return;
    const guest = progress('guest');
    if (!guest.pack && !Object.keys(guest.rounds).length) return;
    const target = progress(owner);
    for (const [id, round] of Object.entries(guest.rounds)) target.rounds[id] = merge(target.rounds[id], round);
    target.order = [...new Set([...guest.order, ...target.order])];
    target.pack = guest.pack || target.pack;
    if (write(progressKey(owner), target)) write(progressKey('guest'), null);
  }
  function removeAccount(owner) {
    if (!owner) return;
    write(progressKey(owner), null);
    if (session?.owner === owner) global.nav('daily', { replace: true });
    announce();
  }

  const current = run => session === run && run.owner === scope();
  function leave(run) {
    if (session !== run) return;
    if (history.state?.screen === 'zapletka' && history.length > 1) history.back();
    else global.nav('daily', { replace: true });
  }
  function bridgeFor(run, data) {
    const { id: initialId, pack: initialPack } = summary(run.owner, data);
    const byId = new Map(boards(data).map(board => [board.id, board]));
    const milestones = new Set();
    function update(id, pack, raw) {
      if (!current(run) || !packs.includes(pack) || (id !== null && byId.get(id)?.pack !== pack)) return false;
      const state = progress(run.owner);
      state.pack = pack;
      if (id !== null) {
        const board = byId.get(id), old = roundOf(state.rounds[id], board);
        if (raw !== undefined) {
          const round = roundOf(raw, board);
          if (!round) return false;
          if (round.first && !old?.first) milestones.add('move:' + id);
          if (round.win && !old?.win) milestones.add('win:' + id);
          state.rounds[id] = merge(old, round);
        }
        if (state.rounds[id]?.first && !state.rounds[id].win) {
          state.order = [id, ...state.order.filter(key => key !== id)];
        }
      }
      const stored = write(progressKey(run.owner), state);
      announce();
      return stored;
    }
    return {
      initialId, initialPack,
      selectPack: pack => update(null, pack),
      selectBoard: (id, pack) => byId.has(id) && update(id, pack),
      read: id => current(run) && byId.has(id) ? roundOf(progress(run.owner).rounds[id], byId.get(id)) : null,
      save: (id, pack, round) => byId.has(id) && record(round) && update(id, pack, round),
      award: id => current(run) && byId.has(id) ? global.PropletZapletkaAwards?.read(run.owner, id) : null,
      isGuest: () => run.owner === 'guest',
      claim(id, value) {
        const board = byId.get(id);
        if (!board || !current(run) || !global.PropletZapletkaAwards) return;
        const round = roundOf(value, board);
        if (!round?.win) return;
        // Only the chosen letter ranges and a curated label are sent. There
        // is no free-form input, guest id, client time or XP amount in a claim.
        const finds = Object.entries(round.solved).map(([row, word]) => {
          const line = board.rows[row][0].normalize('NFC').toUpperCase().replace(/[^\p{L}]/gu,'');
          const start = line.indexOf(word);
          return [Number(row), start, start + word.length - 1];
        });
        if (finds.length && finds.every(([, start]) => start >= 0)) {
          global.PropletZapletkaAwards.record(run.owner, { boardId: id, finds, solution: round.alt || board.answer });
        }
      },
      onLeave: () => leave(run),
      onPlayEvent(event, id, pack) {
        if (!current(run) || !['move', 'win'].includes(event) || !byId.has(id) ||
            byId.get(id).pack !== pack || !milestones.delete(event + ':' + id)) return;
        try { global.trackProductEvent?.(event === 'move' ? 'zapletka_started' : 'zapletka_completed', { puzzleId: id }); }
        catch { /* Optional telemetry must never prevent play. */ }
      }
    };
  }

  function fallback(run, loading, next) {
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = 'section{margin:12vh auto 0;max-width:28rem;text-align:center;color:inherit}h1{font-family:Fraunces,serif}button{font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:12px;min-height:44px;padding:8px 16px;margin:6px;cursor:pointer}button:focus-visible{outline:3px solid currentColor;outline-offset:3px}';
    const panel = document.createElement('section'), title = document.createElement('h1'), copy = document.createElement('p');
    title.textContent = 'Zápletka';
    copy.setAttribute('role', 'status');
    copy.textContent = loading ? 'Načítám partie…' : next
      ? 'První partie vyjdou ' + new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'long', timeZone: 'Europe/Prague' }).format(new Date(next)) + '.'
      : 'Partie se nepodařilo načíst. Zkontroluj připojení a zkus to znovu.';
    panel.append(title, copy);
    function button(label, action) {
      const element = document.createElement('button');
      element.type = 'button'; element.textContent = label;
      element.onclick = action; panel.append(element);
    }
    if (!loading && !next) button('Zkusit znovu', () => { if (current(run)) refresh(true); });
    button('Zpět domů', () => leave(run));
    root.replaceChildren(style, panel);
  }
  function render(run) {
    if (!current(run) || run.view) return;
    if (!available() || !run.owner) return fallback(run, !!pending, catalogue?.next);
    try {
      host.scrollTop = 0;
      run.view = global.PropletZapletkaView.mount(host, catalogue, bridgeFor(run, catalogue));
    } catch { fallback(run, false); }
  }

  const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' });
  const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', hourCycle: 'h23' });
  let pending = null, checked = '', midnight, retryAt = 0;
  function refresh(force = false) {
    const today = dateFormat.format(new Date());
    if (pending || navigator.onLine === false || (!force && (checked === today || Date.now() < retryAt))) return pending;
    checked = '';
    retryAt = Date.now() + 30000;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    pending = Promise.resolve().then(async () => {
      const response = await fetch('/api/zapletka', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      if (!validCatalogue(data)) return;
      const changed = catalogue?.serverToday !== data.serverToday || catalogue?.latest !== data.latest || catalogue?.next !== data.next;
      catalogue = data;
      checked = today;
      if (changed && session?.view && current(session) && data.available) {
        session.view.updateCatalogue?.(data, bridgeFor(session, data));
      }
      write(cacheKey, data.available ? data : null);
    }).catch(() => { /* Preserve the last published catalogue on network failure. */ }).finally(() => {
      clearTimeout(timeout);
      pending = null;
      if (today !== dateFormat.format(new Date())) refresh(true);
      announce();
      document.dispatchEvent(new CustomEvent('proplet:zapletka-calendar'));
      if (session) render(session);
    });
    if (session && !session.view && !available()) fallback(session, true);
    return pending;
  }
  function scheduleMidnight() {
    clearTimeout(midnight);
    const utc = Date.parse(dateFormat.format(new Date()) + 'T00:00:00Z') + 86400000;
    const next = utc - Number(hourFormat.format(utc)) * 3600000;
    midnight = setTimeout(() => { refresh(true); scheduleMidnight(); }, Math.max(500, next - Date.now() + 100));
  }
  function syncScreen(screen) {
    if (screen === 'daily') refresh();
    if (screen === 'zapletka') {
      if (session) return;
      session = { owner: scope(), view: null };
      render(session);
    } else if (session) {
      const previous = session;
      session = null;
      previous.view?.destroy();
      host.shadowRoot?.replaceChildren();
      announce();
      if (screen === 'daily') requestAnimationFrame(() => {
        if (document.getElementById('screen-daily').classList.contains('active'))
          document.querySelector('#oneScreenToday [data-os-key="zapletka"]')?.focus({ preventScroll: true });
      });
    }
  }
  function ownerChanged() {
    if (session && !current(session)) global.nav('daily', { replace: true });
    announce();
  }
  function openEntry(restore = false) {
    const url = new URL(location.href);
    if (url.searchParams.get('open') === 'zapletka') {
      url.searchParams.delete('open');
      history.replaceState(history.state, '', url);
    }
    if (!document.getElementById('screen-daily').classList.contains('active')) return false;
    if (!available()) refresh();
    global.nav('zapletka', { replace: restore === true });
    return true;
  }
  global.PropletZapletka = {
    launchStatus: () => ({ pending: !!pending, serverToday: checked && checked === dateFormat.format(new Date()) ? catalogue?.serverToday : null }),
    snapshot, available, openEntry, open: () => available() && openEntry(),
    back: () => session?.view?.back() === true,
    modal: () => session?.view?.modal() || null,
    closeModal: () => session?.view?.closeModal(),
    adoptGuest, removeAccount
  };
  document.addEventListener('proplet:screen-changed', event => syncScreen(event.detail.screen));
  document.addEventListener('proplet:account-changed', ownerChanged);
  document.addEventListener('proplet:zapletka-award', event => {
    if (session?.view && session.owner === event.detail?.owner && current(session)) {
      session.view.refreshAward?.(event.detail.boardId);
    }
  });
  global.addEventListener('storage', event => {
    if (event.key === null || event.key === 'proplet-v2-profile') ownerChanged();
    if (event.key === null || event.key === progressKey(scope())) {
      // Another tab may have deleted the account just before the profile key changes.
      if (event.newValue === null) {
        volatile.delete(progressKey(scope()));
        if (session) global.nav('daily', { replace: true });
      }
      announce();
    }
  });
  function resume() {
    ownerChanged();
    refresh();
    scheduleMidnight();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  global.addEventListener('pageshow', event => { if (event.persisted) resume(); });
  global.addEventListener('online', () => refresh(true));
  refresh();
  scheduleMidnight();
})(globalThis);
