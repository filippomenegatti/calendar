# Changelog

## 0.21.1 (2027-01-01)

- I compleanni dei componenti delle famiglie si vedono sempre, nel calendario e in «Da ricordare», anche quando quella persona o famiglia è nascosta con i filtri.
- Toccando il compleanno di un componente si apre la sua scheda in Famiglie, dove si può correggere la data.

## 0.21.0 (2026-12-28)

Ricorrenze:
- In «+ Evento» si può scegliere **Ricorrenza**: Compleanno, Anniversario o Altro, con nome, giorno e mese; l'anno è facoltativo e serve a mostrare quanti anni sono.
- Nel calendario hanno il riquadro tratteggiato dei compleanni di famiglia, ora con un'icona (torta, cuore, stella), e compaiono in «Da ricordare».
- Gli avvisi arrivano alle persone a cui interessano, con gli stessi giorni di anticipo dei compleanni di famiglia.
- Un evento già inserito si può trasformare in ricorrenza aprendolo.
- Il file .ics contiene anche le ricorrenze.

## 0.20.2 (2026-12-25)

- Famiglie: sui telefoni più stretti la scelta «Per persona / Per famiglia» non esce più dalla finestra.

## 0.20.1 (2026-12-25)

- iPhone: i campi con date e orari non escono più dalla loro colonna e non si sovrappongono (turni, eventi, compleanni).

## 0.20.0 (2026-12-25)

- «Password dimenticata?» nella schermata di accesso: arriva una mail con il link per sceglierne una nuova. Serve un servizio email collegato a Supabase (vedi `docs/pubblicazione.md`); finché manca, l'app lo dice.
- Le notifiche partono solo verso i servizi push dei browser (Google, Mozilla, Apple, Microsoft), non verso indirizzi qualsiasi.
- Il sito dichiara al browser da dove può caricare codice e con chi può scambiare dati (Content-Security-Policy).

## 0.19.1 (2026-12-24)

- Il calendario carica tutti i turni e gli eventi anche quando sono più di 1000: prima quelli in più potevano sparire senza avviso.

## 0.19.0 (2026-12-22)

Turni:
- Orario facoltativo: ogni categoria può avere il suo orario solito e, segnando i giorni, se ne può indicare uno diverso. Funziona anche per le notti che finiscono il giorno dopo.
- In Settimana e 3 giorni i turni con orario sono una fascia tratteggiata dietro agli eventi, che restano blocchi pieni. La sigla colorata resta uguale ovunque.
- Si mostrano o nascondono per tutti o persona per persona, su ogni dispositivo.
- Il riepilogo di domani riporta l'orario del turno.

Eventi che si ripetono:
- «Finisce il»: data di fine facoltativa, con l'indicazione di quando cade l'ultima volta.
- «Elimina…» ha una scelta in più: questa volta e le successive. Quelle passate restano.

## 0.18.0 (2026-12-22)

- Eventi di più giorni: con «Fino al» un evento può durare fino a un anno. Nel calendario è una barra unica sopra i giorni, in Mese, Settimana e 3 giorni; l'ora di fine vale per l'ultimo giorno.
- Si spostano tenendo premuta la barra, mantenendo la durata, e possono ripetersi (fino a 7 giorni ogni settimana, 28 ogni mese).
- Nei prossimi 14 giorni compaiono una volta sola. I promemoria contano dal primo giorno; il riepilogo di domani li segnala quando iniziano e quando finiscono, non tutti i giorni in mezzo.
- Dopo aver modificato un evento che si ripete, il calendario resta sulla data aperta invece di tornare all'inizio della serie.

## 0.17.0 (2026-12-22)

- Su telefono e tablet si cambia periodo scorrendo di lato sul calendario: verso sinistra si va avanti, verso destra si torna indietro. Vale per Mese, Settimana e 3 giorni.

## 0.16.0 (2026-12-22)

- Toccando una notifica l'app si apre sul giorno giusto ed evidenzia l'evento. Se era già aperta non si ricarica, così non si perde ciò che si stava scrivendo.
- Nuovo evento: è già selezionata la persona collegata al proprio account («Sul calendario io sono»), non più la prima della lista.

## 0.15.0 (2026-12-22)

- Eliminare un evento è annullabile: per 8 secondi compare «Annulla», che lo rimette com'era.
- Eventi che si ripetono: «Elimina…» chiede se saltare solo quella volta o eliminare tutte le volte. Per i giorni saltati non arrivano promemoria.
- Nella finestra dell'evento, «Volte saltate» elenca le prossime date saltate: toccandone una e salvando, torna nel calendario.

