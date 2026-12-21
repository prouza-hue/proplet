import { bindTaps, gridFor, nonPointerClick, paintCells } from './ink.js';
import { mountTutorial, taskPrompt } from './tutorial.js?v=spojky4141r1';
import { mountScorecard } from './scorecard.js?v=spojky4141r1';
import { boardClock, clockLabel } from './clock.js?v=spojky-score1';

const storagePrefix = 'proplet.spojky.crossings.v1.';
const storageKey = (name, scope = '') => `${storagePrefix}${scope ? scope + '.' : ''}${name}`;
const sessionCopy = new Map();
const unwritten = new Set();

// Both dates are Prague calendar days in YYYY-MM-DD format.
export function launchSubtitle(day, launchDate) {
  const elapsedDays = (Date.parse(day) - Date.parse(launchDate)) / 86400000;
  return elapsedDays >= 0 && elapsedDays < 7 ? 'Nový herní mód' : '';
}

function read(key) {
  if (unwritten.has(key)) return sessionCopy.get(key) ?? null;
  try { return localStorage.getItem(key); }
  catch { return sessionCopy.get(key) ?? null; }
}

function write(key, value) {
  if (value === null) sessionCopy.delete(key);
  else sessionCopy.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    unwritten.delete(key);
  } catch { unwritten.add(key); }
}

const signature = board => [board.rows.join('/'), ...board.chain, ...board.answers.map(answer => answer.word)].join('|');
const blankState = board => ({ signature: signature(board), started: false, found: board.answers.map(() => null), pair: [], path: [], hints: board.answers.map(() => 0), hintTarget: -1 });
const lettersOf = board => Array.from(board.rows.join(''));
const spells = (path, letters) => path.map(i => letters[i]).join('');
const progressOf = state => {
  const found = state.found.filter(Boolean).length;
  return { status: found === state.found.length ? 'complete' : state.started ? 'started' : 'new', found };
};
const neighbors = (a, b, cols) => Math.abs(a % cols - b % cols) + Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) === 1;

function readJson(key) {
  try { return JSON.parse(read(key)); } catch { return null; }
}

const validBoardPath = (board, letters, path) => Array.isArray(path) && path.length <= letters.length && new Set(path).size === path.length && path.every((n, i) =>
    Number.isInteger(n) && n >= 0 && n < letters.length && (i === 0 || neighbors(n, path[i - 1], board.rows[0].length)));

function loadState(board, scope) {
  const state = blankState(board);
  const key = storageKey(board.id, scope);
  const letters = lettersOf(board);
  const validPath = path => validBoardPath(board, letters, path);
  // Each find has its own receipt. Two tabs can finish different words without overwriting either path.
  board.answers.forEach((answer, i) => {
    const receipt = readJson(`${key}.answer.${i}`);
    if (receipt?.signature === state.signature && validPath(receipt.path) && spells(receipt.path, letters) === answer.word) state.found[i] = receipt.path;
  });
  state.started = state.found.some(Boolean);
  const stored = readJson(key);
  if (stored?.signature !== state.signature) return state;
  state.started ||= stored.started === true;
  state.hints.forEach((_, i) => {
    const level = stored.hints?.[i];
    if (Number.isInteger(level) && level >= 0 && level <= 3) state.hints[i] = level;
  });
  if (Array.isArray(stored.pair)) state.pair = [...new Set(stored.pair.filter(n => Number.isInteger(n) && n >= 0 && n < board.chain.length))].slice(0, 2);
  if (validPath(stored.path)) state.path = stored.path;
  if (Number.isInteger(stored.hintTarget) && state.hints[stored.hintTarget] > 0 && !state.found[stored.hintTarget]) state.hintTarget = stored.hintTarget;
  return state;
}

export function accountProgress(board, scope) {
  const { started, hints, found } = loadState(board, scope);
  return { started, hints, paths: found.map(path => path || []) };
}

// Merge into the latest local state, never the snapshot sent before the request.
export function mergeAccountProgress(board, scope, remote) {
  const { found, ...draft } = loadState(board, scope);
  const key = storageKey(board.id, scope);
  const letters = lettersOf(board);
  let changed = false;
  let draftChanged = false;
  board.answers.forEach((answer, i) => {
    const path = remote.paths?.[i];
    if (!found[i] && validBoardPath(board, letters, path) && spells(path, letters) === answer.word) {
      write(`${key}.answer.${i}`, JSON.stringify({ signature: draft.signature, path }));
      changed = true;
    }
    const level = remote.hints?.[i];
    if (Number.isInteger(level) && level <= 3 && level > draft.hints[i]) {
      draft.hints[i] = level;
      draftChanged = true;
    }
  });
  if (!draft.started && remote.started === true) {
    draft.started = true;
    draftChanged = true;
  }
  if (draftChanged) write(key, JSON.stringify(draft));
  return changed || draftChanged;
}

