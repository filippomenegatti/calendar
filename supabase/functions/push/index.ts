// Funzione "push": invia le notifiche di Calendario famiglia.
// Azioni (POST, corpo JSON):
//   {action:"daily"}  ogni mattina, chiamata da pg_cron con l'intestazione x-cron-secret
//   {action:"reminders"} ogni 5 minuti: promemoria dei singoli eventi in scadenza
//   {action:"test"}   notifica di prova ai dispositivi dell'utente che la chiede (token di accesso)
//   {action:"vapid"}  crea le chiavi VAPID se mancano e restituisce quella pubblica
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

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

type Sub = { endpoint: string; p256dh: string; auth: string; user_id: string };
async function send(subs: Sub[], payload: Record<string, unknown>) {
  const { publicKey, privateKey } = await vapidKeys();
  webpush.setVapidDetails("mailto:calendario@example.com", publicKey, privateKey);
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 86400 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push non inviata", code, (e as Error).message);
    }
  }
  return sent;
}

// ---------- date (tutto in UTC, a partire dalla data di Roma) ----------
const romeToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
const parse = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
const MESI = ["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];
function nextOccurrence(dateKey: string, today: Date) {
  const b = parse(dateKey);
  let nx = new Date(Date.UTC(today.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()));
  if (nx < today) nx = new Date(Date.UTC(today.getUTCFullYear() + 1, b.getUTCMonth(), b.getUTCDate()));
  return { nx, n: Math.round((nx.getTime() - today.getTime()) / 864e5), years: nx.getUTCFullYear() - b.getUTCFullYear() };
}
type Ev = { id: string; circle_id: string; title: string; date: string; start_time: string | null; people: string[]; rep: string; kind: string; driver: string | null; driver_other: boolean; items: { t: string; who?: string; done?: boolean }[]; remind?: number[]; created_by?: string | null };
function occurs(e: Ev, d: Date) {
  const s = parse(e.date);
  if (d < s) return false;
  if (!e.rep) return s.getTime() === d.getTime();
  if (e.rep === "w") return s.getUTCDay() === d.getUTCDay();
  if (e.rep === "m") return s.getUTCDate() === d.getUTCDate();
  return s.getUTCDate() === d.getUTCDate() && s.getUTCMonth() === d.getUTCMonth();
}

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
const inText = (n: number) => n === 0 ? "oggi" : n === 1 ? "domani" : `tra ${n} giorni`;

async function daily() {
  const todayKey = romeToday();
  const today = parse(todayKey), tomorrow = addDays(today, 1);
  const tomorrowKey = tomorrow.toISOString().slice(0, 10);
  const [circles, members, events, users, subs, types, shifts] = await Promise.all([
    sb.from("circles").select("id, alerts"),
    sb.from("members").select("id, circle_id, name, bday, kid, user_id"),
    sb.from("events").select("id, circle_id, title, date, start_time, people, rep, kind, driver, driver_other, items"),
    sb.from("circle_users").select("circle_id, user_id"),
    sb.from("push_subscriptions").select("endpoint, p256dh, auth, user_id"),
    sb.from("shift_types").select("id, name, start_time, end_time"),
    sb.from("shifts").select("member_id, type_id").eq("date", tomorrowKey),
  ]);
  for (const r of [circles, members, events, users, subs, types, shifts]) if (r.error) throw r.error;
  const shiftLine = (memberId: string) => {
    const sh = (shifts.data ?? []).find((x) => x.member_id === memberId);
    const t = sh && (types.data ?? []).find((x) => x.id === sh.type_id);
    return t ? `Turno: ${t.name}${t.start_time ? ` ${t.start_time.slice(0, 5)}-${(t.end_time ?? "").slice(0, 5)}` : ""}` : "";
  };
  const subsOf = (u: string) => (subs.data as Sub[]).filter((s) => s.user_id === u);
  const out: { user: string; key: string; payload: Record<string, unknown> }[] = [];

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
        out.push({ user: u, key: `bday:${m.id}:${n}`, payload: {
          title: `Compleanno di ${m.name} ${inText(n)}`,
          body: `${nx.getUTCDate()} ${MESI[nx.getUTCMonth()]}. ${bdayText(m.name, m.kid, n, years)}`,
          tag: `bday-${m.id}`, url: "/",
        } });
      }
    }
    for (const e of ce) {
      if (e.kind !== "ann" || e.rep !== "y") continue;
      const { n, years } = nextOccurrence(e.date, today);
      if (!alerts.includes(n)) continue;
      for (const u of cu) out.push({ user: u, key: `ann:${e.id}:${n}`, payload: {
        title: `${e.title} ${inText(n)}`,
        body: n >= 15 ? `${years} anni! Prenota un ristorante o organizza qualcosa.` : n >= 2 ? "Un biglietto scritto a mano fa sempre colpo." : "Non dimenticare gli auguri!",
        tag: `ann-${e.id}`, url: "/",
      } });
    }
    // Riepilogo di domani per chi è collegato a una persona
    const tom = ce.filter((e) => occurs(e, tomorrow)).sort((a, b) => (a.start_time ?? "").localeCompare(b.start_time ?? ""));
    for (const m of cm) {
      if (!m.user_id || !cu.includes(m.user_id)) continue;
      const mine = tom.filter((e) => e.people.includes(m.id) || e.driver === m.id || (e.items ?? []).some((i) => i.who === m.id && !i.done));
      if (!mine.length) continue;
      const lines = mine.map((e) => {
        const extra: string[] = [];
        if (e.driver === m.id) extra.push("accompagni tu");
        else if (e.driver) extra.push(`accompagna ${nameOf(e.driver)}`);
        else if (e.driver_other) extra.push("accompagna qualcun altro, vedi note");
        const todo = (e.items ?? []).filter((i) => i.who === m.id && !i.done).map((i) => i.t);
        if (todo.length) extra.push(`porti: ${todo.join(", ")}`);
        return `${e.start_time ?? "Tutto il giorno"} ${e.title}${extra.length ? ` (${extra.join("; ")})` : ""}`;
      });
      out.push({ user: m.user_id, key: `tomorrow`, payload: {
        title: mine.length === 1 ? "Domani hai un impegno" : `Domani hai ${mine.length} impegni`,
        body: [shiftLine(m.id), ...lines].filter(Boolean).join("\n"), tag: "domani", url: "/",
      } });
    }
  }

  let sent = 0, skipped = 0;
  for (const o of out) {
    const logKey = `${todayKey}|${o.user}|${o.key}`;
    const { error } = await sb.from("notification_log").insert({ key: logKey });
    if (error) { skipped++; continue; } // già inviata oggi
    sent += await send(subsOf(o.user), o.payload);
  }
  await sb.from("notification_log").delete().lt("sent_at", new Date(Date.now() - 60 * 864e5).toISOString());
  return { date: todayKey, notifications: out.length, pushes: sent, skipped };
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

