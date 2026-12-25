// Test rapido: apre index.html, controlla errori, larghezza e le funzioni principali.
// Uso: node tests/smoke.cjs   (richiede Playwright con Chromium). Prova la modalità demo di web/index.html.
const { chromium } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');
const HEADERS = require('./headers.cjs');
// Piccolo server locale per la cartella web/ (serve http per il service worker)
const root = path.resolve(__dirname, '..', 'web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { ...HEADERS, 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const url = () => `http://localhost:${server.address().port}/?demo`;
const fail = [];
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'ERRORE ') + msg); if (!ok) fail.push(msg); };

(async () => {
  const browser = await chromium.launch();
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
    await page.goto(url());
    await page.waitForTimeout(500);
    check(errors.length === 0, `${width}px: nessun errore JavaScript ${errors.join(' | ')}`);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    check(sw <= width, `${width}px: nessuno scroll orizzontale (${sw}px)`);
    const shown = await page.evaluate(() => ['gate', 'onb', 'appview'].filter(id => getComputedStyle(document.getElementById(id)).display !== 'none'));
    check(shown.length === 1 && shown[0] === 'appview', `${width}px: si vede solo il calendario (${shown})`);
    if (width !== 1280) { await page.close(); continue; }

    check(await page.locator('#rems .rem').count() > 0, 'promemoria compleanni presenti');
    check(await page.getByText('manca chi accompagna').count() > 0, 'avviso "manca chi accompagna"');

    // Nuovo evento con accompagnatore e una voce da portare
    await page.click('#addEv');
    await page.fill('#eTitle', 'Pediatra Emma');
    await page.click('#eAddItem');
    await page.fill('#eItems input[data-ik="0"]', 'Libretto vaccini');
    check(await page.locator('#eDrvL').isHidden(), '"chi accompagna" nascosto senza bambini');
    await page.locator('#ePeople label', { hasText: 'Emma' }).click();
    check(await page.locator('#eDrvL').isVisible(), '"chi accompagna" visibile con un bambino');
    check(await page.locator('#eDriver option', { hasText: 'Leo' }).count() === 0, 'i bambini non accompagnano');
    await page.selectOption('#eDriver', { label: 'Sara' });
    await page.locator('#eSw label', { hasText: 'Emma' }).click();
    await page.click('#eSave');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).EV.list.find(e => e.title === 'Pediatra Emma'));
    check(saved && saved.driver === 'p4' && saved.items[0].t === 'Libretto vaccini', 'evento salvato con accompagnatore e voce');
    check(saved && saved.cm === 'p:p6', 'colore della persona scelta salvato');
    check(saved && JSON.stringify(saved.remind) === '[60]', 'promemoria predefinito 1 ora prima');

    // Spunta una voce dalla lista del giorno
    await page.locator('#dayList [data-it]').first().check();
    const done = await page.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).EV.list.find(e => e.title === 'Pediatra Emma').items[0].done);
    check(done === true, 'voce spuntata e salvata');

    // Turni: segna un turno e lo ritrova nel calendario
    await page.click('#shBtn');
    await page.selectOption('#shWho', { label: 'Marco' });
    await page.locator('#shPal label', { hasText: 'Notte' }).click();
    // Fra 3 giorni, o 3 giorni fa se cade nel mese dopo: così resta nel mese mostrato, qualunque giorno sia oggi
    const dKey = await page.evaluate(() => { const d = new Date(), m = d.getMonth(); d.setDate(d.getDate() + 3); if (d.getMonth() !== m) d.setDate(d.getDate() - 6); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    await page.click(`#shGrid [data-sd="${dKey}"]`);
    const sh = await page.evaluate(k => JSON.parse(localStorage.getItem('fc-demo-data')).SH.list.find(x => x.member_id === 'p3' && x.date === k), dKey);
    check(sh && sh.type_id === 't3', 'turno salvato');
    await page.click('#shClose');
    check(await page.locator(`#grid [data-d="${dKey}"] .sh`).count() > 0, 'turno visibile nel calendario');
    await page.click('#shBtn');
    await page.click('#shVis [data-sv=""]');
    await page.click('#shClose');
    check(await page.locator('#grid .sh').count() === 0, 'turni nascosti per tutti');
    await page.click('#shBtn');
    await page.click('#shVis [data-sv=""]');
    await page.click('#shClose');

    // Nascondere una persona toglie i suoi eventi
    const before = await page.locator('#agenda li').count();
    await page.click('.chip[data-p="p3"]');
    const after = await page.locator('#agenda li').count();
    check(after < before, 'filtro persone nasconde gli eventi');

    // "Bollo auto" è fra 12 giorni: a fine mese può stare solo nella griglia del mese dopo
    if (!(await page.locator('#grid .pill[data-e]', { hasText: 'Bollo' }).count())) await page.click('#next');
    // Tieni premuto e trascina: sposta "Bollo auto" (si ripete: conferma) al giorno dopo (o a quello prima, se è l'ultimo della griglia)
    page.once('dialog', d => d.accept());
    const pill = page.locator('#grid .pill[data-e]', { hasText: 'Bollo' }).first();
    const from = await pill.evaluate(e => e.closest('[data-d]').dataset.d);
    const toKey = await page.evaluate(k => { const [y, m, d] = k.split('-').map(Number); const at = n => { const x = new Date(y, m - 1, d + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }; return document.querySelector(`#grid .day[data-d="${at(1)}"]`) ? at(1) : at(-1); }, from);
    await page.locator(`#grid .day[data-d="${toKey}"]`).evaluate(e => e.scrollIntoView({ block: 'center' }));
    const pb = await pill.boundingBox();
    await page.mouse.move(pb.x + 15, pb.y + 5); await page.mouse.down(); await page.waitForTimeout(350);
    const tb = await page.locator(`#grid .day[data-d="${toKey}"]`).boundingBox();
    await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height - 8, { steps: 6 }); await page.mouse.up();
    const moved = await page.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).EV.list.find(e => e.title === 'Bollo auto'));
    check(moved && moved.date.slice(5) === toKey.slice(5), `evento spostato trascinandolo (${from} → ${moved && moved.date})`);

    // Viste settimana e 3 giorni
    await page.click('#viewSeg [data-v="week"]');
    check(await page.locator('.tg-col').count() === 7, 'vista settimana: 7 colonne');
    await page.click('#viewSeg [data-v="3d"]');
    check(await page.locator('.tg-col').count() === 3, 'vista 3 giorni: 3 colonne');
    await page.click('#next');
    check(await page.locator('.tg-col').count() === 3, 'avanti di 3 giorni');
    await page.click('#viewSeg [data-v="month"]');
    check(await page.locator('#grid .day').count() >= 28, 'ritorno alla vista mese');

    // Web app: manifest e service worker
    const mf = await page.evaluate(() => fetch('/manifest.webmanifest').then(r => r.json()));
    check(mf.display === 'standalone' && mf.icons.length >= 3, 'manifest valido con icone');
    const swOk = await page.evaluate(() => navigator.serviceWorker.ready.then(r => !!r.active));
    check(swOk, "service worker attivo");
    const swV = /VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'))[1];
    const appV = /const APP_V='([^']+)'/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))[1];
    check(swV === appV, `versione app e service worker uguali (${appV} / ${swV})`);

    // Diagnostica: si apre da Famiglie, mostra i controlli del dispositivo e nasconde i dati del server in demo
    await page.click('#setBtn');
    await page.click('#nDiag');
    await page.waitForTimeout(400);
    check(await page.locator('#dgD').evaluate(d => d.open), 'diagnostica aperta');
    check(await page.locator('#dgDev .chk').count() >= 4, 'controlli del dispositivo presenti');
    check(await page.locator('#dgUsersBox').isHidden() && await page.locator('#dgLogBox').isHidden(), 'in demo niente dati del server');
    check(/Versione v/.test(await page.locator('#dgDev').textContent()), 'versione mostrata nella diagnostica');
    await page.click('#dgClose');
    await page.click('#setClose');
    check(errors.length === 0, `nessun errore dopo la diagnostica ${errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
  server.close();
  if (fail.length) { console.log(`\n${fail.length} controlli falliti`); process.exit(1); }
  console.log('\nTutti i controlli superati');
})();
