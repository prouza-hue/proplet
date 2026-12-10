// A receipt is scoped by board, signature and player by the caller. Only the
// foreground owner writes it. A suspended/closed page never accrues local time.
export function boardClock({ read, write, now, owner, newId, onEvent }) {
  const stored = () => {
    const value = read();
    return value && typeof value.id === 'string' && Number.isFinite(value.ms) && value.ms >= 0 ? value : null;
  };
  let record = stored();
  let since = null;
  let opening = 0;
  let serverMeasured = false;
  const elapsed = () => (record?.ms || 0) + (since === null ? 0 : Math.max(0, now() - since));
  const owns = () => stored()?.owner === owner;

  function stats(completed = false) {
    const measured = !!record && !record.legacy && (!completed || record.finished);
    return { attemptId: record?.id || null, elapsedMs: measured ? Math.round(elapsed()) : null,
      moves: measured ? record.moves : null, calmMode: !!record?.calm, legacy: !measured };
  }
  function checkpoint() {
    if (since === null || !owns()) return;
    record.ms = elapsed();
    since = now();
    write(record);
  }
  function open(legacy, calm) {
    if (since !== null) return;
    record = stored();
    if (record?.finished) return;
    const first = !record;
    record ||= { id: newId(), ms: 0, moves: 0, legacy, finished: false };
    record.owner = owner;
    record.calm = !!(record.calm || calm);
    since = now();
    write(record);
    const token = ++opening;
    const movesAtOpen = record.moves;
    const received = onEvent(first ? 'start' : 'resume', stats());
    // Only the matching live opening may synchronize time from another device.
    Promise.resolve(received).then(remote => {
      if (!remote || token !== opening || since === null || !owns() || record.finished) return;
      if (!Number.isFinite(remote.elapsedMs) || remote.elapsedMs < 0) return;
      if (record.legacy && remote.serverMeasured !== true) return;
      serverMeasured = remote.serverMeasured === true;
      record.legacy = false;
      record.ms = Math.max(elapsed(), remote.elapsedMs);
      since = now();
      if (Number.isInteger(remote.moves) && remote.moves > movesAtOpen) record.moves += remote.moves - movesAtOpen;
      write(record);
    }).catch(() => {});
  }
  function stop(finished) {
    if (since === null) return;
    const mine = owns();
    ++opening;
    record.ms = elapsed();
    since = null;
    if (!mine) { record = stored(); return; }
    record.finished = finished;
    write(record);
    onEvent(finished ? 'finish' : 'pause', stats());
  }
  return {
    open, checkpoint, stats, owns,
    pulse() { if (since !== null && owns()) onEvent('pulse', stats()); },
    noteRemoteProgress() {
      if (since !== null && owns() && !serverMeasured) { record.legacy = true; checkpoint(); }
    },
    get running() { return since !== null; },
    move() { if (since !== null && owns()) { record.moves++; checkpoint(); } },
    pause() { stop(false); }, finish() { stop(true); },
    readResult() { if (since === null) record = stored(); return stats(true); },
  };
}

export function clockLabel(ms) {
  if (ms == null) return '—';
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
