# Calendario di famiglia

Calendario condiviso per più nuclei familiari: ogni famiglia ha i suoi componenti e ognuno sceglie di quali persone vedere gli impegni.

## Funzioni

- **Famiglie e persone**: nome, colore, data di compleanno, segno "bimbo".
- **Filtro persone**: si mostrano o si nascondono gli impegni di una persona o di un'intera famiglia (la scelta resta salvata sul dispositivo).
- **Colori**: per persona, per famiglia, oppure personalizzato sul singolo evento.
- **Eventi**: orario, persone coinvolte, ripetizione (settimanale, mensile, annuale), tipo (impegno, anniversario, scuola), note.
- **Promemoria compleanni e anniversari**: conto alla rovescia con messaggi simpatici e idee regalo per età (avvisi configurabili: 60, 30, 15, 7, 3, 1 giorno prima o il giorno stesso).
- **Impegni sovrapposti**: segnala quando la stessa persona ha due impegni nello stesso orario.
- **Esportazione .ics** dei compleanni con avvisi, da importare nel calendario del telefono.

## Struttura

```
index.html        L'app completa (HTML, CSS e JavaScript in un unico file)
docs/roadmap.md   Prossimi passi e idee
CHANGELOG.md      Storico delle versioni
.github/          Istruzioni per Copilot e workflow di rilascio
```

## Rilasci

Le versioni si pubblicano aggiornando il `CHANGELOG.md`: a ogni push su `main`, se la versione in cima non ha ancora un tag, viene creata la Release GitHub con le relative note.

## Provarla in locale

Basta aprire `index.html` nel browser. Senza connessione al database condiviso i dati restano nel browser (localStorage).

## Versioni

Le versioni si pubblicano aggiornando `CHANGELOG.md`: a ogni push su `main` il workflow `.github/workflows/release.yml` legge l'ultima versione (`## x.y.z`) e, se il tag `vx.y.z` non esiste, crea tag e Release con le note di quella sezione.

## Dati

Quando è pubblicata come artifact di Claude, l'app salva due documenti nel database condiviso:

| Documento      | Contenuto                                         |
|----------------|---------------------------------------------------|
| `cal/families` | `settings.alerts` e l'elenco `families` con i componenti |
| `cal/events`   | `list`, l'elenco degli eventi                     |

Versione pubblicata: https://claude.ai/artifact/VtU5BoZVrLcqBZ5HbFb9ZX
