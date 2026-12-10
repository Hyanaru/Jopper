import { AiUnavailableError, extractRequirementsPrompt, fitAssessmentPrompt, omissionHintsPrompt, type AiGateway } from "@jopper/ai";
import {
  buildEvidenceIndex,
  newId,
  nowIso,
  totalYearsOfExperience,
  type CandidateProfile,
  type FitReport,
  type Gap,
  type Job,
  type OmissionHint,
  type Requirement,
  type RequirementMatch,
  type ScoringConfig,
} from "@jopper/domain";
import { deterministicCoverage, rankEvidence } from "./evidence-match";
import { hardFilter } from "./hard-filter";
import { heuristicOmissionHints } from "./omissions";
import { heuristicRequirements } from "./requirements";
import { combine, decide, heuristicDomainScore, impactScore, preferencesScore, seniorityScore, skillsScore } from "./score";
import { requiredYearsFromText } from "./seniority";

export interface EvaluateInput {
  job: Job;
  profile: CandidateProfile;
  profileVersion: number;
  config: ScoringConfig;
  gateway?: AiGateway;
}

export async function evaluateJob({ job, profile, profileVersion, config, gateway }: EvaluateInput): Promise<FitReport> {
  const filter = hardFilter(job, profile);
  const evidence = buildEvidenceIndex(profile);
  const evidenceIds = new Set(evidence.map((e) => e.id));
  const promptVersions: Record<string, string> = {};
  const useAi = Boolean(gateway?.available) && filter.passed;
  const notes: string[] = [];

  // 1. Requirements
  let requirements: Requirement[] = [];
  let jobDomain = "";
  let jobSeniority: string | undefined;
  if (useAi) {
    try {
      const res = await gateway!.run(extractRequirementsPrompt, { title: job.title, company: job.company, description: job.description });
      promptVersions.requirements = res.promptVersion;
      jobDomain = res.output.domain;
      jobSeniority = res.output.seniority;
      requirements = res.output.requirements.map((r, i) => ({ ...r, id: `req_${i + 1}`, minYears: r.minYears ?? requiredYearsFromText(r.text) }));
    } catch (error) {
      if (!(error instanceof AiUnavailableError)) notes.push(`Estrazione requisiti AI fallita: ${(error as Error).message}`);
    }
  }
  if (requirements.length === 0) requirements = heuristicRequirements(job);

  // 2. Deterministic evidence ranking (also the candidate set offered to the AI).
  const ranked = new Map(requirements.map((r) => [r.id, rankEvidence(r, evidence)]));
  const deterministic: RequirementMatch[] = requirements.map((r) => ({ requirementId: r.id, note: "", ...deterministicCoverage(r, ranked.get(r.id) ?? [], profile) }));

  // 3. AI assessment with validation against the evidence index.
  let matches = deterministic;
  let gaps: Gap[] = deterministic
    .filter((m) => m.coverage !== "covered")
    .map((m) => ({ requirementId: m.requirementId, classification: "unknown" as const, rationale: "Nessuna evidenza trovata nel profilo", transferFrom: [], learningPlan: "" }));
  let domain = heuristicDomainScore(job, profile);
  let aiAssessed = false;
  let aiRationale = "";

  if (useAi && filter.passed && requirements.length) {
    const candidateIds = new Set<string>();
    for (const list of ranked.values()) list.forEach((r) => candidateIds.add(r.evidence.id));
    // Give the model the whole profile when it is small, otherwise the ranked candidates plus the experiences.
    const offered = evidence.length <= 60 ? evidence : evidence.filter((e) => candidateIds.has(e.id) || e.kind === "experience").slice(0, 60);
    try {
      const res = await gateway!.run(fitAssessmentPrompt, {
        job: { title: job.title, company: job.company, domain: jobDomain, seniority: jobSeniority },
        requirements: requirements.map(({ id, text, importance, category, minYears }) => ({ id, text, importance, category, minYears })),
        candidate: {
          yearsOfExperience: totalYearsOfExperience(profile),
          seniority: profile.currentSeniority,
          headline: profile.headline,
          industries: [...new Set(profile.experiences.map((e) => e.industry).filter(Boolean))],
        },
        evidence: offered.map(({ id, kind, text, skills }) => ({ id, kind, text, skills })),
      });
      promptVersions.assessment = res.promptVersion;
      const reqIds = new Set(requirements.map((r) => r.id));
      const aiMatches = new Map(
        res.output.matches
          .filter((m) => reqIds.has(m.requirementId))
          .map((m) => [m.requirementId, { ...m, evidenceIds: m.evidenceIds.filter((id) => evidenceIds.has(id)) }]),
      );
      matches = requirements.map((r) => {
        const ai = aiMatches.get(r.id);
        if (!ai) return deterministic.find((d) => d.requirementId === r.id)!;
        // A "covered" claim without any valid evidence is downgraded: no citations, no credit.
        if (ai.coverage === "covered" && ai.evidenceIds.length === 0 && r.category !== "language" && r.category !== "soft") {
          return { ...ai, coverage: "partial" as const, note: `${ai.note} (nessuna evidenza valida citata)`.trim() };
        }
        return ai;
      });
      gaps = res.output.gaps
        .filter((g) => reqIds.has(g.requirementId) && matches.find((m) => m.requirementId === g.requirementId)?.coverage !== "covered")
        .map((g) => {
          const transferFrom = g.transferFrom.filter((id) => evidenceIds.has(id));
          if (g.classification === "transferable" && transferFrom.length === 0) {
            return { ...g, transferFrom, classification: "unknown" as const, rationale: `${g.rationale} (trasferibilità non supportata da evidenze)` };
          }
          return { ...g, transferFrom };
        });
      for (const m of matches) {
        if (m.coverage !== "covered" && !gaps.some((g) => g.requirementId === m.requirementId)) {
          gaps.push({ requirementId: m.requirementId, classification: "unknown", rationale: "Non classificato dal modello", transferFrom: [], learningPlan: "" });
        }
      }
      domain = res.output.domainFit;
      aiRationale = res.output.rationale;
      aiAssessed = true;
    } catch (error) {
      if (!(error instanceof AiUnavailableError)) notes.push(`Valutazione AI fallita, uso il fallback euristico: ${(error as Error).message}`);
    }
  }

  // 4. Scores and decision.
  const scores = combine(
    {
      skills: skillsScore(requirements, matches, gaps),
      impact: impactScore(matches, evidence),
      domain,
      seniority: seniorityScore(job, requirements, profile),
      preferences: preferencesScore(job, profile),
    },
    config,
  );
  const { decision, reasons } = decide({ hardFilter: filter, scores, requirements, gaps, config, aiAssessed, descriptionIsPartial: job.descriptionIsPartial });

  // 5. Questions about work that may exist but was omitted from the documents (never auto-facts).
  const openGaps = gaps.filter((g) => matches.find((m) => m.requirementId === g.requirementId)?.coverage !== "covered");
  let omissionHints: OmissionHint[] = heuristicOmissionHints(requirements, openGaps, profile);
  if (useAi && openGaps.length && profile.experiences.length) {
    try {
      const res = await gateway!.run(omissionHintsPrompt, {
        job: { title: job.title, company: job.company },
        gaps: openGaps.map((g) => {
          const req = requirements.find((r) => r.id === g.requirementId)!;
          return {
            requirementId: g.requirementId,
            requirement: req.text,
            importance: req.importance,
            classification: g.classification,
            rationale: g.rationale,
          };
        }),
        experiences: profile.experiences.slice(0, 8).map((e) => ({
          id: e.id,
          title: e.title,
          company: e.company,
          period: `${e.start} – ${e.end ?? "present"}`,
          description: e.description.slice(0, 400),
          achievements: e.achievements.map((a) => a.text).slice(0, 6),
          skills: e.skills,
        })),
      });
      promptVersions.omissions = res.promptVersion;
      const expIds = new Set(profile.experiences.map((e) => e.id));
      const reqIds = new Set(openGaps.map((g) => g.requirementId));
      const seen = new Set<string>();
      omissionHints = res.output.hints
        .filter((h) => reqIds.has(h.requirementId) && h.question.trim())
        .filter((h) => {
          if (seen.has(h.requirementId)) return false;
          seen.add(h.requirementId);
          return true;
        })
        .map((h) => ({
          id: newId("omit"),
          requirementId: h.requirementId,
          experienceId: h.experienceId && expIds.has(h.experienceId) ? h.experienceId : null,
          question: h.question.trim(),
          draftFact: h.draftFact.trim(),
          reason: h.reason.trim(),
          skills: h.skills.filter(Boolean).slice(0, 8),
        }));
      if (omissionHints.length === 0) omissionHints = heuristicOmissionHints(requirements, openGaps, profile);
    } catch (error) {
      if (!(error instanceof AiUnavailableError)) notes.push(`Hint omissioni AI falliti: ${(error as Error).message}`);
    }
  }

  return {
    id: newId("fit"),
    jobId: job.id,
    profileVersion,
    hardFilter: filter,
    requirements,
    matches,
    gaps,
    scores,
    decision,
    rationale: [aiRationale, ...reasons, ...notes].filter(Boolean).join("\n"),
    aiProvider: aiAssessed ? (gateway?.providerLabel ?? null) : null,
    promptVersions,
    omissionHints,
    createdAt: nowIso(),
  };
}
