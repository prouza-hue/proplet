import { bindTaps, gridFor, nonPointerClick, paintCells } from './ink.js';

// The first find runs left to right. The second turns twice and reuses its Z.
const example = {
  rows: ['EJAK', 'ZUBY', 'DECO'],
  chain: ['Hřeben', 'Zip', 'Šachy'],
  answers: [
    { word: 'ZUBY', path: [4, 5, 6, 7] },
    { word: 'JEZDEC', path: [1, 0, 4, 8, 9, 10] },
  ],
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  if (tag === 'button') node.type = 'button';
  return node;
}

const width = example.rows[0].length;
const letters = example.rows.join('');
const [teeth] = example.answers;
const adjacent = (a, b) => Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width)) === 1;
const spell = path => path.map(i => letters[i]).join('');

// Only the next action is live. A completed word uses the same ink as its path.
export function taskPrompt() {
  const box = element('div', 'sj-task');
  const line = element('p', 'sj-instruction');
  const trail = element('span', 'sj-spelling');
  trail.setAttribute('aria-hidden', 'true');
  trail.hidden = true;
  line.setAttribute('role', 'status');
  line.setAttribute('aria-atomic', 'true');
  box.append(line, trail);
  function show(before, word = '', after = '') {
    trail.hidden = true;
    line.hidden = false;
    if (line.textContent === before + word + after) return;
    if (word) line.replaceChildren(before, element('strong', 'sj-key', word), after);
    else line.textContent = before;
  }
  function match(word, count, retry = false) {
    if (retry) show('Ke slovu ', word, ' zkus jinou dvojici.');
    else if (count) show('Ke slovu ', word, ' přidej druhou kartičku.');
    else show('Vyber dvě kartičky ke slovu ', word, '.');
  }
  function trace(word) {
    line.hidden = true;
    trail.hidden = false;
    trail.textContent = word;
    if (word.length > 10) trail.scrollLeft = trail.scrollWidth;
  }
  return { box, show, match, trace };
}

