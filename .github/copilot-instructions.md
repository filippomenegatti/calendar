# Istruzioni per Copilot: Calendario di famiglia

## Il progetto
Calendario condiviso per due nuclei familiari. Ogni famiglia ha dei componenti; ogni utente sceglie di quali persone vedere gli impegni. Colori per persona, per famiglia o personalizzati sul singolo evento. Promemoria per compleanni e anniversari con messaggi simpatici e idee regalo.

## Architettura (non cambiarla senza chiederlo)
- Tutta l'app sta in `index.html`: HTML, CSS e JavaScript inline. Nessun build, nessun bundler, nessun `npm`.
- Gira come artifact di Claude, dentro un iframe con una Content Security Policy:
  - script e CSS esterni solo da `cdnjs.cloudflare.com`, `cdn.jsdelivr.net/npm/`, `unpkg.com`; font da Google Fonts;
  - niente `fetch` verso altri host, niente immagini remote (solo `data:` o SVG inline);
  - `alert`, `confirm`, `prompt`, `window.open`, download e notifiche del browser non funzionano: usa dialog e pulsanti dentro la pagina.
- Il salvataggio usa il database dell'artifact: `const db = await window.claude?.use?.('db')`. Può essere `null`: in quel caso si usa `localStorage`. La pagina deve funzionare anche aprendo il file direttamente nel browser.

## Modello dati
- Documento `cal/families`: `{ settings: { alerts: number[] }, families: [{ id, name, color, members: [{ id, name, color, bday: 'YYYY-MM-DD', kid?: boolean, gifts?: string }] }] }`
- Documento `cal/events`: `{ list: [{ id, title, date: 'YYYY-MM-DD', start?: 'HH:MM', end?: 'HH:MM', people: string[], rep?: ''|'w'|'m'|'y', kind?: ''|'ann'|'school'|'home'|'baby', notes?, cm?: ''|'fam', color?: '#rrggbb', driver?: personId, items?: [{ id, t, who?: personId, done?: boolean }] }] }`
- Le preferenze personali (persone nascoste, modalità colori) stanno in `localStorage` (`fc-hidden`, `fc-mode`), non nel database.
- Se aggiungi un campo, rendilo facoltativo e gestisci i dati vecchi che non lo hanno.

## Regole di codice
- Tutto ciò che arriva dai dati (nomi, titoli, colori, id) va passato a `esc()` prima di finire in una stringa HTML, oppure impostato con `textContent`.
- Date: usa sempre le funzioni locali `key()` e `parse()`. Mai `toISOString()` né `new Date('YYYY-MM-DD')` (interpretano in UTC e sbagliano giorno).
- Database: una scrittura alla volta per documento, solo dopo un'azione dell'utente. Mai scrivere da `render()` o dentro `onSnapshot`. Un solo `onSnapshot` per documento.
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
Esegui `node tests/smoke.cjs` (e aggiungi un controllo per ogni nuova funzione). Poi apri `index.html` nel browser, controlla la console (nessun errore), prova a 390px e a 1280px, aggiungi e modifica un evento, ricarica e verifica che i dati restino.
