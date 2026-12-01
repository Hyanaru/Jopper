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
