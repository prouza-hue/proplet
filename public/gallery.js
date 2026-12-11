(() => {
  const dialog = document.querySelector('#award-detail');
  let opener;
  document.addEventListener('click', event => {
    const button = event.target.closest('.art');
    if (!button) return;
    opener = button;
    const card = opener.closest('.award');
    const original = card.querySelector('img');
    const enlarged = dialog.querySelector('img');
    dialog.className = card.closest('.month').dataset.season;
    enlarged.src = original.src;
    enlarged.alt = original.alt;
    dialog.querySelector('h3').textContent = card.querySelector('h3').textContent;
    dialog.querySelector('.rank').textContent = card.querySelector('.rank').textContent;
    dialog.querySelector('q').textContent = card.querySelector('q').textContent;
    dialog.showModal();
  });
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => opener?.focus({preventScroll:true}));
})();
