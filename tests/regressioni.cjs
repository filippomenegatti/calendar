// Controlla che i bug corretti nella 0.14.0 non tornino, e le funzioni che dipendono dal server (finto).
// Uso: node tests/regressioni.cjs   (Playwright con Chromium, più la rete per scaricare supabase-js).
// Il server è finto: non tocca mai i dati veri.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..', 'web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// Come Cloudflare: /index.html viene reindirizzato a /
let swVer = null;
const server = http.createServer((q, r) => {
  let p = q.url.split('?')[0];
  if (p === '/index.html') { r.writeHead(307, { Location: '/' }); return r.end(); }
  if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f);
  if (p === '/sw.js' && swVer) b = String(b).replace(/const VERSION = '[^']+'/, `const VERSION = '${swVer}'`);
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); r.end(b);
});
const LIB = /https:\/\/cdn\.jsdelivr\.net[^']+/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))[0];
const lib = execFileSync('curl', ['-sf', LIB]);
const U = '11111111-1111-4111-8111-111111111111', C = '22222222-2222-4222-8222-222222222222', F = '33333333-3333-4333-8333-333333333333';
const P1 = '44444444-4444-4444-8444-444444444441', P2 = '44444444-4444-4444-8444-444444444442';
const mkDb = () => ({
  circle_users: [{ circle_id: C, family_id: F, role: 'member', user_id: U, remind_scope: 'family' }], circles: [{ id: C, alerts: [30, 7] }],
  families: [{ id: F, name: 'Noi', color: '#ff7a45' }],
  members: [{ id: P1, family_id: F, name: 'Uno', color: '#3b6cff', user_id: null }, { id: P2, family_id: F, name: 'Due', color: '#e8459b', user_id: U }],
  events: [], shift_types: [], shifts: [],
});
async function mock(ctx, db, st = {}) {
  const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await ctx.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ body: lib, contentType: 'text/javascript', headers: h }));
  await ctx.route('https://fonts.g*/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await ctx.route('https://*.supabase.co/**', async r => {
    const q = r.request(), u = new URL(q.url()), t = u.pathname.split('/').pop();
    if (st.offline) return r.abort('internetdisconnected');
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
    if (/\/rpc\//.test(u.pathname)) return r.fulfill({ status: 204, headers: h });
    if (/\/auth\/v1\/token/.test(u.pathname)) return r.fulfill({ status: 200, headers: h, json: JSON.parse(session(now() + 9e5)) });
    if (q.method() === 'GET') {
      let d = db[t] || []; if (/pgrst\.object/.test(q.headers().accept || '')) d = d[0] || null;
      return r.fulfill({ status: 200, headers: h, json: d });
    }
    if (st.reject) return r.fulfill({ status: 400, headers: h, json: { code: '23514', message: 'violates check constraint' } });
    if (q.method() === 'POST' && db[t]) { const x = JSON.parse(q.postData()); db[t] = db[t].filter(y => y.id !== x.id).concat(x); }
    if (q.method() === 'DELETE' && db[t]) { const id = (u.searchParams.get('id') || '').slice(3); db[t] = db[t].filter(y => y.id !== id); }
    return r.fulfill({ status: 201, headers: h, body: '' });
  });
}
const now = () => Math.floor(Date.now() / 1000);
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url');
const session = exp => JSON.stringify({ access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: U, exp, role: 'authenticated' }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: U, email: 'prova@example.com' } });
const KEY = 'sb-wkxrlxbuquiknvfjzukc-auth-token';
const fail = [];
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'ERRORE ') + msg); if (!ok) fail.push(msg); };
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(d); };

