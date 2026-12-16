// Presentation only. The caller owns the challenge, navigation and focus trap.
(() => {
  'use strict';
  const avatars = ['/assets/avatars/referral-jezek.webp','/assets/avatars/referral-liska.webp'];
  const friend = player => player.avatar === 1 ? 'Liška' : 'Ježek';
  const timeKnown = player => Number.isFinite(player.elapsedMs) && player.elapsedMs > 0;
  const seconds = player => Math.floor(player.elapsedMs / 1000);
  const word = player => typeof player.word === 'string'
    ? player.word.trim().normalize('NFC').toLocaleUpperCase('cs-CZ') : '';

  function node(tag, name, text) {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function button(id, name, text, callback) {
    const el = node('button',name,text);
    el.type = 'button';
    el.id = id;
    el.addEventListener('click',callback);
    return el;
  }

  function playerColumn(player, label, first) {
    const column = node('div','friend-player');
    const name = node('div','friend-name',label);
    const image = node('img');
    image.alt = '';
    image.src = avatars[player.avatar === 1 ? 1 : 0];
    image.width = image.height = 38;
    name.prepend(image);
    column.append(name);
    if (first) {
      const tile = node('strong','friend-word',first);
      if (first.length > 5) tile.classList.add('friend-long');
      column.append(tile);
    }
    if (player.calm || timeKnown(player)) {
      column.append(node('b','friend-time',player.calm ? 'Klid' : fmtTime(player.elapsedMs)));
    }
    if (Number.isInteger(player.moves) && player.moves > 0) {
      column.append(node('span',null,countCz(player.moves,'tah','tahy','tahů')));
    }
    if (Number.isInteger(player.hints) && player.hints >= 0) {
      column.append(node('span',null,player.hints
        ? countCz(player.hints,'nápověda','nápovědy','nápověd') : 'Bez nápovědy'));
    }
    return column;
  }

  function comparison(mine, other) {
    // Compare the same whole seconds the players see. Different use of help
    // or an interrupted clock leaves two personal results without a verdict.
    if (mine.calm || other.calm || mine.interrupted || other.interrupted ||
        !timeKnown(mine) || !timeKnown(other) ||
        !Number.isInteger(mine.hints) || mine.hints !== other.hints) return '';
    const delta = seconds(mine) - seconds(other);
    if (delta) {
      const diff = Math.abs(delta);
      const parts = [];
      if (diff >= 60) parts.push(Math.floor(diff / 60) + ' min');
      if (diff % 60) parts.push(diff % 60 + ' s');
      return (delta < 0 ? 'Máš' : friend(other) + ' má') + ' náskok ' + parts.join(' ') + '.';
    }
    if (!(mine.moves > 0 && other.moves > 0)) return '';
    const moves = mine.moves - other.moves;
    if (!moves) return 'Stejný čas i počet tahů!';
    return 'Stejný čas. ' + (moves < 0 ? 'Máš' : friend(other) + ' má') +
      ' o ' + countCz(Math.abs(moves),'tah','tahy','tahů') + ' méně.';
  }

  function render(container,{mine,other,canReply,canRematch,onReply,onRematch,onContinue}) {
    const first = word(mine), second = word(other);
    const both = Boolean(first && second);
    const same = both && first === second;
    const title = node('h2',null,same ? 'První slovo máte stejné!'
      : both ? 'Každý jinudy, oba v cíli!' : 'Oba máte hotovo!');
    title.id = 'friendTitle';
    title.tabIndex = -1;
    const close = button('friendClose','modal-close','×',onContinue);
    close.setAttribute('aria-label','Zavřít porovnání');
    container.replaceChildren(close,title);
    if (!same) {
      container.append(node('p','friend-note',both
        ? 'Tohle jsou vaše první slova.' : 'První slova tentokrát chybí.'));
    }
    const results = node('div','friend-pair');
    const self = playerColumn(mine,'Ty',both ? first : '');
    const peer = playerColumn(other,friend(other),both ? second : '');
    self.setAttribute('data-friend-mine','');
    peer.setAttribute('data-friend-other','');
    results.append(self,peer);
    container.append(results);
    const verdict = comparison(mine,other);
    if (verdict) container.append(node('p','friend-note friend-delta',verdict));
    if (canRematch) container.append(button('friendRematch','primary-btn big','Ještě jedno kolo',onRematch));
    const actions = node('div','friend-actions');
    if (canReply) actions.append(button('friendReply','text-btn','Odpovědět',onReply));
    actions.append(button('friendContinue','text-btn','Pokračovat',onContinue));
    container.append(actions);
    container.scrollTop = 0;
  }

  window.PropletFriendView = {render};
})();
