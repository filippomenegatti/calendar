# Pubblicazione

## 1. Cloudflare Pages (una volta sola)

1. Crea un account gratuito su https://dash.cloudflare.com
2. Workers & Pages → Create → Pages → **Connect to Git** → autorizza GitHub e scegli `filippomenegatti/calendar`.
3. Impostazioni di build:
   - Production branch: `main`
   - Framework preset: **None**
   - Build command: *(vuoto)*
   - Build output directory: `web`
4. Save and Deploy. L'indirizzo sarà simile a `https://calendar-xxx.pages.dev` (si può cambiare il nome del progetto o collegare un dominio).

Da quel momento ogni push su `main` ripubblica l'app.

## 2. Supabase (una volta sola)

Dashboard del progetto `calendario-famiglia` → **Authentication**:

1. **Sign In / Providers → Email**: disattiva **Confirm email**.
   Il servizio email incluso in Supabase manda mail solo agli indirizzi del team del progetto, quindi la conferma non arriverebbe ai familiari. Gli accessi restano protetti dai codici invito.
2. **URL Configuration → Site URL**: inserisci l'indirizzo di Cloudflare Pages.

## 3. Primo utilizzo

1. Apri l'app dal telefono, crea il tuo account e poi il calendario (la tua famiglia).
2. In **Famiglie**: aggiungi le persone, scegli "Sul calendario io sono", aggiungi la famiglia dei cognati.
3. **Invita in …** per ogni famiglia: manda il link a ciascuno (un codice per persona, valido 14 giorni).
4. Ognuno installa l'app e attiva le notifiche:
   - **iPhone** (iOS 16.4 o successivo): Safari → Condividi → *Aggiungi alla schermata Home* → apri l'app dalla Home → Famiglie → Attiva notifiche.
   - **Android**: Chrome → *Installa app* (o menu ⋮ → Aggiungi a schermata Home) → Famiglie → Attiva notifiche.
