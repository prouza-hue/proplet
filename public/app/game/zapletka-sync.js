// Cross-device Zápletka. The only free-text field in the game is never read here.
(function install(global) {
  'use strict';
  function merge(old, incoming) {
    if (!old) return incoming;
    if (!incoming) return old;
    const winner = old.win && !old.receiptOnly ? old : incoming.win ? incoming : old.win ? old : incoming;
    const solved = {...incoming.solved, ...old.solved};
    const blockedRows = [...new Set([...(old.blockedRows || []), ...(incoming.blockedRows || [])])].sort();
    return {...winner, solved, first:old.first || incoming.first, blockedRows,
      blocked:Math.max(old.blocked, incoming.blocked, blockedRows.length),
      guesses:Math.max(old.guesses, incoming.guesses),
      h:old.h.map((value, i) => Math.max(value, incoming.h[i])),
      groups:incoming.groups,
      pad:incoming.pad.map((row, i) => incoming.solved[i] === solved[i] ? row : old.pad[i])};
  }

  // Old saves contain the accepted word, not its coordinates. Find an
  // occurrence that really crosses a space, even if an earlier one does not.
  function ranges(board, solved) {
    const finds = [];
    for (const [i, word] of Object.entries(solved)) {
      const tokens = board.rows[i][0].normalize('NFC').toUpperCase().split(/\s+/)
        .map(token => token.replace(/[^\p{L}]/gu,''));
      const line = tokens.join('');
      let end = 0;
      const edges = tokens.map(token => (end += token.length));
      let start = line.indexOf(word);
      while (start >= 0 && !edges.some(edge => start < edge && start + word.length > edge))
        start = line.indexOf(word, start + 1);
      if (start < 0) return null;
      finds.push([Number(i), start, start + word.length - 1]);
    }
    return finds;
  }
  function payload(board, state, round) {
    const finds = ranges(board, round.solved);
    if (!finds || !round.first || (round.receiptOnly && !finds.length)) return null;
    const {h, blocked, blockedRows, guesses, pad, groups} = round;
    const row = {boardId:board.id, revision:state.revisions[board.id] || 0,
      finds, h, blocked, blockedRows, guesses, pad, groups};
    if (round.win && !round.receiptOnly) {
      row.solution = round.alt || board.answer;
      if (round.winAt) row.winAt = round.winAt;
    }
    return row;
  }

  function create(deps) {
    const same = (a,b) => !!a && !!b && a.id === b.id && a.token === b.token;
    let flight, retry, rejected, lastRead, attempts = 0;
    function user() {
      const u = deps.profile();
      return u?.token && u.id && u.id !== 'guest' && u.id === deps.scope() ? {id:u.id, token:u.token} : null;
    }
    const current = job => flight === job && same(job.user, user());
    function collect(owner, boards) {
      const state = deps.read(owner), batch = [];
      // Most recent last, so the server can preserve the order of offline play.
      for (const id of [...new Set([...state.order, ...state.pending])].reverse()) {
        if (!state.pending.includes(id)) continue;
        const board = boards.get(id), round = board && deps.roundOf(state.rounds[id], board);
        const row = round && payload(board, state, round);
        if (row) batch.push({row, snapshot:JSON.stringify(round)});
      }
      return batch;
    }
    function accept(job, boards, batch, data) {
      if (!current(job) || !Array.isArray(data?.rounds) || !Array.isArray(data.awards)) return;
      const owner = job.user.id, state = deps.read(owner);
      const old = JSON.stringify(state), pending = new Set(state.pending);
      const sent = new Map(batch.map(entry => [entry.row.boardId, entry.snapshot]));
      const order = [];
      for (const entry of data.rounds) {
        const id = entry?.boardId, board = boards.get(id);
        const next = board && deps.roundOf(entry.round, board);
        if (!next || !Number.isSafeInteger(entry.revision) || entry.revision < 1 ||
            entry.revision < (state.revisions[id] || 0)) continue;
        const local = deps.roundOf(state.rounds[id], board);
        // An answer may have arrived after we started sending. Acknowledge
        // only the exact snapshot and retain newer work for the next request.
        const newer = pending.has(id) && (!sent.has(id) || sent.get(id) !== JSON.stringify(local));
        state.rounds[id] = newer ? merge(next, local) : next;
        state.revisions[id] = entry.revision;
        if (!newer) pending.delete(id);
        order.push(id);
      }
      for (const receipt of data.awards) {
        const id = receipt?.boardId, board = boards.get(id);
        if (!board || !deps.receipt(owner, receipt)) continue;
        const round = deps.roundOf(state.rounds[id], board);
        if (round?.win) continue;
        // Pre-sync awards have no word history. Show the real win without
        // inventing discoveries or preventing a later import from the phone.
        state.rounds[id] = {...(round || {solved:{},h:[0,0,0,0,0],blocked:0,blockedRows:[],
          guesses:0,alt:'',pad:[[],[],[],[]],groups:[]}), first:true, win:true, receiptOnly:true};
      }
      state.pending = [...pending];
      state.order = [...new Set([...state.order.filter(id => pending.has(id)), ...order, ...state.order])]
        .filter(id => state.rounds[id]?.first && !state.rounds[id].win);
      if (current(job) && old !== JSON.stringify(state)) deps.apply(owner, state);
    }
    async function exchange(job) {
      const boards = new Map(deps.boards().map(board => [board.id, board]));
      const batch = collect(job.user.id, boards);
      async function send(entries) {
        const data = await deps.api('/api/zapletka/progress', {
          method:'POST', authProfile:job.user, timeoutMs:6500, keepalive:entries.length > 0,
          body:JSON.stringify({rounds:entries.map(x => x.row)})
        });
        accept(job, boards, entries, data);
      }
      if (!batch.length) return send([]);
      for (let i=0; i<batch.length && current(job); i+=32) {
        const part = batch.slice(i,i+32);
        try { await send(part); }
        catch (error) {
          if (![400,404,413,422].includes(error.status)) throw error;
          // Bad old storage cannot block valid editions or remove local work.
          if (part.length > 1) for (const item of part) {
            if (!current(job)) return;
            try { await send([item]); }
            catch (err) { if (![400,404,413,422].includes(err.status)) throw err; }
          }
          if (current(job)) await send([]);
        }
      }
    }
    function sync(reason = 'read') {
      const profile = user();
      if (!same(profile, rejected)) rejected = null;
      if (flight && !same(profile, flight.user)) flight = null;
      if (!profile || rejected || !deps.online() || !deps.boards().length) return Promise.resolve();
      if (flight) {
        if (reason !== 'read') flight.again = true;
        return flight.promise;
      }
      if (reason === 'read' && same(profile, lastRead?.user) && Date.now() - lastRead.at < 1200)
        return Promise.resolve();
      clearTimeout(retry);
      const job = flight = {user:profile};
      // Coalesce firstMove and the actual discovery in the same event, but
      // do not wait for a timer that a backgrounded phone can suspend.
      job.promise = Promise.resolve().then(async () => {
        try {
          do {
            job.again = false;
            if (!current(job) || !deps.online()) return;
            await exchange(job);
            if (!current(job)) return;
            attempts = 0;
            lastRead = {user:profile, at:Date.now()};
          } while (job.again);
        } catch (error) {
          if (!current(job)) return;
          if (error.status === 401) rejected = profile;
          else if (!error.status || [408,425,429].includes(error.status) || error.status >= 500) {
            const delay = Math.max(Number(error.retryAfterMs) || 0, Math.min(300000, 5000 * 2 ** Math.min(6,attempts++)));
            retry = setTimeout(() => { if (same(profile,user())) sync('retry'); }, delay);
          }
        } finally {
          if (flight === job) flight = null;
        }
      });
      return job.promise;
    }
    function reset() {
      clearTimeout(retry);
      flight = rejected = lastRead = null;
      attempts = 0;
    }
    return {sync, reset, signedIn:() => !!user()};
  }
  const api = {create, merge, ranges};
  global.PropletZapletkaSync = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
