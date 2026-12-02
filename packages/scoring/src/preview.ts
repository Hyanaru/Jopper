import { normalizeText, tokenize, type CandidateProfile, type Job, type RemotePolicy } from "@jopper/domain";
import { hardFilter } from "./hard-filter";

export interface TriageCard {
  title: string;
  company: string;
  location?: string;
  description?: string;
  remote?: RemotePolicy;
}

export interface TriageResult {
  open: boolean;
  reasons: string[];
}

function asJob(card: TriageCard): Job {
  return {
    id: "preview",
    source: "linkedin",
    sourceId: "",
    url: "https://www.linkedin.com/jobs/view/0/",
    canonicalUrl: "https://www.linkedin.com/jobs/view/0/",
    applyUrl: "",
    fingerprint: "preview",
    company: card.company || "Azienda",
    title: card.title,
    location: card.location ?? "",
    remote: card.remote ?? "unknown",
    description: card.description || card.title,
    descriptionIsPartial: true,
    language: "",
    tags: [],
    status: "new",
    fetchedAt: "",
    updatedAt: "",
    searchId: null,
  };
}

/** A token matches when it appears as a word, so "go" does not match "algolia" and "aws" still matches. */
function hasTerm(haystack: string, term: string): boolean {
  const t = normalizeText(term);
  if (t.length < 2) return false;
  return new RegExp(`(^|[^a-z0-9+#])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9+#])`).test(haystack);
}

/**
 * Cheap decision for a job card the user is already looking at.
 * Hard constraints skip the card. Anything else opens when a skill, a target role or a role word from the profile shows up.
 */
export function triageCard(profile: CandidateProfile, card: TriageCard): TriageResult {
  const filter = hardFilter(asJob(card), profile);
  if (!filter.passed) return { open: false, reasons: filter.failures.map((f) => f.detail) };

  const hay = normalizeText(`${card.title} ${card.company} ${card.description ?? ""}`);
  const hits: string[] = [];
  const consider = (term: string) => {
    const t = term.trim();
    if (t.length >= 2 && hasTerm(hay, t) && !hits.some((h) => normalizeText(h) === normalizeText(t))) hits.push(t);
  };
  for (const skill of profile.skills) {
    consider(skill.name);
    skill.aliases.forEach(consider);
  }
  for (const exp of profile.experiences) {
    exp.skills.forEach(consider);
    for (const word of tokenize(exp.title)) if (word.length > 4) consider(word);
  }
  for (const role of profile.preferences.targetRoles) consider(role);
  for (const word of tokenize(profile.headline)) if (word.length > 4) consider(word);

  if (hits.length === 0) return { open: false, reasons: ["Nel titolo non compare nessuna competenza o ruolo del profilo"] };
  return { open: true, reasons: hits.slice(0, 5) };
}
