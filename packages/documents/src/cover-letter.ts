import type { CoverLetterOutput } from "@jopper/ai";
import { buildEvidenceIndex, type CandidateProfile } from "@jopper/domain";
import type { ValidationResult } from "./tailor";

export interface CoverLetterContent {
  language: string;
  greeting: string;
  paragraphs: { text: string; evidenceIds: string[] }[];
  closing: string;
}

export function validateCoverLetter(output: CoverLetterOutput, profile: CandidateProfile): ValidationResult<CoverLetterContent> {
  const ids = new Set(buildEvidenceIndex(profile).map((e) => e.id));
  const issues: string[] = [];
  const paragraphs = output.paragraphs.map((p) => {
    const valid = p.evidenceIds.filter((id) => ids.has(id));
    if (valid.length < p.evidenceIds.length) issues.push(`Citazioni non valide rimosse nel paragrafo: "${p.text.slice(0, 60)}..."`);
    return { text: p.text.trim(), evidenceIds: valid };
  });
  if (!paragraphs.some((p) => p.evidenceIds.length > 0)) issues.push("Nessun paragrafo cita evidenze concrete del profilo: verifica che non ci siano affermazioni generiche o inventate");
  return { value: { language: output.language, greeting: output.greeting.trim(), paragraphs, closing: output.closing.trim() }, issues };
}

/** User-written letter: split on blank lines, no evidence links. */
export function coverLetterFromText(text: string, language: string): CoverLetterContent {
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  const [greeting = "", ...rest] = blocks;
  const closing = rest.length > 1 ? rest.pop()! : "";
  return { language, greeting, paragraphs: rest.map((text) => ({ text, evidenceIds: [] })), closing };
}

export function coverLetterToText(content: CoverLetterContent): string {
  return [content.greeting, ...content.paragraphs.map((p) => p.text), content.closing].filter(Boolean).join("\n\n");
}
