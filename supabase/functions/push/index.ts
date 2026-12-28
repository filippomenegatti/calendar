// Funzione "push": invia le notifiche di Calendario famiglia.
// Azioni (POST, corpo JSON):
//   {action:"daily"}  ogni mattina, chiamata da pg_cron con l'intestazione x-cron-secret
//   {action:"reminders"} ogni 5 minuti: promemoria dei singoli eventi in scadenza
//   {action:"test"}   notifica di prova ai dispositivi dell'utente che la chiede (token di accesso)
//   {action:"diag"}   diagnostica per la famiglia dell'utente (token di accesso)
//   {action:"vapid"}  crea le chiavi VAPID se mancano e restituisce quella pubblica
// Ogni notifica viene scritta in notification_log con l'esito (sent, no_device, failed):
// quelle non consegnate vengono ritentate dal giro dei promemoria finché sono ancora utili.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";
import { PUSH_ENDPOINT } from "./endpoint.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function vapidKeys() {
  const { data: pub } = await sb.from("app_public").select("value").eq("name", "vapid_public").maybeSingle();
  const { data: priv } = await sb.from("app_secrets").select("value").eq("name", "vapid_private").maybeSingle();
  if (pub && priv) return { publicKey: pub.value, privateKey: priv.value };
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = b64url(await crypto.subtle.exportKey("raw", kp.publicKey));
  const privateKey = (await crypto.subtle.exportKey("jwk", kp.privateKey)).d!;
  await sb.from("app_secrets").upsert({ name: "vapid_private", value: privateKey });
  await sb.from("app_public").upsert({ name: "vapid_public", value: publicKey });
  return { publicKey, privateKey };
}

type Sub = { endpoint: string; p256dh: string; auth: string; user_id: string; fails?: number };
type Outcome = { devices: number; delivered: number; gone: number; failed: number; detail: string };
async function send(subs: Sub[], payload: Record<string, unknown>): Promise<Outcome> {
  const out: Outcome = { devices: subs.length, delivered: 0, gone: 0, failed: 0, detail: "" };
  if (!subs.length) { out.detail = "nessun dispositivo con le notifiche attive"; return out; }
  const { publicKey, privateKey } = await vapidKeys();
  webpush.setVapidDetails("mailto:calendario@example.com", publicKey, privateKey);
  const errs: string[] = [];
  for (const s of subs) {
    if (!PUSH_ENDPOINT.test(s.endpoint)) { out.failed++; errs.push("indirizzo di un servizio non riconosciuto"); continue; }
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 86400, urgency: "high" });
      out.delivered++;
      await sb.from("push_subscriptions").update({ last_ok: new Date().toISOString(), last_error: null, fails: 0 }).eq("endpoint", s.endpoint);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        // il telefono ha cancellato l'iscrizione (app reinstallata, dati cancellati, permesso tolto)
        out.gone++; errs.push(`iscrizione scaduta (${code}), rimossa`);
        await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      } else {
        out.failed++;
        const msg = `${code ?? "rete"}: ${(e as Error).message}`.slice(0, 250);
        errs.push(msg); console.error("push non inviata", msg);
        await sb.from("push_subscriptions").update({ last_error: msg, fails: (s.fails ?? 0) + 1 }).eq("endpoint", s.endpoint);
      }
    }
  }
  out.detail = `${out.delivered} di ${subs.length} dispositivi` + (errs.length ? ` · ${errs.join("; ")}` : "");
  return out;
}