async function reminders() {
  const now = Date.now(), WINDOW = 15 * 60e3; // recupera anche un giro saltato
  const today = parse(romeToday());
  const [members, events, users, subs] = await Promise.all([
    sb.from("members").select("id, circle_id, name, user_id"),
    sb.from("events").select("id, circle_id, title, date, start_time, people, rep, kind, driver, driver_other, items, remind, created_by").neq("remind", "{}"),
    sb.from("circle_users").select("circle_id, user_id"),
    sb.from("push_subscriptions").select("endpoint, p256dh, auth, user_id"),
  ]);
  for (const r of [members, events, users, subs]) if (r.error) throw r.error;
  let due = 0, sent = 0;
  for (const e of (events.data ?? []) as Ev[]) {
    const offs = e.remind ?? [];
    if (!offs.length) continue;
    const maxDays = Math.ceil(Math.max(...offs) / 1440) + 1;
    const cm = (members.data ?? []).filter((m) => m.circle_id === e.circle_id);
    const cu = (users.data ?? []).filter((u) => u.circle_id === e.circle_id).map((u) => u.user_id as string);
    const userOf = (id: string | null) => cm.find((m) => m.id === id)?.user_id as string | undefined;
    const nameOf = (id: string | null) => cm.find((m) => m.id === id)?.name ?? "";
    for (let i = -1; i <= maxDays; i++) {
      const day = addDays(today, i);
      if (!occurs(e, day)) continue;
      const dateKey = day.toISOString().slice(0, 10);
      const hm = (e.start_time ?? "09:00").slice(0, 5);
      const start = romeToUtc(dateKey, hm);
      for (const off of offs) {
        const fire = start - off * 60e3;
        if (fire > now || fire <= now - WINDOW) continue;
        due++;
        const who = new Set<string>();
        for (const id of [...e.people, e.driver, ...(e.items ?? []).map((x) => x.who ?? null)]) { const u = userOf(id ?? null); if (u) who.add(u); }
        if (e.created_by) who.add(e.created_by);
        for (const u of who) {
          if (!cu.includes(u)) continue;
          const { error } = await sb.from("notification_log").insert({ key: `rem:${e.id}:${dateKey}:${off}|${u}` });
          if (error) continue; // già inviato
          const me = cm.find((m) => m.user_id === u)?.id;
          const extra: string[] = [];
          if (e.driver && e.driver === me) extra.push("accompagni tu");
          else if (e.driver) extra.push(`accompagna ${nameOf(e.driver)}`);
          else if (e.driver_other) extra.push("accompagna qualcun altro, vedi note");
          const todo = (e.items ?? []).filter((x) => x.who === me && !x.done).map((x) => x.t);
          if (todo.length) extra.push(`porti: ${todo.join(", ")}`);
          const when = before(off, !e.start_time) + (e.start_time ? `, alle ${hm}` : "");
          sent += await send((subs.data as Sub[]).filter((x) => x.user_id === u), {
            title: e.title, body: [when, ...extra].join(" · "), tag: `rem-${e.id}-${dateKey}`, url: "/",
          });
        }
      }
    }
  }
  return { due, pushes: sent };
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
    if (body.action === "test") {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: { user } } = await sb.auth.getUser(token);
      if (!user) return json({ error: "Accesso richiesto" }, 401);
      const { data: subs } = await sb.from("push_subscriptions").select("endpoint, p256dh, auth, user_id").eq("user_id", user.id);
      if (!subs?.length) return json({ error: "Nessun dispositivo registrato" }, 400);
      const sent = await send(subs as Sub[], { title: "Notifiche attive!", body: "Da ora ti avviso di compleanni e impegni di domani. Prometto di non esagerare.", tag: "test", url: "/" });
      return json({ sent });
    }
    return json({ error: "Azione sconosciuta" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