export function getProgress(board, scope) { return progressOf(loadState(board, scope)); }
export function resetProgress(board) {
  const key = storageKey(board.id);
  board.answers.forEach((_, i) => write(`${key}.answer.${i}`, null));
  write(key, null);
  write(`${key}.clock`, null);
}

// Each found word has its own key, so signing in can keep finds from both players' stores.
export function transferProgress(from, to) {
  if (!from || from === to) return;
  const prefix = storageKey('', from);
  const keys = new Set(sessionCopy.keys());
  try { for (let i = 0; i < localStorage.length; i++) keys.add(localStorage.key(i)); } catch { /* Memory only. */ }
  for (const key of keys) {
    if (!key?.startsWith(prefix)) continue;
    const destination = to && storageKey(key.slice(prefix.length), to);
    if (destination && read(destination) === null) write(destination, read(key));
    if (!destination || !unwritten.has(destination)) write(key, null);
  }
}

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
}

function button(className, text, action) {
  const element = el('button', className, text);
  element.type = 'button';
  if (action) bindTaps(element, 'button', action);
  return element;
}

function topRow(onBack, onRules, backLabel = 'Domů') {
  const row = el('div', 'sj-top');
  const back = button('sj-back', backLabel, onBack);
  back.prepend(el('span', 'sj-back-arrow'));
  row.append(back);
  if (onRules) row.append(button('sj-rules-button', 'Jak hrát', onRules));
  return row;
}

export function difficultyLabel(board) {
  return ({ easy: 'Lehká', medium: 'Střední', hard: 'Těžká' })[board.difficulty] || '';
}

function heading(text, week) {
  const header = el('header', 'sj-heading');
  const title = el('h1', 'sj-title', text);
  title.tabIndex = -1;
  header.append(title);
  if (week) header.append(el('span', 'sj-week', `${week}. vydání`));
  return header;
}

function rulesDialog(frame, onTutorial) {
  const dialog = el('dialog', 'sj-dialog');
  dialog.setAttribute('aria-label', 'Jak hrát Spojky');
  const rules = el('div', 'sj-dialog-copy');
  const actions = el('div', 'sj-rule-actions');
  actions.append(button('sj-primary', 'Zpátky ke hře', () => dialog.close()),
    button('sj-try-tutorial', 'Zahrát si ukázku', () => { dialog.close(); onTutorial(); }));
  // Static worked example. Never attach game handlers, timing or progress to these tiles.
  const pair = el('div', 'sj-example-pair');
  pair.setAttribute('role', 'img');
  pair.setAttribute('aria-label', 'Kniha i strom mají list.');
  pair.append(el('span', 'sj-example-card', 'Kniha'), el('span', 'sj-example-gap', 'LIST'),
    el('span', 'sj-example-card', 'Strom'));
  const example = el('div', 'sj-example-answer');
  const grid = el('div', 'sj-example-grid');
  grid.setAttribute('role', 'img');
  grid.setAttribute('aria-label', 'LIST. Začni na L, pokračuj doprava na I, dolů na S a doprava na T.');
  const route = [0, 1, 4, 5];
  Array.from('LIKAST').forEach((letter, i) => {
    const cell = el('span', '', letter);
    const step = route.indexOf(i);
    if (step >= 0) {
      cell.dataset.step = String(step + 1);
      const next = route[step + 1];
      if (next != null) cell.dataset.to = next === i + 1 ? 'r' : 'd';
    }
    grid.append(cell);
  });
  const caption = el('p', '', 'Táhni nebo klepej vodorovně a svisle. Můžeš zatáčet.');
  example.append(grid, caption);
  const goal = el('div', 'sj-example-goal');
  const chain = el('span', 'sj-example-chain');
  chain.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) {
    if (i) {
      const link = el('i');
      link.dataset.ink = String(i - 1);
      chain.append(link);
    }
    chain.append(el('b'));
  }
  goal.append(chain, el('strong', '', 'Spoj čtyři kartičky třemi slovy.'));
  const extra = el('details', 'sj-rule-extra');
  extra.append(el('summary', '', 'Křížení a oprava tahu'),
    el('p', '', 'V jednom slově použij políčko jen jednou. V dalším přes něj můžeš vést novou cestu. Některá písmena zůstanou volná.'),
    el('p', '', 'Klepnutím na poslední písmeno ho odebereš. Klepnutím do prázdna zrušíš celý tah.'),
    el('p', '', 'Stejná značka na kartičkách a pod písmeny ukáže, co k sobě patří.'));
  const title = el('h2', '', 'Jak hrát Spojky');
  title.tabIndex = -1;
  title.autofocus = true;
  rules.append(title,
    el('p', 'sj-card-prompt', 'Najdi v mřížce slovo.'), example,
    el('p', 'sj-chain-goal', 'Vyber dvě kartičky, které spojuje.'), pair,
    el('p', 'sj-example-move', 'Můžeš začít i dvojicí kartiček a pak hledat slovo.'),
    goal, extra, actions);
  dialog.append(rules);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
    }
  });
  frame.append(dialog);
  return dialog;
}

