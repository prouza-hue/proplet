(function (global) {
  'use strict';

  let closeObserver;
  const printed = new WeakSet();

  function clear() {
    closeObserver?.disconnect();
    closeObserver = null;
    const layer = document.getElementById('confettiLayer');
    if (!layer) return;
    layer.replaceChildren();
    layer.classList.remove('has-result-print', 'print-in-motion');
  }

  function show(game, inks) {
    const layer = document.getElementById('confettiLayer');
    const modal = document.getElementById('winModal');
    const puzzle = game?.puzzle;
    if (!layer || !modal || !game?.finished || !game.found?.length ||
        !puzzle?.rows || !puzzle.cols || game.tajenkaReview || game.remoteCommitted || printed.has(game)) return;

    clear();
    printed.add(game);
    const paper = document.createElement('span');
    paper.className = 'result-print-paper';
    const ns = 'http://www.w3.org/2000/svg';
    const plate = document.createElementNS(ns, 'svg');
    plate.setAttribute('viewBox', `0 0 ${puzzle.cols} ${puzzle.rows}`);
    plate.setAttribute('aria-hidden', 'true');
    plate.setAttribute('focusable', 'false');
    for (const [order, word] of game.found.entries()) {
      if (!word.path?.length) continue;
      const line = document.createElementNS(ns, 'polyline');
      const points = word.path.map(index =>
        `${index % puzzle.cols + 0.5},${Math.floor(index / puzzle.cols) + 0.5}`
      );
      line.setAttribute('points', points.join(' '));
      line.setAttribute('stroke', inks[word.colorIndex % inks.length]);
      line.setAttribute('pathLength', '1');
      line.style.setProperty('--ink-delay', `${140 + 240 * order / game.found.length}ms`);
      plate.append(line);
    }
    paper.append(plate);
    layer.append(paper);
    layer.classList.add('has-result-print');
    layer.classList.toggle('print-in-motion', global.gameMotionAllowed?.(game) === true);

    // All result views reuse the same modal. The next opening starts with a clean sheet.
    closeObserver = new MutationObserver(() => {
      if (modal.classList.contains('hidden')) clear();
    });
    closeObserver.observe(modal, {attributes: true, attributeFilter: ['class']});
  }

  global.PropletResultPrint = {show, clear};
})(window);