## 0.14.0 (2026-12-22)

Senza rete:
- Le modifiche fatte senza connessione restano sul telefono e partono da sole quando torna la rete (prima si perdevano).
- L'app non chiede più di accedere quando si apre senza rete, e si apre offline anche subito dopo un aggiornamento.

Calendario:
- "Oggi", i conti alla rovescia e i prossimi 14 giorni si aggiornano anche se l'app resta aperta per giorni.
- Gli eventi, le persone e le famiglie cancellati spariscono subito anche dagli altri telefoni.
- Trascinando un evento che finisce a mezzanotte o dopo, l'ora di fine non si perde più; tenerlo premuto senza muoverlo non ne cambia l'orario.
- "Stesso orario" funziona anche con gli eventi senza ora di fine o che passano la mezzanotte.
- Gli eventi mensili del 31 e le ricorrenze del 29 febbraio cadono sull'ultimo giorno del mese, quando il mese è più corto.
- Un evento con inizio e fine uguali vale come senza ora di fine.

Notifiche:
- Android: il secondo promemoria dello stesso evento suona anche se il primo è ancora tra le notifiche.
- Se un evento cambia ora nello stesso giorno, il promemoria riparte con l'ora nuova.
- Compleanni scaricati (.ics): avviso alle 9 di mattina invece che a mezzanotte.

Altro:
- Gli avvisi si vedono anche sopra le finestre aperte; salvando un evento senza persone l'app spiega cosa manca.
- Gli avvisi dei compleanni si possono cambiare solo dall'amministratore, e ora è scritto.
- Il nome di una persona appena aggiunta non torna più "Nuova persona".
- Il link d'invito funziona anche se era rimasta aperta la demo; i nomi con le virgolette non rovinano più la pagina.
- Limiti di lunghezza nei campi uguali a quelli del server; tolte dal sito vecchie immagini di prova.

## 0.13.2 (2026-12-18)

- Settimana e 3 giorni: ogni riquadro è alto quanto la durata vera dell'evento (niente più minimo di 50 minuti né orari anticipati); restano alti almeno 20 minuti solo gli eventi brevissimi, con il titolo su una riga.
- Eventi senza ora di fine: valgono 30 minuti e hanno il bordo inferiore tratteggiato.

## 0.13.1 (2026-12-18)

- Titoli degli eventi leggibili anche nelle colonne strette: in Settimana e 3 giorni vanno a capo (anche a metà parola, come in Google Calendar) invece di troncarsi dopo due lettere.
- Su telefono: colonna delle ore più stretta e ore più alte nella Settimana, così ogni evento ha più spazio per il titolo.
- Mese su telefono: al posto dei pallini colorati si vedono i titoli brevi degli eventi (fino a tre per giorno, poi "+N").
- Eventi "tutto il giorno" su due righe invece di una.

## 0.13.0 (2026-12-17)

- Tipi di evento ridotti a tre: **Impegno**, **Visita medica** e **Promemoria**. I dettagli si scrivono nelle note del singolo evento.
- Gli eventi già salvati sono stati convertiti: Scuola diventa Impegno; Casa / scadenza e Anniversario / ricorrenza diventano Promemoria.
- Un Promemoria che si ripete ogni anno (anniversario, bollo, assicurazione…) compare in "Da ricordare" e ha gli avvisi in anticipo come i compleanni, con messaggi neutri.

## 0.12.0 (2026-12-17)

