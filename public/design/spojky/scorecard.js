import { bindTaps } from './ink.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const usable = value => Number.isFinite(value) && value >= 0;
const clockText = ms => {
  if (!usable(ms)) return '—';
  if (window.fmtTime) return window.fmtTime(ms);
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
};
const countLabel = (n, one, few, many) => n + ' ' + (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

function scoreRow(row) {
  const item = element('li', 'sj-place');
  if (row.isMe) item.classList.add('sj-own-place');
  const rank = element('span', 'sj-place-number', row.rank + '.');
  const player = element('span', 'sj-place-player');
  const avatar = row.avatar && window.PropletOrganic?.avatarNode(row.avatar);
  if (avatar) {
    avatar.setAttribute('aria-hidden', 'true');
    avatar.classList.add('sj-place-avatar');
    player.append(avatar);
  }
  player.append(element('span', 'sj-place-name', row.name));
  if (row.isMe && row.name !== 'Ty') player.append(element('span', 'sj-place-you', 'Ty'));
  item.append(rank, player, element('span', 'sj-place-time', clockText(row.elapsedMs)));
  return item;
}

function standingsPanel({ onRetryStandings, onMoreStandings }) {
  const section = element('section', 'sj-rank-sheet');
  const head = element('div', 'sj-rank-heading');
  const title = element('h2', '', 'Pořadí této desky');
  const count = element('span', 'sj-field-size');
  head.append(title, count);
  const note = element('p', 'sj-rank-note');
  note.setAttribute('aria-live', 'polite');
  const rows = element('ol', 'sj-places');
  rows.setAttribute('aria-label', 'Časy hráčů');
  const tail = element('div', 'sj-rank-foot');
  const controls = element('div', 'sj-rank-controls');
  const retry = element('button', 'sj-rank-control', 'Zkusit znovu');
  const more = element('button', 'sj-rank-control', 'Další umístění');
  const less = element('button', 'sj-rank-control', 'Zobrazit méně');
  for (const control of [retry, more, less]) control.type = 'button';
  const tieNote = element('p', 'sj-tie-note', 'Při stejném čase rozhoduje počet nápověd a pak počet tahů.');
  controls.append(retry, more, less);
  tail.append(controls, tieNote);
  section.append(head, rows, note, tail);
  let expanded = false;
  let current;
  let lastNote = '';

  function render(standings, rankNote = '') {
    current = standings;
    lastNote = rankNote;
    rows.replaceChildren();
    count.textContent = '';
    title.textContent = standings?.preview ? 'Ukázkové pořadí' : 'Pořadí této desky';
    const status = standings?.status || 'loading';
    retry.hidden = status !== 'error' || !onRetryStandings;
    more.hidden = less.hidden = tieNote.hidden = true;
    if (status !== 'ready') {
      const messages = { loading: 'Načítám pořadí…', offline: 'Pořadí se načte po připojení.', error: 'Pořadí se nepodařilo načíst.' };
      note.textContent = messages[status] || messages.error;
    } else {
      const all = standings.rows || [];
      const total = standings.total ?? all.length;
      count.textContent = total ? countLabel(total, 'hráč', 'hráči', 'hráčů') : '';
      const shown = expanded ? all : all.slice(0, 3);
      const mine = standings.mine || all.find(row => row.isMe);
      for (const row of shown) rows.append(scoreRow(row));
      if (mine && !shown.some(row => row.isMe)) {
        const ownRow = scoreRow({ ...mine, isMe: true });
        if (shown.length && mine.rank > shown.at(-1).rank + 1) ownRow.classList.add('sj-place-apart');
        rows.append(ownRow);
      }
      const empty = rows.childElementCount ? '' : 'Na první soutěžní čas se ještě čeká.';
      note.textContent = [empty, rankNote].filter(Boolean).join(' ');
      const canFetch = Number.isInteger(standings.nextOffset) && onMoreStandings;
      more.hidden = !canFetch && (expanded || all.length <= 3);
      more.disabled = standings.moreStatus === 'loading';
      more.textContent = more.disabled ? 'Načítám další…' : standings.moreStatus === 'error' ? 'Zkusit načíst další' : 'Další umístění';
      less.hidden = !expanded || all.length <= 3;
      tieNote.hidden = !all.some((row, i) => i && Math.floor(row.elapsedMs / 1000) === Math.floor(all[i - 1].elapsedMs / 1000));
    }
    note.hidden = !note.textContent;
    rows.hidden = !rows.childElementCount;
    controls.hidden = retry.hidden && more.hidden && less.hidden;
    tail.hidden = controls.hidden && tieNote.hidden;
  }
  bindTaps(controls, 'button', target => {
    if (target === retry) return onRetryStandings?.();
    if (target === less) {
      expanded = false;
      render(current, lastNote);
      more.focus({ preventScroll: true });
    } else if (target === more && !more.disabled) {
      const hasHiddenRows = !expanded && current.rows.length > 3;
      expanded = true;
      if (hasHiddenRows) {
        render(current, lastNote);
        if (more.hidden) less.focus({ preventScroll: true });
      } else onMoreStandings?.();
    }
  });
  return { section, render };
}

function metricsPanel(stats) {
  const panel = element('div', 'sj-score-metrics');
  const statsList = element('dl', 'sj-score-numbers');
  const fields = [['Čas', 'sj-score-time'], ['Tahy', ''], ['Nápovědy', '']].map(([label, cls]) => {
    const group = element('div', cls);
    const value = element('dd');
    group.append(element('dt', '', label), value);
    statsList.append(group);
    return value;
  });
  const historical = element('p', 'sj-history-note', 'Čas a počet tahů se u tohoto dohrání neuložily.');
  panel.append(statsList, historical);
  function render(mine) {
    const timed = usable(mine?.elapsedMs) ? mine : stats;
    const values = [timed?.elapsedMs, timed?.moves, timed?.hintsUsed ?? timed?.hints];
    historical.hidden = usable(values[0]) || !stats?.legacy;
    statsList.hidden = !usable(values[0]) && !usable(values[1]);
    fields.forEach((field, i) => {
      field.textContent = i === 0 ? clockText(values[i]) : usable(values[i]) ? String(values[i]) : '—';
    });
    panel.hidden = historical.hidden && statsList.hidden;
  }
  return { panel, render };
}

export function mountScorecard(sheet, { header, spread, found, resultActions, week, stats, firstFinish, nextLabel }) {
  sheet.classList.add('sj-scorecard', 'sj-connected-result');
  const main = element('div', 'sj-score-main');
  const crest = element('div', 'sj-score-crest');
  crest.setAttribute('aria-hidden', 'true');
  const paper = element('span', 'sj-seal-paper');
  const mark = element('img', 'sj-result-mark');
  mark.src = new URL('./spojky-print.svg', import.meta.url).href;
  mark.alt = '';
  paper.append(mark);
  crest.append(paper);
  header.prepend(crest);
  const imprint = element('div', 'sj-score-imprint');
  if (week) imprint.append(element('span', 'sj-edition-line', week + '. vydání Spojek'));
  const reward = element('span', 'sj-score-reward');
  reward.setAttribute('aria-live', 'polite');
  imprint.append(reward);
  const notice = element('p', 'sj-result-notice');
  notice.setAttribute('aria-live', 'polite');
  header.append(imprint);
  const metrics = metricsPanel(stats);
  const ranking = standingsPanel(resultActions);
  const actions = element('div', 'sj-score-actions');
  const primary = element('button', 'sj-primary');
  primary.type = 'button';
  const share = element('button', 'sj-share-result', 'Sdílet');
  share.type = 'button';
  share.setAttribute('aria-label', 'Sdílet výsledek Spojek');
  actions.append(primary, share);
  main.append(header, metrics.panel, notice, actions);
  const grid = element('div', 'sj-score-layout');
  grid.append(main, ranking.section);
  const solution = element('details', 'sj-solution');
  const summary = element('summary', 'sj-solution-title', 'Vyřešený řetěz');
  solution.append(summary, spread);
  sheet.append(grid, solution);
  if (nextLabel) sheet.append(element('p', 'sj-next-week', nextLabel));

  let state = {};
  function update(patch) {
    state = { ...state, ...patch };
    if (Object.hasOwn(patch, 'primaryLabel')) primary.textContent = state.primaryLabel;
    if (Object.hasOwn(patch, 'xpLabel') || Object.hasOwn(patch, 'notice') || Object.hasOwn(patch, 'firstAward')) {
      // The XP callback publishes a fresh receipt, so an earlier pending notice is cleared.
      reward.replaceChildren();
      if (patch.xpLabel) reward.append(element('span', (patch.firstAward ?? firstFinish) ? 'xp-sticker' : 'sj-result-receipt', patch.xpLabel));
      notice.textContent = patch.notice || '';
    }
    notice.hidden = !notice.textContent;
    if (!state.standings || Object.hasOwn(patch, 'standings') || Object.hasOwn(patch, 'rankNote')) {
      ranking.render(state.standings, state.rankNote);
    }
    metrics.render(state.standings?.mine);
  }
  bindTaps(actions, 'button', target => {
    if (target === primary) resultActions.onPrimary();
    else resultActions.onShare?.(stats, state.standings);
  });
  update(resultActions.onResult(firstFinish, update, found, stats));
}
