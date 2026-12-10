// Loaded only for the explicit playtest link on the isolated results preview.
let entry;

export function prepareScorePlaytest() {
  if (window.PROPLET_SPOJKY_SCORE_PREVIEW !== true) return Promise.resolve(false);
  if (window.getProfile?.()?.token) return Promise.resolve(true);
  if (!entry) entry = chooseProfile().finally(() => { entry = null; });
  return entry;
}

function chooseProfile() {
  const dialog = document.createElement('dialog');
  dialog.className = 'sj-game sj-dialog';
  dialog.setAttribute('aria-labelledby', 'spojkyPlaytestTitle');
  dialog.innerHTML = `<div class="sj-dialog-copy">
    <h2 id="spojkyPlaytestTitle">Vyzkoušet Spojky na čas</h2>
    <p>Vytvoříme Ti testovací přezdívku. Po dohrání uvidíš svůj čas vedle dalších výsledků z náhledu.</p>
    <p class="sj-playtest-status" role="status" hidden></p>
    <div class="sj-rule-actions"><button class="sj-primary" type="button">Hrát na čas</button><button type="button" class="sj-try-tutorial">Zpět na Dnes</button></div>
  </div>`;
  const start = dialog.querySelector('.sj-primary');
  const cancel = dialog.querySelector('.sj-try-tutorial');
  const status = dialog.querySelector('[role=status]');
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'play');
    }, { once: true });
    dialog.addEventListener('cancel', event => { if (start.disabled) event.preventDefault(); });
    cancel.onclick = () => dialog.close();
    start.onclick = async () => {
      start.disabled = cancel.disabled = true;
      status.hidden = false;
      status.textContent = 'Připravuji testovací profil…';
      try {
        if (!window.getProfile?.()?.token) {
          const random = crypto.randomUUID();
          const response = await fetch('/api/player', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Hráč ' + random.slice(0, 6), password: crypto.randomUUID() }),
            signal: AbortSignal.timeout(15000),
          });
          if (!response.ok) throw new Error(String(response.status));
          const profile = await response.json();
          if (!profile.id || !profile.token) throw new Error('profile');
          if (!window.getProfile?.()?.token) window.acceptAccountProfile(profile);
        }
        dialog.close('play');
      } catch (error) {
        status.textContent = error.message === '429'
          ? 'Pro tuto síť je teď testovacích profilů dost. Zkus to později.'
          : 'Testovací profil se nepodařilo otevřít. Zkus to prosím znovu.';
        start.disabled = cancel.disabled = false;
      }
    };
    dialog.showModal();
  });
}