function showChainProgress(board, found, { cards, counter, track, groups, inks }) {
  const known = board.chain.map(() => []);
  found.forEach((path, link) => {
    if (!path) return;
    known[link].push({ card: link + 1, link });
    known[link + 1].push({ card: link, link });
  });
  const remaining = found.filter(path => !path).length;
  counter.textContent = remaining === 1 ? 'Zbývá 1 spojka' : `Zbývají ${remaining} spojky`;
  counter.parentElement.dataset.remaining = String(remaining);
  // The marks count discoveries. Their positions carry no clues about the author's word order.
  Array.from(track.children).forEach((slot, i) => slot.toggleAttribute('data-gap', i >= found.length - remaining));
  cards.forEach(card => {
    const links = known[Number(card.dataset.card)];
    const stamps = links.map(({ link }) => {
      const stamp = el('span', 'sj-stamp');
      stamp.dataset.ink = String(inks[link]);
      return stamp;
    });
    card.querySelector('.sj-noun-marks').replaceChildren(...stamps);
    const words = links.map(({ link }) => board.answers[link].word.toLocaleLowerCase('cs'));
    if (words.length) card.setAttribute('aria-description', `Spojeno ${words.length === 1 ? 'slovem' : 'slovy'} ${words.join(', ')}.`);
    else card.removeAttribute('aria-description');
  });
  groups.replaceChildren();
  const seen = new Set();
  // Walk only discovered edges. Choose the first visible endpoint in the shuffled card order.
  for (const start of board.shuffle) {
    if (known[start].length !== 1 || seen.has(start)) continue;
    const details = el('details', 'sj-found');
    const group = el('summary', 'sj-fragment');
    details.append(group);
    const explanations = [];
    let card = start;
    while (true) {
      seen.add(card);
      group.append(el('span', 'sj-fragment-card', board.chain[card]));
      const next = known[card].find(edge => !seen.has(edge.card));
      if (!next) break;
      const link = el('span', 'sj-fragment-link', board.answers[next.link].word.toLocaleLowerCase('cs'));
      link.dataset.ink = String(inks[next.link]);
      group.append(link);
      const answer = board.answers[next.link];
      explanations.push(el('p', 'sj-found-meaning', answer.explanation || answer.clue));
      card = next.card;
    }
    details.append(...explanations);
    groups.append(details);
  }
  groups.hidden = !groups.children.length;
}

function openTutorial(frame, { onPlay, onBack, replay = false, storageScope }) {
  return mountTutorial(frame, { replay, onBack, onPlay() { write(storageKey('tutorial.v2', storageScope), '1'); onPlay(); } });
}

export function mountGameTutorial(root, options) {
  const frame = el('section', 'sj-game');
  root.replaceChildren(frame);
  const tutorial = openTutorial(frame, options);
  return { destroy() { tutorial.destroy(); frame.remove(); } };
}

// The same standalone board also runs in the editorial playtest.
const spojkyMotionAllowed = () => window.gameMotionAllowed?.(null) ?? !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function showResult(frame, { board, week, onBack, nextLabel, backLabel, resultActions, stats }, found, review, firstFinish = false) {
  const sheet = el('section', 'sj-sheet sj-result');
  if (firstFinish && spojkyMotionAllowed()) sheet.classList.add('sj-new-finish');
  const actionsConfig = review ? null : resultActions;
  const header = heading(review ? 'Řešení Spojek' : 'Řetěz je celý!', actionsConfig ? null : week);
  const { tray, cells, inks } = gridFor(board, false);
  const list = el('ol', 'sj-sequence');
  list.setAttribute('aria-label', 'Celý řetěz');
  board.chain.forEach((noun, i) => {
    const item = el('li', 'sj-station');
    item.append(el('strong', 'sj-station-card', noun));
    const answer = board.answers[i];
    if (answer) {
      const link = el('div', 'sj-link');
      link.dataset.ink = String(inks[i]);
      link.append(el('b', 'sj-link-word', answer.word.toLocaleLowerCase('cs')), el('p', 'sj-link-meaning', answer.explanation || answer.clue));
      item.append(link);
    }
    list.append(item);
  });
  const details = el('details', 'sj-grid-details');
  details.append(el('summary', '', 'Ukázat slova v mřížce'));
  const picker = el('div', 'sj-trace-picker');
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Zvýraznit cestu');
  const choices = ['Všechny', ...board.answers.map(answer => answer.word.toLocaleLowerCase('cs'))].map((label, i) => {
    const owner = i - 1;
    const choice = button('sj-trace-choice', label);
    if (owner >= 0) choice.dataset.ink = String(inks[owner]);
    picker.append(choice);
    return choice;
  });
  function highlight(owner) {
    choices.forEach((choice, i) => choice.setAttribute('aria-pressed', String(i - 1 === owner)));
    paintCells(cells, found, [], -1, false, owner);
  }
  highlight(-1);
  details.append(picker, tray);
  bindTaps(details, 'summary, .sj-trace-choice', control => {
    if (control.tagName === 'SUMMARY') details.open = !details.open;
    else highlight(choices.indexOf(control) - 1);
  });
  const spread = el('div', 'sj-result-spread');
  spread.append(list, details);
  if (actionsConfig) {
    // Let the player see the actual words they found before opening the full solution.
    const words = el('div', 'sj-won-words');
    board.answers.forEach(({ word }, i) => {
      const link = el('span', 'sj-fragment-link', word.toLocaleLowerCase('cs'));
      link.dataset.ink = String(inks[i]);
      words.append(link);
    });
    header.append(words);
    mountScorecard(sheet, { header, spread, found, resultActions: actionsConfig, week, stats, firstFinish, nextLabel });
  } else {
    sheet.append(header, spread);
    if (!review && nextLabel) sheet.append(el('p', 'sj-next-week', nextLabel));
  }
  const navigation = topRow(undefined, undefined, backLabel);
  bindTaps(navigation, '.sj-back', onBack);
  frame.replaceChildren(navigation, sheet);
  const screen = frame.closest('#screen-spojky');
  if (screen) screen.scrollTop = 0;
  header.querySelector('h1').focus({ preventScroll: true });
}

