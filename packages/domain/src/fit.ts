import { z } from "zod";

export const RequirementCategory = z.enum(["skill", "experience", "education", "language", "domain", "soft", "certification", "other"]);
export const RequirementImportance = z.enum(["must", "nice"]);

export const Requirement = z.object({
  id: z.string(),
  text: z.string(),
  category: RequirementCategory,
  importance: RequirementImportance,
  minYears: z.number().optional(),
});
export type Requirement = z.infer<typeof Requirement>;

export const Coverage = z.enum(["covered", "partial", "gap"]);
export type Coverage = z.infer<typeof Coverage>;

export const RequirementMatch = z.object({
  requirementId: z.string(),
  coverage: Coverage,
  evidenceIds: z.array(z.string()),
  note: z.string().default(""),
});
export type RequirementMatch = z.infer<typeof RequirementMatch>;

export const GapClassification = z.enum(["blocking", "transferable", "learnable_7_days", "unknown"]);
export type GapClassification = z.infer<typeof GapClassification>;

export const Gap = z.object({
  requirementId: z.string(),
  classification: GapClassification,
  rationale: z.string(),
  /** Evidence ids supporting a transferable claim. */
  transferFrom: z.array(z.string()).default([]),
  learningPlan: z.string().default(""),
});
export type Gap = z.infer<typeof Gap>;

export const FitScores = z.object({
  skills: z.number().min(0).max(1),
  impact: z.number().min(0).max(1),
  domain: z.number().min(0).max(1),
  seniority: z.number().min(0).max(1),
  preferences: z.number().min(0).max(1),
  total: z.number().min(0).max(1),
});
export type FitScores = z.infer<typeof FitScores>;

export const FitDecision = z.enum(["apply", "review", "skip"]);
export type FitDecision = z.infer<typeof FitDecision>;

export const HardFilterResult = z.object({
  passed: z.boolean(),
  failures: z.array(z.object({ rule: z.string(), detail: z.string() })),
});
export type HardFilterResult = z.infer<typeof HardFilterResult>;

/**
 * A question about work that may have happened in a documented role but is missing from the profile.
 * Never treated as a fact until the user confirms it.
 */
export const OmissionHint = z.object({
  id: z.string(),
  requirementId: z.string(),
  /** Experience the question is about; null when no clear role matches. */
  experienceId: z.string().nullable().default(null),
  question: z.string(),
  /** Suggested impersonal Italian bullet the user can accept or edit. */
  draftFact: z.string().default(""),
  reason: z.string().default(""),
  skills: z.array(z.string()).default([]),
});
export type OmissionHint = z.infer<typeof OmissionHint>;

export const FitReport = z.object({
  id: z.string(),
  jobId: z.string(),
  profileVersion: z.number().int(),
  hardFilter: HardFilterResult,
  requirements: z.array(Requirement),
  matches: z.array(RequirementMatch),
  gaps: z.array(Gap),
  scores: FitScores,
  decision: FitDecision,
  rationale: z.string(),
  aiProvider: z.string().nullable(),
  promptVersions: z.record(z.string(), z.string()).default({}),
  omissionHints: z.array(OmissionHint).default([]),
  createdAt: z.string(),
});
export type FitReport = z.infer<typeof FitReport>;

export const ScoringWeights = z.object({
  skills: z.number().min(0).default(0.4),
  impact: z.number().min(0).default(0.15),
  domain: z.number().min(0).default(0.15),
  seniority: z.number().min(0).default(0.15),
  preferences: z.number().min(0).default(0.15),
});
export type ScoringWeights = z.infer<typeof ScoringWeights>;

export const ScoringConfig = z.object({
  weights: ScoringWeights.default(ScoringWeights.parse({})),
  applyThreshold: z.number().min(0).max(1).default(0.68),
  reviewThreshold: z.number().min(0).max(1).default(0.5),
  /** Maximum number of must-have gaps classified as blocking before the job is skipped. */
  maxBlockingGaps: z.number().int().min(0).default(0),
});
export type ScoringConfig = z.infer<typeof ScoringConfig>;
