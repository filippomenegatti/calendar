// Controlla che i bug corretti nella 0.14.0 non tornino, e le funzioni che dipendono dal server (finto).
// Uso: node tests/regressioni.cjs   (Playwright con Chromium, più la rete per scaricare supabase-js).
// Il server è finto: non tocca mai i dati veri.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const HEADERS = require('./headers.cjs');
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
  r.writeHead(200, { ...HEADERS, 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); r.end(b);
});
const LIB = /https:\/\/cdn\.jsdelivr\.net[^']+/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))[0];
const lib = execFileSync('curl', ['-sf', '--retry', '3', LIB]);
const U = '11111111-1111-4111-8111-111111111111', C = '22222222-2222-4222-8222-222222222222', F = '33333333-3333-4333-8333-333333333333';
const P1 = '44444444-4444-4444-8444-444444444441', P2 = '44444444-4444-4444-8444-444444444442';
const mkDb = () => ({
  circle_users: [{ circle_id: C, family_id: F, role: 'member', user_id: U, remind_scope: 'family' }], circles: [{ id: C, alerts: [30, 7] }],
  families: [{ id: F, name: 'Noi', color: '#ff7a45' }],
  members: [{ id: P1, family_id: F, name: 'Uno', color: '#3b6cff', user_id: null }, { id: P2, family_id: F, name: 'Due', color: '#e8459b', user_id: U }],
  events: [], shift_types: [], shifts: [],
});
// Gli errori di accesso, come li manda Supabase: senza questa intestazione la libreria non ne legge il codice
const AUTH_ERR = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'X-Supabase-Api-Version', 'x-supabase-api-version': '2024-01-01' };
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
    if (/\/auth\/v1\/recover/.test(u.pathname)) { (st.recover ||= []).push({ ...JSON.parse(q.postData()), to: u.searchParams.get('redirect_to') }); return r.fulfill(st.mail || { status: 200, headers: h, json: {} }); }
    if (/\/auth\/v1\/user/.test(u.pathname)) {
      if (q.method() === 'PUT') { const { password } = JSON.parse(q.postData()); if (password === 'vecchia1') return r.fulfill({ status: 422, headers: AUTH_ERR, json: { code: 'same_password', message: 'New password should be different from the old password.' } }); st.password = password; }
      return r.fulfill({ status: 200, headers: h, json: JSON.parse(session(now() + 9e5)).user });
    }
    if (q.method() === 'GET') {
      let d = db[t] || []; if (/pgrst\.object/.test(q.headers().accept || '')) return r.fulfill({ status: 200, headers: h, json: d[0] || null });
      // Come Supabase: al massimo 1000 righe per richiesta, il totale solo se lo si chiede, e senza ordine le pagine non sono affidabili
      const from = +u.searchParams.get('offset') || 0, tot = d.length;
      if (from && !u.searchParams.has('order')) check(false, t + ': pagine chieste senza un ordine');
      d = d.slice(from, from + Math.min(st.max || 1000, +u.searchParams.get('limit') || 1000));
      const count = /count=exact/.test(q.headers().prefer || '') && !st.noCount ? tot : '*';
      if (st.hold && t === 'events') { const w = st.hold; st.hold = null; await w; } // risposta lenta, con i dati di quando è stata chiesta
      return r.fulfill({ status: 200, headers: { ...h, 'access-control-expose-headers': 'Content-Range', 'content-range': `${d.length ? `${from}-${from + d.length - 1}` : '*'}/${count}` }, json: d });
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
// Aspetta che una condizione diventi vera (al massimo 5 secondi): i controlli non dipendono dalla velocità del computer
const until = async f => { for (const end = Date.now() + 5000; Date.now() < end;) { if (await f()) return true; await new Promise(ok => setTimeout(ok, 50)); } return false; };
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(d); };

