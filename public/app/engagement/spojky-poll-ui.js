/* All markup and labels are fixed. The player's message goes only to submit. */
(() => {
  'use strict';

  const faces = [
    ['#fbc452', 'M10 15Q13 10 16 15 M24 15Q27 10 30 15',
      '<path d="M10 21Q20 24 30 21 C28 34 12 34 10 21Z" fill="#382922"/><path d="M15 27Q20 24 25 27Q20 32 15 27Z" fill="#f79579" stroke="none"/>'],
    ['#f8d281', 'M13 14v2 M27 14v2', '<path d="M12 22Q20 33 28 22"/>'],
    ['#f2dcb2', 'M13 15v2 M27 15v2', '<path d="M14 25h12"/>'],
    ['#e8c1a5', 'M13 15v2 M27 15v2', '<path d="M13 27Q19 21 27 24"/>'],
    ['#f2aa8d', 'M13 16v2 M27 16v2 M10 13l5-3 M25 10l5 3', '<path d="M12 28Q20 17 28 28"/>'],
  ];
  function face([color, eyes, mouth]) {
    return `<svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="#382922" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4">
      <path d="M38 20C38 30 30 38 20 38S2 31 2 20 10 2 20 2Q37 2 38 20Z" fill="${color}" stroke-width="2.1"/>
      <path d="M6 17 Q8 8 17 6" stroke="#fff4ce" stroke-width="2.2"/>
      <path stroke-width="1" opacity=".6" d="M26 35l6-6m-2 4 4-4M7 29l2-2m-1 4 2-2"/>
      <path stroke-width="3" d="${eyes}"/>${mouth}
    </svg>`;
  }

  function options(name, entries) {
    return entries.map(([value, label], index) => `
      <label><input type="radio" name="${name}" value="${value}" required>
        <span>${name === 'rating' ? face(faces[index]) : ''}<b>${label}</b></span>
      </label>`).join('');
  }

  function create(zapletka) {
    const id = zapletka ? 'zapletkaPoll' : 'spojkyPoll';
    const picture = zapletka ? '/zapletka/kocka.svg?v=zap4140r1' : '/design/spojky/spojky-print.svg';
    const art = `<div class="sp-art"><img alt="" src="${picture}"></div>`;
    const content = `
      <form novalidate>
        <header class="sp-hero">
          ${art}
          <h2 id="${id}Title" tabindex="-1" autofocus>${zapletka ? 'Jak tě baví <span>Zápletka?</span>' : 'Jak se ti líbí Spojky?'}</h2>
          <button class="sp-close" type="button" aria-label="Zavřít anketu bez odeslání" title="Zavřít bez odeslání">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </header>
        <div class="sp-body">
          <section class="sp-question" role="radiogroup" aria-labelledby="${id}Title" aria-required="true">
            <div class="sp-choices sp-faces">${options('rating', [
              [5, 'Moc'], [4, 'Docela'], [3, zapletka ? 'Ujde to' : 'Ujdou'], [2, 'Moc ne'], [1, 'Vůbec'],
            ])}</div>
          </section>
          <section class="sp-question" role="radiogroup" aria-labelledby="${id}Frequency" aria-required="true">
            <h3 id="${id}Frequency">${zapletka ? 'Jak často chceš novou Zápletku?' : 'Kolikrát týdně chceš nové Spojky?'}</h3>
            <div class="sp-choices sp-frequency">${options('frequency', zapletka ? [
              ['daily', 'Denně'], ['alternate', 'Obden'], ['twice_weekly', '2× týdně'],
              ['weekly', '1× týdně'], ['never', 'Vůbec'], ['any', 'Je mi to jedno'],
            ] : [
              ['0', 'Vůbec'], ['1-3', '1–3×'], ['4', '4× jako teď'], ['5-6', '5–6×'], ['7', 'Denně'], ['any', 'Je mi to jedno'],
            ])}</div>
          </section>
          <section class="sp-question" role="radiogroup" aria-labelledby="${id}Modes" aria-required="true">
            <h3 id="${id}Modes">${zapletka ? 'Jak ti sedí obtížnost?' : 'Baví tě v Propletu zkoušet nové herní režimy?'}</h3>
            <div class="sp-choices">${zapletka ? options('difficulty', [
              [1, 'Moc lehká'], [2, 'Spíš lehká'], [3, 'Tak akorát'], [4, 'Spíš těžká'], [5, 'Moc těžká'],
            ]) : options('modes', [
              ['yes', 'Ano'], ['rather_yes', 'Spíš ano'], ['varies', 'Jak které'], ['rather_no', 'Spíš ne'], ['no', 'Ne'],
            ])}</div>
          </section>
          <details>
            <summary>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 10h14M10 3v14"/></svg>
              Přidat vzkaz
            </summary>
            <textarea name="note" maxlength="300" rows="3" aria-label="Nepovinný vzkaz" placeholder="Co ti sedlo? Co by šlo zlepšit?"></textarea>
          </details>
          <p role="alert" hidden></p>
          <button class="sp-action" type="submit">
            <span>Odeslat odpovědi</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
          </button>
        </div>
      </form>
      <section class="sp-thanks" hidden>
        ${art}
        <h2 id="${id}Thanks">Díky za odpovědi!</h2>
        <p>${zapletka ? 'Pomůžou nám vyladit další Zápletky.' : 'Pomůžou nám rozhodnout, jak často budou Spojky vycházet.'}</p>
        <button class="sp-action" type="button">Zpátky do hry</button>
      </section>`;

    function open({ submit, dismiss, closed }) {
      const dialog = document.createElement('dialog');
      dialog.id = id;
      dialog.setAttribute('aria-labelledby', id + 'Title');
      dialog.innerHTML = content;
      const form = dialog.querySelector('form');
      const thanks = dialog.querySelector('.sp-thanks');
      const error = form.querySelector('[role="alert"]');
      const action = form.querySelector('[type="submit"] span');
      let sending = false, sent = false;
      function warn(message) {
        error.textContent = message;
        error.hidden = false;
      }

      dialog.querySelector('.sp-close').onclick = () => dialog.close();
      thanks.querySelector('button').onclick = () => dialog.close();
      dialog.addEventListener('close', () => {
        dialog.remove();
        try {
          if (!sent && !sending && dialog.returnValue !== 'silent') dismiss();
        } finally {
          closed();
        }
      }, { once: true });
      form.onchange = () => { error.hidden = true; };
      form.onsubmit = async event => {
        event.preventDefault();
        if (sending || sent) return;
        const missing = [...form.querySelectorAll('[role="radiogroup"]')].filter(group => !group.querySelector('input:checked'));
        if (missing.length) {
          warn(missing.length === 1 ? 'Ještě chybí jedna odpověď.' : 'Vyber prosím odpověď u každé otázky.');
          missing[0].querySelector('input').focus();
          return;
        }
        const fields = new FormData(form);
        sending = true;
        error.hidden = true;
        action.textContent = 'Odesílám…';
        form.setAttribute('aria-busy', 'true');
        for (const control of form.querySelectorAll('input,textarea,[type="submit"]')) control.disabled = true;
        try {
          await submit({
            rating: Number(fields.get('rating')),
            frequency: fields.get('frequency'),
            ...(zapletka ? {difficulty:Number(fields.get('difficulty'))} : {modes:fields.get('modes')}),
            note: fields.get('note').trim(),
          });
          sent = true;
          if (!dialog.open) return;
          form.hidden = true;
          thanks.hidden = false;
          dialog.setAttribute('aria-labelledby', id + 'Thanks');
          dialog.scrollTop = 0;
          thanks.querySelector('button').focus({ preventScroll: true });
        } catch {
          if (!dialog.open) return;
          for (const control of form.querySelectorAll('input,textarea,[type="submit"]')) control.disabled = false;
          action.textContent = 'Zkusit znovu';
          warn('Odpovědi se nepodařilo odeslat. Zkus to prosím znovu.');
          action.parentElement.focus();
        } finally {
          sending = false;
          form.removeAttribute('aria-busy');
        }
      };
      document.body.append(dialog);
      dialog.showModal();
      return dialog;
    }

    return { open };
  }

  window.PropletSpojkyPollUI = create(false);
  window.PropletZapletkaPollUI = create(true);
})();