// Invia una volta sola per chiave. La riga viene creata prima dell'invio (così due giri non inviano doppio)
// e poi aggiornata con l'esito; se non è arrivata a nessun dispositivo resta da ritentare fino a retryUntil.
type Note = { key: string; user: string; circle: string; kind: string; payload: Record<string, unknown>; retryUntil?: number };
async function deliver(n: Note, subsOf: (u: string) => Sub[]) {
  const { error } = await sb.from("notification_log").insert({
    key: n.key, user_id: n.user, circle_id: n.circle, kind: n.kind, title: String(n.payload.title ?? ""),
    status: "failed", payload: n.payload, retry_until: n.retryUntil ? new Date(n.retryUntil).toISOString() : null,
  });
  if (error) return "skip"; // già gestita da un giro precedente
  return await record(n.key, subsOf(n.user), n.payload, 0);
}
async function record(key: string, subs: Sub[], payload: Record<string, unknown>, attempts: number) {
  const o = await send(subs, payload);
  const status = o.delivered > 0 ? "sent" : subs.length ? "failed" : "no_device";
  await sb.from("notification_log").update({
    status, devices: o.devices, delivered: o.delivered, attempts: attempts + 1, detail: o.detail.slice(0, 500),
    sent_at: new Date().toISOString(), ...(status === "sent" ? { payload: null, retry_until: null } : {}),
  }).eq("key", key);
  return status;
}
// Ritenta le notifiche non consegnate, appena chi le doveva ricevere ha di nuovo un dispositivo attivo
async function retryPending(subsOf: (u: string) => Sub[], events: Ev[]) {
  const { data, error } = await sb.from("notification_log").select("key, user_id, payload, attempts, status")
    .in("status", ["no_device", "failed"]).gt("retry_until", new Date().toISOString()).lt("attempts", 8).limit(200);
  if (error) throw error;
  let retried = 0, recovered = 0;
  for (const r of data ?? []) {
    // evento cancellato o spostato nel frattempo: il vecchio promemoria non serve più
    const k = /^rem:([^:]+):(\d{4}-\d\d-\d\d):(\d\d:\d\d):/.exec(r.key);
    if (k) {
      const e = events.find((x) => x.id === k[1]);
      if (!e || !occurs(e, parse(k[2])) || (e.start_time ?? "09:00").slice(0, 5) !== k[3]) {
        await sb.from("notification_log").update({ retry_until: null, detail: "evento cancellato o spostato" }).eq("key", r.key);
        continue;
      }
    }
    const subs = subsOf(r.user_id);
    if (!subs.length || !r.payload) continue; // ancora nessun dispositivo: riprovo al prossimo giro senza contare il tentativo
    retried++;
    if (await record(r.key, subs, r.payload, r.attempts) === "sent") recovered++;
  }
  return { retried, recovered };
}

