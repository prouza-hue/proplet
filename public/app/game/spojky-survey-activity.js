// Read the live receipts written by design/spojky/game.js, clock.js and
// spojky-award.js. No network, gameplay updates or dependency on today's board.
(() => {
  'use strict';
  const liveBoard = /^spojky-cross-\d+-v\d+$/;
  const progressKey = /^(spojky-cross-\d+-v\d+)(?:\.(clock|answer\.[012]))?$/;
  const nonemptyPath = path => Array.isArray(path) && path.length > 0 &&
    path.every(i => Number.isInteger(i) && i >= 0);

  window.spojkySurveyActivity = function () {
    const activity = { eligible: false, completed: false };
    if (window.PROPLET_RUNTIME_META?.environment === 'preview' ||
        window.PROPLET_RUNTIME_ENV === 'preview' || window.PROPLET_SPOJKY_SCORE_PREVIEW ||
        window.PROPLET_LAST_MOVE_SAMPLE) return activity;
    try {
      const owner = encodeURIComponent(window.playerScope?.() || window.getProfile?.()?.id || 'guest');
      const prefix = 'proplet.spojky.crossings.v1.live.' + owner.replaceAll('.', '%2E') + '.';
      const awards = 'proplet.spojky.award.v1:' + owner + ':';
      const storage = window.localStorage;
      const answers = new Map();
      for (let i = 0, count = storage.length; i < count; i++) {
        const key = storage.key(i);
        const award = key?.startsWith(awards) && liveBoard.test(key.slice(awards.length));
        const match = key?.startsWith(prefix) && progressKey.exec(key.slice(prefix.length));
        if (!award && !match) continue;
        let data;
        try { data = JSON.parse(storage.getItem(key)); } catch { continue; }
        if (!data) continue;
        if (award) {
          if (data.points === 200 || (data.boardId === key.slice(awards.length) &&
              Array.isArray(data.paths) && data.paths.length === 3 && data.paths.every(nonemptyPath))) {
            return { eligible: true, completed: true };
          }
        } else if (match[2] === 'clock') {
          if (data.finished === true) return { eligible: true, completed: true };
          // A clock runs even if the player just looks at the board.
          if (Number.isInteger(data.moves) && (data.moves >= 2 ||
              (data.moves === 1 && Number.isFinite(data.ms) && data.ms >= 15000))) activity.eligible = true;
        } else if (match[2]) {
          if (!nonemptyPath(data.path) || typeof data.signature !== 'string' || !data.signature) continue;
          activity.eligible = true;
          // Separate answer receipts must belong to the same edition and layout.
          const board = match[1] + ':' + data.signature;
          const found = (answers.get(board) || 0) + 1;
          if (found === 3) return { eligible: true, completed: true };
          answers.set(board, found);
        } else if (Array.isArray(data.hints) &&
                   data.hints.some(n => Number.isInteger(n) && n > 0 && n <= 3)) {
          activity.eligible = true;
        }
      }
    } catch { /* Storage may be blocked. Account history is checked separately. */ }
    return activity;
  };
})();
