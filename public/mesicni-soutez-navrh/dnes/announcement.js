// The direct preview uses the same Today shell and controls as an ordinary visit.
const dismissalKey = 'proplet.monthly.december-editions.announcement.preview';
const queryKey = 'mesicniNovinka';
const context = new URL(location.href);
const replay = context.searchParams.get(queryKey) === 'ukazat';
if (replay) {
  context.searchParams.set(queryKey, '1');
  history.replaceState(history.state, '', context);
}
const remember = () => { try { localStorage.setItem(dismissalKey, '1'); } catch { /* Optional on restricted browsers. */ } };
let dismissed = false;
try {
  if (replay) localStorage.removeItem(dismissalKey);
  else dismissed = localStorage.getItem(dismissalKey) === '1';
} catch { /* The notice works for this visit. */ }

function mount(root) {
  if (dismissed || root.querySelector('#monthlyDecemberNotice')) return;
  const card = document.createElement('aside');
  card.id = 'monthlyDecemberNotice';
  card.className = 'monthly-announcement';
  card.setAttribute('aria-labelledby', 'monthlyDecemberNoticeTitle');
  card.innerHTML = `
    <img class="mc-art" width="80" height="80" src="/rewards/monthly/2026-12/king-v1.webp" alt="">
    <h2 class="mc-title" id="monthlyDecemberNoticeTitle">Prosincová soutěž</h2>
    <button class="mc-dismiss" type="button" aria-label="Zavřít oznámení o měsíční soutěži"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    <p class="mc-copy">Od pondělí 14. prosince ti každá nová Tajenka přidá <b>20 bodů</b>, <span>Spojky&nbsp;<b>35</b></span> a <span>Extra&nbsp;<b>45</b></span>. Dosavadní body ti zůstávají.</p>
    <a class="mc-action" href="/mesicni-soutez-navrh/">Prohlédnout soutěž</a>`;
  card.querySelector('.mc-dismiss').addEventListener('click', () => {
    const nextFocus = root.querySelector('[data-os-key="team"]') || root.querySelector('.os-grid button');
    dismissed = true; remember(); card.remove();
    nextFocus?.focus({ preventScroll: true });
  });
  card.querySelector('.mc-action').addEventListener('click', () => {
    dismissed = true; remember();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && dismissed) card.remove();
  });
  root.append(card);
  // Only the explicit preview entry scrolls to the example. Opening Today normally never moves the viewport.
  if (replay) requestAnimationFrame(() => { if (card.isConnected) card.scrollIntoView({ behavior: 'instant', block: 'center' }); });
}
if (!dismissed) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('./announcement.css', import.meta.url).href;
  const styleReady = new Promise(resolve => {
    style.onload = resolve;
    style.onerror = resolve;
  });
  document.head.append(style);
  const today = document.querySelector('#screen-daily');
  const render = () => {
    const root = today?.querySelector('#oneScreenToday');
    if (!root || !root.querySelector('.os-grid button')) return false;
    mount(root);
    return true;
  };
  await styleReady;
  if (today && !render()) {
    const observer = new MutationObserver(() => { if (render()) observer.disconnect(); });
    observer.observe(today, { childList: true, subtree: true });
  }
}
