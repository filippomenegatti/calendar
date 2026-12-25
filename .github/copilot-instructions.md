# Istruzioni per Copilot: Calendario famiglia

## Il progetto
Calendario condiviso per due nuclei familiari. Ogni famiglia ha dei componenti; ogni utente sceglie di quali persone vedere gli impegni. Colori per persona, per famiglia o personalizzati sul singolo evento. Promemoria per compleanni e anniversari con messaggi simpatici.

## Architettura (non cambiarla senza chiederlo)
- La web app sta in `web/`: `index.html` (HTML, CSS e JavaScript inline), `sw.js`, `manifest.webmanifest`, `icons/`. Nessun build, nessun bundler: Cloudflare pubblica la cartella `web/` così com'è (vedi `wrangler.jsonc`).
- Backend su Supabase: schema e permessi in `supabase/migrations/` (un nuovo file per ogni modifica, mai cambiare quelli già applicati), funzione notifiche in `supabase/functions/push/index.ts` (Deno).
- Il client Supabase (`@supabase/supabase-js@2.45.4`, da jsDelivr) si carica solo fuori dalla modalità demo. La chiave nel codice è quella pubblicabile: la sicurezza sta nelle policy RLS.
- Tutte le scritture passano dall'oggetto `store` in `web/index.html`, che in demo salva in `localStorage` (`fc-demo-data`). Ogni nuova funzione deve funzionare anche in demo (`/?demo`).
- A ogni rilascio aggiorna `VERSION` in `web/sw.js`, altrimenti i telefoni restano sulla versione in cache.

## Modello dati (Supabase)
- `circles` (cerchia, con `alerts int[]`), `families`, `circle_users` (utente, famiglia, ruolo `admin`/`member`), `members` (persone; `user_id` collega l'account), `events`, `shift_types` (categorie di turno della cerchia: nome e sigla; `start_time`/`end_time`/`color` non più usati, il colore è quello della persona), `shifts` (un turno per persona al giorno: `member_id`, `date`, `type_id`), `invites`, `push_subscriptions` (con `device_id`, `last_ok`, `last_error`), `devices` (ogni dispositivo che apre l'app, aggiornato con la RPC `touch_device`), `notification_log` (solo server: una riga per notifica con `status` `sent`/`no_device`/`failed`/`unknown`, `payload` e `retry_until` per i nuovi tentativi). `circle_users.remind_scope` (`mine`/`family`/`all`, si cambia con la RPC `set_remind_scope`) decide di quali eventi ricevere i promemoria.
- Evento in JS: `{ id, title, date: 'YYYY-MM-DD', start?: 'HH:MM', end?: 'HH:MM', people: uuid[], rep: ''|'w'|'m'|'y', kind: ''|'med'|'rem' (Impegno, Visita medica, Promemoria; un Promemoria con `rep: 'y'` ha gli avvisi in anticipo come i compleanni; i vecchi 'ann'/'home'/'school' sono convertiti da `kindOf()`), notes, cm: ''|'fam'|'p:<id persona>'|'f:<id famiglia>', color: '' | '#rrggbb', driver?: uuid | 'other' (nel database `driver_other`), remind: number[] (minuti di anticipo; il server li controlla ogni 5 minuti con l'azione `reminders` della funzione `push`), items: [{ id, t, who?, done? }] }`; nel database `start_time`/`end_time` (vedi `evRow()`).
- Permessi: ognuno modifica persone e dati della propria famiglia; l'admin tutto; gli eventi sono modificabili da tutta la cerchia. Se cambi i permessi, aggiorna sia le policy sia `canEdit()` nell'interfaccia.
- Le preferenze personali (persone nascoste, modalità colori) stanno in `localStorage` (`fc-hidden`, `fc-mode`).

## Regole di codice
- Tutto ciò che arriva dai dati (nomi, titoli, colori, id) va passato a `esc()` prima di finire in una stringa HTML, oppure impostato con `textContent`.
- Date: usa sempre le funzioni locali `key()` e `parse()`. Mai `toISOString()` né `new Date('YYYY-MM-DD')` (interpretano in UTC e sbagliano giorno).
- Letture: Supabase manda al massimo 1000 righe per richiesta. Per gli elenchi che crescono usa `allRows()`, con `count: 'exact'` e un ordine fisso.
- Database: scrivi solo dopo un'azione dell'utente, mai da `render()`. Gli aggiornamenti in tempo reale richiamano `scheduleLoad()`: non aprire altri canali realtime.
- Notifiche: i testi stanno nella funzione `push`; mantieni lo stesso tono dei messaggi dell'interfaccia. Invia sempre con `deliver()` (registra l'esito e permette i nuovi tentativi), mai con `send()` diretto. La diagnostica in app usa l'azione `diag` della funzione e la funzione SQL `diag_server` (solo service role).
- Trascinamento degli eventi: `dragStart`/`dragMove`/`dragEnd` in `web/index.html` (pointer events, pressione lunga 450 ms al tocco); le destinazioni sono `.day[data-d]`, `.tg-col[data-col]` e `.tg-allc[data-pick]`.
- `APP_V` in `web/index.html` deve essere uguale a `VERSION` in `web/sw.js` (il test lo controlla).
- Content-Security-Policy in `web/_headers`: se l'app deve contattare un nuovo indirizzo o caricare qualcosa da fuori, aggiungilo lì. Vale anche per le richieste del service worker, che contano come `connect-src`. I test applicano le stesse intestazioni.
- Servizi push ammessi: `PUSH_ENDPOINT` in `supabase/functions/push/endpoint.ts` e il vincolo `push_subscriptions_endpoint_check` nel database devono essere uguali (il test lo controlla).
- Il codice JS sta in un unico blocco `{ ... }` in fondo al `<body>`: dichiara prima di usare.
- Stile: funzioni brevi, rendering con template string e `map().join('')`, nessuna libreria se non serve davvero.

## Interfaccia
- Tutti i testi in italiano, tono caldo e informale.
- Font: Fredoka per titoli e numeri, Nunito Sans per il testo. Colori tramite le variabili CSS in `:root` con `light-dark()`: deve leggersi bene in tema chiaro e scuro.
- Deve funzionare a 390px di larghezza senza scroll orizzontale; pulsanti alti almeno 44px, input a 16px.

## Privacy
- Nel repository solo dati di esempio (nomi di fantasia). Mai date di nascita o nomi reali, soprattutto dei bambini.

## Versioni
- Ogni modifica visibile va in `CHANGELOG.md` (versionamento semantico: 0.x.y).
- Aggiorna `docs/roadmap.md` spuntando le voci completate.
- Messaggi di commit in italiano, all'imperativo, brevi (es. "Aggiungi campo chi accompagna agli eventi").

## Come verificare
Esegui `node tests/smoke.cjs` e `node tests/regressioni.cjs` (e aggiungi un controllo per ogni nuova funzione). Poi servi `web/` in locale e apri `/?demo`, controlla la console (nessun errore), prova a 390px e a 1280px, aggiungi e modifica un evento, ricarica e verifica che i dati restino.