- Sposta gli eventi tenendoli premuti e trascinandoli: nel Mese su un altro giorno (cambia la data, l'orario resta), in Settimana e 3 giorni su un'altra colonna e un altro orario (a scatti di 15 minuti, la durata resta). Funziona anche dalla lista del giorno. Mentre trascini vedi giorno e orario di arrivo; dopo lo spostamento c'è "Annulla". Per gli eventi che si ripetono chiede conferma e sposta tutta la serie.

## 0.11.3 (2026-12-17)

- La X per chiudere c'è anche in Turni e nella finestra dell'evento, come in Famiglie e Diagnostica.
- Famiglie: l'email ha la sua riga e i pulsanti Esci e Fatto stanno sotto, affiancati.
- "Promemoria degli eventi" è una sezione a sé, con la stessa scelta a pulsanti di "Colori degli eventi": I miei, Famiglia, Tutti, con la spiegazione di ciascuna.

## 0.11.2 (2026-12-17)

- Famiglie: l'email in fondo non si sovrappone più ai pulsanti Esci e Fatto; se non c'è spazio va su una riga sua.
- "Promemoria degli eventi": scelte più brevi (Solo i miei, Mia famiglia, Tutti) e la riga va a capo con i caratteri grandi del telefono.

## 0.11.1 (2026-12-17)

- Grafica più uniforme: "Da ricordare" con titolo e data su due righe, come gli altri elenchi; giorni della settimana dei Turni uguali a quelli del calendario; mesi in minuscolo nelle date ("14–20 dic"); colonna di oggi in Settimana e 3 giorni con una velatura blu al posto di quella grigia.
- Testo di "Avvisami" aggiornato: spiega chi riceve il promemoria.
- Report della diagnostica: "1 dispositivo" al singolare.

## 0.11.0 (2026-12-17)

- Nuova **Diagnostica** (Famiglie › Notifiche › Diagnostica): controlla questo dispositivo (app installata, permesso, iscrizione, registrazione sul server, persona collegata), mostra per ogni account i dispositivi con notifiche attive e l'ultimo utilizzo, lo stato dei controlli automatici, i promemoria dei prossimi 7 giorni con chi li riceverà e le ultime notifiche con l'esito. "Copia report" per condividerla.
- Le notifiche non consegnate non vanno più perse: prima venivano segnate come inviate anche se chi le doveva ricevere non aveva nessun dispositivo attivo. Ora il server salva l'esito e le ritenta (promemoria fino all'inizio dell'evento, compleanni e riepilogo fino alle 21) appena c'è un dispositivo.
- Le notifiche si riparano da sole: a ogni apertura, se il permesso c'è, l'app rifà l'iscrizione scartata (per esempio dopo aver reinstallato l'app) e la registra di nuovo.
- Avviso sulla pagina principale quando le notifiche non sono attive su quel dispositivo.
- Nuova preferenza "Promemoria degli eventi": solo i miei, della mia famiglia (predefinito) o di tutti. Prima i promemoria arrivavano solo a chi era collegato alle persone dell'evento o l'aveva creato.
- Notifiche inviate con priorità alta, così Android non le ritarda col telefono a riposo.

## 0.10.2 (2026-12-14)

- Sicurezza: la libreria Supabase scaricata dal CDN viene verificata con un hash di integrità (SRI); se il file venisse alterato non viene eseguito.

## 0.10.1 (2026-12-07)

- Su telefono ogni famiglia sta sulla sua riga, senza scorrere di lato.
- Settimana e 3 giorni: gli eventi molto presto o molto tardi (anche verso mezzanotte) si vedono per intero; ore più compatte (dalle 8 alle 21, si allarga da sola).

## 0.10.0 (2026-12-07)

- Viste Mese, Settimana e 3 giorni: settimana e 3 giorni a colonne con le ore, eventi sovrapposti affiancati, riga "tutto il giorno" con turni e compleanni, linea dell'ora attuale.
- Tocca un orario libero per creare un evento a quell'ora; tocca il giorno in alto per vederne i dettagli.
- Intestazione più pulita: Turni, Famiglie e "+ Evento" in alto, sotto la vista e la navigazione, poi le persone su una sola riga scorrevole.
- "Colori per persona / per famiglia" spostato in Famiglie.
- "Prossimi 14 giorni" solo nella vista Mese.

## 0.9.1 (2026-12-07)

- "Famiglie e persone" riordinata in sezioni: Chi sei, Famiglie, Notifiche, Avvisi dei compleanni, account.
- Ogni persona è una riga compatta (colore, nome, compleanno, bambino) che si apre al tocco per modificarla.
- Pulsanti più piccoli e discreti; avvisi dei compleanni come pillole da accendere.

## 0.9.0 (2026-12-07)

- Nuovo aspetto: blu notte con schede in ardesia e arancio come colore d'accento, titoli con le grazie (Noto Serif) ed etichette in maiuscoletto.
- Intestazione con il giorno di oggi in un riquadro arancio.
- Nuova icona dell'app negli stessi colori.

## 0.8.1 (2026-12-07)

- Pulsante "Mostra" per vedere la password mentre la scrivi.
- Finestra di conferma quando l'account è stato creato.
- Campi email e password con lo stesso stile degli altri.

## 0.8.0 (2026-12-07)