(async () => {
  await new Promise(ok => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`;
  const br = await chromium.launch();
  const page = async (db, st, sw = 'block') => {
    const c = await br.newContext({ viewport: { width: 390, height: 800 }, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: sw });
    await mock(c, db || mkDb(), st); const p = await c.newPage();
    p.on('pageerror', e => check(false, 'errore JavaScript: ' + e.message)); p.on('dialog', d => d.accept()); return p;
  };
  const demo = async (list, o = {}) => {
    const p = await page();
    await p.addInitScript(([list, o]) => {
      if (sessionStorage.x) return; sessionStorage.x = 1; localStorage.setItem('fc-demo', 'true'); localStorage.setItem('fc-view', JSON.stringify(o.view || '3d'));
      localStorage.setItem('fc-demo-data', JSON.stringify({ FAM: { settings: { alerts: [30] }, families: [{ id: 'f1', name: 'Noi', color: '#ff7a45', members: o.members || [{ id: 'p1', name: 'Uno', color: '#3b6cff' }, { id: 'p2', name: 'Due', color: '#e8459b' }] }] }, EV: { list }, SH: o.sh || { types: [], list: [] } }));
    }, [list, o]);
    await p.goto(url + (o.qs || '')); return p;
  };
  const real = async (db, st, exp = now() + 9e5) => {
    const p = await page(db, st);
    await p.addInitScript(([k, v]) => { if (!localStorage.getItem('_s')) { localStorage.setItem(k, v); localStorage.setItem('_s', '1'); } }, [KEY, session(exp)]);
    return p;
  };
  const screen = p => p.evaluate(() => ['gate', 'onb', 'appview'].find(i => !document.getElementById(i).hidden));
  const ready = p => p.waitForFunction(() => /Aggiornato alle/.test(document.querySelector('#status').textContent));
  const ev = (p, id) => p.evaluate(id => { const e = JSON.parse(localStorage.getItem('fc-demo-data')).EV.list.find(x => x.id === id); return e.start + '-' + e.end; }, id);
  const E = (id, d, start, end, x) => ({ id, title: 'Ev ' + id, date: day(d), start, end, people: ['p1'], rep: '', ...x });

  const drag = async () => {
    const p = await demo([E('a', 0, '09:10', '10:00'), E('b', 1, '20:00', '01:00'), E('c', 2, '19:00', '00:00')]);
    const hold = async (id, dx, dy) => {
      const l = p.locator(`.tg-ev[data-e=${id}]`); await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + 6); await p.mouse.down(); await p.waitForTimeout(350);
      if (dx || dy) await p.mouse.move(b.x + b.width / 2 + dx, b.y + 6 + dy, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(120);
    };
    await hold('a', 0, 0); check(await ev(p, 'a') === '09:10-10:00', 'pressione lunga senza muovere: orario invariato');
    await hold('a', 0, 44); check(await ev(p, 'a') === '10:15-11:05' || await ev(p, 'a') === '10:00-10:50', 'evento spostato di un’ora, durata mantenuta');
    await hold('b', 0, -44); check(await ev(p, 'b') === '19:00-00:00', 'evento oltre mezzanotte: la fine si sposta e non si perde');
    await hold('c', 0, -44); check(await ev(p, 'c') === '18:00-23:00', 'evento che finisce a mezzanotte: la fine si sposta e non si perde');
  };
  const layout = async () => {
    const p = await demo([E('a', 0, '10:00', ''), E('b', 0, '10:00', '11:00'), E('c', 1, '20:00', '01:00'), E('d', 1, '21:00', '22:00'), E('e', 2, '10:00', '10:00'), E('f', 2, '11:00', '12:00')]);
    check(await p.locator('.tg-ev .warnmark').count() === 4, '"stesso orario" senza fine e oltre mezzanotte (4 su 6)');
    check((await p.locator('.tg-ev[data-e=e]').boundingBox()).height < 30, 'inizio e fine uguali: riquadro da 30 minuti');
    const q = await demo([{ id: 'm', title: 'Affitto', date: '2026-12-31', start: '', end: '', people: ['p1'], rep: 'm' }], { view: 'month', members: [{ id: 'p1', name: 'Bis', color: '#3b6cff', bday: '1992-02-29' }] });
    const at = (y, m) => q.evaluate(([y, m]) => { const d = [...document.querySelectorAll('.day:not(.out)')]; return [d.filter(x => x.querySelector('.pill[data-e]')).map(x => x.dataset.d).join(), d.filter(x => x.querySelector('.pill.bday')).map(x => x.dataset.d).join()].join('|'); }, [y, m]);
    for (let i = 0; i < 30 && await q.textContent('#mon') !== 'febbraio 2027'; i++) await q.click(new Date() < new Date(2027, 1, 1) ? '#next' : '#prev');
    check(await at() === '2027-02-28|2027-02-28', 'mensile del 31 e compleanno del 29 febbraio cadono il 28');
  };
  const ui = async () => {
    const p = await demo([]);
    await p.click('#addEv'); for (const i of [0, 1, 3, 4]) await p.locator('#eRem label').nth(i).click();
    const seen = () => p.evaluate(() => { const t = document.querySelector('#toast'), b = t.getBoundingClientRect(); return !t.hidden && t.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) && t.textContent; });
    check(/Al massimo 4/.test(await seen()), 'avviso visibile sopra la finestra aperta');
    await p.fill('#eTitle', 'Prova'); for (const i of await p.locator('#ePeople input:checked').all()) await i.evaluate(x => x.click());
    await p.click('#eSave'); check(/almeno una persona/.test(await seen()), 'salva senza persone: spiega cosa manca');
    await p.click('#eCancel'); await p.waitForTimeout(100); check(/almeno una persona/.test(await seen()), 'chiusa la finestra l’avviso resta visibile');
    const q = await demo([], { view: 'month', sh: { types: [{ id: 't', name: 'T" data-iniettato="si', abbr: 'M' }], list: [{ member_id: 'p1', date: day(0), type_id: 't' }] } });
    check(await q.locator('.day[data-iniettato]').count() === 0, 'virgolette nei nomi innocue');
    const r = await demo([], { qs: '?invito=ABCD2345' }); await r.waitForFunction(() => !document.getElementById('gate').hidden).catch(() => {});
    check(await screen(r) === 'gate', 'il link d’invito esce dalla demo');
  };
  const remove = async () => {
    const p = await demo([E('a', 0, '10:00', '11:00'), E('w', 0, '15:00', '16:00', { rep: 'w', title: 'Nuoto' })]);
    const n = id => p.locator(`.tg-ev[data-e=${id}]`).count(), ago = async () => p.locator('#toast button').click();
    await p.click('.tg-ev[data-e=a]'); await p.click('#eDel'); check(await n('a') === 0, 'evento eliminato'); await ago(); check(await n('a') === 1, 'eliminazione annullata');
    const openW = async () => { await p.click('.tg-ev[data-e=w]'); await p.click('#eDel'); };
    await openW(); await p.click('#dlX'); await p.click('#eCancel'); check(await n('w') === 1, 'chiudere la scelta non elimina nulla');
    await openW(); await p.click('#dlOne'); const week = async (d) => { for (let i = 0; i < 7; i++) { await p.click(d > 0 ? '#next' : '#prev'); if (await n('w')) return true; } return false; };
    check(await n('w') === 0 && await week(1), 'saltata solo una volta: la settimana dopo c’è ancora'); await p.click('#today');
    await ago(); check(await n('w') === 1, 'salto annullato');
    await openW(); await p.click('#dlOne'); await week(1); await p.click('.tg-ev[data-e=w]');
    check(await p.locator('#eSkip [data-sk]').count() === 1, 'la data saltata è elencata nell’evento'); await p.click('#eSkip [data-sk]'); await p.click('#eSave'); await p.click('#today');
    check(await n('w') === 1, 'data saltata rimessa'); await openW(); await p.click('#dlAll'); check(await n('w') === 0 && !await week(1), 'eliminate tutte le volte'); await p.click('#today');
    await ago(); check(await n('w') === 1, 'eliminazione di tutte le volte annullata');
    const by = '99999999-9999-4999-8999-999999999999', id = '55555555-5555-4555-8555-555555555555', db = mkDb();
    db.events = [{ id, circle_id: C, title: 'Vero', date: day(0), start_time: null, end_time: null, people: [P2], rep: 'w', kind: '', notes: 'n', cm: '', color: '', driver: null, driver_other: false, items: [], remind: [60], skip: [], created_by: by }];
    const q = await real(db); await q.goto(url); await ready(q);
    await q.click('#dayList li[data-e]'); await q.click('#eDel'); await q.click('#dlOne'); await q.waitForTimeout(300); check(db.events[0].skip.join() === day(0), 'giorno saltato inviato al server');
    await q.locator('#toast button').click(); await q.click('#dayList li[data-e]'); await q.click('#eDel'); await q.click('#dlAll'); await q.waitForTimeout(300); check(db.events.length === 0, 'eliminazione inviata al server');
    await q.locator('#toast button').click(); await q.waitForTimeout(300); check(db.events.length === 1 && db.events[0].created_by === by && db.events[0].remind[0] === 60, 'annullata: torna sul server con lo stesso autore e gli stessi avvisi');
  };
  const notify = async () => {
    const id = '66666666-6666-4666-8666-666666666666', db = mkDb();
    db.events = [{ id, circle_id: C, title: 'Pediatra', date: day(40), start_time: '10:00', end_time: null, people: [P1], rep: '', kind: '', notes: '', cm: '', color: '', driver: null, driver_other: false, items: [], remind: [], skip: [] }];
    const at = p => p.evaluate(() => (document.querySelector('.day.sel')?.dataset.d || '') + '|' + (document.querySelector('#dayList li.flash .t')?.textContent || ''));
    const p = await real(db); await p.goto(`${url}?giorno=${day(40)}&evento=${id}`); await ready(p);
    check(await at(p) === day(40) + '|Pediatra' && !new URL(p.url()).search, 'app chiusa: la notifica apre il giorno giusto ed evidenzia l’evento');
    await p.click('#addEv'); check((await p.locator('#ePeople input:checked').evaluateAll(l => l.map(x => x.value))).join() === P2, 'nuovo evento: già selezionato chi lo crea');
    await p.click('#eCancel'); await p.click(`.chip[data-p="${P2}"]`); await p.click('#addEv');
    check((await p.locator('#ePeople input:checked').evaluateAll(l => l.map(x => x.value))).join() === P1, 'se la propria persona è nascosta: la prima visibile'); await p.click('#eCancel');
    await p.goto(`${url}?giorno=2026-13-99`); await ready(p); check((await at(p)).startsWith(day(0)), 'giorno non valido: resta su oggi');
    // App già aperta: tocco simulato (il browser dei test non mostra notifiche)
    const c = await br.newContext({ viewport: { width: 390, height: 800 }, timezoneId: 'Europe/Rome' }); await mock(c, mkDb());
    const q = await c.newPage(); q.on('pageerror', e => check(false, 'errore JavaScript: ' + e.message));
    await q.goto(url + '?demo'); await q.evaluate(() => navigator.serviceWorker.ready); await q.waitForFunction(() => !!navigator.serviceWorker.controller);
    const tap = async u => { const w = c.serviceWorkers()[0]; await w.evaluate(async u => {
      const e = new ExtendableEvent('notificationclick'); let done; e.waitUntil = p => { done = p; };
      e.notification = { close() {}, data: { url: u } }; self.dispatchEvent(e); await done.catch(() => {}); }, u); };
    await q.click('#addEv'); await q.fill('#eTitle', 'Sto scrivendo'); await tap(`/?giorno=${day(3)}`);
    await q.waitForFunction(k => document.querySelector('.day.sel')?.dataset.d === k, day(3), { timeout: 5000 }).catch(() => {});
    check((await at(q)).startsWith(day(3)) && await q.inputValue('#eTitle') === 'Sto scrivendo', 'app aperta: va al giorno giusto senza perdere ciò che si scrive');
    await q.click('#eCancel'); await q.click('#setBtn'); await tap(`/?giorno=${day(5)}`);
    await q.waitForFunction(k => document.querySelector('.day.sel')?.dataset.d === k, day(5), { timeout: 5000 }).catch(() => {});
    check((await at(q)).startsWith(day(5)) && await q.locator('dialog[open]').count() === 0, 'app aperta: chiude le altre finestre e mostra il giorno');
  };
  const swipe = async () => {
    const c = await br.newContext({ viewport: { width: 390, height: 800 }, timezoneId: 'Europe/Rome', serviceWorkers: 'block', hasTouch: true, isMobile: true }); await mock(c, mkDb());
    const p = await c.newPage(); p.on('pageerror', e => check(false, 'errore JavaScript: ' + e.message));
    await p.addInitScript(d => { if (sessionStorage.x) return; sessionStorage.x = 1; localStorage.setItem('fc-demo', 'true'); localStorage.setItem('fc-view', '"3d"');
      localStorage.setItem('fc-demo-data', JSON.stringify({ FAM: { settings: { alerts: [30] }, families: [{ id: 'f1', name: 'Noi', color: '#ff7a45', members: [{ id: 'p1', name: 'Uno', color: '#3b6cff' }] }] }, EV: { list: [{ id: 'a', title: 'Lungo', date: d, start: '09:00', end: '13:00', people: ['p1'], rep: '' }] }, SH: { types: [], list: [] } })); }, day(0));
    await p.goto(url); const cdp = await c.newCDPSession(p);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const go = async (x, y, dx, dy, o = {}) => { await touch('touchStart', x, y); if (o.hold) await p.waitForTimeout(o.hold);
      for (let i = 1; i <= 8; i++) { await touch('touchMove', x + dx * i / 8, y + dy * i / 8); await p.waitForTimeout(o.slow || 12); } await touch('touchEnd'); await p.waitForTimeout(350); };
    const first = () => p.evaluate(() => document.querySelector('.tg-col').dataset.col), open = () => p.locator('dialog[open]').count();
    const b = await p.locator('.tg-ev').boundingBox(), x = b.x + b.width / 2, y = b.y + 60;
    await go(300, y, -150, 8); check(await first() === day(3), 'scorri a sinistra: 3 giorni avanti');
    await go(100, y, 150, -8); check(await first() === day(0), 'scorri a destra: si torna indietro');
    await go(x, y, -25, 0, { slow: 40 }); check(await first() === day(0) && await open() === 0, 'spostamento piccolo: resta dov’è e non apre nulla');
    await go(x, y, 160, 0); check(await first() === day(-3) && await open() === 0, 'scorrere partendo da un evento cambia periodo e non lo apre'); await go(300, y, -150, 0);
    const y0 = await p.evaluate(() => scrollY); await go(200, 600, 20, -250); check(await first() === day(0) && await p.evaluate(() => scrollY) > y0, 'in verticale scorre la pagina');
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(100); await go(x, y, 110, 0, { hold: 600 });
    check(await first() === day(0) && await p.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).EV.list[0].date) === day(1), 'pressione lunga: sposta ancora l’evento, senza cambiare periodo');
    await p.waitForTimeout(350); await p.locator('.tg-ev').tap(); check(await open() === 1, 'il tocco semplice apre ancora l’evento'); await p.click('#eCancel');
    await p.click('#viewSeg [data-v="month"]'); const m = await p.textContent('#mon'); await go(300, 500, -150, 0); const m2 = await p.textContent('#mon'); await go(100, 500, 150, 0);
    check(m2 !== m && await p.textContent('#mon') === m && await p.evaluate(() => !document.querySelector('#grid').style.transform), 'mese: avanti e indietro, e la griglia torna al suo posto');
    check(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'nessuno scroll orizzontale');
  };
  const multi = async () => {
    const list = p => p.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).EV.list), ev = async (p, t) => (await list(p)).find(e => e.title === t);
    const short = n => { const [y, m, d] = day(n).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); };
    // 3 giorni: creazione, barra, data di inizio che trascina quella di fine, date sbagliate
    const p = await demo([E('a', 0, '10:00', '11:00', { title: 'Corto' })]);
    await p.click('#addEv'); check(await p.inputValue('#eTo') === day(0) && !(await p.isVisible('#eSpan')), 'nuovo evento: dura un giorno solo');
    await p.fill('#eTitle', 'Vacanza'); await p.fill('#eTo', day(3)); await p.fill('#eDate', day(1)); check(await p.inputValue('#eTo') === day(4), 'cambiando l’inizio la durata resta uguale');
    await p.fill('#eTo', day(0)); await p.click('#eSave'); check(await p.locator('#evD[open]').count() === 1 && /viene prima/.test(await p.textContent('#toast')), 'fine prima dell’inizio: non salva e lo spiega');
    await p.fill('#eTo', day(4)); await p.fill('#eStart', '18:00'); await p.fill('#eEnd', '12:00');
    check(await p.textContent('#eSpan') === `Dura 4 giorni, da ${short(1)} alle 18:00 a ${short(4)} alle 12:00.`, 'riepilogo della durata');
    await p.selectOption('#eRep', 'w'); await p.fill('#eTo', day(9)); await p.click('#eSave'); check(/al massimo 7 giorni/.test(await p.textContent('#toast')), 'ogni settimana: al massimo 7 giorni');
    await p.selectOption('#eRep', ''); await p.fill('#eTo', day(4)); await p.click('#eSave');
    const v = await ev(p, 'Vacanza'); check(v?.days === 4 && v.date === day(1), 'evento di 4 giorni salvato');
    await p.click('#today'); const col = k => p.locator(`.tg-bars .tg-allc[data-pick="${k}"]`).boundingBox(), bar = () => p.locator('.multi').boundingBox();
    let b = await bar(), c1 = await col(day(1)), c2 = await col(day(2));
    check(await p.locator('.multi').count() === 1 && b.x >= c1.x && Math.abs(b.x + b.width - c2.x - c2.width) < 3 && await p.locator('.tg-ev').count() === 1, '3 giorni: una barra sola che copre i suoi giorni, fuori dalla griglia oraria');
    await p.click('#next'); check(await p.locator('.multi.cl').count() === 1 && await p.locator('.multi.cr').count() === 0, 'la barra prosegue nei giorni dopo e lì finisce'); await p.click('#today');
    // Trascinamento prendendola dal secondo giorno: durata e orari non cambiano
    b = await bar(); await p.mouse.move(c2.x + 20, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(330);
    const g = await p.locator(`.tg-col[data-col="${day(0)}"]`).boundingBox(); await p.mouse.move(g.x + 20, g.y + 150, { steps: 6 }); await p.mouse.up();
    let w = await ev(p, 'Vacanza'); check(w.date === day(-1) && w.days === 4 && w.start === '18:00' && w.end === '12:00', 'trascinata dal secondo giorno: si sposta di 2 giorni senza cambiare durata');
    await p.locator('#toast button').click(); w = await ev(p, 'Vacanza'); check(w.date === day(1), 'spostamento annullato');
    // Mese: toccando la barra si sceglie il giorno sotto il dito
    await p.click('#viewSeg [data-v="month"]'); const k = await p.evaluate(ks => ks.find(k => document.querySelector(`#grid [data-d="${k}"]`)), [day(3), day(2)]);
    const at = await p.locator(`#grid .day[data-d="${k}"]`).boundingBox(), y = await p.evaluate(x => { for (let y = 0; y < 2000; y += 3) if (document.elementFromPoint(x[0], y)?.closest('.multi') && y > x[1] && y < x[2]) return y; }, [at.x + at.width / 2, at.y, at.y + at.height]);
    await p.mouse.click(at.x + at.width / 2, y); check(await p.evaluate(() => document.querySelector('.day.sel')?.dataset.d) === k, 'mese: toccando la barra si apre il giorno toccato');
    check(/giorno [23] di 4/.test(await p.textContent('#dayList')), 'lista del giorno: a che giorno siamo');
    check(await p.locator('#agenda li[data-e]', { hasText: 'Vacanza' }).count() === 1, 'prossimi 14 giorni: compare una volta sola');
    await p.click('#dayList li[data-e]'); await p.fill('#eNotes', 'x'); await p.click('#eSave'); check(await p.evaluate(() => document.querySelector('.day.sel')?.dataset.d) === k, 'dopo una modifica si resta sul giorno aperto');
    // Che si ripete: si salta dalla barra, anche aprendola da un giorno in mezzo
    const r = await demo([E('r', -8, '', '', { title: 'Turno lungo', rep: 'w', days: 3 }), E('c', 0, '10:00', '11:00', { title: 'Cena' })]);
    check(await r.locator('.multi.cl').count() === 1, 'che si ripete: compare dal secondo giorno'); await r.click('#dayList li[data-e=r]'); await r.click('#eDel');
    check(/quella che inizia/.test(await r.textContent('#dlOne')), 'la scelta dice quale volta si salta'); await r.click('#dlOne'); check((await ev(r, 'Turno lungo')).skip.join() === day(-1) && await r.locator('.multi').count() === 0, 'saltata tutta quella volta, dal suo primo giorno');
    // Conflitti: conta solo la partenza
    const q = await demo([E('v', 0, '18:00', '12:00', { title: 'Viaggio', days: 3 }), E('x', 0, '17:30', '18:30', { title: 'Riunione' }), E('y', 1, '20:00', '22:00', { title: 'Cena' })]);
    check(await q.locator('.tg-ev[data-e=x] .warnmark').count() === 1 && await q.locator('.tg-ev[data-e=y] .warnmark').count() === 0, 'stesso orario: solo se un impegno cade alla partenza');
    // Server: durata inviata e riletta
    const id = '77777777-7777-4777-8777-777777777777', db = mkDb();
    db.events = [{ id, circle_id: C, title: 'Vero', date: day(-1), start_time: null, end_time: null, people: [P2], rep: '', kind: '', notes: '', cm: '', color: '', driver: null, driver_other: false, items: [], remind: [], skip: [], days: 3 }];
    const s = await real(db); await s.goto(url); await ready(s); check(/giorno 2 di 3/.test(await s.textContent('#dayList')), 'durata letta dal server');
    await s.click('#dayList li[data-e]'); await s.fill('#eTo', day(3)); await s.click('#eSave'); await s.waitForTimeout(300); check(db.events[0].days === 5, 'durata inviata al server');
  };
  const midnight = async () => {
    const p = await real(); await p.clock.install({ time: new Date('2026-12-22T22:00:00+01:00') });
    await p.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, session(Math.floor(new Date('2026-12-30') / 1000))]);
    await p.goto(url); for (let i = 0; i < 4; i++) { await p.clock.runFor(1000); await p.waitForTimeout(150); }
    const t = () => p.evaluate(() => document.querySelector('.day.today')?.dataset.d + ' ' + document.querySelector('.mark').textContent + ' ' + document.querySelector('#dayT').textContent);
    const a = await t(); await p.clock.setSystemTime(new Date('2026-12-24T09:00:00+01:00')); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    check(a === '2026-12-22 22 Oggi, 22 dicembre' && await t() === '2026-12-24 24 Oggi, 24 dicembre', 'riaperta due giorni dopo: "oggi" è aggiornato');
  };
  const offline = async () => {
    const db = mkDb(), st = {}, p = await real(db, st); await p.goto(url); await ready(p);
    st.offline = true; await p.click('#addEv'); await p.fill('#eTitle', 'Senza rete'); await p.click('#eSave');
    await p.waitForFunction(() => /salvato su questo telefono/.test(document.querySelector('#toast').textContent));
    await p.reload(); await p.waitForSelector('#dayList li:has-text("Senza rete")'); check(true, 'evento creato senza rete: resta dopo la riapertura');
    st.offline = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await ready(p);
    check(db.events.length === 1 && await p.locator('#dayList li:has-text("Senza rete")').count() === 1, 'tornata la rete: evento inviato al server, una volta sola');
    check(await p.evaluate(() => localStorage.getItem('fc-outbox')) === '[]', 'coda vuota dopo l’invio');
    st.reject = true; await p.click('#addEv'); await p.fill('#eTitle', 'Rifiutato'); await p.click('#eSave');
    await p.waitForFunction(() => /Non salvato/.test(document.querySelector('#toast').textContent)); await p.waitForTimeout(700);
    check(await p.locator('#dayList li:has-text("Rifiutato")').count() === 0 && await p.evaluate(() => localStorage.getItem('fc-outbox')) === '[]', 'modifica rifiutata dal server: avvisa, la toglie e non blocca la coda');
    await p.click('#setBtn'); check(await p.locator('#alerts input:disabled').count() === 7 && /solo chi/.test(await p.textContent('#alertsHint')), 'avvisi dei compleanni bloccati per chi non è amministratore');
  };
  const typing = async () => {
    const db = mkDb(), p = await real(db); await p.goto(url); await ready(p);
    await p.click('#setBtn'); await p.click('[data-k=madd]'); await p.keyboard.type('Nonna');
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); await p.keyboard.press('Tab'); await p.waitForTimeout(400);
    check(db.members.some(m => m.name === 'Nonna') && !db.members.some(m => m.name === 'Nuova persona'), 'nome scritto durante un aggiornamento: salvato');
  };
  const expired = async () => {
    const db = mkDb(), st = {}, p = await real(db, st); await p.goto(url); await ready(p);
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, session(now() - 60)]); st.offline = true;
    await p.addInitScript(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => !!window.__rete })); await p.reload();
    await p.waitForFunction(() => /offline/.test(document.querySelector('#status').textContent), null, { timeout: 5000 });
    check(await screen(p) === 'appview', 'accesso scaduto e niente rete: il calendario resta visibile');
    st.offline = false; await p.evaluate(() => { window.__rete = true; dispatchEvent(new Event('online')); }); await ready(p); check(await screen(p) === 'appview', 'tornata la rete: si aggiorna senza chiedere di accedere');
  };
  await Promise.all([drag(), layout(), ui(), remove(), notify(), swipe(), multi(), midnight(), offline(), typing(), expired()]);

  // Per ultimo, perché spegne il server: apertura offline subito dopo un aggiornamento
  const p = await page(null, {}, 'allow'); swVer = 'v1'; await p.goto(url + '?demo'); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500);
  swVer = 'v2'; await p.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await p.waitForFunction(async () => (await caches.keys()).join() === 'calendario-v2');
  server.closeAllConnections(); await new Promise(ok => server.close(ok));
  const ok = await p.goto(url + '?demo').then(() => p.title()).catch(e => e.message);
  check(ok === 'Calendario famiglia', 'si apre offline subito dopo un aggiornamento');
  await br.close();
  if (fail.length) { console.log(`\n${fail.length} controlli falliti`); process.exit(1); }
  console.log('\nTutti i controlli superati');
})();
