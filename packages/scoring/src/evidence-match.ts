import { normalizeText, tokenize, type CandidateProfile, type Coverage, type Evidence, type Requirement } from "@jopper/domain";

export interface RankedEvidence {
  evidence: Evidence;
  score: number;
}

const LANGUAGE_NAMES: Record<string, string[]> = {
  english: ["english", "inglese"],
  italian: ["italian", "italiano"],
  german: ["german", "tedesco", "deutsch"],
  french: ["french", "francese"],
  spanish: ["spanish", "spagnolo"],
};
const CEFR_RANK = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6, native: 7 } as const;

/** Lexical ranking of evidence for a requirement: exact skill hits weigh more than shared tokens. */
export function rankEvidence(requirement: Requirement, evidence: Evidence[], limit = 4): RankedEvidence[] {
  const reqNorm = normalizeText(requirement.text);
  const reqTokens = new Set(tokenize(requirement.text));
  if (reqTokens.size === 0) return [];
  const ranked = evidence.map((ev) => {
    let score = 0;
    for (const skill of ev.skills) {
      const s = normalizeText(skill);
      if (s && new RegExp(`(^|[^a-z0-9])${escape(s)}($|[^a-z0-9])`).test(reqNorm)) score += 3;
    }
    const evTokens = new Set(tokenize(ev.text));
    let overlap = 0;
    for (const t of reqTokens) if (evTokens.has(t)) overlap++;
    score += overlap / Math.sqrt(reqTokens.size);
    if (ev.kind === "achievement") score *= 1.15;
    return { evidence: ev, score };
  });
  return ranked
    .filter((r) => r.score >= 0.6)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Deterministic coverage used when no AI is configured, and as a sanity net for AI output. */
export function deterministicCoverage(requirement: Requirement, ranked: RankedEvidence[], profile: CandidateProfile): { coverage: Coverage; evidenceIds: string[] } {
  if (requirement.category === "language") {
    const t = requirement.text.toLowerCase();
    for (const [, names] of Object.entries(LANGUAGE_NAMES)) {
      if (!names.some((n) => t.includes(n))) continue;
      const known = profile.languages.find((l) => names.includes(l.name.toLowerCase()));
      if (!known) return { coverage: "gap", evidenceIds: [] };
      const needsFluency = /(fluent|fluency|madrelingua|native|c1|c2|ottim|excellent)/.test(t);
      const rank = CEFR_RANK[known.level];
      return { coverage: rank >= (needsFluency ? 5 : 4) ? "covered" : "partial", evidenceIds: [] };
    }
  }
  const best = ranked[0]?.score ?? 0;
  const ids = ranked.map((r) => r.evidence.id);
  if (best >= 3) return { coverage: "covered", evidenceIds: ids };
  if (best >= 1.2) return { coverage: "partial", evidenceIds: ids };
  return { coverage: "gap", evidenceIds: [] };
}

function escape(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
