# Pubblicazione

## 1. Cloudflare (una volta sola)

La configurazione è in `wrangler.jsonc`: pubblica la cartella `web/` come Worker con soli file statici.

1. https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Import a repository** → scegli `filippomenegatti/calendar`.
2. Impostazioni:
   - Project name: `calendar` (deve coincidere con `name` in `wrangler.jsonc`)
   - Build command: *(vuoto)*
   - Deploy command: `npx wrangler deploy`
3. **Deploy**. L'indirizzo sarà simile a `https://calendar.<tuo-sottodominio>.workers.dev`; da **Settings → Domains & Routes** puoi aggiungere un dominio tuo (es. `calendario.tuosito.it`).

Da quel momento ogni push su `main` ripubblica l'app.

## 2. Supabase (una volta sola)

Dashboard del progetto `calendario-famiglia` → **Authentication**:

1. **URL Configuration → Site URL**: inserisci l'indirizzo dell'app (`https://calendar.<tuo-sottodominio>.workers.dev`). È lì che portano i link nelle mail.
2. **Emails → SMTP Settings**: collega un servizio email ([guida di Supabase](https://supabase.com/docs/guides/auth/auth-smtp)). Quello incluso scrive solo agli indirizzi del team del progetto, quindi ai familiari non arriverebbero né la conferma dell'indirizzo né il link per cambiare password. La password del servizio va solo nella dashboard, mai in questa repository.
3. **Sign In / Providers → Email → Confirm email**: con il servizio email collegato lascialo **attivo**.
4. Quando tutti i familiari hanno un account, disattiva **Allow new users to sign up** nella stessa pagina.

Senza servizio email i familiari possono registrarsi solo con **Confirm email** disattivato, ma ha due conseguenze: «Password dimenticata?» non funziona, e chiunque può creare un account con l'indirizzo di un'altra persona. I calendari restano comunque protetti dai codici invito.

### Aggiornare il server

Il push su `main` pubblica solo il sito. Le modifiche in `supabase/` vanno applicate a parte: prima le nuove migrazioni, poi la funzione `push` (con tutti i file della sua cartella).

## 3. Primo utilizzo

1. Apri l'app dal telefono, crea il tuo account e poi il calendario (la tua famiglia).
2. In **Famiglie**: aggiungi le persone, scegli "Sul calendario io sono", aggiungi la famiglia dei cognati.
3. **Invita in …** per ogni famiglia: manda il link a ciascuno (un codice per persona, valido 14 giorni).
4. Ognuno installa l'app e attiva le notifiche:
   - **iPhone** (iOS 16.4 o successivo): Safari → Condividi → *Aggiungi alla schermata Home* → apri l'app dalla Home → Famiglie → Attiva notifiche.
   - **Android**: Chrome → *Installa app* (o menu ⋮ → Aggiungi a schermata Home) → Famiglie → Attiva notifiche.