export function mountTutorial(root, { onPlay, onBack, replay = false }) {
  const screen = element('section', 'sj-tutorial');
  const sheet = element('div', 'sj-sheet sj-lesson');
  const nav = element('div', 'sj-top');
  const back = element('button', 'sj-back', replay ? 'Zpět do hry' : 'Domů');
  back.prepend(element('span', 'sj-back-arrow'));
  const skip = element('button', 'sj-lesson-skip', 'Hrát rovnou');
  nav.append(back);
  if (!replay) nav.append(skip);

  const title = element('h1', 'sj-title', 'Jak na Spojky');
  title.tabIndex = -1;
  const header = element('header', 'sj-heading');
  const birds = element('img', 'sj-birds');
  birds.alt = '';
  birds.src = new URL('./ptacci-v1.webp', import.meta.url).href;
  header.append(title, birds);
  const exercise = element('div', 'sj-lesson-exercise');
  const task = element('div', 'sj-lesson-task');
  const prompt = taskPrompt();
  const strip = element('div', 'sj-nouns sj-lesson-chain');
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Kartičky k propojení');
  const cards = example.chain.map(text => element('button', 'sj-noun sj-lesson-noun', text));
  strip.append(...cards);
  const solved = element('div', 'sj-lesson-solved');
  const { tray, grid, cells } = gridFor(example, true);
  task.append(prompt.box, strip);
  grid.setAttribute('aria-label', 'Cvičná mřížka. Spojuj písmena přes společnou stranu.');
  const actions = element('div', 'sj-lesson-actions');
  const hint = element('button', 'sj-lesson-hint', 'Nápověda');
  const clear = element('button', 'sj-clear', 'Zrušit tah');
  const finish = element('button', 'sj-primary', replay ? 'Zpět do hry' : 'Jdu hrát');
  actions.append(hint, clear, finish);
  exercise.append(task, tray, actions, solved);
  sheet.append(header, exercise);
  screen.append(nav, sheet);
  root.replaceChildren(screen);
  const host = root.closest('#screen-spojky');
  if (host) host.scrollTop = 0;

  const found = [null, null];
  let step = 0;
  let pair = [];
  let path = [];
  let pointer = null;
  let hintLevel = 0;
  let note = '';
  let exited = false;

  const done = () => step === example.answers.length;
  const selected = () => pair.includes(step) && pair.includes(step + 1);
  const missing = () => [step, step + 1].filter(i => !pair.includes(i));
  const ready = () => !done() && spell(path) === example.answers[step].word;
  const prefix = () => path.every((i, n) => i === example.answers[step].path[n]);

  function leave(callback) {
    if (exited) return;
    exited = true;
    callback();
  }
  const play = () => leave(onPlay);
  const onPress = new Map([
    [back, () => leave(onBack)], [skip, play], [finish, play], [clear, clearPath], [hint, giveHint],
    ...cards.map((card, i) => [card, () => chooseCard(i)]),
  ]);
  bindTaps(screen, 'button:not(.sj-cell)', control => {
    if (!exited && !pointer && !control.disabled) onPress.get(control)();
  });

  function guidance() {
    if (done()) return prompt.show('Výborně! Ve hře spojíš čtyři kartičky třemi slovy.');
    const answer = example.answers[step].word;
    if (note) return prompt.show(note);
    if (ready()) return prompt.match(answer, pair.length);
    if (!prefix()) return prompt.show(step ? 'Zkus to znovu od J.' : 'Začni na Z a pokračuj doprava.');
    if (step && !selected() && !path.length && !hintLevel) {
      if (!pair.length) return prompt.show('Teď začni kartičkami. Vyber Zip a Šachy.');
      return prompt.show('Přidej kartičku ' + example.chain[missing()[0]] + '.');
    }
    if (!step) return prompt.show('Vyznač v mřížce slovo ', answer, ' zleva doprava.');
    if (hintLevel) return prompt.show('Vyznač slovo ', answer, ' i přes použité Z.');
    return prompt.show('Po zipu klouže, v šachu skáče do L. Začni na J.');
  }

  function paint() {
    const complete = done();
    const pick = ready() || (step === 1 && !selected() && !path.length && !hintLevel);
    cards.forEach((card, i) => {
      card.setAttribute('aria-pressed', String(pair.includes(i)));
      card.toggleAttribute('data-pick', !complete && pick && (ready() && !hintLevel ? !pair.includes(i) : missing().includes(i)));
      card.disabled = complete;
    });
    let tip = -1;
    if (!complete && !ready() && prefix() && (!step || hintLevel || (selected() && !path.length))) {
      tip = example.answers[step].path[path.length] ?? -1;
    }
    paintCells(cells, found, path, tip, true);
    if (tip >= 0 && path.length) cells[tip].setAttribute('aria-description', 'Další písmeno.');
    guidance();
    clear.hidden = !path.length || complete;
    hint.hidden = complete;
    hint.textContent = hintLevel ? 'Ukázat řešení' : 'Nápověda';
    clear.textContent = ready() ? 'Zrušit slovo' : 'Zrušit tah';
    finish.hidden = !complete;
    skip.hidden = complete;
    back.hidden = complete && replay;
    solved.hidden = step === 0;
    strip.hidden = complete;
    sheet.classList.toggle('sj-lesson-complete', complete);
    if (complete) {
      // Replace the cards in place. A touch on the last letter must not land on Play.
      task.append(solved);
      cells.forEach(cell => { cell.disabled = true; });
    }
  }

  function complete(trace) {
    const keyboard = document.activeElement?.matches(':focus-visible') && screen.contains(document.activeElement);
    const link = element('span', 'sj-fragment-link', spell(trace).toLocaleLowerCase('cs'));
    link.dataset.ink = String(step);
    if (!step) solved.append(element('span', 'sj-fragment-card', example.chain[0]));
    solved.append(link, element('span', 'sj-fragment-card', example.chain[step + 1]));
    found[step] = [...trace];
    step++;
    path = [];
    pair = [];
    hintLevel = 0;
    note = '';
    paint();
    if (keyboard) (done() ? finish : cards[step]).focus();
  }

  function checkWord(released = false) {
    const word = spell(path);
    const answer = example.answers[step];
    if (word === answer.word) {
      if (selected()) { complete(path); return; }
      note = '';
    } else if (step && word === teeth.word) {
      path = [];
      note = 'ZUBY už máš. Nové slovo začíná na J.';
    } else if (released && !prefix()) {
      path = [];
      note = step ? 'Zkus to od J. Můžeš zatáčet i přes Z.' : 'Začni na Z a pokračuj doprava.';
    }
    paint();
  }

  function chooseCard(i) {
    if (done()) return;
    if (i !== step && i !== step + 1) {
      note = step ? 'Hřeben už máš. Vyber Zip a Šachy.'
        : ready() ? 'Šachy zuby nemají. Zkus jinou kartičku.' : 'Začni na Z a pokračuj doprava.';
      paint();
      return;
    }
    pair = pair.includes(i) ? pair.filter(n => n !== i) : [...pair, i];
    note = '';
    checkWord();
  }

  function clearPath() {
    if (!path.length || done() || pointer) return;
    path = [];
    note = '';
    paint();
  }
  function giveHint() {
    if (done()) return;
    if (hintLevel) { complete(example.answers[step].path); return; }
    hintLevel = 1;
    if (!prefix()) path = [];
    if (!ready() && step) pair = [step, step + 1];
    note = '';
    if (ready()) {
      note = pair.length ? 'Přidej kartičku ' + example.chain[missing()[0]] + '.'
        : step ? 'Vyber Zip a Šachy.' : 'Vyber Hřeben a Zip.';
    } else if (!step) note = path.length ? 'Pokračuj doprava až k Y.' : 'Začni na Z a táhni doprava až k Y.';
    paint();
  }

  function tap(i) {
    if (done() || pointer) return;
    const previous = path.indexOf(i);
    const end = path.at(-1);
    note = '';
    if (end === i) path.pop();
    else if (previous >= 0) path.length = previous + 1;
    else if (end != null && adjacent(end, i) && spell(path) !== example.answers[step].word) path.push(i);
    else path = [i];
    checkWord();
  }

  function cellAt(x, y) {
    const hit = document.elementFromPoint(x, y)?.closest('[data-cell]');
    return hit && grid.contains(hit) ? Number(hit.dataset.cell) : -1;
  }

  function trace(x, y) {
    const p = pointer;
    if (!p) return;
    if (!p.moved) {
      if (Math.hypot(x - p.x, y - p.y) < 8) return;
      p.moved = true;
      path = [p.start];
      note = '';
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(x - p.x, y - p.y) / 10));
    for (let s = 1; s <= steps; s++) {
      const i = cellAt(p.x + (x - p.x) * s / steps, p.y + (y - p.y) * s / steps);
      if (i < 0 || i === p.last) continue;
      p.last = i;
      if (i === path.at(-2)) path.pop();
      else if (!ready() && adjacent(path.at(-1), i) && !path.includes(i)) path.push(i);
    }
    p.x = x;
    p.y = y;
    paint();
  }

  function release() {
    const id = pointer?.id;
    pointer = null;
    if (id != null && grid.hasPointerCapture(id)) grid.releasePointerCapture(id);
  }

  grid.addEventListener('pointerdown', event => {
    if (done() || pointer || !event.isPrimary || event.button !== 0) return;
    const start = cellAt(event.clientX, event.clientY);
    if (start < 0) { clearPath(); return; }
    pointer = { id: event.pointerId, start, last: start, moved: false, x: event.clientX, y: event.clientY };
    grid.setPointerCapture(event.pointerId);
    if (!path.length) paintCells(cells, found, [start], -1, true);
  });
  grid.addEventListener('pointermove', event => {
    if (pointer?.id === event.pointerId) trace(event.clientX, event.clientY);
  });
  grid.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    trace(event.clientX, event.clientY);
    const { moved, start } = pointer;
    release();
    if (!moved) { tap(start); return; }
    checkWord(true);
  });
  for (const name of ['pointercancel', 'lostpointercapture']) grid.addEventListener(name, event => {
    if (pointer?.id !== event.pointerId) return;
    if (pointer.moved) path = [];
    release();
    paint();
  });
  grid.addEventListener('click', event => {
    if (!nonPointerClick(event)) return;
    const cell = event.target.closest('[data-cell]');
    if (cell) tap(Number(cell.dataset.cell));
  });
  grid.addEventListener('keydown', event => {
    const offsets = { ArrowUp: -width, ArrowDown: width, ArrowLeft: -1, ArrowRight: 1 };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const i = Number(event.target.dataset.cell);
    const next = i + offsets[event.key];
    if (cells[next] && adjacent(i, next)) cells[next].focus();
  });
  function clickOutside(event) {
    if (exited || event.button !== 0 || grid.contains(event.target)) return;
    if (!event.target.closest?.('button, a, input, select, textarea, summary, dialog, [role="button"]')) clearPath();
  }
  document.addEventListener('click', clickOutside);
  paint();
  title.focus({ preventScroll: true });
  return {
    destroy() {
      exited = true;
      document.removeEventListener('click', clickOutside);
      release();
      screen.remove();
    },
  };
}