// ---------- date (tutto in UTC, a partire dalla data di Roma) ----------
const romeToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
const parse = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
const MESI = ["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
// Il 31 nei mesi corti e il 29 febbraio valgono l'ultimo giorno del mese (come nell'app)
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
function nextOccurrence(dateKey: string, today: Date) {
  const b = parse(dateKey);
  const at = (y: number) => new Date(Date.UTC(y, b.getUTCMonth(), Math.min(b.getUTCDate(), lastDay(y, b.getUTCMonth()))));
  let nx = at(today.getUTCFullYear());
  if (nx < today) nx = at(today.getUTCFullYear() + 1);
  if (nx < b) nx = b; // la prima volta deve ancora arrivare
  return { nx, n: Math.round((nx.getTime() - today.getTime()) / 864e5), years: nx.getUTCFullYear() - b.getUTCFullYear() };
}
type Ev = { id: string; circle_id: string; title: string; date: string; days?: number; start_time: string | null; end_time?: string | null; people: string[]; rep: string; kind: string; driver: string | null; driver_other: boolean; items: { t: string; who?: string; done?: boolean }[]; remind?: number[]; skip?: string[]; rep_until?: string | null; created_by?: string | null; cm?: string | null };
function occurs(e: Ev, d: Date) {
  const s = parse(e.date);
  if (d < s) return false;
  if (!e.rep) return s.getTime() === d.getTime();
  const k = d.toISOString().slice(0, 10);
  if ((e.rep_until && k > e.rep_until) || e.skip?.includes(k)) return false; // serie finita o volta saltata
  if (e.rep === "w") return s.getUTCDay() === d.getUTCDay();
  if (d.getUTCDate() !== Math.min(s.getUTCDate(), lastDay(d.getUTCFullYear(), d.getUTCMonth()))) return false;
  return e.rep === "m" || s.getUTCMonth() === d.getUTCMonth();
}

// Eventi di più giorni: date è il primo, days quanti ne dura. A che punto cade un giorno (0 = il primo), o -1
const nDays = (e: Ev) => Math.max(1, e.days ?? 1);
function occIndex(e: Ev, d: Date) {
  for (let i = 0; i < nDays(e); i++) if (occurs(e, addDays(d, -i))) return i;
  return -1;
}
const GG = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const shortDay = (d: Date) => `${GG[d.getUTCDay()]} ${d.getUTCDate()} ${MESI[d.getUTCMonth()].slice(0, 3)}`;
const until = (e: Ev, first: Date) => nDays(e) > 1 ? `fino a ${shortDay(addDays(first, nDays(e) - 1))}` : "";

function bdayText(name: string, kid: boolean, n: number, age: number) {
  if (n === 0) return `Oggi ${name} compie ${age} anni. Chiamata, torta e foto di rito!`;
  if (n === 1) return "Domani! Regalo incartato? Biglietto firmato da tutti?";
  if (kid) {
    if (n <= 7) return `Una settimana ai suoi ${age} anni: hai già il regalo?`;
    if (n <= 15) return `Fra due settimane ${age} anni. Sentite i genitori per non fare doppioni.`;
    return `Un mese ai ${age} anni: è il momento di chiedere ai genitori cosa desidera.`;
  }
  if (n <= 7) return "Ultima settimana: niente regali da benzinaio, eh.";
  if (n <= 15) return "Ricordati il regalo! Regalo di gruppo? Proponilo in famiglia.";
  return "Manca un mese: annota cosa le piacerebbe, così non ti riduci all'ultimo.";
}
// Ricorrenze (compleanni di amici e parenti, anniversari, altro): title è solo il nome, l'anno 1904 vuol dire "non indicato"
const REC = ["bday", "anniv", "occ"];
function recNote(e: Ev, n: number, y: number) {
  const years = parse(e.date).getUTCFullYear() === 1904 ? 0 : y, t = years === 1 ? "1 anno" : `${years} anni`;
  const name = e.kind === "occ" || /^(compleanno|anniversario)\b/i.test(e.title) ? e.title : `${e.kind === "bday" ? "Compleanno" : "Anniversario"} di ${e.title}`;
  const age = !years ? "" : e.kind === "bday" ? `, compie ${t}` : e.kind === "anniv" ? `, ${t} insieme` : `, ${t}`;
  const text = e.kind === "bday"
    ? n === 0 ? "Chiamata o messaggio di auguri!" : n === 1 ? "Regalo incartato?" : n <= 7 ? "Il regalo c'è già?" : n <= 15 ? "Ricordati il regalo!" : "C'è tempo per pensare al regalo."
    : e.kind === "anniv"
    ? n === 0 ? "Un messaggio di auguri è d'obbligo." : n === 1 ? "Auguri pronti?" : n < 15 ? "Un pensiero o due righe di auguri?" : "C'è tempo per pensare a un regalo o a una cena."
    : n >= 15 ? "Segnatelo per tempo." : n > 1 ? "Manca poco." : "";
  return { name, age, text };
}
// Toccando la notifica l'app si apre su quel giorno (ed evidenzia l'evento)
const dayUrl = (day: string, ev?: string) => `/?giorno=${day}` + (ev ? `&evento=${ev}` : "");
const inText = (n: number) => n === 0 ? "oggi" : n === 1 ? "domani" : `tra ${n} giorni`;

async function daily() {
  const todayKey = romeToday();
  const today = parse(todayKey), tomorrow = addDays(today, 1);
  const tomorrowKey = tomorrow.toISOString().slice(0, 10);
  const [circles, members, events, users, subs, types, shifts] = await Promise.all([
    sb.from("circles").select("id, alerts"),
    sb.from("members").select("id, circle_id, family_id, name, bday, kid, user_id"),
    sb.from("events").select("id, circle_id, title, date, days, start_time, end_time, people, rep, kind, driver, driver_other, items, skip, rep_until, created_by, cm"),
    sb.from("circle_users").select("circle_id, user_id, family_id, remind_scope"),
    sb.from("push_subscriptions").select("endpoint, p256dh, auth, user_id, fails"),
    sb.from("shift_types").select("id, name, start_time, end_time"),
    sb.from("shifts").select("member_id, type_id, start_time, end_time").eq("date", tomorrowKey),
  ]);
  for (const r of [circles, members, events, users, subs, types, shifts]) if (r.error) throw r.error;
  const shiftLine = (memberId: string) => {
    const sh = (shifts.data ?? []).find((x) => x.member_id === memberId);
    const t = sh && (types.data ?? []).find((x) => x.id === sh.type_id);
    // l'orario del giorno, se diverso dal solito, altrimenti quello della categoria
    const [a, b] = sh?.start_time && sh.end_time ? [sh.start_time, sh.end_time] : [t?.start_time, t?.end_time];
    return t ? `Turno: ${t.name}${a && b ? ` ${a.slice(0, 5)}-${b.slice(0, 5)}` : ""}` : "";
  };
  const subsOf = (u: string) => (subs.data as Sub[]).filter((s) => s.user_id === u);
  const out: { user: string; key: string; kind: string; circle: string; payload: Record<string, unknown> }[] = [];

  for (const c of circles.data ?? []) {
    const alerts: number[] = c.alerts ?? [30, 15, 7, 1];
    const cu = (users.data ?? []).filter((u) => u.circle_id === c.id).map((u) => u.user_id as string);
    const cm = (members.data ?? []).filter((m) => m.circle_id === c.id);
    const ce = (events.data as Ev[]).filter((e) => e.circle_id === c.id);
    const nameOf = (id: string | null) => cm.find((m) => m.id === id)?.name ?? "";

    for (const m of cm) {
      if (!m.bday) continue;
      const { nx, n, years } = nextOccurrence(m.bday, today);
      if (!alerts.includes(n)) continue;
      for (const u of cu) {
        if (u === m.user_id) continue; // niente promemoria del proprio compleanno
        out.push({ user: u, key: `bday:${m.id}:${n}`, kind: "bday", circle: c.id, payload: {
          title: `Compleanno di ${m.name} ${inText(n)}`,
          body: `${nx.getUTCDate()} ${MESI[nx.getUTCMonth()]}. ${bdayText(m.name, m.kid, n, years)}`,
          tag: `bday-${m.id}`, url: dayUrl(nx.toISOString().slice(0, 10)),
        } });
      }
    }
    for (const e of ce) {
      // Promemoria che si ripetono ogni anno (ricorrenze, scadenze): avvisi in anticipo come i compleanni
      if (!["rem", "ann", "home"].includes(e.kind) || e.rep !== "y") continue;
      const { nx, n } = nextOccurrence(e.date, today);
      if (!alerts.includes(n) || !occurs(e, nx)) continue;
      for (const u of cu) out.push({ user: u, key: `ann:${e.id}:${n}`, kind: "yearly", circle: c.id, payload: {
        title: `${e.title} ${inText(n)}`,
        body: `${nx.getUTCDate()} ${MESI[nx.getUTCMonth()]}. ` + (n >= 15 ? "Segnatelo per tempo." : n >= 7 ? "Manca circa una settimana: è il momento di occupartene." : n >= 1 ? "Ci siamo quasi." : "È oggi!"),
        tag: `ann-${e.id}`, url: dayUrl(nx.toISOString().slice(0, 10), e.id),
      } });
    }
    // Ricorrenze: a chi interessano, non a tutta la cerchia
    for (const e of ce) {
      if (!REC.includes(e.kind)) continue;
      const { nx, n, years } = nextOccurrence(e.date, today);
      if (!alerts.includes(n) || !occurs(e, nx)) continue;
      const { name, age, text } = recNote(e, n, years);
      for (const u of recipients(e, cm as Member[], (users.data as CU[]).filter((x) => x.circle_id === c.id))) {
        out.push({ user: u, key: `ric:${e.id}:${n}`, kind: e.kind === "bday" ? "bday" : "yearly", circle: c.id, payload: {
          title: `${name} ${inText(n)}`, body: `${nx.getUTCDate()} ${MESI[nx.getUTCMonth()]}${age}. ${text}`.trim(),
          tag: `ric-${e.id}`, url: dayUrl(nx.toISOString().slice(0, 10), e.id),
        } });
      }
    }
    // Riepilogo di domani per chi è collegato a una persona
    // (un evento di più giorni conta quando inizia e quando finisce a un'ora precisa: in mezzo non fa partire l'avviso)
    const tom = ce.filter((e) => !REC.includes(e.kind)).map((e) => ({ e, i: occIndex(e, tomorrow) })).filter((x) => x.i >= 0)
      .map((x) => ({ ...x, last: x.i > 0 && x.i === nDays(x.e) - 1, t: x.i ? "" : x.e.start_time ?? "" })).sort((a, b) => a.t.localeCompare(b.t));
    for (const m of cm) {
      if (!m.user_id || !cu.includes(m.user_id)) continue;
      const mine = tom.filter(({ e }) => e.people.includes(m.id) || e.driver === m.id || (e.items ?? []).some((i) => i.who === m.id && !i.done));
      if (!mine.some((x) => !x.i || (x.last && x.e.start_time && x.e.end_time))) continue;
      const lines = mine.map(({ e, i, last }) => {
        const extra: string[] = [];
        if (i) return `${e.title} (${last ? `ultimo giorno${e.start_time && e.end_time ? `, fino alle ${e.end_time}` : ""}` : `giorno ${i + 1} di ${nDays(e)}`})`;
        if (nDays(e) > 1) extra.push(until(e, tomorrow));
        if (e.driver === m.id) extra.push("accompagni tu");
        else if (e.driver) extra.push(`accompagna ${nameOf(e.driver)}`);
        else if (e.driver_other) extra.push("accompagna qualcun altro, vedi note");
        const todo = (e.items ?? []).filter((i) => i.who === m.id && !i.done).map((i) => i.t);
        if (todo.length) extra.push(`porti: ${todo.join(", ")}`);
        return `${e.start_time ?? "Tutto il giorno"} ${e.title}${extra.length ? ` (${extra.join("; ")})` : ""}`;
      });
      out.push({ user: m.user_id, key: `tomorrow`, kind: "tomorrow", circle: c.id, payload: {
        title: mine.length === 1 ? "Domani hai un impegno" : `Domani hai ${mine.length} impegni`,
        body: [shiftLine(m.id), ...lines].filter(Boolean).join("\n"), tag: "domani", url: dayUrl(tomorrowKey),
      } });
    }
  }

  // se non arriva subito (nessun dispositivo attivo) si ritenta fino alle 21
  const retryUntil = romeToUtc(todayKey, "21:00");
  const tally: Record<string, number> = { sent: 0, no_device: 0, failed: 0, skip: 0 };
  for (const o of out) {
    tally[await deliver({ key: `${todayKey}|${o.user}|${o.key}`, user: o.user, circle: o.circle, kind: o.kind, payload: o.payload, retryUntil }, subsOf)]++;
  }
  await sb.from("notification_log").delete().lt("sent_at", new Date(Date.now() - 60 * 864e5).toISOString());
  return { date: todayKey, notifications: out.length, ...tally };
}

// Ora di Roma -> istante UTC (gestisce l'ora legale)
function romeToUtc(dateKey: string, hm: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return guess - (wall - guess);
}
function before(off: number, allDay: boolean) {
  if (off === 0) return allDay ? "Oggi" : "Inizia adesso";
  if (off < 60) return `Tra ${off} minuti`;
  if (off < 1440) return off === 60 ? "Tra un'ora" : `Tra ${Math.round(off / 60)} ore`;
  if (off === 1440) return "Domani";
  if (off === 10080) return "Tra una settimana";
  return `Tra ${Math.round(off / 1440)} giorni`;
}

type Member = { id: string; circle_id: string; family_id: string | null; name: string; user_id: string | null };
type CU = { circle_id: string; user_id: string; family_id: string | null; remind_scope: string };
type Due = { e: Ev; dateKey: string; off: number; fire: number; start: number; hm: string; users: string[] };

// Chi riceve il promemoria di un evento: chi è coinvolto (persone, chi accompagna, chi porta qualcosa) se ha
// un account collegato, chi l'ha creato, e in più, secondo la preferenza di ciascuno, la sua famiglia o tutti.
function recipients(e: Ev, cm: Member[], cu: CU[]) {
  const direct = new Set<string>(), fams = new Set<string>();
  for (const id of [...e.people, e.driver, ...(e.items ?? []).map((x) => x.who ?? null)]) {
    const m = cm.find((x) => x.id === id);
    if (!m) continue;
    if (m.family_id) fams.add(m.family_id);
    if (m.user_id) direct.add(m.user_id);
  }
  if (e.cm?.startsWith("f:")) fams.add(e.cm.slice(2));
  if (e.created_by) direct.add(e.created_by);
  return cu.filter((u) => direct.has(u.user_id) || u.remind_scope === "all" ||
    (u.remind_scope === "family" && !!u.family_id && fams.has(u.family_id))).map((u) => u.user_id);
}

// Tutti i promemoria che scattano tra from (escluso) e to (incluso)
function plan(events: Ev[], members: Member[], users: CU[], from: number, to: number): Due[] {
  const today = parse(romeToday()), out: Due[] = [];
  const horizon = Math.max(0, Math.ceil((to - Date.now()) / 864e5));
  for (const e of events) {
    const offs = e.remind ?? [];
    if (!offs.length) continue;
    const maxDays = Math.ceil(Math.max(...offs) / 1440) + 1;
    const cm = members.filter((m) => m.circle_id === e.circle_id);
    const cu = users.filter((u) => u.circle_id === e.circle_id);
    for (let i = -1; i <= horizon + maxDays; i++) {
      const day = addDays(today, i);
      if (!occurs(e, day)) continue;
      const dateKey = day.toISOString().slice(0, 10);
      const hm = (e.start_time ?? "09:00").slice(0, 5);
      const start = romeToUtc(dateKey, hm);
      for (const off of offs) {
        const fire = start - off * 60e3;
        if (fire > to || fire <= from) continue;
        out.push({ e, dateKey, off, fire, start, hm, users: recipients(e, cm, cu) });
      }
    }
  }
  return out.sort((a, b) => a.fire - b.fire);
}

async function loadAll(circle?: string) {
  let members = sb.from("members").select("id, circle_id, family_id, name, user_id");
  let events = sb.from("events").select("id, circle_id, title, date, days, start_time, people, rep, kind, driver, driver_other, items, remind, skip, rep_until, created_by, cm").neq("remind", "{}");
  let users = sb.from("circle_users").select("circle_id, user_id, family_id, remind_scope");
  if (circle) { members = members.eq("circle_id", circle); events = events.eq("circle_id", circle); users = users.eq("circle_id", circle); }
  const [m, e, u, s] = await Promise.all([members, events, users,
    sb.from("push_subscriptions").select("endpoint, p256dh, auth, user_id, fails, device_id, created_at, last_ok, last_error")]);
  for (const r of [m, e, u, s]) if (r.error) throw r.error;
  return { members: m.data as Member[], events: e.data as Ev[], users: u.data as CU[], subs: s.data as (Sub & Record<string, unknown>)[] };
}

async function reminders() {
  const now = Date.now(), WINDOW = 15 * 60e3; // recupera anche un giro saltato
  const { members, events, users, subs } = await loadAll();
  const subsOf = (u: string) => subs.filter((x) => x.user_id === u);
  const retry = await retryPending(subsOf, events);
  const tally: Record<string, number> = { sent: 0, no_device: 0, failed: 0, skip: 0 };
  const due = plan(events, members, users, now - WINDOW, now);
  for (const d of due) {
    const { e, dateKey, off, hm } = d;
    const cm = members.filter((m) => m.circle_id === e.circle_id);
    const nameOf = (id: string | null) => cm.find((m) => m.id === id)?.name ?? "";
    // ritenta fino all'inizio dell'evento (al massimo 3 ore); per "all'inizio" fino a 15 minuti dopo
    const retryUntil = off === 0 ? d.start + 15 * 60e3 : Math.min(d.start, d.fire + 3 * 3600e3);
    // l'ora fa parte della chiave: se l'evento viene spostato nello stesso giorno, il promemoria riparte
    for (const u of d.users) {
      const me = cm.find((m) => m.user_id === u)?.id;
      const extra: string[] = [];
      if (e.driver && e.driver === me) extra.push("accompagni tu");
      else if (e.driver) extra.push(`accompagna ${nameOf(e.driver)}`);
      else if (e.driver_other) extra.push("accompagna qualcun altro, vedi note");
      const todo = (e.items ?? []).filter((x) => x.who === me && !x.done).map((x) => x.t);
      if (todo.length) extra.push(`porti: ${todo.join(", ")}`);
      const who = e.people.map((id) => nameOf(id)).filter(Boolean);
      const mine = !!me && e.people.includes(me);
      const when = before(off, !e.start_time) + (e.start_time ? `, alle ${hm}` : "") + (nDays(e) > 1 ? `, ${until(e, parse(dateKey))}` : "");
      tally[await deliver({
        key: `rem:${e.id}:${dateKey}:${hm}:${off}|${u}`, user: u, circle: e.circle_id, kind: "reminder", retryUntil,
        payload: { title: e.title, body: [when, ...(!mine && who.length ? [who.join(", ")] : []), ...extra].join(" · "), tag: `rem-${e.id}-${dateKey}`, url: dayUrl(dateKey, e.id) },
      }, subsOf)]++;
    }
  }
  return { due: due.length, ...tally, ...retry };
}

// ---------- diagnostica per l'app ----------
async function diag(userId: string) {
  const { data: mine, error } = await sb.from("circle_users").select("circle_id").eq("user_id", userId).order("joined_at").limit(1);
  if (error) throw error;
  const circle = mine?.[0]?.circle_id;
  if (!circle) return { error: "Non fai parte di nessun calendario" };
  const now = Date.now();
  const [srv, all, fams, devices, log] = await Promise.all([
    sb.rpc("diag_server", { p_circle: circle }),
    loadAll(circle),
    sb.from("families").select("id, name").eq("circle_id", circle),
    sb.from("devices").select("id, user_id, label, standalone, permission, endpoint, app_version, opens, first_seen, last_seen").order("last_seen", { ascending: false }),
    sb.from("notification_log").select("key, user_id, kind, title, status, devices, delivered, attempts, detail, sent_at, retry_until")
      .eq("circle_id", circle).order("sent_at", { ascending: false }).limit(40),
  ]);
  for (const r of [srv, fams, devices, log]) if (r.error) throw r.error;
  const s = srv.data as { users: { id: string; role: string; family_id: string | null; scope: string; email: string; last_active: string | null; last_sign_in: string | null }[]; jobs: unknown[]; http: unknown };
  const ids = new Set(s.users.map((u) => u.id));
  const person = (u: string) => all.members.find((m) => m.user_id === u);
  const label = (u: string) => person(u)?.name ?? (s.users.find((x) => x.id === u)?.email ?? "").split("@")[0] ?? "?";
  const subsOf = (u: string) => all.subs.filter((x) => x.user_id === u);
  const users = s.users.map((u) => {
    const subs = subsOf(u.id), devs = (devices.data ?? []).filter((d) => d.user_id === u.id);
    return {
      id: u.id, me: u.id === userId, role: u.role, email: u.email, label: label(u.id), person: person(u.id)?.name ?? null,
      family: fams.data?.find((f) => f.id === u.family_id)?.name ?? null, scope: u.scope,
      last_active: [u.last_active, ...devs.map((d) => d.last_seen)].filter(Boolean).sort().pop() ?? u.last_sign_in,
      subscriptions: subs.map((x) => ({ device: devs.find((d) => d.id === x.device_id || d.endpoint === x.endpoint)?.label ?? null, created_at: x.created_at, last_ok: x.last_ok, last_error: x.last_error, fails: x.fails })),
      devices: devs.map((d) => ({ label: d.label, standalone: d.standalone, permission: d.permission, version: d.app_version, opens: d.opens, first_seen: d.first_seen, last_seen: d.last_seen, push: !!d.endpoint && subs.some((x) => x.endpoint === d.endpoint) })),
    };
  });
  const upcoming = plan(all.events, all.members, all.users, now, now + 7 * 864e5).slice(0, 40).map((d) => ({
    at: new Date(d.fire).toISOString(), start: new Date(d.start).toISOString(), title: d.e.title, off: d.off, allDay: !d.e.start_time,
    to: d.users.map((u) => ({ label: label(u), devices: subsOf(u).length })),
  }));
  return {
    now: new Date(now).toISOString(), users, jobs: s.jobs, http: s.http, upcoming, events_with_reminders: all.events.length,
    log: (log.data ?? []).filter((r) => ids.has(r.user_id)).map((r) => ({ ...r, key: undefined, to: label(r.user_id), user_id: undefined })),
  };
}

async function authUser(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await sb.auth.getUser(token);
  return user;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Usa POST" }, 405);
  let body: { action?: string } = {};
  try { body = await req.json(); } catch { /* corpo vuoto */ }
  try {
    if (body.action === "vapid") return json({ publicKey: (await vapidKeys()).publicKey });
    if (body.action === "daily" || body.action === "reminders") {
      const { data } = await sb.from("app_secrets").select("value").eq("name", "cron_secret").maybeSingle();
      if (!data || req.headers.get("x-cron-secret") !== data.value) return json({ error: "Non autorizzato" }, 401);
      return json(body.action === "daily" ? await daily() : await reminders());
    }
    if (body.action === "test" || body.action === "diag") {
      const user = await authUser(req);
      if (!user) return json({ error: "Accesso richiesto" }, 401);
      if (body.action === "diag") return json(await diag(user.id));
      const { data: subs } = await sb.from("push_subscriptions").select("endpoint, p256dh, auth, user_id, fails").eq("user_id", user.id);
      const { data: cu } = await sb.from("circle_users").select("circle_id").eq("user_id", user.id).limit(1);
      const payload = { title: "Notifiche attive!", body: "Da ora ti avviso di compleanni, impegni di domani e promemoria degli eventi. Prometto di non esagerare.", tag: "test", url: "/" };
      const key = `test:${Date.now()}|${user.id}`;
      if (cu?.[0]) await sb.from("notification_log").insert({ key, user_id: user.id, circle_id: cu[0].circle_id, kind: "test", title: payload.title, status: "failed" });
      if (!subs?.length) {
        if (cu?.[0]) await sb.from("notification_log").update({ status: "no_device", attempts: 1, detail: "nessun dispositivo con le notifiche attive" }).eq("key", key);
        return json({ error: "Nessun dispositivo registrato" }, 400);
      }
      const status = await record(key, subs as Sub[], payload, 0);
      const { data: row } = await sb.from("notification_log").select("delivered, detail").eq("key", key).maybeSingle();
      return json({ sent: row?.delivered ?? (status === "sent" ? 1 : 0), status, detail: row?.detail ?? "" });
    }
    return json({ error: "Azione sconosciuta" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
