# Jopper

Jopper è un sistema locale e supervisionato per cercare lavoro. Raccoglie offerte da fonti consentite o da un link che incolli tu, valuta se la posizione è copribile con le tue esperienze e prepara CV, lettera di presentazione e compilazione del form. L'invio resta sempre un click tuo.

I dati personali restano sul computer. Il database, i file del profilo e i documenti generati stanno in `data/` e non vanno in Git. Le chiavi API si leggono da variabili d'ambiente e non vengono scritte nel database.

## Cosa fa

- Tiene un profilo strutturato (esperienze, risultati, skill, preferenze) e importa CV esistenti.
- Cerca offerte su Greenhouse, Lever, SmartRecruiters e Adzuna, oppure importa una pagina singola da URL.
- Valuta il fit con evidenze: vincoli bloccanti, requisiti coperti, gap trasferibili e gap apprendibili in una settimana. La proposta è `apply`, `review` o `skip`; la promozione a candidatura la fai tu.
- Genera un CV sul template DOCX e una cover letter. Nome, email e telefono vengono reinseriti in locale, dopo la generazione.
- Compila i form in due modi: estensione sulla scheda aperta (anche LinkedIn) e browser visibile Playwright sui career site in allowlist.
- Registra ogni chiamata AI (provider, modello, payload ridotto) e permette export e cancellazione dei dati locali.

## Confini

LinkedIn non ha un'API candidati usabile per questo scopo, e i suoi termini vietano scraping e bot. Jopper non percorre LinkedIn in automatico. L'estensione legge e compila solo la scheda che hai aperto, dopo il tuo comando. Playwright non apre LinkedIn: i domini ammessi di default sono i career site Greenhouse, Lever e SmartRecruiters, e si cambiano in Impostazioni.

CAPTCHA, login e domande ambigue fermano la sessione. Nessun componente preme il pulsante di invio.

## Requisiti

- Node.js **22.13** o successivo (`engines` in `package.json`; il Cursor SDK lo richiede)
- pnpm 9
- Chrome o Edge, per l'estensione e per il browser assistito
- LibreOffice, opzionale, solo per esportare il CV in PDF. In alternativa imposta `JOPPER_SOFFICE` con il percorso di `soffice`

## Avvio

Dalla root del repository:

```powershell
pnpm install
pnpm template:default
pnpm dev
```

