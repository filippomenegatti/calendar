// Test rapido: apre index.html, controlla errori, larghezza e le funzioni principali.
// Uso: node tests/smoke.cjs   (richiede Playwright con Chromium)
const { chromium } = require('playwright');
const path = require('path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const fail = [];
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'ERRORE ') + msg); if (!ok) fail.push(msg); };

(async () => {
  const browser = await chromium.launch();
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.waitForTimeout(500);
    check(errors.length === 0, `${width}px: nessun errore JavaScript ${errors.join(' | ')}`);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    check(sw <= width, `${width}px: nessuno scroll orizzontale (${sw}px)`);
    if (width !== 1280) { await page.close(); continue; }

    check(await page.locator('#rems .rem').count() > 0, 'promemoria compleanni presenti');
    check(await page.locator('#tally div').count() > 0, 'turni babysitter calcolati');
    check(await page.getByText('manca chi accompagna').count() > 0, 'avviso "manca chi accompagna"');

    // Nuovo evento con accompagnatore e una voce da portare
    await page.click('#addEv');
    await page.fill('#eTitle', 'Pediatra Emma');
    await page.click('#eAddItem');
    await page.fill('#eItems input[data-ik="0"]', 'Libretto vaccini');
    await page.selectOption('#eDriver', { label: 'Sara' });
    await page.click('#eSave');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fc-ev')).list.find(e => e.title === 'Pediatra Emma'));
    check(saved && saved.driver === 'p4' && saved.items[0].t === 'Libretto vaccini', 'evento salvato con accompagnatore e voce');

    // Spunta una voce dalla lista del giorno
    await page.locator('#dayList [data-it]').first().check();
    const done = await page.evaluate(() => JSON.parse(localStorage.getItem('fc-ev')).list.find(e => e.title === 'Pediatra Emma').items[0].done);
    check(done === true, 'voce spuntata e salvata');

    // Nascondere una persona toglie i suoi eventi
    const before = await page.locator('#agenda li').count();
    await page.click('.chip[data-p="p3"]');
    const after = await page.locator('#agenda li').count();
    check(after < before, 'filtro persone nasconde gli eventi');
    await page.close();
  }
  await browser.close();
  if (fail.length) { console.log(`\n${fail.length} controlli falliti`); process.exit(1); }
  console.log('\nTutti i controlli superati');
})();
