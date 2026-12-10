import { describe, expect, it } from "vitest";
import { CandidateProfile, type FitReport } from "@jopper/domain";
import { job, profile as fixtureProfile } from "../../scoring/test/fixtures";
import { buildLocalInterviewBrief, skillNeedsWork } from "../src";

const profile = CandidateProfile.parse(fixtureProfile);

const fit: FitReport = {
  id: "fit_1",
  jobId: "job_1",
  profileVersion: 1,
  hardFilter: { passed: true, failures: [] },
  requirements: [
    { id: "r1", text: "Go in produzione", category: "skill", importance: "must" },
    { id: "r2", text: "Kafka o event streaming", category: "skill", importance: "must" },
    { id: "r3", text: "Rust", category: "skill", importance: "nice" },
  ],
  matches: [
    { requirementId: "r1", coverage: "covered", evidenceIds: ["ach_go"], note: "API Go a 2k rps" },
    { requirementId: "r2", coverage: "partial", evidenceIds: ["ach_queue"], note: "Pipeline RabbitMQ, non Kafka" },
    { requirementId: "r3", coverage: "gap", evidenceIds: [], note: "" },
  ],
  gaps: [
    {
      requirementId: "r2",
      classification: "transferable",
      rationale: "RabbitMQ è lo stesso problema di messaggistica.",
      transferFrom: ["ach_queue"],
      learningPlan: "Ripassa topic e consumer group partendo da RabbitMQ",
    },
    { requirementId: "r3", classification: "learnable_7_days", rationale: "Non compare nel profilo.", transferFrom: [], learningPlan: "Leggi ownership con un esempio piccolo" },
  ],
  scores: { skills: 0.62, impact: 0.7, domain: 0.8, seniority: 0.75, preferences: 0.9, total: 0.7 },
  decision: "review",
  rationale: "Forte su Go, Kafka solo trasferibile.",
  aiProvider: null,
  promptVersions: {},
  omissionHints: [],
  createdAt: "2026-12-01T00:00:00.000Z",
};

describe("interview brief", () => {
  it("builds a study map from the fit report and the profile, without inventing a job", () => {
    const brief = buildLocalInterviewBrief({ applicationId: "app_1", job: job(), profile, fit });
    expect(brief.summary).toContain("FinBank");
    expect(brief.summary).toContain("Forte su Go");
    const kafka = brief.topics.find((topic) => topic.title.includes("Kafka"));
    expect(kafka?.links.some((link) => link.label.includes("WebAgency"))).toBe(true);
    expect(kafka?.review.join(" ")).toMatch(/RabbitMQ/);
    const rust = brief.skills.find((skill) => skill.name.includes("Rust"));
    expect(rust && skillNeedsWork(rust)).toBe(true);
    const go = brief.skills.find((skill) => skill.name.includes("Go"));
    expect(go && go.you).toBeGreaterThanOrEqual(0.72);
    expect(go && skillNeedsWork(go)).toBe(false);
    expect(brief.summary).not.toMatch(/req_/);
    expect(brief.position.map((axis) => axis.name)).toEqual(["Competenze", "Impatto", "Dominio", "Seniority", "Preferenze"]);
    expect(brief.position[0]?.you).toBeCloseTo(0.62);
  });
});