export function mountCompletedResult(root, options, found) {
  const frame = el('section', 'sj-game');
  root.replaceChildren(frame);
  showResult(frame, options, found, false);
  return { destroy() { frame.remove(); } };
}

export function reviewSolution(root, options) {
  const frame = el('section', 'sj-game');
  root.replaceChildren(frame);
  const { board } = options;
  const paths = board.answers.map(answer => answer.path);
  showResult(frame, options, paths, true);
  return { destroy() { frame.remove(); } };
}

export function mountGame(root, options) {
  const { board, week, onBack, onProgress, onMilestone, hintImage, storageScope } = options;
  const frame = el('section', 'sj-game');
  root.replaceChildren(frame);
  let state = loadState(board, storageScope);
  let lastProgress = progressOf(state);
  let lastHints = state.hints.join();
  const letters = lettersOf(board);
  const cols = board.rows[0].length;
  const draftKey = storageKey(board.id, storageScope);
  const answerKeys = board.answers.map((_, i) => `${draftKey}.answer.${i}`);
  const clockKey = `${draftKey}.clock`;
  const hintCount = () => state.hints.reduce((sum, level) => sum + level, 0);
  const clock = options.resultActions || options.onTiming ? boardClock({
    owner: crypto.randomUUID(), newId: () => crypto.randomUUID(), now: () => performance.now(),
    read: () => {
      const entry = readJson(clockKey);
      return entry?.signature === state.signature ? entry : null;
    },
    write: entry => write(clockKey, JSON.stringify({ ...entry, signature: state.signature })),
    onEvent: (action, stats) => options.onTiming?.(action, { ...stats, hints: hintCount() }, state.found.map(path => path || [])),
  }) : null;
  let playSheet, pauseSheet, resumeButton, clockGroup, clockControl, clockText, tick;
  let suspended = false;
  let finishing = false;
  let activePointer = null;
  let notice = '';
  let dialog;
  let tutorial;
  let chainProgress;
  let previousFinds;
  let cards, cells, grid, hints, clear, clue;

  function resultOptions() {
    return clock ? { ...options, stats: { ...clock.readResult(), hints: hintCount() } } : options;
  }
  function updateTime() {
    if (!clockText) return;
    const stats = clock.stats();
    clockText.textContent = clockLabel(stats.elapsedMs);
    clockText.hidden = stats.calmMode || stats.legacy;
  }
  function suspendClock() {
    clearInterval(tick);
    clock?.pause();
  }
  function coverBoard(focus = false) {
    if (!clock || !playSheet?.isConnected || finishing || tutorial) return;
    suspended = true;
    stopPointer();
    suspendClock();
    playSheet.hidden = true;
    pauseSheet.hidden = false;
    clockGroup.hidden = true;
    if (focus) resumeButton.focus({ preventScroll: true });
  }
  function revealBoard(legacy, focus = false) {
    if (!clock || finishing || !playSheet?.isConnected || dialog?.open || tutorial) return;
    if (document.hidden) { coverBoard(); return; }
    suspended = false;
    pauseSheet.hidden = true;
    playSheet.hidden = false;
    clockGroup.hidden = false;
    clock.open(legacy, document.documentElement.classList.contains('calm-preference-v334'));
    updateTime();
    let lastCheckpoint = performance.now();
    let lastPulse = lastCheckpoint;
    clearInterval(tick);
    tick = setInterval(() => {
      if (!clock.owns()) { coverBoard(true); return; }
      updateTime();
      const now = performance.now();
      if (now - lastCheckpoint >= 5000) { clock.checkpoint(); lastCheckpoint = now; }
      if (now - lastPulse >= 25000) { clock.pulse(); lastPulse = now; }
    }, 500);
    if (focus) clockControl.focus({ preventScroll: true });
  }
  function onHidden() { if (document.hidden) coverBoard(); }

  function save() {
    const { found, ...draft } = state;
    write(draftKey, JSON.stringify(draft));
    const progress = progressOf(state);
    if (progress.status !== lastProgress.status || progress.found !== lastProgress.found || lastHints !== state.hints.join()) {
      lastHints = state.hints.join();
      options.onSave?.();
      lastProgress = progress;
      onProgress?.(progress);
    }
  }

  const selectedWord = () => spells(state.path, letters);
  const matchingWord = () => {
    const typed = selectedWord();
    return board.answers.findIndex(answer => answer.word === typed);
  };
  const targetWord = () => {
    const index = matchingWord();
    return state.found[index] ? -1 : index;
  };
  const targetPair = () => state.pair.length === 2 && Math.abs(state.pair[0] - state.pair[1]) === 1 ? Math.min(...state.pair) : -1;
  const duplicateMessage = 'Tohle slovo už máš. Zkus jiné.';

  function hintText(index) {
    const answer = board.answers[index];
    if (state.hints[index] >= 3) return `V mřížce hledej slovo ${answer.word}.`;
    const extra = state.hints[index] === 2 ? ` Začni na ${answer.word[0]}.` : '';
    return answer.clue + extra;
  }

  function paint() {
    const activeHint = state.hintTarget;
    const target = targetWord();
    const typed = selectedWord();
    const tip = !typed && activeHint >= 0 && state.hints[activeHint] >= 2 ? board.answers[activeHint].path[0] : -1;
    cards.forEach(card => card.setAttribute('aria-pressed', String(state.pair.includes(Number(card.dataset.card)))));
    paintCells(cells, state.found, state.path, tip, true);
    const finds = state.found.map(Boolean).join(',');
    if (finds !== previousFinds) {
      showChainProgress(board, state.found, chainProgress);
      previousFinds = finds;
    }
    const { prompt, area } = chainProgress;
    const count = state.pair.length;
    const ready = target >= 0 && !activePointer?.moved;
    const duplicate = state.found[matchingWord()];
    const showingClue = activeHint >= 0 && !ready && !notice && !duplicate;
    // Keep the motion of the pointer independent of text wrapping above the grid.
    area.toggleAttribute('data-choosing', ready || (count === 1 && !typed));
    if (ready) prompt.match(typed, count, Boolean(notice));
    else if (notice) prompt.show(notice);
    else if (duplicate) prompt.show(duplicateMessage);
    else if (typed) prompt.trace(typed);
    else if (count === 2) prompt.show('Najdi v mřížce slovo, které je spojuje.');
    else if (count) prompt.show('Vyber druhou kartičku.');
    else if (state.found.filter(Boolean).length === 2) prompt.show('Najdi poslední spojku.');
    else if (state.found.some(Boolean)) prompt.show('Najdi další slovo pro dvě kartičky.');
    else prompt.show('Najdi slovo v mřížce. Pak k němu vyber dvě kartičky.');
    const help = showingClue ? hintText(activeHint) : '';
    if (clue.textContent !== help) clue.textContent = help;
    clue.hidden = !help;
    clear.hidden = !count && !typed;
    clear.textContent = typed ? 'Zrušit tah' : 'Zrušit výběr';
    const hintLabel = hints.querySelector('span');
    hintLabel.textContent = ready ? 'Napovědět dvojici' : activeHint >= 0 && state.hints[activeHint] < 3 ? 'Další nápověda' : 'Nápověda';
    if (ready) hints.setAttribute('aria-description', 'Doplní správné kartičky a započítá nápovědu.');
    else hints.removeAttribute('aria-description');
  }

  function stopPointer() {
    const pointerId = activePointer?.id;
    activePointer = null;
    if (pointerId != null && grid?.hasPointerCapture(pointerId)) grid.releasePointerCapture(pointerId);
  }

  function printNewLink(link) {
    const ink = String(chainProgress.inks[link]);
    state.found[link].forEach((index, step) => {
      const layer = cells[index].querySelector('.sj-impressions');
      layer.classList.add('sj-print-path');
      layer.dataset.ink = ink;
      layer.style.setProperty('--sj-print-delay', Math.min(7, step) * 32 + 'ms');
    });
    frame.querySelectorAll(`.sj-noun-marks [data-ink="${ink}"], .sj-fragment-link[data-ink="${ink}"]`)
      .forEach(mark => mark.classList.add('sj-print-link'));
  }

  function update() {
    const target = targetWord();
    let newLink = -1;
    // Keep the touched grid mounted until release, even when this stroke completes the board.
    if (target >= 0 && state.pair.length === 2 && !activePointer?.moved) {
      clock?.move();
      if (target === targetPair()) {
        newLink = target;
        state.found[target] = [...state.path];
        write(answerKeys[target], JSON.stringify({ signature: state.signature, path: state.found[target] }));
        if (state.found.every(Boolean)) { clearInterval(tick); clock?.finish(); }
        state.path = [];
        state.pair = [];
        state.hintTarget = -1;
        stopPointer();
        notice = '';
        if (state.found.every(Boolean)) {
          finishing = true;
          save();
          onMilestone?.('completed');
          options.onFind?.(true);
          // Chrome dispatches touchend after pointerup. Keep their original target for both.
          requestAnimationFrame(() => {
            if (finishing && frame.isConnected) showResult(frame, resultOptions(), state.found, false, true);
          });
          return;
        }
      } else {
        state.pair = [];
        state.hintTarget = -1;
        notice = 'Zkus jinou dvojici.';
      }
    }
    save();
    paint();
    if (newLink >= 0) {
      if (spojkyMotionAllowed()) printNewLink(newLink);
      options.onFind?.(false);
    }
  }

  function chooseCard(n) {
    notice = '';
    state.hintTarget = -1;
    if (state.pair.includes(n)) state.pair = state.pair.filter(i => i !== n);
    else state.pair = state.pair.length === 2 ? [n] : [...state.pair, n];
    if (state.found[targetPair()]) {
      state.pair = [];
      notice = 'Tuhle dvojici už máš. Vyber jinou.';
    }
    update();
  }

  function tapCell(i) {
    const step = state.path.indexOf(i);
    const end = state.path.at(-1);
    notice = '';
    if (i === end) state.path.pop();
    else if (step >= 0) state.path.length = step + 1;
    else if (end != null && neighbors(end, i, cols) && targetWord() < 0) state.path.push(i);
    else state.path = [i];
    update();
  }

  function extendDrag(i) {
    const end = state.path.at(-1);
    if (i === end) return;
    if (i === state.path.at(-2)) state.path.pop();
    else if (neighbors(end, i, cols) && !state.path.includes(i) && targetWord() < 0) state.path.push(i);
    else return;
    notice = '';
    update();
  }

  function clearPath() {
    if (!state.path.length) return;
    state.path = [];
    state.hintTarget = -1;
    notice = '';
    update();
  }

  function clickOutside(event) {
    if (!grid?.isConnected || !state.path.length || event.button !== 0) return;
    if (grid.contains(event.target) || event.target.closest?.('button, a, input, select, textarea, summary, dialog, [role="button"]')) return;
    clearPath();
  }

  function askHint() {
    const ready = targetWord();
    const pair = targetPair();
    // A single selected card already expresses intent. Keep it if a link remains.
    const related = state.found.findIndex((path, i) => !path && state.pair.length === 1
      && (i === state.pair[0] || i + 1 === state.pair[0]));
    const target = ready >= 0 ? ready : pair >= 0 && !state.found[pair] ? pair
      : related >= 0 ? related : state.found.findIndex(path => !path);
    if (target < 0) return;
    notice = '';
    const hintPath = board.answers[target].path;
    if (ready < 0 && !state.path.every((i, step) => i === hintPath[step])) state.path = [];
    state.pair = [target, target + 1];
    state.hints[target] = Math.min(3, state.hints[target] + 1);
    state.hintTarget = target;
    update();
  }

  function hitAt(x, y) {
    const hit = document.elementFromPoint(x, y)?.closest('[data-cell]');
    return hit && grid.contains(hit) ? Number(hit.dataset.cell) : -1;
  }

  function traceTo(x, y) {
    if (!activePointer) return;
    if (!activePointer.moved) {
      if (Math.hypot(x - activePointer.x, y - activePointer.y) < 8) return;
      // A continuous stroke starts at this press, even beside an older tapped word.
      activePointer.moved = true;
      state.path = [activePointer.start];
      notice = '';
      update();
    }
    const { x: fromX, y: fromY } = activePointer;
    const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, y - fromY) / 10));
    for (let s = 1; s <= steps && activePointer; s++) {
      const index = hitAt(fromX + (x - fromX) * s / steps, fromY + (y - fromY) * s / steps);
      if (index >= 0 && index !== activePointer.last) {
        activePointer.last = index;
        extendDrag(index);
      }
    }
    if (activePointer) { activePointer.x = x; activePointer.y = y; }
  }

  function bindGrid() {
    grid.addEventListener('pointerdown', event => {
      if (activePointer || event.isPrimary === false || event.button !== 0) return;
      // Touch target adjustment can redirect a tap in the gutter to a nearby letter.
      const i = hitAt(event.clientX, event.clientY);
      if (i < 0) { clearPath(); return; }
      if (cells[i].disabled) return;
      event.preventDefault();
      activePointer = { id: event.pointerId, x: event.clientX, y: event.clientY, start: i, last: i, moved: false };
      grid.setPointerCapture(event.pointerId);
      if (!state.path.length) paintCells(cells, state.found, [i], -1, true);
    });
    grid.addEventListener('pointermove', event => {
      if (activePointer?.id === event.pointerId) traceTo(event.clientX, event.clientY);
    });
    grid.addEventListener('pointerup', event => {
      if (activePointer?.id !== event.pointerId) return;
      traceTo(event.clientX, event.clientY);
      if (!activePointer) return;
      const { moved, start } = activePointer;
      stopPointer();
      if (!moved) tapCell(start);
      else if (targetWord() >= 0) update();
      else {
        if (state.path.length >= 2 && !state.found[matchingWord()]) clock?.move();
        notice = state.found[matchingWord()] ? duplicateMessage : 'Zkus jinou cestu.';
        state.path = [];
        update();
      }
    });
    for (const name of ['pointercancel', 'lostpointercapture']) grid.addEventListener(name, event => {
      if (activePointer?.id !== event.pointerId) return;
      const { moved } = activePointer;
      activePointer = null;
      if (moved) clearPath();
      else paint();
    });
    grid.addEventListener('click', event => {
      // Keyboard and assistive clicks have no pointer gesture to handle them.
      const cell = event.target.closest('[data-cell]');
      if (nonPointerClick(event) && cell && !cell.disabled) tapCell(Number(cell.dataset.cell));
    });
    grid.addEventListener('keydown', event => {
      const delta = { ArrowUp: -cols, ArrowDown: cols, ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!delta) return;
      event.preventDefault();
      const i = Number(event.target.dataset.cell);
      const next = i + delta;
      if (cells[next] && !cells[next].disabled && neighbors(i, next, cols)) cells[next].focus();
    });
  }

  function showGame() {
    finishing = false;
    previousFinds = null;
    dialog?.close();
    frame.replaceChildren();
    const firstStart = !state.started;
    state.started = true;
    save();
    if (firstStart) onMilestone?.('started');
    const sheet = el('section', 'sj-sheet sj-playing');
    const screen = frame.closest('#screen-spojky');
    if (screen) screen.scrollTop = 0;
    playSheet = sheet;
    const header = heading('Spojky', week);
    const grade = difficultyLabel(board);
    if (grade) {
      const label = el('span', 'sj-grade', grade);
      label.dataset.difficulty = board.difficulty;
      header.append(label);
    }
    const birds = el('img', 'sj-birds');
    birds.alt = '';
    birds.src = new URL('./ptacci-v1.webp', import.meta.url).href;
    header.append(birds);
    const tally = el('div', 'sj-count');
    const counter = el('strong', 'sj-count-text');
    counter.setAttribute('role', 'status');
    const track = el('span', 'sj-progress-track');
    track.setAttribute('aria-hidden', 'true');
    board.answers.forEach(() => track.append(el('span', 'sj-progress-slot')));
    tally.append(counter, track);
    header.append(tally);
    const content = el('div', 'sj-play-layout');
    const cardArea = el('div', 'sj-card-area');
    const prompt = taskPrompt();
    const nouns = el('div', 'sj-nouns');
    nouns.setAttribute('role', 'group');
    nouns.setAttribute('aria-label', 'Kartičky k propojení. Můžeš začít slovem v mřížce nebo výběrem dvou kartiček.');
    cards = board.shuffle.map(i => {
      const card = button('sj-noun');
      card.dataset.card = String(i);
      const marks = el('span', 'sj-noun-marks');
      marks.setAttribute('aria-hidden', 'true');
      card.append(el('span', 'sj-noun-name', board.chain[i]), marks);
      nouns.append(card);
      return card;
    });
    bindTaps(nouns, '[data-card]', card => chooseCard(Number(card.dataset.card)));
    cardArea.append(prompt.box, nouns);
    const field = gridFor(board, true);
    ({ grid, cells } = field);
    const moves = el('div', 'sj-moves');
    clue = el('p', 'sj-clue');
    clue.setAttribute('role', 'status');
    const buttons = el('div', 'sj-actions');
    hints = button('sj-hint', null, askHint);
    if (hintImage) {
      const art = el('img', 'sj-hint-art');
      art.alt = '';
      art.addEventListener('error', () => art.remove(), { once: true });
      art.src = hintImage;
      hints.append(art);
    }
    hints.append(el('span', '', 'Nápověda'));
    clear = button('sj-clear', '', () => {
      if (state.path.length) state.path = [];
      else state.pair = [];
      state.hintTarget = -1;
      notice = '';
      update();
    });
    buttons.append(hints, clear);
    moves.append(clue, buttons);
    const fragments = el('div', 'sj-fragments');
    fragments.setAttribute('role', 'region');
    fragments.setAttribute('aria-label', 'Objevené části řetězu');
    chainProgress = { cards, counter, track, area: cardArea, prompt, groups: fragments, inks: field.inks };
    content.append(cardArea, field.tray, moves, fragments);
    sheet.append(header, content);
    let resumeAfterRules = false;
    const navigation = topRow(onBack, () => {
      resumeAfterRules = !suspended;
      coverBoard();
      dialog.showModal();
    });
    frame.append(navigation, sheet);
    dialog = rulesDialog(frame, () => showTutorial(true));
    const rules = dialog;
    rules.addEventListener('close', () => {
      if (rules.isConnected && resumeAfterRules && !document.hidden) revealBoard(!firstStart);
    });
    if (clock) {
      clockGroup = el('div', 'sj-clock-group');
      clockControl = button('sj-clock-control', 'Pauza', () => coverBoard(true));
      clockControl.setAttribute('aria-label', 'Pozastavit Spojky');
      clockText = el('span', 'sj-clock-time');
      clockText.setAttribute('role', 'timer');
      clockText.setAttribute('aria-label', 'Čas hry');
      clockGroup.append(clockText, clockControl);
      navigation.insertBefore(clockGroup, navigation.lastElementChild);
      pauseSheet = el('section', 'sj-sheet sj-pause-sheet');
      pauseSheet.setAttribute('aria-label', 'Pauza');
      resumeButton = button('sj-primary', 'Pokračovat', () => revealBoard(!firstStart, true));
      pauseSheet.append(el('h2', '', 'Hra je pozastavená'), resumeButton);
      frame.append(pauseSheet);
      if (document.hidden) coverBoard();
      else revealBoard(!firstStart);
    }
    bindGrid();
    paint();
    header.querySelector('h1').focus({ preventScroll: true });
  }

  function showTutorial(replay = false) {
    suspendClock();
    stopPointer();
    frame.replaceChildren();
    function resume() {
      tutorial.destroy();
      tutorial = null;
      state = loadState(board, storageScope);
      if (state.found.every(Boolean)) display();
      else showGame();
      if (replay) frame.querySelector('.sj-rules-button')?.focus({ preventScroll: true });
    }
    tutorial = openTutorial(frame, { onPlay: resume, onBack: replay ? resume : onBack, replay, storageScope });
  }

  function display() {
    if (state.found.every(Boolean)) { suspendClock(); finishing = true; showResult(frame, resultOptions(), state.found, false); }
    else if (state.started || read(storageKey('tutorial.v2', storageScope))) showGame();
    else showTutorial();
  }

  function storageChange(event) {
    if (event.key === clockKey) {
      if (clock?.running && !clock.owns()) coverBoard(!document.hidden);
      return;
    }
    if (event.key !== null && event.key !== draftKey && !answerKeys.includes(event.key)) return;
    const latest = loadState(board, storageScope);
    if (event.remote && (latest.found.some((p, i) => p && !state.found[i]) || latest.hints.some((n, i) => n > state.hints[i]))) {
      // A time measured on this device cannot stand for an earlier unsynced find.
      clock?.noteRemoteProgress();
    }
    lastHints = latest.hints.join();
    if (tutorial && event.remote && latest.started) {
      tutorial.destroy();
      tutorial = null;
      state = latest;
      lastProgress = progressOf(state);
      display();
      return;
    }
    if (tutorial) {
      state = latest;
      lastProgress = progressOf(state);
      onProgress?.(lastProgress);
      return;
    }
    if (!latest.started && event.newValue === null) { stopPointer(); onBack(); return; }
    if (finishing && latest.found.every(Boolean)) return;
    // Finish the local stroke even when the other tab is busy selecting letters.
    if (activePointer && !latest.found.every(Boolean)) { state.found = latest.found; state.hints = latest.hints; }
    else { stopPointer(); state = latest; }
    lastProgress = progressOf(state);
    onProgress?.(lastProgress);
    notice = '';
    if (!state.started || finishing || state.found.every(Boolean) || !grid?.isConnected) display();
    else paint();
  }

  display();
  window.addEventListener('storage', storageChange);
  document.addEventListener('click', clickOutside);
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', coverBoard);
  return { refreshProgress: () => storageChange({ key: draftKey, remote: true }), destroy() {
    suspendClock();
    stopPointer();
    tutorial?.destroy();
    dialog?.close();
    window.removeEventListener('storage', storageChange);
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', coverBoard);
    document.removeEventListener('click', clickOutside);
    frame.remove();
  } };
}
