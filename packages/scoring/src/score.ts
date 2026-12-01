import {
  normalizeText,
  totalYearsOfExperience,
  type CandidateProfile,
  type Evidence,
  type FitDecision,
  type FitScores,
  type Gap,
  type HardFilterResult,
  type Job,
  type Requirement,
  type RequirementMatch,
  type ScoringConfig,
} from "@jopper/domain";
import { detectSeniorityFromTitle, seniorityIndex } from "./seniority";

const COVERAGE_VALUE = { covered: 1, partial: 0.7 } as const;
const GAP_VALUE: Record<Gap["classification"], number> = { transferable: 0.6, learnable_7_days: 0.5, unknown: 0.25, blocking: 0 };

export function requirementValue(match: RequirementMatch | undefined, gap: Gap | undefined): number {
  if (gap?.classification === "blocking") return match?.coverage === "partial" ? 0.2 : 0;
  if (match?.coverage === "covered") return COVERAGE_VALUE.covered;
  const base = match?.coverage === "partial" ? COVERAGE_VALUE.partial : 0;
  return Math.max(base, gap ? GAP_VALUE[gap.classification] : 0);
}

export function skillsScore(requirements: Requirement[], matches: RequirementMatch[], gaps: Gap[]): number {
  if (requirements.length === 0) return 0.5;
  let total = 0;
  let weight = 0;
  for (const req of requirements) {
    const w = req.importance === "must" ? 1 : 0.4;
    total += w * requirementValue(
      matches.find((m) => m.requirementId === req.id),
      gaps.find((g) => g.requirementId === req.id),
    );
    weight += w;
  }
  return total / weight;
}

export function impactScore(matches: RequirementMatch[], evidence: Evidence[]): number {
  const used = new Set(matches.filter((m) => m.coverage !== "gap").flatMap((m) => m.evidenceIds));
  const items = evidence.filter((e) => used.has(e.id) && (e.kind === "achievement" || e.kind === "project"));
  if (items.length === 0) return 0.3;
  return Math.min(1, 0.3 + (items.filter((e) => e.hasMetrics).length / items.length) * 0.7);
}

export function seniorityScore(job: Job, requirements: Requirement[], profile: CandidateProfile): number {
  const years = totalYearsOfExperience(profile);
  const requiredYears = Math.max(0, ...requirements.filter((r) => r.importance === "must" && r.minYears).map((r) => r.minYears!));
  const yearsScore = requiredYears > 0 ? Math.min(1, years / requiredYears) : 1;
  const jobLevel = detectSeniorityFromTitle(job.title);
  let levelScore = 1;
  if (jobLevel && profile.currentSeniority) {
    const distance = seniorityIndex(jobLevel) - seniorityIndex(profile.currentSeniority);
    // Stepping up one level is a normal career move; stepping down is penalized less than jumping two levels.
    levelScore = distance === 0 ? 1 : distance === 1 ? 0.8 : distance === -1 ? 0.75 : distance === 2 ? 0.4 : 0.2;
  }
  return Math.round(Math.min(yearsScore, levelScore) * 100) / 100;
}

export function preferencesScore(job: Job, profile: CandidateProfile): number {
  const p = profile.preferences;
  const parts: number[] = [];
  const title = normalizeText(job.title);
  const text = normalizeText(`${job.title} ${job.company} ${job.description.slice(0, 3000)}`);
  if (p.targetRoles.length) parts.push(p.targetRoles.some((r) => title.includes(normalizeText(r))) ? 1 : 0.5);
  if (p.preferredRemotePolicy && job.remote !== "unknown") parts.push(job.remote === p.preferredRemotePolicy ? 1 : 0.6);
  if (p.preferredIndustries.length) parts.push(p.preferredIndustries.some((i) => text.includes(normalizeText(i))) ? 1 : 0.6);
  if (p.avoidIndustries.some((i) => text.includes(normalizeText(i)))) parts.push(0);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0.7;
}

export function heuristicDomainScore(job: Job, profile: CandidateProfile): number {
  const text = normalizeText(job.description);
  const industries = [...new Set(profile.experiences.map((e) => e.industry).filter(Boolean))];
  if (industries.length === 0) return 0.5;
  return industries.some((i) => text.includes(normalizeText(i))) ? 0.8 : 0.4;
}

export function combine(parts: Omit<FitScores, "total">, config: ScoringConfig): FitScores {
  const w = config.weights;
  const sum = w.skills + w.impact + w.domain + w.seniority + w.preferences || 1;
  const total = (parts.skills * w.skills + parts.impact * w.impact + parts.domain * w.domain + parts.seniority * w.seniority + parts.preferences * w.preferences) / sum;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    skills: round(parts.skills),
    impact: round(parts.impact),
    domain: round(parts.domain),
    seniority: round(parts.seniority),
    preferences: round(parts.preferences),
    total: round(total),
  };
}

export interface DecisionInput {
  hardFilter: HardFilterResult;
  scores: FitScores;
  requirements: Requirement[];
  gaps: Gap[];
  config: ScoringConfig;
  aiAssessed: boolean;
  descriptionIsPartial: boolean;
}

export function decide(input: DecisionInput): { decision: FitDecision; reasons: string[] } {
  const reasons: string[] = [];
  if (!input.hardFilter.passed) {
    return { decision: "skip", reasons: input.hardFilter.failures.map((f) => f.detail) };
  }
  const blockingMust = input.gaps.filter(
    (g) => g.classification === "blocking" && input.requirements.find((r) => r.id === g.requirementId)?.importance === "must",
  );
  let decision: FitDecision =
    input.scores.total >= input.config.applyThreshold ? "apply" : input.scores.total >= input.config.reviewThreshold ? "review" : "skip";
  reasons.push(`Punteggio ${Math.round(input.scores.total * 100)}/100 (soglia candidatura ${Math.round(input.config.applyThreshold * 100)})`);
  if (blockingMust.length > input.config.maxBlockingGaps) {
    decision = decision === "apply" ? "review" : "skip";
    reasons.push(`${blockingMust.length} requisito/i obbligatorio/i non colmabile/i in tempi brevi`);
  }
  if (decision === "apply" && !input.aiAssessed) {
    decision = "review";
    reasons.push("Valutazione solo euristica (nessun provider AI): serve una tua revisione");
  }
  if (decision === "apply" && input.descriptionIsPartial) {
    decision = "review";
    reasons.push("Descrizione incompleta: recupera il testo completo prima di candidarti");
  }
  return { decision, reasons };
}
