import { z } from "zod";
import { RequirementCategory, RequirementImportance, GapClassification, Coverage, Seniority, SkillLevel } from "@jopper/domain";
import type { PromptDefinition } from "./types";

const NO_INVENTION =
  "Regola assoluta: non inventare esperienze, aziende, titoli, date, metriche, certificazioni o competenze. " +
  "Usa solo i fatti forniti e cita gli id delle evidenze. Se un dato manca, lascialo vuoto o segnalalo.";

const PLACEHOLDERS =
  "I dati personali del candidato sono sostituiti da segnaposto come [[FULL_NAME]] o [[EMAIL]]: mantienili identici, non tentare di indovinarli.";

// ---------------------------------------------------------------------------
// Profile normalization from imported CVs
// ---------------------------------------------------------------------------

export const NormalizedProfileOutput = z.object({
  headline: z.string().default(""),
  summary: z.string().default(""),
  currentSeniority: Seniority.optional(),
  experiences: z
    .array(
      z.object({
        company: z.string(),
        title: z.string(),
        location: z.string().default(""),
        start: z.string().describe("YYYY-MM"),
        end: z.string().nullable().default(null),
        industry: z.string().default(""),
        description: z.string().default(""),
        achievements: z.array(z.object({ text: z.string(), metrics: z.string().default(""), skills: z.array(z.string()).default([]) })).default([]),
        skills: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  education: z
    .array(z.object({ institution: z.string(), degree: z.string().default(""), field: z.string().default(""), start: z.string().default(""), end: z.string().default("") }))
    .default([]),
  skills: z.array(z.object({ name: z.string(), level: SkillLevel.default("intermediate"), years: z.number().optional() })).default([]),
  languages: z.array(z.object({ name: z.string(), level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2", "native"]) })).default([]),
  certifications: z.array(z.object({ name: z.string(), issuer: z.string().default(""), year: z.string().default("") })).default([]),
  projects: z.array(z.object({ name: z.string(), description: z.string().default(""), url: z.string().default(""), skills: z.array(z.string()).default([]) })).default([]),
  uncertainties: z.array(z.string()).default([]),
});
export type NormalizedProfileOutput = z.infer<typeof NormalizedProfileOutput>;

export const normalizeProfilePrompt: PromptDefinition<{ documents: { name: string; text: string }[] }, NormalizedProfileOutput> = {
  id: "profile.normalize",
  version: "1",
  system:
    "Sei un assistente che estrae un profilo professionale strutturato da CV e da altri documenti (note, progetti, takeout, descrizioni di incarichi). " +
    "I documenti che non sono un CV vanno fusi nelle esperienze e nei progetti già presenti: aggiungi risultati, metriche, tecnologie e responsabilità, senza creare un'esperienza nuova se l'azienda o il progetto coincidono. " +
    "Unisci le esperienze duplicate tra documenti diversi, separa i risultati misurabili come achievements, normalizza le date in YYYY-MM. " +
    `${NO_INVENTION} ${PLACEHOLDERS} Elenca in 'uncertainties' tutto ciò che è ambiguo e va verificato dall'utente.`,
  render: ({ documents }) => documents.map((d) => `### Documento: ${d.name}\n${d.text}`).join("\n\n"),
  schema: NormalizedProfileOutput,
  sentFields: () => ["imported_documents_text"],
};

// ---------------------------------------------------------------------------
// Requirement extraction
// ---------------------------------------------------------------------------

export const RequirementsOutput = z.object({
  language: z.string().describe("ISO 639-1 language of the job posting"),
  seniority: Seniority.optional(),
  domain: z.string().default(""),
  requirements: z
    .array(
      z.object({
        text: z.string(),
        category: RequirementCategory,
        importance: RequirementImportance,
        minYears: z.number().optional(),
      }),
    )
    .min(1),
});
export type RequirementsOutput = z.infer<typeof RequirementsOutput>;

export const extractRequirementsPrompt: PromptDefinition<{ title: string; company: string; description: string }, RequirementsOutput> = {
  id: "job.requirements",
  version: "1",
  system:
    "Estrai i requisiti da una job description. Ogni requisito deve essere atomico (una competenza o condizione). " +
    "importance='must' solo se esplicitamente richiesto; 'nice' per preferenze, plus, bonus. " +
    "Ignora benefit e descrizione dell'azienda. Massimo 20 requisiti.",
  render: (job) => `Titolo: ${job.title}\nAzienda: ${job.company}\n\nDescrizione:\n${job.description.slice(0, 15_000)}`,
  schema: RequirementsOutput,
  sentFields: () => ["job.title", "job.company", "job.description"],
};

// ---------------------------------------------------------------------------
// Fit assessment (coverage + gap classification)
// ---------------------------------------------------------------------------

export const FitAssessmentOutput = z.object({
  matches: z.array(
    z.object({
      requirementId: z.string(),
      coverage: Coverage,
      evidenceIds: z.array(z.string()).default([]),
      note: z.string().default(""),
    }),
  ),
  gaps: z.array(
    z.object({
      requirementId: z.string(),
      classification: GapClassification,
      rationale: z.string(),
      transferFrom: z.array(z.string()).default([]),
      learningPlan: z.string().default(""),
    }),
  ),
  domainFit: z.number().min(0).max(1),
  rationale: z.string(),
});
export type FitAssessmentOutput = z.infer<typeof FitAssessmentOutput>;

export interface FitAssessmentInput {
  job: { title: string; company: string; domain: string; seniority?: string };
  requirements: { id: string; text: string; importance: string; category: string; minYears?: number }[];
  candidate: { yearsOfExperience: number; seniority?: string; headline: string; industries: string[] };
  evidence: { id: string; kind: string; text: string; skills: string[] }[];
}

export const fitAssessmentPrompt: PromptDefinition<FitAssessmentInput, FitAssessmentOutput> = {
  id: "fit.assess",
  version: "1",
  system:
    "Valuti se un candidato può coprire una posizione. Per ogni requisito indica coverage (covered/partial/gap) citando gli id delle evidenze. " +
    "Per ogni requisito partial o gap crea una voce in 'gaps' classificandola: " +
    "'transferable' se un'esperienza diversa ma analoga lo copre (cita gli id in transferFrom), " +
    "'learnable_7_days' se uno sviluppatore con il background del candidato può impararlo con una settimana di full immersion (indica un piano concreto in learningPlan), " +
    "'blocking' se richiede anni di esperienza, titoli o abilitazioni che non si colmano in una settimana, " +
    "'unknown' se non hai informazioni sufficienti. Non essere né ottimista né pessimista: sii onesto. " +
    `domainFit misura (0-1) l'affinità del dominio/settore. ${NO_INVENTION}`,
  render: (input) => JSON.stringify(input, null, 1),
  schema: FitAssessmentOutput,
  sentFields: () => ["job.title", "job.company", "requirements", "profile.evidence", "profile.headline", "profile.yearsOfExperience"],
};

// ---------------------------------------------------------------------------
// Omitted experience hints (questions only — never facts until the user confirms)
// ---------------------------------------------------------------------------

export const OmissionHintsOutput = z.object({
  hints: z
    .array(
      z.object({
        requirementId: z.string(),
        experienceId: z.string().nullable().default(null),
        question: z.string(),
        draftFact: z.string().default(""),
        reason: z.string().default(""),
        skills: z.array(z.string()).default([]),
      }),
    )
    .max(8)
    .default([]),
});
export type OmissionHintsOutput = z.infer<typeof OmissionHintsOutput>;

export interface OmissionHintsInput {
  job: { title: string; company: string };
  gaps: { requirementId: string; requirement: string; importance: string; classification: string; rationale: string }[];
  experiences: { id: string; title: string; company: string; period: string; description: string; achievements: string[]; skills: string[] }[];
}

export const omissionHintsPrompt: PromptDefinition<OmissionHintsInput, OmissionHintsOutput> = {
  id: "fit.omissions",
  version: "1",
  system:
    "Analizzi gap di un fit report e proponi DOMANDE sul lavoro che il candidato potrebbe aver fatto ma non documentato. " +
    "Non inventare fatti: ogni hint è un'ipotesi da confermare. Collega experienceId a un'esperienza elencata quando è plausibile " +
    "(es. un Technical Lead / Architect potrebbe aver fatto PM, gestione commessa, KPI, code review, stakeholder). " +
    "question: italiano, diretta, sì/no o 'se sì, cosa'. draftFact: bullet impersonale italiano pronto da salvare se conferma " +
    "(es. «Gestione della commessa e monitoraggio KPI…»), mai terza persona (vietato Progetta/Guida). " +
    "reason: perché l'inferenza è ragionevole dato titolo/contesto. Massimo 1 hint per requisito gap. " +
    "Se non c'è un'ipotesi onesta, non creare hint. " +
    `${NO_INVENTION}`,
  render: (input) => JSON.stringify(input, null, 1),
  schema: OmissionHintsOutput,
  sentFields: () => ["job.title", "job.company", "fit.gaps", "profile.experiences"],
};

// ---------------------------------------------------------------------------
// Enrich a user-confirmed fact for profile + vault (no invention)
// ---------------------------------------------------------------------------

export const FactEnrichmentOutput = z.object({
  primaryFact: z.string(),
  additionalFacts: z.array(z.string()).max(4).default([]),
  metrics: z.string().default(""),
  skills: z.array(z.string()).max(12).default([]),
  /** Transversal capability labels useful across job families, derived only from stated work. */
  capabilityTags: z.array(z.string()).max(12).default([]),
  vault: z.object({
    summary: z.string(),
    activities: z.array(z.string()).max(8).default([]),
    outcomes: z.array(z.string()).max(6).default([]),
    /** Role families this evidence can support (e.g. Delivery Manager, Technical Lead), not invented titles held. */
    adaptableTo: z.array(z.string()).max(8).default([]),
  }),
  uncertainties: z.array(z.string()).default([]),
});
export type FactEnrichmentOutput = z.infer<typeof FactEnrichmentOutput>;

export interface FactEnrichmentInput {
  rawText: string;
  metricsHint: string;
  skillsHint: string[];
  experience: { title: string; company: string; period: string; description: string; existingAchievements: string[]; skills: string[] };
  job: { title: string; company: string };
  requirement: string;
}

export const enrichFactPrompt: PromptDefinition<FactEnrichmentInput, FactEnrichmentOutput> = {
  id: "vault.enrich_fact",
  version: "1",
  system:
    "Trasformi una conferma dell'utente in materiale riutilizzabile per profilo e vault. " +
    "Obiettivo: vault poliedrico (stesso fatto utile per più figure), senza inventare. " +
    "primaryFact e additionalFacts: italiano, registro impersonale/nominale " +
    "(es. «Gestione della commessa e monitoraggio KPI…»), mai terza persona (vietato Progetta/Guida/Implementa). " +
    "Se il testo grezzo contiene più attività distinte, spezzale in additionalFacts; altrimenti lascia additionalFacts vuoto. " +
    "metrics: solo numeri/risultati già presenti nel testo. skills e capabilityTags: etichette derivate dal detto " +
    "(es. da gestione commessa/KPI → «Project management», «Delivery», «KPI»). " +
    "vault.summary: 1-2 frasi che inquadrano il fatto nel ruolo documentato. " +
    "vault.activities/outcomes: elenco atomico solo da quanto scritto. " +
    "vault.adaptableTo: famiglie di ruolo per cui QUESTA evidenza è spendibile (non titoli che l'utente avrebbe avuto). " +
    "uncertainties: ambiguità da non forzare. " +
    `${NO_INVENTION} ${PLACEHOLDERS}`,
  render: (input) => JSON.stringify(input, null, 1),
  schema: FactEnrichmentOutput,
  sentFields: () => ["rawText", "experience", "job.title", "job.company", "requirement"],
};

// ---------------------------------------------------------------------------
// Tailored CV
// ---------------------------------------------------------------------------

export const TailoredCvOutput = z.object({
  language: z.string(),
  headline: z.string(),
  summary: z.string(),
  experiences: z.array(
    z.object({
      experienceId: z.string(),
      bullets: z.array(z.object({ text: z.string(), evidenceIds: z.array(z.string()).min(1) })).max(6),
    }),
  ),
  skills: z.array(z.string()).max(25),
  projects: z
    .array(z.object({ projectId: z.string(), name: z.string().default(""), description: z.string().default("") }))
    .default([]),
  /** Older model output selected projects without rewriting them. */
  projectIds: z.array(z.string()).default([]),
});
export type TailoredCvOutput = z.infer<typeof TailoredCvOutput>;

export interface TailorCvInput {
  job: { title: string; company: string; language: string; requirements: { id: string; text: string; importance: string }[] };
  fitSummary: string;
  experiences: { id: string; company: string; title: string; period: string; description: string; achievements: { id: string; text: string; metrics: string }[]; skills: string[] }[];
  projects: { id: string; name: string; description: string }[];
  skills: string[];
  headline: string;
  summary: string;
  styleExamples: string[];
}

const CV_IT_REGISTER =
  "Registro italiano obbligatorio (headline, summary, bullet, progetti): formulazione impersonale/nominale, mai terza persona. " +
  "Vietato iniziare con verbi come Progetta, Guida, Implementa, Mantiene, Coordina, Sviluppa, Gestisce, Dirige, Crea, Definisce. " +
  "Usa sostantivi o frasi nominali: «Progettazione e sviluppo di…», «Responsabilità architetturale su…», «Implementazione di…», «Coordinamento di…». " +
  "Esempi: «Progetta e mantiene workflow…» → «Progettazione e sviluppo di workflow…»; " +
  "«Guida la responsabilità architetturale su…» → «Responsabilità architetturale su…»; " +
  "«Progetta e implementa il backend…» → «Progettazione e sviluppo di backend…». " +
  "Niente io/tu/lui, niente soggetto implicito che agisce.";

export const tailorCvPrompt: PromptDefinition<TailorCvInput, TailoredCvOutput> = {
  id: "cv.tailor",
  version: "4",
  system:
    "Scrivi il contenuto di un CV su misura per la posizione. Scegli e riformula i risultati più rilevanti per i requisiti, " +
    "mettendo prima ciò che dimostra i requisiti must. Ogni bullet deve citare in evidenceIds solo id di achievement/esperienze forniti. " +
    "Bullet concisi; impatto misurabile solo se presente nelle evidenze. " +
    "Se job.language è it: " +
    CV_IT_REGISTER +
    " Se job.language è en: bullet in inglese con past-tense action verbs (Designed, Led, Built), non present third person. " +
    "Le esperienze si identificano con experienceId: non modificare aziende, titoli o date (li inserisce il sistema). " +
    "Le skill devono essere scelte solo dall'elenco fornito. " +
    "Per i progetti rilevanti restituisci projectId, name e description: traduci name e description nella lingua del CV, " +
    "lasciando invariati nomi di prodotto, tecnologie e numeri. Non aggiungere progetti assenti dall'elenco e non inventare dettagli. " +
    "job.language è it oppure en: se è it scrivi headline, summary, bullet e progetti solo in italiano; altrimenti solo in inglese. Non mescolare le due lingue. " +
    "Imita tono e lunghezza degli esempi di stile se presenti, ma il registro italiano impersonale prevale sugli esempi se questi usano la terza persona. " +
    `${NO_INVENTION} ${PLACEHOLDERS}`,
  render: (input) => JSON.stringify(input, null, 1),
  schema: TailoredCvOutput,
  sentFields: () => ["job.title", "job.company", "requirements", "profile.experiences", "profile.projects", "profile.skills", "profile.summary", "cv_examples"],
};

// ---------------------------------------------------------------------------
// Cover letter
// ---------------------------------------------------------------------------

export const CoverLetterOutput = z.object({
  language: z.string(),
  greeting: z.string(),
  paragraphs: z.array(z.object({ text: z.string(), evidenceIds: z.array(z.string()).default([]) })).min(2).max(5),
  closing: z.string(),
});
export type CoverLetterOutput = z.infer<typeof CoverLetterOutput>;

export interface CoverLetterInput {
  job: { title: string; company: string; language: string; description: string };
  fitSummary: string;
  gapsToAddress: { requirement: string; classification: string; plan: string }[];
  evidence: { id: string; text: string }[];
  motivationNotes: string;
  styleExamples: string[];
}

export const coverLetterPrompt: PromptDefinition<CoverLetterInput, CoverLetterOutput> = {
  id: "cover.letter",
  version: "1",
  system:
    "Scrivi una cover letter specifica per questa azienda e posizione, 250-350 parole, senza frasi fatte " +
    "(evita 'sono entusiasta', 'team player', 'appassionato'). Struttura: perché questa azienda/ruolo, 2 prove concrete dalle evidenze, " +
    "come colmerai eventuali gap (onestamente, con il piano indicato), chiusura breve. " +
    "Firma con [[FULL_NAME]]. Se job.language è it scrivi la lettera solo in italiano, altrimenti solo in inglese. " +
    `${NO_INVENTION} ${PLACEHOLDERS}`,
  render: (input) => JSON.stringify(input, null, 1),
  schema: CoverLetterOutput,
  sentFields: () => ["job.title", "job.company", "job.description", "profile.evidence", "fit.gaps", "motivation_notes", "cover_examples"],
};

// ---------------------------------------------------------------------------
// Application form answers
// ---------------------------------------------------------------------------

export const FormAnswersOutput = z.object({
  answers: z.array(
    z.object({
      fieldId: z.string(),
      value: z.string(),
      confidence: z.number().min(0).max(1),
      needsUser: z.boolean(),
      reason: z.string().default(""),
    }),
  ),
});
export type FormAnswersOutput = z.infer<typeof FormAnswersOutput>;

export interface FormAnswersInput {
  job: { title: string; company: string };
  questions: { fieldId: string; label: string; type: string; options: string[]; required: boolean }[];
  storedAnswers: { question: string; answer: string }[];
  evidence: { id: string; text: string }[];
  facts: Record<string, string>;
}

export const formAnswersPrompt: PromptDefinition<FormAnswersInput, FormAnswersOutput> = {
  id: "form.answers",
  version: "1",
  system:
    "Proponi risposte alle domande di un form di candidatura. Usa prima le risposte salvate dal candidato, poi i fatti e le evidenze. " +
    "Per select/radio scegli esattamente una delle opzioni fornite. " +
    "Imposta needsUser=true (e value vuoto se necessario) per domande legali, su dati sensibili (disabilità, etnia, salute, condanne), " +
    "retribuzione non presente nelle risposte salvate, o quando non hai informazioni sufficienti. " +
    `${NO_INVENTION} ${PLACEHOLDERS}`,
  render: (input) => JSON.stringify(input, null, 1),
  schema: FormAnswersOutput,
  sentFields: () => ["job.title", "job.company", "form.questions", "profile.answers", "profile.evidence"],
};

// ---------------------------------------------------------------------------
// Interview preparation (narrative only — scores stay computed locally)
// ---------------------------------------------------------------------------

export const InterviewNarrativeOutput = z.object({
  summary: z.string(),
  focus: z.string(),
  topics: z
    .array(
      z.object({
        title: z.string(),
        why: z.string(),
        review: z.array(z.string()).max(4).default([]),
        links: z.array(z.object({ label: z.string(), bridge: z.string() })).max(3).default([]),
        priority: z.enum(["alta", "media", "bassa"]).default("media"),
      }),
    )
    .min(1)
    .max(8),
});
export type InterviewNarrativeOutput = z.infer<typeof InterviewNarrativeOutput>;

export interface InterviewNarrativeInput {
  job: { title: string; company: string; location: string; description: string };
  requirements: { text: string; importance: string; coverage: string; note: string }[];
  experiences: { label: string; text: string; skills: string[] }[];
  draft: { summary: string; topics: { title: string; why: string; links: string[] }[] };
}

export const interviewBriefPrompt: PromptDefinition<InterviewNarrativeInput, InterviewNarrativeOutput> = {
  id: "interview.brief",
  version: "1",
  system:
    "Prepari un candidato a un colloquio. Scrivi in italiano, concreto, come appunti da ripassare la sera prima. " +
    "Per ogni argomento indica perché conta per QUESTA posizione, 2-3 punti da ripassare e come collegarlo a un'esperienza già fatta. " +
    "link.label deve essere copiato da una delle etichette in experiences, carattere per carattere. " +
    "Se un argomento non ha un'esperienza diretta, collega quella più vicina e dillo nel bridge, senza inventare progetti, numeri o aziende. " +
    `${NO_INVENTION} ${PLACEHOLDERS}`,
  render: (input) => JSON.stringify(input, null, 1),
  schema: InterviewNarrativeOutput,
  sentFields: () => ["job.title", "job.company", "job.description", "profile.experiences", "requirements"],
};