La dashboard ascolta solo su [http://127.0.0.1:3000](http://127.0.0.1:3000).

In un secondo terminale avvia il worker, che esegue ricerche, import, valutazioni e sessioni browser:

```powershell
pnpm worker
```

Al primo avvio la chiave di cifratura dei campi sensibili viene creata nel credential store di Windows (servizio `jopper`, account `master-key`). Per un ambiente senza credential store, esporta `JOPPER_MASTER_KEY` con 32 byte in base64. La stessa chiave va conservata se sposti la cartella `data/`: senza di essa i campi cifrati non sono recuperabili.

Per provare l'interfaccia con un profilo fittizio, senza toccare un database che ha già un profilo:

```powershell
pnpm --filter @jopper/worker seed:demo
```

## Configurazione

In **Impostazioni** scegli il provider AI. Senza provider, estrazione requisiti, valutazione e testi usano le regole locali.

| Variabile | Uso |
| --- | --- |
| `CURSOR_API_KEY` | Provider Cursor. L'agente gira in locale, senza tool e senza accesso ai file di Jopper: vede solo il prompt già ridotto. |
| `OPENAI_API_KEY` | Provider compatibile con le API chat di OpenAI (OpenAI, OpenRouter, Ollama, LM Studio). Base URL e modello si impostano nella dashboard. |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Ricerca su Adzuna. Si ottengono su [developer.adzuna.com](https://developer.adzuna.com/). |
| `JOPPER_DATA_DIR` | Cartella dati. Default: `data/` nella root del repository. |
| `JOPPER_MASTER_KEY` | Chiave AES da 32 byte in base64. Se assente, si usa il credential store del sistema. |
| `JOPPER_SOFFICE` | Percorso dell'eseguibile LibreOffice per l'export PDF. |

Esportale nel terminale prima di avviare il processo che le usa. La dashboard, essendo Next.js, legge anche `apps/dashboard/.env`; il worker no, quindi `CURSOR_API_KEY` e le chiavi Adzuna gli vanno passate nell'ambiente. I file `.env` sono ignorati da Git. I nomi delle variabili si possono cambiare dalle impostazioni; i valori no, restano nell'ambiente.

Di default nessun campo identificativo (nome, email, telefono, indirizzo, URL LinkedIn) esce verso il provider. Si può autorizzare un campo alla volta. Email e numeri dentro i testi vengono oscurati prima dell'invio. Il registro in **Impostazioni → Registro AI** mostra cosa è partito.

## Percorso di una candidatura

1. Completa il profilo e, se vuoi, importa i CV di esempio. Approva la normalizzazione prima di usarla come fonte.
2. Crea una ricerca salvata oppure incolla l'URL di un'offerta in **Offerte**.
3. Apri il fit report. Ogni requisito cita un'evidenza del profilo oppure è marcato come gap, con la classe `blocking`, `transferable`, `learnable_7_days` o `unknown`.
4. Se promuovi l'offerta, genera CV e cover letter, revisiona i testi e approvali.
5. Avvia la compilazione assistita. Controlla i campi, poi invia tu dalla pagina.

## Estensione

```powershell
pnpm build:extension
```

In `chrome://extensions` (vale anche per Edge) attiva la modalità sviluppatore e carica `apps/extension/dist`. Poi in **Impostazioni → Estensione** genera il token e incollalo nel popup. L'estensione parla solo con `127.0.0.1` e manda il token a ogni richiesta.

Dal popup puoi salvare l'offerta della scheda attiva e chiedere una proposta di compilazione. I valori arrivano dal profilo e dalle risposte già approvate; i campi incerti restano vuoti.

## Layout

```
apps/dashboard     Next.js, UI e API locale per l'estensione
apps/worker        coda task, scheduler e browser Playwright visibile
apps/extension     estensione Chrome/Edge
packages/domain    schemi Zod condivisi
packages/db        SQLite, FTS5, cifratura e repository
packages/ai        provider Cursor SDK e OpenAI-compatible, con minimizzazione
packages/connectors  Greenhouse, Lever, SmartRecruiters, Adzuna, import URL
packages/scoring   filtri, matching delle evidenze, punteggio
packages/documents template DOCX, cover letter, PDF
packages/core      servizi usati da dashboard e worker
packages/autofill  mapping campi, guardrail, script di compilazione
data/              database, vault e documenti (locale, non versionato)
```

## Verifica

```powershell
pnpm test
pnpm typecheck
pnpm e2e
```

`pnpm e2e` avvia la dashboard su un database temporaneo e percorre profilo, offerte, valutazione, documenti, checklist e impostazioni. I test del browser assistito stanno in `apps/worker` e usano una pagina fixture locale, non un sito reale.

## Funzionalità da testare

I test automatici coprono regole, connettori su risposte finte e un giro della dashboard con dati demo. Queste prove vanno fatte a mano, con il tuo profilo e con pagine vere. Tieni il worker acceso (`pnpm worker`) per ricerche, import e compilazione Playwright.

### Profilo

- Creare il profilo dall'editor e salvarlo: esperienze, risultati con metriche, skill, lingue, vincoli (località, remote, autorizzazione al lavoro, retribuzione minima).
- Importare un PDF e un DOCX dal vault, rivedere la proposta e approvarla. Controllare che date, aziende e risultati coincidano con il file.
- Salvare una seconda versione e verificare che la storia in **Profilo → Versioni** mostri entrambe.
- Aggiungere una risposta ricorrente (per esempio preavviso o retribuzione) e ritrovarla proposta in un form successivo.

### Ricerca e import

- Creare una ricerca Greenhouse, una Lever e una SmartRecruiters con parole chiave, località ed esclusioni. Controllare che il worker accodi la ricerca e che le offerte compaiano deduplicate.
- Ripetere la stessa ricerca e verificare che un annuncio già presente non venga duplicato.
- Con `ADZUNA_APP_ID` e `ADZUNA_APP_KEY`, eseguire una ricerca Adzuna e controllare paese, età massima dell'annuncio e filtri remote.
- Incollare un URL Greenhouse, Lever o SmartRecruiters e verificare titolo, azienda, sede e descrizione.
- Incollare un URL LinkedIn e verificare che Jopper chieda la cattura dall'estensione, senza scaricare la pagina da solo.
- Incollare una career page generica consentita da `robots.txt` e una pagina esclusa da `robots.txt`.
- Spegnere il worker a metà di un task e riavviarlo: il task interrotto deve tornare in coda.

### Valutazione

- Su un'offerta copribile, leggere il fit report: ogni requisito `covered` cita un'evidenza del profilo; i gap sono `blocking`, `transferable`, `learnable_7_days` o `unknown`.
- Su un'offerta fuori dai vincoli (paese, lingua, seniority, retribuzione), verificare il motivo del blocco e l'assenza di una proposta `apply`.
- Cambiare una soglia in Impostazioni, rivalutare e controllare che decisione e punteggi cambino in modo coerente.
- Con il provider AI acceso, aprire **Registro AI** e verificare che nome, email e telefono compaiano come placeholder nel payload inviato.
- Con il provider spento, verificare che la valutazione usi comunque l'estrazione euristica.

### Documenti

- Caricare il proprio template DOCX e controllare l'esito dell'ispezione (segnaposto riconosciuti o mancanti).
- Generare il CV, revisionare una frase, approvarlo e scaricare DOCX e, se LibreOffice è installato, PDF.
- Generare la cover letter con una nota di motivazione, rifiutarne una versione e rigenerarla.
- Verificare che il testo finale contenga i dati anagrafici veri e che il report di qualità segnali requisiti obbligatori non citati.
- Tentare la compilazione senza CV approvato e verificare che venga rifiutata.

### Compilazione assistita

- Dall'estensione, con token generato in Impostazioni: catturare l'offerta della scheda attiva e vederla in **Offerte**.
- Sulla stessa scheda, chiedere la proposta di compilazione: i campi anagrafici arrivano dal profilo, i campi incerti restano vuoti, l'invio resta a te.
- Revocare il token e verificare che l'estensione riceva 401.
- Avviare Playwright su un career site in allowlist (Greenhouse, Lever o SmartRecruiters): il browser è visibile, si ferma su login e CAPTCHA, compila solo i valori confermati e lascia il pulsante di invio intatto.
- Avviare Playwright su un host fuori allowlist e su un URL LinkedIn: la sessione deve rifiutare l'URL prima di aprire la pagina.
- Dopo l'invio manuale, aggiornare lo stato a `submitted` e poi a `interview`, `offer` o `rejected`.

### Dati e privacy

- Esportare il JSON in chiaro e il backup cifrato, ripristinare il backup su una cartella `JOPPER_DATA_DIR` vuota e controllare profilo, offerte e impostazioni.
- Provare una passphrase errata e verificare il rifiuto.
- Eliminare tutti i dati digitando la conferma e controllare che database, vault e documenti siano spariti.

## Funzionalità da implementare

L'MVP copre profilo, quattro fonti, fit, documenti e compilazione supervisionata. Restano questi lavori, in ordine di utilità.

1. **Crawler sulle career page in allowlist.** `browser.crawlAllowlist` è salvato nelle impostazioni e oggi non viene letto. La ricerca schedulata usa solo le API di Greenhouse, Lever, SmartRecruiters e Adzuna. Manca il giro periodico sui domini che autorizzi, con rispetto di `robots.txt` e fetch di una pagina alla volta.
2. **Ripristino di una versione del profilo.** La storia mostra numero, nota e data. Manca l'azione per rendere corrente una versione precedente.
3. **Altri ATS, dopo le prime ricerche reali.** Ashby, Workday, Teamtailor e Personio compaiono spesso nelle career page europee e non hanno un connettore. Si aggiungono quando un'azienda target usa uno di questi, con lo stesso schema degli adapter attuali: elenco pubblico, dettaglio, deduplica.
4. **Adattatori di compilazione calibrati sui form veri.** Playwright e l'estensione sono provati su pagine fixture. Il primo giro su Greenhouse, Lever, SmartRecruiters e LinkedIn Easy Apply va usato per registrare i passi che falliscono (campi custom, upload, pagine successive, iframe) e coprirli con un adapter per sito, sempre con lo stop prima dell'invio.
5. **Follow-up della candidatura.** Gli stati `submitted`, `interview`, `offer` e `rejected` esistono. Mancano data del colloquio, promemoria locale e una vista delle candidature in attesa di ricontatto.
6. **Retrieval semantico, solo se il corpus cresce.** Finché il profilo sta in un indice di evidenze e le offerte in FTS5, un vector store aggiunge poco. Va introdotto quando CV di esempio, note e risposte ricorrenti superano quello che il matching lessicale riesce a citare con precisione.
