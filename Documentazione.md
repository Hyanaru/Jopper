# Documentazione Jopper

Jopper è un assistente locale per la ricerca di lavoro. I dati personali restano su questo computer. Il cloud viene usato solo per le chiamate AI, e solo dopo aver sostituito i dati identificativi con segnaposto. L'invio finale di una candidatura non è mai automatico.

## Componenti

```mermaid
flowchart LR
  subgraph browser [Browser]
    Ext[Estensione Chrome]
    Page[Pagina già aperta]
  end
  Dash[Dashboard Next.js<br/>127.0.0.1:3000]
  Worker[Worker]
  Store[(SQLite e file<br/>data/)]
  AI[Provider AI]

  Ext -->|token locale| Dash
  Page -->|lettura della scheda aperta| Ext
  Dash --> Store
  Worker --> Store
  Dash --> AI
  Worker --> AI
```

| Pezzo | Dove vive | Ruolo |
| --- | --- | --- |
| Dashboard | `apps/dashboard`, solo su `127.0.0.1:3000` | Interfaccia, API dell'estensione, azioni dell'utente |
| Worker | `apps/worker` | Coda: ricerche, valutazioni, preparazione CV |
| Estensione | `apps/extension` | Legge la pagina che hai aperto, accoda il lavoro, notifica a fine elaborazione |
| Dominio e servizi | `packages/*` | Profilo, scoring, documenti, cifra |

LinkedIn non viene scaricato dal server. L'estensione legge solo la scheda che hai già aperto.

## Dove stanno i dati

La cartella `data/` è ignorata da git. Si può spostare con la variabile `JOPPER_DATA_DIR`.

```mermaid
flowchart TB
  Root[data/]
  Root --> DB[jopper.db]
  Root --> Vault[vault/doc_*/]
  Root --> Apps[applications/app_*/]
  Root --> Tpl[templates/]
  Env[.env.local della dashboard]
  Cred[Gestore credenziali di Windows<br/>servizio jopper, account master-key]
  Chrome[chrome.storage.local dell'estensione]
```

### Database `data/jopper.db`

SQLite, un solo file. Non c'è cifratura dell'intero database: solo alcuni campi.

| Tabella | Contenuto | A riposo |
| --- | --- | --- |
| `profile_versions` | Ogni versione del profilo | `data_enc`: AES-256-GCM |
| `applications.form_answers_enc` | Risposte confermate nei form | AES-256-GCM, colonna nullable |
| `settings` | Impostazioni, incluso `account.passwordEnc` | JSON in chiaro, tranne la password dell'account registrazioni |
| `settings.extensionToken` | Token `jpr_…` dell'estensione | In chiaro nel JSON |
| `jobs` | Offerte, descrizione, URL | In chiaro |
| `fit_reports` | Punteggio, requisiti, gap, motivazione | JSON in chiaro |
| `documents` | Metadati del CV e della lettera generati | JSON in chiaro. I file stanno su disco |
| `saved_searches` | Ricerche salvate | JSON in chiaro |
| `tasks` | Coda del worker | JSON in chiaro. Il payload ha titolo e azienda, non il profilo |
| `ai_calls` | Registro delle chiamate AI | Testo già pseudonimizzato, se l'opzione è attiva |
| `audit_events` | Chi ha fatto cosa | Dettagli ridotti, senza segreti |

### File

| Percorso | Cosa c'è | Cifratura |
| --- | --- | --- |
| `data/vault/<id>/original.*` | CV, note, zip estratti, template caricati | No |
| `data/vault/<id>/text.txt` | Testo estratto per il profilo e gli esempi di stile | No |
| `data/vault/<id>/meta.json` | Nome file, tipo, hash | No |
| `data/applications/<id>/*.docx`, `.pdf`, `.md` | CV e lettere generate | No |
| `data/templates/` | Template DOCX di riferimento | No |
| `apps/dashboard/.env.local` | `CURSOR_API_KEY` e le altre chiavi | File locale, in `.gitignore`. La chiave non entra nel database |

L'estensione tiene server e token in `chrome.storage.local` del browser. Non è la cifratura di Jopper: è lo storage dell'estensione sul profilo Chrome.

## Chiavi e cifratura

```mermaid
flowchart TD
  Env{JOPPER_MASTER_KEY<br/>32 byte in base64?}
  Env -->|sì| Key[Chiave maestra]
  Env -->|no| OS[Gestore credenziali di Windows]
  OS -->|manca| Gen[32 byte casuali, salvati nel gestore]
  Gen --> Key
  OS -->|presente| Key
  Key --> GCM[AES-256-GCM<br/>IV 12 byte + tag 16 byte]
  GCM --> Prof[Profilo]
  GCM --> Forms[Risposte dei form]
  GCM --> Pw[Password account registrazioni]
  Pass[Passphrase di backup, almeno 12 caratteri] --> Scrypt[scrypt]
  Scrypt --> GCM2[AES-256-GCM sul JSON di export]
```

