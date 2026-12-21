'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = process.env.TEST_URL || 'http://127.0.0.1:8765';
assert(['127.0.0.1', 'localhost'].includes(new URL(url).hostname));

async function until(read, expected) {
  const until = Date.now() + 8000;
  do {
    const rows = await read();
    if (rows.length >= expected) return rows;
    await new Promise(resolve => setTimeout(resolve, 100));
  } while (Date.now() < until);
  assert.fail(`Timed out waiting for ${expected} Spojky events`);
}

(async () => {
  const health = await fetch(url + '/api/health').then(r => r.json());
  assert(health.isolatedFixture && !health.database);
  const { boards } = await import('../public/design/spojky/boards.js');
  const board = boards[0];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    for (const width of [390, 690]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
      const seen = [];
      await context.route('**/*', route => {
        const request = route.request();
        const target = new URL(request.url());
        if (target.origin !== url) return route.abort();
        if (target.pathname === '/api/spojky') return route.fulfill({ json: { available: true, date: '2026-11-30',
          week: 1, start: '2026-11-27', end: '2026-12-06', nextStart: '2026-12-07', board } });
        if (target.pathname === '/api/zapletka') return route.fulfill({ json: { available: false, serverToday: '2026-11-30',
          latest: null, next: '2026-12-24', decks: { easy: [], hard: [], master: [] } } });
        if (['/api/product-event', '/api/product-events'].includes(target.pathname)) {
          const data = request.postDataJSON();
          for (const row of data.events || [data]) {
            if (row.event_type.startsWith('spojky_')) seen.push([row.event_type, request.headers()]);
          }
          return route.fulfill({ json: { ok: true } });
        }
        return route.continue();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-11-30T10:00:00Z'));
      await context.addInitScript(() => {
        localStorage.setItem('proplet-v3-7-required-onboarding', '1');
        localStorage.setItem('proplet-v3-16-2-helper-onboarding', '1');
      });
      const open = () => page.goto(url + '/?open=spojky');
      await open();
      await page.locator('.sj-tutorial').waitFor();
      assert.deepEqual(seen, []);
      await page.locator('.sj-tutorial .sj-lesson-skip').click();
      await until(() => seen, 1);
      await open();
      await page.locator('.sj-playing').waitFor();
      // On this pre-Christmas date Tajenka is the only preceding word game.
      // It may be a single button or include the seven-edition picker.
      const entrySelector = '.os-grid > .os-shorts > :is([data-os-key="tajenka"], .os-taj-combo) + #spojkyWeeklyBtn';
      const entry = page.locator(entrySelector);
      await entry.waitFor({ state: 'attached' });
      const originalEntry = await entry.elementHandle();
      for (const [index, answer] of board.answers.entries()) {
        await page.locator(`.sj-playing [data-card="${index}"]`).press('Enter');
        await page.locator(`.sj-playing [data-card="${index + 1}"]`).press('Enter');
        for (const cell of answer.path) await page.locator(`.sj-playing [data-cell="${cell}"]`).press('Enter');
      }
      await page.locator('.sj-result').waitFor();
      await until(() => seen, 2);
      await page.locator('#screen-spojky .sj-back').click();
      const completedEntry = page.locator(entrySelector + '[data-state=complete]');
      await completedEntry.waitFor();
      assert(await completedEntry.evaluate((button, original) => button === original, originalEntry),
        'completion must retain the native entry and its keyboard handler');
      const predecessor = page.locator('.os-shorts :is([data-os-key="tajenka"], .os-taj-calendar):enabled:visible').last();
      await predecessor.focus();
      assert(await predecessor.evaluate(button => button === document.activeElement));
      await page.keyboard.press('Tab');
      assert(await completedEntry.evaluate(button => button === document.activeElement));
      await page.keyboard.press('Enter');
      await page.locator('.sj-result').waitFor();
      await page.evaluate(() => productAnalytics().flush());
      assert.deepEqual(seen.map(([event]) => event), ['spojky_started', 'spojky_completed']);
      for (const [, headers] of seen) {
        assert(headers['x-proplet-anon-id']);
        assert.equal(headers.authorization, undefined);
        assert.equal(headers['x-proplet-puzzle'], board.id);
      }
      await context.close();
    }
    console.log('PASS guest Spojky tutorial, start, resume, completion and result revisit on phone and Fold');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
