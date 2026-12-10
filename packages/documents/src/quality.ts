import { normalizeText, tokenize, type FitReport, type QualityReport } from "@jopper/domain";

const CLICHES = [
  "team player",
  "passionate",
  "hard-working",
  "hardworking",
  "results-driven",
  "detail-oriented",
  "think outside the box",
  "go-getter",
  "self-starter",
  "dynamic individual",
  "i am excited",
  "i am thrilled",
  "proven track record",
  "synergy",
  "appassionato",
  "sono entusiasta",
  "problem solver",
  "ottime capacità relazionali",
  "spiccate doti",
  "lavorare in team",
  "orientato ai risultati",
];

const GENERIC = new Set(["experience", "years", "year", "strong", "knowledge", "ability", "working", "work", "good", "excellent", "esperienza", "anni", "conoscenza", "capacita", "ottima", "buona"]);

/** Italian CV bullets must be impersonal/nominal, not 3rd-person verbs. */
const PERSONAL_IT_VERB =
  /(?:^|\n)\s*[-•]?\s*(Progetta|Guida|Implementa|Mantiene|Coordina|Sviluppa|Gestisce|Dirige|Supervisiona|Crea|Definisce|Costruisce|Conduce|Supporta|Collabora|Segue|Assicura|Consegna|Lancia|Ottimizza|Automatizza|Integra|Monitora)\b/gi;

export interface QualityInput {
  text: string;
  report: FitReport | null;
  exampleTexts: string[];
  validationIssues: string[];
}

export function qualityReport({ text, report, exampleTexts, validationIssues }: QualityInput): QualityReport {
  const norm = normalizeText(text);
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const warnings: string[] = [];

  const relevant = (report?.requirements ?? []).filter((r) => {
    if (r.importance !== "must") return false;
    const m = report!.matches.find((x) => x.requirementId === r.id);
    const g = report!.gaps.find((x) => x.requirementId === r.id);
    return m?.coverage !== "gap" || g?.classification === "transferable";
  });
  const missing: string[] = [];
  for (const req of relevant) {
    const keys = tokenize(req.text).filter((t) => t.length > 2 && !GENERIC.has(t) && !/^\d+$/.test(t));
    if (keys.length && !keys.some((k) => norm.includes(k))) missing.push(req.text);
  }
  const coverage = relevant.length ? (relevant.length - missing.length) / relevant.length : 1;
  if (coverage < 0.6) warnings.push("Meno del 60% dei requisiti obbligatori che copri è menzionato nel documento");

  const leftoverPlaceholders = [...new Set([...text.matchAll(/\[\[[A-Z_0-9]+\]\]|\{[#/]?[A-Za-z_]+\}/g)].map((m) => m[0]))];
  if (leftoverPlaceholders.length) warnings.push("Ci sono segnaposto non sostituiti");

  const cliches = CLICHES.filter((c) => norm.includes(normalizeText(c)));
  if (cliches.length) warnings.push(`Frasi fatte: ${cliches.join(", ")}`);

  const personalHits = [...text.matchAll(PERSONAL_IT_VERB)].map((m) => m[1]!).filter(Boolean);
  if (personalHits.length) {
    const unique = [...new Set(personalHits)];
    warnings.push(
      `Registro personale nel CV italiano (${unique.join(", ")}): usa formulazioni impersonali, es. «Progettazione e sviluppo di…», «Responsabilità architetturale su…»`,
    );
  }

  const exampleWords = exampleTexts.map((t) => t.split(/\s+/).filter(Boolean).length).filter((n) => n > 50);
  const avg = exampleWords.length ? exampleWords.reduce((a, b) => a + b, 0) / exampleWords.length : null;
  const lengthVsExamples = avg ? Math.round((wordCount / avg) * 100) / 100 : null;
  if (lengthVsExamples !== null && (lengthVsExamples < 0.6 || lengthVsExamples > 1.5)) {
    warnings.push(`Lunghezza molto diversa dai tuoi esempi (${Math.round(lengthVsExamples * 100)}%)`);
  }
  if (validationIssues.length) warnings.push(`${validationIssues.length} contenuto/i rimosso/i perché non supportato/i dal profilo`);

  return {
    wordCount,
    mustKeywordCoverage: Math.round(coverage * 100) / 100,
    missingMustKeywords: missing,
    leftoverPlaceholders,
    cliches,
    unsupportedClaims: validationIssues,
    lengthVsExamples,
    warnings,
  };
}
