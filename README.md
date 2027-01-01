# Calendario famiglia

Web app installabile (iPhone e Android) per il calendario condiviso di più famiglie: impegni di tutti, chi accompagna i bimbi, compleanni con promemoria simpatici e notifiche push.

**App:** https://calendar.filippo-menegatti23.workers.dev (demo: `/?demo`)

## Funzioni

- **Cerchia di famiglie**: un calendario condiviso tra più nuclei; ognuno entra con il proprio account e un codice invito.
- **Permessi**: ognuno modifica le persone della propria famiglia; gli eventi sono condivisi.
- **Viste**: mese, settimana e 3 giorni (con le ore).
- **Filtro persone**: si mostrano o si nascondono gli impegni di una persona o di un'intera famiglia; i compleanni dei componenti restano sempre visibili.
- **Colori**: per persona, per famiglia, oppure personalizzato sul singolo evento.
- **Eventi**: orario, uno o più giorni, persone, ripetizione (settimanale, mensile, annuale, con data di fine facoltativa), tipo, note.
- **Ricorrenze**: compleanni di amici e parenti, anniversari e altre date annuali, con anno facoltativo; icona nel calendario, posto in «Da ricordare» e avvisi in anticipo a chi interessano.
- **Turni di lavoro**: mattina, pomeriggio, notte, smonto, riposo e categorie personalizzate, con orario facoltativo (solito per categoria, diverso per singoli giorni); si segnano toccando i giorni in un calendario a parte e si mostrano o nascondono nel calendario principale per tutti o per singola persona.
- **Chi accompagna**: avviso se un impegno di un bambino non ha nessuno.
- **Cose da portare o da fare**: lista con responsabile, da spuntare dalla vista del giorno.
- **Tre tipi di evento**: Impegno, Visita medica, Promemoria (i dettagli nelle note).
- **Avvisi in anticipo per compleanni e promemoria annuali** (anniversari, scadenze): con messaggi simpatici ("ricordati il regalo!").
- **Sposta gli eventi** tenendoli premuti e trascinandoli su un altro giorno o orario, con Annulla.
- **Promemoria per evento**: all'inizio, 15 minuti, 1-2 ore, 1 giorno o 1 settimana prima; ognuno sceglie se riceverli solo per i suoi eventi, per quelli della sua famiglia o per tutti.
- **Diagnostica delle notifiche**: stato del dispositivo e di ogni account, controlli automatici, prossimi promemoria con i destinatari, ultime notifiche con l'esito; quelle non consegnate vengono ritentate.
- **Notifiche push** ogni mattina: compleanni (a 60/30/15/7/3/1 giorni o il giorno stesso, a scelta), promemoria annuali, riepilogo degli impegni di domani.
- **Funziona offline** con l'ultima copia scaricata; si aggiorna in tempo reale tra i telefoni.
- **Demo** senza account: `/?demo`.

## Architettura

```
web/                     La web app pubblicata su Cloudflare
  index.html             App completa: HTML, CSS e JavaScript inline
  sw.js                  Service worker: cache offline e notifiche push
  manifest.webmanifest   Installazione su telefono
  icons/                 Icone dell'app
  _headers               Intestazioni HTTP per Cloudflare
supabase/
  migrations/            Schema del database, permessi (RLS), invio giornaliero (pg_cron)
  functions/push/        Funzione che calcola e invia le notifiche
tests/smoke.cjs          Test automatico dell'interfaccia (modalità demo)
tests/regressioni.cjs    Bug già corretti e funzioni che dipendono dal server (finto)
docs/                    Roadmap e guida di pubblicazione
```

- **Dati e accessi**: Supabase (progetto `calendario-famiglia`, regione Francoforte). Login con email e password.
- **Notifiche**: chiavi VAPID generate e conservate sul server; `pg_cron` chiama la funzione `push` ogni giorno alle 07:00 UTC (compleanni e riepilogo) e ogni 5 minuti (promemoria degli eventi e nuovi tentativi). Ogni invio è registrato con l'esito in `notification_log`.
- **Hosting**: Cloudflare (Worker con file statici, configurato in `wrangler.jsonc`), pubblicazione automatica a ogni push su `main`.

## Sviluppo

```
node tests/smoke.cjs        # richiede Playwright con Chromium
node tests/regressioni.cjs  # come sopra, con un server finto
```

GitHub li esegue a ogni pull request e a ogni push su `main` (`.github/workflows/test.yml`). Cloudflare però pubblica ogni push su `main` senza aspettarli: per non mettere online un errore, passa da una pull request e uniscila quando i test sono verdi.

Per provarla in locale servi la cartella `web/` con un server qualsiasi (es. `npx serve web`) e apri `http://localhost:3000/?demo`.

Le modifiche al database vanno in un nuovo file in `supabase/migrations/`; quelle alla funzione in `supabase/functions/push/`.

## Versioni

Le versioni si pubblicano aggiornando `CHANGELOG.md`: a ogni push su `main` il workflow `.github/workflows/release.yml` esegue i test, legge l'ultima versione (`## x.y.z`) e, se il tag `vx.y.z` non esiste, crea tag e Release con le note di quella sezione. Ricorda di aggiornare anche `VERSION` in `web/sw.js` e `APP_V` in `web/index.html`.

## Pubblicazione

Vedi [docs/pubblicazione.md](docs/pubblicazione.md).

## Licenza
[MIT](LICENSE)