Il formato del campo cifrato è `v1:` seguito da base64 di `IV || tag || ciphertext`. Ogni scrittura usa un IV nuovo.

La password usata per registrarsi sui siti delle aziende è cifrata in `settings.account.passwordEnc`. In Impostazioni non viene rimandata al browser: il campo resta vuoto e, se lo lasci vuoto, la password già salvata non cambia. L'estensione la riceve solo quando premi **Inserisci email e password**, sulla pagina che stai guardando. Non viene inviata al provider AI.

L'export JSON dalla dashboard è in chiaro, password inclusa solo come ciphertext. Il backup `.jopper` è l'intero export cifrato con la passphrase: scrypt e poi AES-256-GCM. Senza la chiave maestra, profilo, risposte dei form e password account non si rileggono. Senza la passphrase, il backup non si apre.

## Cosa esce dal computer

```mermaid
flowchart LR
  Local[Testo locale]
  Red[Sostituzione con segnaposto<br/>nome, email, telefono, URL]
  Cloud[Provider AI]
  Back[Ripristino in locale]
  Local --> Red --> Cloud --> Back
```

Prima di ogni chiamata, il gateway sostituisce i campi dell'identità con segnaposto (`[[FULL_NAME]]`, `[[EMAIL]]`, e gli altri). Email e telefoni trovati nel testo vengono oscurati, salvo disattivarlo in Impostazioni. I campi che spunti in Privacy partono in chiaro. La risposta viene ripristinata solo su questa macchina. Il registro `ai_calls` conserva il testo già pseudonimizzato, non il profilo in chiaro. L'adapter Cursor non ha accesso al disco.

Le chiavi API si leggono dall'ambiente (`CURSOR_API_KEY` in `.env.local`). In Impostazioni si salva solo il nome della variabile.

## Flusso: studio del fit dall'estensione

```mermaid
sequenceDiagram
  actor U as Utente
  participant P as Popup
  participant L as Pagina LinkedIn
  participant D as Dashboard
  participant W as Worker
  participant DB as data/

  U->>P: Studia il fit
  P->>L: Legge titolo e descrizione già visibili
  P->>D: POST /api/extension/fit
  D->>DB: Salva l'offerta in jobs
  D->>DB: Accoda il task evaluate
  D-->>P: taskId e link all'offerta
  Note over P: Il popup si può chiudere
  W->>DB: Prende il task
  W->>W: Valuta requisiti, evidenze e gap
  W->>DB: Scrive fit_reports
  P-->>U: Notifica con decisione e punteggio
```

La valutazione usa il profilo decifrato in memoria. Il report salvato è JSON in chiaro: decisione (`apply`, `review`, `skip`), punteggi, requisiti e gap. In home, finché il task è in coda o in esecuzione, compare in **Elaborazioni in corso**.

**Prepara e compila** accoda `prepare_application`: stessa valutazione, poi candidatura, CV e approvazione del documento. **Apri i match** non salva tutte le card: scorre la lista visibile, tiene quelle compatibili con il profilo e le apre in nuove schede.

## Flusso: profilo, CV e candidatura

```mermaid
flowchart TD
  Import[Import PDF, DOCX, note, zip] --> Vault[Vault in chiaro]
  Vault --> Proposta[Proposta AI sul testo estratto]
  Proposta --> Revisione[Revisione in dashboard]
  Revisione --> Profilo[Nuova versione cifrata in profile_versions]
  Offerta[Offerta catturata o importata] --> Fit[Fit report]
  Profilo --> Fit
  Fit --> Decisione{Decisione}
  Decisione -->|skip| Stop[Nessun CV]
  Decisione -->|apply o review| CV[CV DOCX, PDF, Markdown]
  CV --> File[data/applications/]
  CV --> Meta[Riga documents]
  File --> Utente[L'utente allega il file e invia]
```

La lingua del CV è italiana se l'annuncio è prevalentemente italiano, altrimenti inglese. I progetti scelti vengono riscritti in quella lingua; nomi di prodotto, tecnologie e numeri restano quelli del profilo. Il PDF è stampato da Chrome con le sezioni del CV di riferimento. Il DOCX nasce dal template con segnaposto. LibreOffice non serve.

Le risposte confermate nel form tornano all'estensione e finiscono in `form_answers_enc`. Il pulsante di invio della candidatura non viene premuto.

## Cosa non è cifrato, in breve

Offerte, report di fit, documenti generati, file importati nel vault, ricerche, coda dei task, token dell'estensione e registro AI. Sono sul disco locale e fuori da git. Sono cifrati il profilo, le risposte dei form e la password usata per le registrazioni. Le chiavi API restano fuori dal database.