(async () => {
  await new Promise(ok => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`;
  const br = await chromium.launch();
  const page = async (db, st, sw = 'block') => {
    const c = await br.newContext({ viewport: { width: 390, height: 800 }, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: sw });
    await mock(c, db || mkDb(), st); const p = await c.newPage();
    p.on('pageerror', e => check(false, 'errore JavaScript: ' + e.message)); p.on('dialog', d => d.accept());
    p.on('console', m => { if (/Content Security Policy/.test(m.text()) && !st?.csp) check(false, m.text()); }); return p;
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
    await q.click('#dayList li[data-e]'); await q.click('#eDel'); await q.click('#dlOne'); check(await until(() => db.events[0].skip.join() === day(0)), 'giorno saltato inviato al server');
    await q.locator('#toast button').click(); await q.click('#dayList li[data-e]'); await q.click('#eDel'); await q.click('#dlAll'); check(await until(() => db.events.length === 0), 'eliminazione inviata al server');
    await q.locator('#toast button').click(); check(await until(() => db.events.length === 1 && db.events[0].created_by === by && db.events[0].remind[0] === 60), 'annullata: torna sul server con lo stesso autore e gli stessi avvisi');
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
    await p.click('#viewSeg [data-v="month"]'); const inGrid = () => p.evaluate(ks => ks.find(k => document.querySelector(`#grid [data-d="${k}"]`)), [day(3), day(2)]);
    if (!await inGrid()) await p.click('#next'); // l'ultimo giorno del mese, se è domenica, chiude la griglia
    const k = await inGrid();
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
    await s.click('#dayList li[data-e]'); await s.fill('#eTo', day(3)); await s.click('#eSave'); check(await until(() => db.events[0].days === 5), 'durata inviata al server');
  };
  // Eventi demo con turni: p1 e p2 adulti
  const shifts = async () => {
    const T = [{ id: 't1', name: 'Mattina', abbr: 'M', start: '06:00', end: '14:00', color: '#f2a900' }, { id: 't3', name: 'Notte', abbr: 'N', start: '22:00', end: '06:00', color: '#3b4a8f' }, { id: 't5', name: 'Riposo', abbr: 'R', start: '', end: '', color: '#14a37f' }];
    const p = await demo([E('a', 0, '08:00', '09:00')], { sh: { types: T, list: [{ member_id: 'p1', date: day(0), type_id: 't1' }, { member_id: 'p2', date: day(0), type_id: 't3' }, { member_id: 'p2', date: day(1), type_id: 't5' }] } });
    const list = () => p.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).SH.list), one = async (m, d) => (await list()).find(x => x.member_id === m && x.date === d);
    const band = (d, n = 0) => p.locator(`.tg-col[data-col="${day(d)}"] .tg-sh`).nth(n).boundingBox(), hour = async () => (await p.locator('.tg-body').boundingBox()).height / await p.evaluate(() => +getComputedStyle(document.querySelector('.tg-body')).getPropertyValue('--h'));
    const H = await hour(); check(Math.abs((await band(0)).height / H - 8) < .1, 'fascia del turno alta quanto la durata'); check(Math.abs((await band(0, 1)).height / H - 2) < .1, 'notte: fino a mezzanotte');
    check(await p.locator('.tg-allc .sh').count() === 3 && await p.locator('.tg-sh').count() === 2, 'sigla per ogni turno, fascia solo per quelli con orario');
    // Sopra la fascia si può ancora aggiungere un evento
    const b = await band(0); await p.mouse.click(b.x + 10, b.y + b.height - 20); check(await p.locator('#evD[open]').count() === 1, 'toccando la fascia si aggiunge un evento'); await p.click('#eCancel');
    check(/22:00–06:00 del giorno dopo/.test(await p.textContent('#dayList')), 'orario nella lista del giorno');
    // Mostrare e nascondere
    const tags = () => p.locator('.tg-allc .sh').count(), vis = async id => { await p.click('#shBtn'); await p.click(`#shVis [data-sv="${id}"]`); await p.click('#shClose'); };
    await vis('p2'); check(await tags() === 1, 'nascosti i turni di una persona sola'); await p.reload(); await p.waitForSelector('.tg-col'); check(await tags() === 1, 'la scelta resta dopo la riapertura');
    await vis(''); check(await tags() === 3, '«Tutti» li riaccende'); await vis(''); check(await tags() === 0 && await p.locator('.tg-sh').count() === 0, '«Tutti» li spegne'); await vis('p1'); check(await tags() === 1, 'da spenti, si accende solo la persona toccata'); await vis('');
    // Orario diverso dal solito, aggiornamento e rimozione
    await p.click('#shBtn'); await p.selectOption('#shWho', 'p1'); await p.locator('#shPal label', { hasText: 'Mattina' }).click();
    const tap = async d => { const l = p.locator(`#shGrid [data-sd="${day(d)}"]:not(.out)`); if (!await l.count()) await p.click(d > 0 ? '#shNext' : '#shPrev'); await l.click(); };
    check(await p.inputValue('#shFrom') === '06:00', 'proposto l’orario solito'); await tap(1); check((await one('p1', day(1))).start === '', 'orario solito: segue la categoria');
    await p.fill('#shFrom', '07:30'); await p.fill('#shTo', ''); await tap(2); check(!await one('p1', day(2)) && /sia inizio sia fine/.test(await p.textContent('#toast')), 'orario a metà: non segna e lo spiega');
    await p.fill('#shTo', '15:00'); check(/il solito di Mattina è 06:00–14:00/.test(await p.textContent('#shHint')), 'avvisa che è diverso dal solito');
    await tap(1); let x = await one('p1', day(1)); check(x.start === '07:30' && x.end === '15:00', 'il tocco aggiorna l’orario del giorno'); await tap(1); check(!await one('p1', day(1)), 'un altro tocco toglie il turno'); await tap(1);
    // Cambiando l'orario solito cambiano solo i giorni che lo seguono
    if (!await p.locator('#shTypesBox[open]').count()) await p.click('#shTypesBox summary'); await p.locator('#shTypes [data-st=t1] [data-s=start]').fill('05:00'); await p.locator('#shTypes [data-st=t1] [data-s=start]').blur(); await p.click('#shClose'); await p.click('#today');
    const mini = d => p.locator(`.tg-allc[data-pick="${day(d)}"] .shw small`).allTextContents(); check((await mini(0)).includes('5–14') && (await mini(1)).includes('7:30–15'), 'cambiato l’orario solito: i giorni diversi restano com’erano');
    // Server
    const TY = '88888888-8888-4888-8888-888888888888', db = mkDb(); db.shift_types = [{ id: TY, circle_id: C, name: 'Mattina', abbr: 'M', start_time: '06:00:00', end_time: '14:00:00', color: '#f2a900' }];
    db.shifts = [{ member_id: P2, date: day(0), type_id: TY, start_time: '07:00:00', end_time: '15:00:00' }];
    const q = await real(db); const sent = []; q.on('request', r => { if (r.method() === 'POST' && /\/shifts/.test(r.url())) sent.push(JSON.parse(r.postData())); });
    await q.goto(url); await ready(q); check(/07:00–15:00/.test(await q.textContent('#dayList')), 'orario letto dal server');
    await q.click('#dayList .shrow'); await q.fill('#shFrom', '08:00'); await q.fill('#shTo', '16:00'); await q.click(`#shGrid [data-sd="${day(0)}"]:not(.out)`);
    check(await until(() => sent[0]?.start_time === '08:00' && sent[0]?.end_time === '16:00'), 'orario inviato al server');
  };
  // Chromium non ha i campi data e ora di iOS: attiva le regole per iPhone e imita quella di Safari
  // (WebKit, RenderThemeIOS.mm, adjustInputElementButtonStyle), che vale solo per i campi con l'aspetto di sistema
  const iphone = async () => {
    for (const width of [390, 320]) {
      const p = await demo([], { members: [{ id: 'p1', name: 'Uno', color: '#3b6cff', bday: '1990-05-01' }], sh: { types: [{ id: 't1', name: 'Mattina', abbr: 'M', start: '06:00', end: '14:00', color: '#f2a900' }], list: [] } });
      await p.route(u => u.origin === new URL(url).origin && u.pathname === '/', async r => { const a = await r.fetch(), b = await a.text(); check(b.includes('@supports (-webkit-touch-callout:none)'), 'regole per iPhone presenti'); await r.fulfill({ response: a, body: b.replace('(-webkit-touch-callout:none)', '(display:grid)') }); });
      await p.setViewportSize({ width, height: 800 }); await p.reload();
      if (width === 320) await p.addStyleTag({ content: '*{letter-spacing:.12em}' }); // caratteri più larghi del solito: il risultato non deve dipendere dal font installato
      const fits = async (where, n) => {
        const bad = await p.evaluate(() => {
          const all = [...document.querySelectorAll('dialog[open] input:is([type=date],[type=time])')].filter(i => i.offsetParent);
          for (const i of all) if (getComputedStyle(i).appearance !== 'none') Object.assign(i.style, { boxSizing: 'content-box', padding: '0 .5em', minWidth: i.type === 'date' ? '100px' : '50px' });
          const box = all.map(i => [i, i.getBoundingClientRect()]), dlg = document.querySelector('dialog[open] .dlg');
          const out = box.filter(([i, b]) => { const c = i.parentElement.getBoundingClientRect(); return b.right > c.right + .5 || b.left < c.left - .5; }).length;
          const over = box.filter(([, a], k) => box.some(([, b], j) => j > k && a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5)).length;
          return { n: all.length, out, over, wide: dlg.scrollWidth > dlg.clientWidth };
        });
        check(bad.n === n && !bad.out && !bad.over && !bad.wide, `iPhone ${width}px, ${where}: campi data e ora dentro la loro colonna ${JSON.stringify(bad)}`);
      };
      await p.click('#shBtn'); if (!await p.locator('#shTypesBox[open]').count()) await p.click('#shTypesBox summary'); await fits('turni', 4); await p.click('#shClose');
      await p.click('#addEv'); await p.selectOption('#eRep', 'w'); await fits('evento', 5); await p.click('#eCancel');
      await p.click('#setBtn'); await p.evaluate(() => document.querySelectorAll('dialog[open] details').forEach(d => { d.open = true; })); await fits('compleanno', 1);
      await p.context().close();
    }
  };
  const recs = async () => {
    const next = day(5), p = await demo([E('a', 5, '10:00', '11:00'), E('x', 5, '', '', { title: 'Zia Pina', rep: 'y', kind: 'rem' })], { view: 'month' });
    const last = () => p.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).EV.list.at(-1)), toast = () => p.textContent('#toast');
    await p.click('#addEv'); check(await p.isVisible('#eDate') && !await p.isVisible('#rDay'), 'nuovo evento: resta la finestra di sempre');
    await p.click('#eMode [data-m=rec]'); check(!await p.isVisible('#eDate') && !await p.isVisible('#eRem') && !await p.isVisible('#eSw') && await p.isVisible('#rDay') && await p.textContent('#evH') === 'Nuova ricorrenza', 'ricorrenza: finestra corta');
    const set = async (k, y = '') => { await p.selectOption('#rMonth', String(+k.slice(5, 7) - 1)); await p.selectOption('#rDay', String(+k.slice(8))); await p.fill('#rYear', y); };
    await p.fill('#eTitle', 'Nonna Rosa');
    await set('2000-04-31'); await p.click('#eSave'); check(/31 aprile non esiste/.test(await toast()), '31 aprile: non salva');
    await set('2000-02-29', '1957'); await p.click('#eSave'); check(/29 febbraio 1957 non esiste/.test(await toast()), '29 febbraio di un anno non bisestile: non salva');
    await set(next, '57'); await p.click('#eSave'); check(/4 cifre/.test(await toast()) && await p.isVisible('#evD'), 'anno incompleto: non salva');
    const y = +next.slice(0, 4); await set(next, String(y - 70)); check(/compie 70 anni/.test(await p.textContent('#rHint')), 'anteprima con gli anni'); await p.click('#eSave');
    let e = await last(); check(e.kind === 'bday' && e.rep === 'y' && e.date === (y - 70) + next.slice(4) && !e.start && !e.remind.length, 'compleanno salvato');
    check(await p.locator(`.day[data-d="${next}"] .pill`).first().textContent() === 'Nonna Rosa' && await p.locator(`.day[data-d="${next}"] .pill .ric`).count() === 1, 'nel mese: con icona e prima degli altri eventi');
    check(/Compleanno di Nonna Rosa.*compie 70 anni/.test(await p.textContent('#rems')) && !/Nonna/.test(await p.textContent('#agenda')), 'in «Da ricordare», non doppia in agenda');
    check(/Compleanno di Nonna Rosa/.test(await p.textContent('#dayList')) && /compie 70 anni/.test(await p.textContent('#dayList')), 'nella lista del giorno');
    // Si riapre, si toglie l'anno e si cambia tipo
    await p.locator('#dayList li', { hasText: 'Nonna' }).click(); check(await p.inputValue('#rYear') === String(y - 70), 'riaperta con i suoi dati');
    await p.fill('#rYear', ''); await p.locator('#eOcc label', { hasText: 'Anniversario' }).click(); await p.click('#eSave'); e = await last();
    check(e.kind === 'anniv' && e.date === '1904' + next.slice(4) && !/\d+ anni/.test(await p.textContent('#dayList')), 'senza anno: nessuna età');
    // Un evento annuale già inserito diventa una ricorrenza
    await p.locator('#dayList li', { hasText: 'Zia Pina' }).click(); await p.click('#eMode [data-m=rec]'); check(await p.inputValue('#rDay') === String(+next.slice(8)) && await p.inputValue('#rYear') === '', 'trasformazione: stesso giorno, anno da scrivere'); await p.click('#eSave'); check((await last()).kind === 'bday', 'evento trasformato in ricorrenza');
    const dl = p.waitForEvent('download'); await p.click('#ics'); const f = fs.readFileSync(await (await dl).path(), 'utf8'); check(/SUMMARY:Anniversario di Nonna Rosa/.test(f) && /DTSTART;VALUE=DATE:2024/.test(f) && !/1904/.test(f), 'ricorrenze nel file .ics');
    await p.click('#viewSeg [data-v=week]'); const pill = p.locator('.tg-allc .pill.bday', { hasText: 'Nonna' }), b = await pill.boundingBox();
    await p.mouse.move(b.x + 10, b.y + 5); await p.mouse.down(); await p.waitForTimeout(350); check(await p.locator('.drag-ghost').count() === 0, 'le ricorrenze non si trascinano'); await p.mouse.up();
    if (!await p.locator('#evD[open]').count()) await pill.click(); await p.click('#eDel'); check(!await p.isVisible('#delD') && await pill.count() === 0, 'si elimina senza altre domande'); await p.locator('#toast button').click(); check(await pill.count() === 1, 'eliminazione annullata');
    await p.click('#who [data-p=p1]'); check(await p.locator('.pill.bday').count() === 0, 'nascosta con la persona a cui interessa');
    // 29 febbraio senza anno
    await p.click('#addEv'); await p.click('#eMode [data-m=rec]'); await p.fill('#eTitle', 'Bis'); await set('2000-02-29'); await p.locator('#ePeople label').first().click(); await p.click('#ePeople label >> nth=1'); if (!await p.locator('#ePeople input:checked').count()) await p.locator('#ePeople label').first().click(); await p.click('#eSave'); check((await last()).date === '1904-02-29', '29 febbraio senza anno accettato');
    // Server
    const db = mkDb(); db.events = [{ id: 'r1', title: 'Luca', date: '1980-' + day(0).slice(5), people: [P2], rep: 'y', kind: 'bday', notes: '', cm: '', color: '' }];
    const q = await real(db), sent = []; q.on('request', r => { if (r.method() === 'POST' && /\/events/.test(r.url())) sent.push(JSON.parse(r.postData())); });
    await q.goto(url); await ready(q); await q.locator('#dayList li', { hasText: 'Luca' }).click(); await q.fill('#eNotes', 'libro'); await q.click('#eSave'); await q.waitForTimeout(300);
    check(sent[0]?.kind === 'bday' && sent[0]?.notes === 'libro' && sent[0]?.date === '1980-' + day(0).slice(5) && sent[0]?.start_time === null, 'ricorrenza letta e inviata al server');
  };
  // Compleanni dei componenti: visibili a tutti, anche con la persona nascosta
  const family = async () => {
    const p = await demo([E('a', 0, '', '', { people: ['p2'] })], { view: 'month', members: [{ id: 'p1', name: 'Uno', color: '#3b6cff' }, { id: 'p2', name: 'Due', color: '#e8459b', bday: '1990-' + day(0).slice(5) }] });
    await p.click('#who [data-p=p2]'); const seen = async () => await p.locator('.pill.bday', { hasText: 'Due' }).count() === 1 && /Due/.test(await p.textContent('#dayList'));
    check(await seen() && /Compleanno di Due/.test(await p.textContent('#rems')) && await p.locator('.pill[data-e=a]').count() === 0, 'persona nascosta: via gli impegni, resta il compleanno');
    await p.click('#viewSeg [data-v=week]'); check(await seen(), 'anche nella settimana');
    await p.click('.tg .pill.bday'); check(await p.isVisible('#fams [data-m=p2] [data-k=bday]') && !await p.isVisible('#fams [data-m=p1] [data-k=bday]'), 'toccando il compleanno si apre la scheda della persona'); await p.click('#setClose');
    await p.locator('#dayList li', { hasText: 'Due' }).first().click(); await p.fill('#fams [data-m=p2] [data-k=bday]', '1990-' + day(1).slice(5)); await p.locator('#fams [data-m=p2] [data-k=bday]').blur(); await p.click('#setClose');
    check(await p.locator(`.tg-allc[data-pick="${day(0)}"] .pill.bday`).count() === 0 && !/Compie/.test(await p.textContent('#dayList')), 'anche dalla lista del giorno, e la data si può cambiare');
  };
  const ending = async () => {
    const p = await demo([E('w', -14, '15:00', '16:00', { rep: 'w', title: 'Corso' })]), n = () => p.locator('.tg-ev[data-e=w]').count();
    const ev = () => p.evaluate(() => JSON.parse(localStorage.getItem('fc-demo-data')).EV.list[0]), week = async k => { for (let i = 0; i < 7; i++) { await p.click(k > 0 ? '#next' : '#prev'); if (await n()) return true; } return false; };
    await p.click('.tg-ev[data-e=w]'); check(await p.isVisible('#eUntil') && /per sempre/.test(await p.textContent('#eUntilH')), 'evento che si ripete: si può scegliere quando finisce');
    await p.fill('#eUntil', day(-20)); await p.click('#eSave'); check(await p.locator('#evD[open]').count() === 1 && /prima del primo giorno/.test(await p.textContent('#toast')), 'fine prima dell’inizio: non salva');
    await p.fill('#eUntil', day(6)); check(/\(3 volte in tutto\)/.test(await p.textContent('#eUntilH')), 'indica l’ultima volta e quante sono'); await p.click('#eSave');
    check((await ev()).until === day(6) && await n() === 1 && !await week(1), 'dopo la data di fine non compare più'); await p.click('#today'); check(await week(-1), 'prima sì'); await p.click('#today');
    await p.click('.tg-ev[data-e=w]'); await p.fill('#eUntil', ''); await p.click('#eSave'); check((await ev()).until === '' && await week(1), 'senza data riprende'); await p.click('#today');
    await p.click('.tg-ev[data-e=w]'); await p.click('#eDel'); await p.click('#dlNext'); check(await n() === 0 && !await week(1), 'eliminate questa volta e le successive'); await p.click('#today'); check(await week(-1), 'quelle passate restano'); await p.click('#today');
    await p.locator('#toast button').click(); check(await n() === 1 && (await ev()).until === '', 'annullato: torna senza fine');
    await week(-1); await week(-1); await p.click('.tg-ev[data-e=w]'); await p.click('#eDel'); check(!await p.isVisible('#dlNext'), 'dalla prima volta: basta «tutte le volte»'); await p.click('#dlX'); await p.selectOption('#eRep', ''); check(!await p.isVisible('#eUntil'), 'se non si ripete non si chiede la fine'); await p.click('#eCancel');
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
    await p.waitForFunction(() => /Non salvato/.test(document.querySelector('#toast').textContent));
    check(await until(async () => await p.locator('#dayList li:has-text("Rifiutato")').count() === 0 && await p.evaluate(() => localStorage.getItem('fc-outbox')) === '[]'), 'modifica rifiutata dal server: avvisa, la toglie e non blocca la coda');
    await p.click('#setBtn'); check(await p.locator('#alerts input:disabled').count() === 7 && /solo chi/.test(await p.textContent('#alertsHint')), 'avvisi dei compleanni bloccati per chi non è amministratore');
  };
  const many = async () => {
    const db = mkDb(), st = {}, T = '55555555-5555-4555-8555-555555555555', p = await real(db, st);
    db.shift_types = [{ id: T, name: 'Mattina', abbr: 'M' }];
    for (let i = -399; i <= 350; i++) for (const m of [P1, P2]) db.shifts.push({ member_id: m, date: day(i), type_id: T });
    for (let i = 0; i < 2300; i++) db.events.push({ id: `66666666-6666-4666-8666-${String(i).padStart(12, '0')}`, circle_id: C, title: i === 2299 ? 'Ultimo evento' : 'Evento ' + i, date: day(i === 2299 ? 0 : -500 - i % 300), people: [P1], rep: '', kind: '' });
    await p.goto(url); await ready(p);
    const n = () => p.evaluate(() => { const c = JSON.parse(localStorage.getItem('fc-cache')); return [c.SH.list.length, new Set(c.EV.list.map(e => e.id)).size, c.EV.list.length].join(); });
    check(await n() === '1500,2300,2300', `più di 1000 turni ed eventi: ci sono tutti, una volta sola (${await n()})`);
    check(await p.locator('#dayList li:has-text("Ultimo evento")').count() === 1, 'l’evento oltre la millesima riga si vede nel giorno');
    Object.assign(st, { noCount: true, max: 700 }); await p.evaluate(() => localStorage.removeItem('fc-cache')); await p.reload(); await ready(p);
    check(await n() === '1500,2300,2300', `anche se il server non dice il totale e manda meno righe per volta (${await n()})`);
    // Due caricamenti sovrapposti: il più vecchio, arrivato per ultimo, non rimette i dati vecchi
    const db2 = mkDb(), s2 = {}, q = await real(db2, s2), load = () => q.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const E = title => [{ id: T, circle_id: C, title, date: day(0), people: [P1], rep: '', kind: '' }]; db2.events = E('Titolo vecchio');
    await q.goto(url); await ready(q); let free; s2.hold = new Promise(ok => { free = ok; }); await load(); await until(() => !s2.hold);
    db2.events = E('Titolo nuovo'); await load(); await q.waitForSelector('#dayList li:has-text("Titolo nuovo")'); free(); await q.waitForTimeout(500);
    check(await q.locator('#dayList li:has-text("Titolo nuovo")').count() === 1, 'un caricamento lento non copre quello più recente');
  };
  const typing = async () => {
    const db = mkDb(), p = await real(db); await p.goto(url); await ready(p);
    await p.click('#setBtn'); await p.click('[data-k=madd]'); await p.keyboard.type('Nonna');
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); await p.keyboard.press('Tab');
    check(await until(() => db.members.some(m => m.name === 'Nonna') && !db.members.some(m => m.name === 'Nuova persona')), 'nome scritto durante un aggiornamento: salvato');
  };
  const expired = async () => {
    const db = mkDb(), st = {}, p = await real(db, st); await p.goto(url); await ready(p);
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, session(now() - 60)]); st.offline = true;
    await p.addInitScript(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => !!window.__rete })); await p.reload();
    await p.waitForFunction(() => /offline/.test(document.querySelector('#status').textContent), null, { timeout: 5000 });
    check(await screen(p) === 'appview', 'accesso scaduto e niente rete: il calendario resta visibile');
    st.offline = false; await p.evaluate(() => { window.__rete = true; dispatchEvent(new Event('online')); }); await ready(p); check(await screen(p) === 'appview', 'tornata la rete: si aggiorna senza chiedere di accedere');
  };
  const password = async () => {
    const st = {}, p = await page(mkDb(), st), msg = () => p.textContent('#gMsg'); await p.goto(url); await p.waitForSelector('#gForgot');
    await p.click('#gForgot'); check(!st.recover && /Scrivi qui sopra la tua email/.test(await msg()), 'password dimenticata: senza email non chiede nulla al server');
    await p.fill('#gEmail', 'prova@example.com'); await p.click('#gForgot'); await until(async () => /ricevi un link/.test(await msg()));
    check(st.recover?.[0].email === 'prova@example.com' && st.recover[0].to === url && /ricevi un link/.test(await msg()), 'password dimenticata: chiede la mail, con ritorno all’app');
    st.mail = { status: 400, headers: AUTH_ERR, json: { code: 'email_address_not_authorized', message: 'Email address not authorized' } }; await p.click('#gForgot');
    check(await until(async () => /non può ancora mandare mail/.test(await msg())), 'password dimenticata: se il servizio email manca, lo dice');
    await p.click('#tUp'); check(!await p.isVisible('#gForgot'), 'in Crea account il link non c’è');
    // Dal link della mail, anche se l'app era rimasta in demo
    const s = JSON.parse(session(now() + 9e5)), link = `#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery`;
    const s2 = {}, q = await page(mkDb(), s2); await q.addInitScript(() => { if (!localStorage.getItem('_s')) { localStorage.setItem('fc-demo', 'true'); localStorage.setItem('_s', '1'); } });
    const tab = await q.context().newPage(); await tab.goto(url); await tab.waitForSelector('#gForgot'); // la scheda da cui si è chiesta la mail
    await q.goto(url + link); await q.waitForSelector('#pwD[open]'); check(!/access_token/.test(q.url()), 'link della mail: si apre la scelta della password e l’indirizzo viene ripulito');
    await q.fill('#pwNew', 'vecchia1'); await q.click('#pwGo'); check(await until(async () => /già/.test(await q.textContent('#pwMsg'))) && await q.isVisible('#pwD'), 'stessa password di prima: lo dice e resta aperta');
    await q.fill('#pwNew', 'nuova-password'); await q.click('#pwGo'); await q.waitForSelector('#okD[open]'); check(s2.password === 'nuova-password' && !await q.isVisible('#pwD'), 'nuova password salvata'); await q.click('#okGo'); await ready(q);
    check(await screen(q) === 'appview', 'dopo il cambio si è nel calendario vero, non nella demo');
    check(await tab.evaluate(() => !document.querySelector('#pwD').open), 'nelle altre schede aperte la scelta della password non compare');
    const dead = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    const o = await page(mkDb(), {}); await o.goto(url + dead); check(await until(async () => /scaduto o già usato/.test(await o.textContent('#gMsg'))) && await screen(o) === 'gate', 'link scaduto: lo spiega');
    const v = await real(mkDb(), {}); await v.goto(url + dead); await ready(v); check(await screen(v) === 'appview', 'link scaduto con un accesso valido: si resta dentro');
  };
  const csp = async () => {
    const p = await page(mkDb(), { csp: true }); await p.goto(url + '?demo');
    const r = await p.evaluate(async () => { const bad = []; addEventListener('securitypolicyviolation', e => bad.push(e.effectiveDirective));
      await fetch('https://example.com/?dati=1').catch(() => {}); new Image().src = 'https://example.com/x.png';
      const s = document.createElement('script'); s.src = 'https://example.com/x.js'; document.head.append(s); await new Promise(ok => setTimeout(ok, 300)); return bad.sort().join(); });
    check(r === 'connect-src,img-src,script-src-elem', `Content-Security-Policy: niente dati o codice da altri indirizzi (${r})`);
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), host = /SB_URL='https:\/\/([^']+)'/.exec(html)[1], c = HEADERS['Content-Security-Policy'];
    check(c.includes('https://' + host) && c.includes('wss://' + host), 'Content-Security-Policy: ammette il progetto Supabase dell’app');
  };
  const endpoints = () => {
    const sup = path.resolve(root, '..', 'supabase'), dir = path.join(sup, 'migrations');
    const ts = /String\.raw`([^`]+)`/.exec(fs.readFileSync(path.join(sup, 'functions', 'push', 'endpoint.ts'), 'utf8'))[1];
    const sql = fs.readdirSync(dir).sort().map(f => /push_subscriptions_endpoint_check check[\s\S]*?endpoint ~ '([^']+)'/.exec(fs.readFileSync(path.join(dir, f), 'utf8'))?.[1]).filter(Boolean).pop();
    check(ts === sql, 'servizi push ammessi: funzione e database hanno lo stesso elenco');
    const rx = new RegExp(ts), yes = ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-par02p.notify.windows.com/w/?token=a'];
    const no = ['http://fcm.googleapis.com/a', 'https://example.com/a', 'https://fcm.googleapis.com.example.com/a', 'https://fcm.googleapis.com@example.com/a', 'https://example.com/https://fcm.googleapis.com/', 'https://example.com\\.push.apple.com/a', 'https://fcm.googleapis.com:8443/a', 'https://169.254.169.254/a'];
    check(yes.every(x => rx.test(x)) && !no.some(x => rx.test(x)), 'servizi push ammessi: solo quelli dei browser');
  };
  endpoints();
  await Promise.all([password(), csp(), drag(), layout(), ui(), remove(), notify(), swipe(), multi(), shifts(), iphone(), recs(), family(), ending(), midnight(), offline(), many(), typing(), expired()]);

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
