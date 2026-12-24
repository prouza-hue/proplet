(function installTajenkaStorage(global) {
  'use strict';

  function objectState(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function parseState(raw) {
    try { return objectState(JSON.parse(raw || '{}')); } catch (_) { return {}; }
  }

  function completionMap(state) {
    const completions = {...(objectState(state).completions || {})};
    if (state?.completed?.puzzleId && !completions[state.completed.puzzleId]) {
      completions[state.completed.puzzleId] = state.completed;
    }
    return completions;
  }

  function mergeFound(preferred, fallback) {
    const primary = Array.isArray(preferred) ? preferred : [];
    const secondary = Array.isArray(fallback) ? fallback : [];
    if (!primary.length) return secondary;
    if (!secondary.length) return primary;
    const result = [...primary];
    // Older clients numbered short words too. An original index and a
    // playable index can refer to different answers in the same edition.
    const key = row => row?.word && Array.isArray(row.path)
      ? row.word + ':' + row.path.join(',') : row?.answerIndex;
    const ids = new Set(primary.map(key));
    for (const row of secondary) {
      if (!Number.isInteger(row?.answerIndex) || ids.has(key(row))) continue;
      result.push(row);
      ids.add(key(row));
    }
    return result;
  }

  function mergeCompletion(preferred, fallback) {
    if (!preferred) return fallback;
    if (!fallback) return preferred;
    return {...fallback, ...preferred, found: mergeFound(preferred.found, fallback.found)};
  }

  function savedAt(row) {
    const value = Number(row?.savedAt || 0);
    return Number.isFinite(value) ? value : 0;
  }

  function mergeProgress(preferred, fallback, completions) {
    if (preferred?.puzzleId && completions[preferred.puzzleId]) preferred = null;
    if (fallback?.puzzleId && completions[fallback.puzzleId]) fallback = null;
    if (!preferred) return fallback || null;
    if (!fallback) return preferred;
    if (preferred.puzzleId !== fallback.puzzleId) return savedAt(preferred) >= savedAt(fallback) ? preferred : fallback;
    const newer = savedAt(preferred) >= savedAt(fallback) ? preferred : fallback;
    const older = newer === preferred ? fallback : preferred;
    const differentAttempts = !!(older.attemptId && newer.attemptId && older.attemptId !== newer.attemptId);
    return {
      ...older,
      ...newer,
      found: mergeFound(newer.found, older.found),
      accountSynced: false,
      mergedAttempts: !!(newer.mergedAttempts || older.mergedAttempts || differentAttempts),
      timingUnverified: !!(newer.timingUnverified || older.timingUnverified || differentAttempts),
      moves: Math.max(Number(preferred.moves) || 0, Number(fallback.moves) || 0),
      hints: Math.max(Number(preferred.hints) || 0, Number(fallback.hints) || 0),
      wrongAttempts: Math.max(Number(preferred.wrongAttempts) || 0, Number(fallback.wrongAttempts) || 0),
      maxHintLevel: Math.max(Number(preferred.maxHintLevel) || 0, Number(fallback.maxHintLevel) || 0),
      elapsedMs: Math.max(Number(preferred.elapsedMs) || 0, Number(fallback.elapsedMs) || 0),
      savedAt: Math.max(savedAt(preferred), savedAt(fallback)),
    };
  }

  function mergeStates(preferredValue, incomingValue) {
    const preferred = objectState(preferredValue);
    const incoming = objectState(incomingValue);
    const completions = completionMap(incoming);
    for (const [puzzleId, completion] of Object.entries(completionMap(preferred))) {
      completions[puzzleId] = mergeCompletion(completion, completions[puzzleId]);
    }
    const result = {...incoming, ...preferred, completions};
    function allProgress(state) {
      const rows = {...objectState(state.progressByPuzzle)};
      const latest = state.inProgress;
      if (latest?.puzzleId) rows[latest.puzzleId] = mergeProgress(latest, rows[latest.puzzleId], completions);
      return rows;
    }
    const before = allProgress(incoming);
    const after = allProgress(preferred);
    const progressByPuzzle = {};
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const row = mergeProgress(after[id], before[id], completions);
      if (row?.puzzleId === id) progressByPuzzle[id] = row;
    }
    result.progressByPuzzle = progressByPuzzle;
    // Retain the latest compatible slot for older clients and KDO recovery.
    const progress = Object.values(progressByPuzzle).sort((a,b) => savedAt(b) - savedAt(a))[0];
    if (progress) result.inProgress = progress;
    else delete result.inProgress;
    if (!result.completed) result.completed = preferred.completed || incoming.completed;
    result.version = Math.max(Number(preferred.version) || 0, Number(incoming.version) || 0, 2);
    return result;
  }

  function create(options = {}) {
    const storage = options.storage || global?.localStorage;
    const stateKey = options.stateKey || 'proplet-tajenka-test-v1';
    const marker = options.marker || 'proplet-v4-01-40-scoped-tajenka';
    const rewardXp = Number(options.rewardXp) || 200;
    const getScope = typeof options.getScope === 'function' ? options.getScope : () => 'guest';
    const scopedKey = typeof options.scopedKey === 'function'
      ? options.scopedKey
      : (base, scope) => `${base}:${scope}`;

    function key(scope = getScope()) { return scopedKey(stateKey, scope); }
    function read(scope = getScope()) { return parseState(storage?.getItem(key(scope))); }
    function write(state, scope = getScope()) {
      if (storage) storage.setItem(key(scope), JSON.stringify(objectState(state)));
      return state;
    }

    function migrateLegacy(scope = getScope()) {
      if (!storage || storage.getItem(marker)) return false;
      const legacyRaw = storage.getItem(stateKey);
      if (legacyRaw) write(mergeStates(read(scope), parseState(legacyRaw)), scope);
      storage.removeItem(stateKey);
      storage.setItem(marker, '1');
      return !!legacyRaw;
    }

    function adoptGuest(profileId) {
      if (!storage || !profileId) return false;
      const guestRaw = storage.getItem(key('guest'));
      if (!guestRaw) return false;
      write(mergeStates(read(profileId), parseState(guestRaw)), profileId);
      storage.removeItem(key('guest'));
      return true;
    }

    function mergeRemote(rows, scope = getScope()) {
      const remote = (rows || []).filter(row => row?.mode === 'tajenka' && row.puzzleId);
      if (!remote.length) return false;
      const state = read(scope);
      state.completions = completionMap(state);
      for (const row of remote) {
        const old = state.completions[row.puzzleId];
        const points = Number(row.points);
        state.completions[row.puzzleId] = {
          ...row,
          found: Array.isArray(old?.found) ? old.found : [],
          hints: Math.max(0, Number(row.hintsUsed ?? old?.hints) || 0),
          elapsedMs: Math.max(0, Number(row.elapsedMs ?? old?.elapsedMs) || 0),
          moves: Math.max(0, Number(row.moves ?? old?.moves) || 0),
          completedAt: row.completedAt || old?.completedAt || null,
          rewarded: true,
          rewardXp: Math.max(0, Number.isFinite(points) ? points : Number(old?.rewardXp) || rewardXp),
          remote: true,
        };
        if (state.inProgress?.puzzleId === row.puzzleId) delete state.inProgress;
        if (state.progressByPuzzle) delete state.progressByPuzzle[row.puzzleId];
      }
      state.version = Math.max(Number(state.version) || 0, 2);
      write(state, scope);
      return true;
    }

    function recoveries(scope, activeId, puzzleFor) {
      if (!scope || scope === 'guest') return [];
      const state = read(scope);
      const completed = completionMap(state);
      const rows = {...state.progressByPuzzle};
      if (state.inProgress?.puzzleId) rows[state.inProgress.puzzleId] = state.inProgress;
      const saves = [];
      for (const row of Object.values(rows).sort((a,b) => savedAt(b) - savedAt(a))) {
        const id = row?.puzzleId;
        if (!/^tajenka-v2-week-[0-9]{2,}$/.test(id) || id === activeId || completed[id] ||
            row.accountSynced || !row.attemptId || row.attemptId.length < 8 || row.attemptId.length > 80) continue;
        const puzzle = puzzleFor?.(id);
        const found = (Array.isArray(row.found) ? row.found : []).filter(f =>
          Number.isInteger(f?.answerIndex) && f.answerIndex >= 0 && f.answerIndex < 100 &&
          Array.isArray(f.path) && f.path.length >= 4 && f.path.length <= 100 && f.path.every(Number.isInteger)
        ).map(({answerIndex, path}) => ({answerIndex, path}));
        // A pending last word still needs the ordinary finish/receipt flow.
        if (puzzle && found.length >= puzzle.answers.filter(a => a.word.length >= 4).length) continue;
        if (!found.length && !row.hints) continue;
        const count = (key, limit) => Math.min(limit, Math.max(0, Math.round(Number(row[key]) || 0)));
        saves.push({puzzleId:id, attemptId:row.attemptId, progress:{
          found, elapsedMs:count('elapsedMs', 2147483647), moves:count('moves', 10000),
          hints:count('hints', 99), wrongAttempts:count('wrongAttempts', 999),
          maxHintLevel:count('maxHintLevel', 3), calmMode:!!row.calmMode,
          unverified:!!row.timingUnverified, mergedAttempts:!!row.mergedAttempts,
        }});
        if (saves.length === 7) break;
      }
      return saves;
    }

    function mergeSessions({completed, inProgress}, scope) {
      if (!scope || scope === 'guest' || !Array.isArray(completed) || !Array.isArray(inProgress)) return false;
      const changed = mergeRemote(completed, scope);
      if (!inProgress.length) return changed;
      // Re-read after the request so a newer local discovery or completion wins.
      const state = read(scope);
      const done = completionMap(state);
      const rows = {...state.progressByPuzzle};
      if (state.inProgress?.puzzleId) rows[state.inProgress.puzzleId] = state.inProgress;
      for (const remote of inProgress) {
        const id = remote?.puzzleId;
        if (remote?.mode !== 'tajenka' || !/^tajenka-v2-week-[0-9]{2,}$/.test(id) ||
            done[id] || !Array.isArray(remote.found)) continue;
        const local = rows[id];
        const merged = mergeProgress(local, remote, done);
        // Keep the server attempt for the next open. Reading a card alone
        // does not acquire a lease or start server timing on this device.
        rows[id] = {...merged, attemptId:remote.attemptId,
          accountSynced:merged.found.length === remote.found.length && merged.hints <= remote.hints,
          calmMode:!!(remote.calmMode || local?.calmMode)};
      }
      state.progressByPuzzle = rows;
      if (state.inProgress) state.inProgress = rows[state.inProgress.puzzleId];
      state.version = Math.max(Number(state.version) || 0, 3);
      write(state, scope);
      return true;
    }

    function remove(scope = getScope()) {
      if (storage) storage.removeItem(key(scope));
    }

    return {key, read, write, migrateLegacy, adoptGuest, mergeRemote, recoveries, mergeSessions, remove, mergeStates};
  }

  function createSync(deps) {
    let flight = null, lastRead = null;
    async function sync({reconnect = false} = {}) {
      const profile = deps.profile();
      if (!profile?.token || !profile.id || !deps.enabled()) return;
      if (flight && deps.matches(flight.profile)) {
        // A request sent before the outage cannot contain newer offline discoveries.
        if (reconnect) flight.reconnect = true;
        return flight.promise;
      }
      // A single foreground transition often fires pageshow, focus and visibilitychange.
      if (!reconnect && lastRead && deps.matches(lastRead.profile) && Date.now() - lastRead.at < 1500) return;
      const request = {profile};
      request.promise = (async () => {
        const scope = profile.id;
        const saves = deps.storage.recoveries(scope, deps.activeId(), deps.puzzleFor);
        const load = rows => deps.api('/api/tajenka/progress', {
          method:'POST', authProfile:profile, body:JSON.stringify({saves:rows}), timeoutMs:5000,
        });
        const current = () => deps.matches(profile) && deps.enabled();
        const invalid = error => [400,413,422].includes(error.status);
        let changed = false;
        async function apply(rows) {
          const result = await load(rows);
          if (current()) changed = deps.storage.mergeSessions(result, scope) || changed;
        }
        try {
          await apply(saves);
        } catch (error) {
          if (!invalid(error) || !saves.length || !current()) throw error;
          // Isolate damaged legacy saves. A bad board must not prevent
          // uploads of the other valid boards in the same bounded batch.
          let read = false;
          if (saves.length > 1) for (const row of saves) {
            if (!current()) return;
            try { await apply([row]); read = true; }
            catch (err) { if (!invalid(err)) throw err; }
          }
          if (!read && current()) await apply([]);
        }
        if (!current()) return;
        if (changed) deps.render();
        lastRead = {profile, at:Date.now()};
      })().catch(() => {
        // Leave the device copy intact. A later foreground event retries;
        // opening a board also reads the authoritative play session.
      }).finally(() => {
        if (flight !== request) return;
        flight = null;
        if (request.reconnect && deps.matches(profile)) return sync({reconnect:true});
      });
      flight = request;
      return request.promise;
    }
    return sync;
  }

  const api = {create, mergeStates, createSync};
  if (global) global.PropletTajenkaStorage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis);