- Promemoria per i singoli eventi: all'inizio, 15 minuti, 1 o 2 ore, 1 giorno o 1 settimana prima (fino a 4 per evento; per i nuovi eventi è proposto "1 ora prima").
- Arrivano a chi ha creato l'evento e alle persone coinvolte che hanno collegato il proprio account; per i bambini a chi accompagna.
- Il server controlla i promemoria ogni 5 minuti, anche per gli eventi che si ripetono.
- Le iscrizioni alle notifiche non più valide (app reinstallata) vengono tolte da sole.

## 0.7.1 (2026-12-07)

- Turni senza orari: basta nome e sigla.
- Il colore dei turni è quello della persona (o della famiglia, se i colori sono "per famiglia").
- Nella finestra Turni c'è "Mostra i turni nel calendario" per farli vedere o nasconderli nel calendario principale.
- Tolto l'avviso "di turno" sugli impegni, che dipendeva dagli orari.

## 0.7.0 (2026-12-07)

- Turni di lavoro: nuovo pulsante "Turni" per segnare mattina, pomeriggio, notte, smonto e riposo toccando i giorni del mese.
- Categorie di turno modificabili: nome, sigla, orario, colore; se ne possono aggiungere di nuove.
- I turni compaiono nel calendario con la loro sigla e nella vista del giorno.
- Avviso se un impegno cade mentre una persona (o chi accompagna) è di turno, anche di notte.
- Il riepilogo serale delle notifiche indica il turno di domani.

## 0.6.1 (2026-12-07)

- Nome breve "Calendario" sotto l'icona, per non vederlo tagliato.

## 0.6.0 (2026-12-07)

- Nuovo nome: "Calendario famiglia".
- Nuovo tipo di evento: visita medica.
- "Chi accompagna i bambini" ha l'opzione "Altro" (nonni, parenti…) con i dettagli nelle note.
- Carattere Inter, più leggero e leggibile.

## 0.5.0 (2026-12-07)

- "Bambino" nelle persone è ora un interruttore ben visibile, con una spiegazione di cosa fa.
- "Chi accompagna i bambini" compare solo se tra chi c'è c'è un bambino, e propone solo adulti.
- Colore dell'evento a pallini: automatico, una delle persone scelte, la loro famiglia o un colore a piacere, con una frase che spiega il risultato.
- Su telefono la scheda delle persone è su due righe ordinate.

## 0.4.0 (2026-12-07)

- Rimossi i turni babysitter e le idee regalo (campo per persona e suggerimenti per età); restano i promemoria di compleanno.
- Telefono: intestazione più ordinata, selettori a tutta larghezza, pulsante "+ Evento" fisso in basso a destra.
- Barra di stato colorata anche nel tema scuro.

## 0.3.1 (2026-12-07)

- Corretto: dopo l'accesso la schermata di benvenuto restava nascosta sotto quella di login.
- Corretto: il banner "Installa" compariva anche quando non serviva.

## 0.3.0 (2026-12-07)

- Web app installabile su iPhone e Android: icona, schermo intero, funzionamento offline.
- Account con email e password; dati condivisi su Supabase con aggiornamento in tempo reale.
- Cerchia di famiglie con codici invito; ognuno modifica solo la propria famiglia.
- Idee regalo private per ogni utente.
- Notifiche push ogni mattina: compleanni, anniversari, riepilogo degli impegni di domani.
- "Sul calendario io sono": collega l'account alla propria persona.
- Esportazione dei compleanni come file .ics scaricabile.
- Modalità demo senza account (`/?demo`).

## 0.2.0 (2026-12-07)

- Eventi: campo "Chi accompagna / chi se ne occupa", con avviso quando un impegno di un bambino non ha accompagnatore.
- Eventi: lista "Cose da portare o da fare" con responsabile, da spuntare direttamente dalla vista del giorno.
- Nuovi tipi di evento: "Casa / scadenza" e "Babysitter".
- Turni babysitter: conteggio annuale per persona.
- Idee regalo salvate per ogni persona, mostrate nei promemoria di compleanno.
- Test automatico `tests/smoke.cjs`.

## 0.1.0 (2026-12-07)

- Prima versione: famiglie e componenti, filtro persone, colori per persona, famiglia o evento.
- Eventi ricorrenti, tipi di evento, controllo sovrapposizioni.
- Promemoria compleanni e anniversari con messaggi e idee regalo; esportazione .ics.
- Salvataggio condiviso tramite database dell'artifact, con ripiego su localStorage.
