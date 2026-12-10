import { describe, expect, it } from "vitest";
import { AiGateway, MockProvider, Redactor } from "@jopper/ai";
import { ScoringConfig } from "@jopper/domain";
import { decide, evaluateJob, hardFilter, heuristicRequirements, requirementValue, triageCard } from "../src";
import { job, profile } from "./fixtures";

const config = ScoringConfig.parse({});

describe("hardFilter", () => {
  it("passes a compatible job", () => {
    expect(hardFilter(job(), profile).passed).toBe(true);
  });

  it("rejects excluded companies, remote policy, location and work authorization", () => {
    expect(hardFilter(job({ company: "EvilCorp Srl" }), profile).failures[0]?.rule).toBe("excluded_company");
    expect(hardFilter(job({ remote: "onsite" }), profile).failures[0]?.rule).toBe("remote_policy");
    expect(hardFilter(job({ location: "Roma" }), profile).failures[0]?.rule).toBe("location");
    const usOnly = { ...profile, preferences: { ...profile.preferences, constraints: { ...profile.preferences.constraints, workAuthorizationCountries: ["IT", "EU"] } } };
    expect(hardFilter(job({ description: "You must be authorized to work in the United States." }), usOnly).failures.map((f) => f.rule)).toContain("work_authorization");
  });
});

describe("triageCard", () => {
  it("opens a card that shares a skill and skips one that only shares generic words", () => {
    expect(triageCard(profile, { title: "Backend Engineer, Go", company: "Acme", location: "Milano", remote: "remote" }).open).toBe(true);
    expect(triageCard(profile, { title: "Retail Store Manager", company: "Acme", location: "Milano", remote: "remote" }).open).toBe(false);
  });

  it("skips a card blocked by a hard constraint even when the title matches", () => {
    const result = triageCard(profile, { title: "Senior Backend Engineer Go", company: "EvilCorp", location: "Milano", remote: "remote" });
    expect(result.open).toBe(false);
    expect(result.reasons[0]).toMatch(/EvilCorp/);
  });
});

describe("heuristicRequirements", () => {
  it("extracts must/nice bullets inside requirement sections only", () => {
    const reqs = heuristicRequirements(job());
    expect(reqs.map((r) => [r.text, r.importance])).toEqual([
      ["5+ years of backend development with Go", "must"],
      ["Experience with Kubernetes in production", "must"],
      ["Kafka or similar event streaming", "must"],
      ["Fluent English", "must"],
      ["Experience with Rust", "nice"],
    ]);
    expect(reqs[0]?.minYears).toBe(5);
    expect(reqs[3]?.category).toBe("language");
  });
});

describe("gap valuation", () => {
  it("credits transferable and learnable gaps but never blocking ones", () => {
    expect(requirementValue({ requirementId: "r", coverage: "gap", evidenceIds: [], note: "" }, { requirementId: "r", classification: "transferable", rationale: "", transferFrom: ["x"], learningPlan: "" })).toBe(0.6);
    expect(requirementValue({ requirementId: "r", coverage: "gap", evidenceIds: [], note: "" }, { requirementId: "r", classification: "learnable_7_days", rationale: "", transferFrom: [], learningPlan: "" })).toBe(0.5);
    expect(requirementValue({ requirementId: "r", coverage: "partial", evidenceIds: [], note: "" }, { requirementId: "r", classification: "blocking", rationale: "", transferFrom: [], learningPlan: "" })).toBe(0.2);
  });
});

describe("decide", () => {
  const scores = { skills: 0.8, impact: 0.8, domain: 0.8, seniority: 0.8, preferences: 0.8, total: 0.8 };
  const base = { hardFilter: { passed: true, failures: [] }, scores, requirements: [], gaps: [], config, aiAssessed: true, descriptionIsPartial: false };

  it("recommends applying above the threshold", () => {
    expect(decide(base).decision).toBe("apply");
  });

  it("downgrades heuristic-only or partial evaluations to review", () => {
    expect(decide({ ...base, aiAssessed: false }).decision).toBe("review");
    expect(decide({ ...base, descriptionIsPartial: true }).decision).toBe("review");
  });

  it("downgrades on blocking must-have gaps", () => {
    const requirements = [{ id: "r1", text: "Medical license", category: "certification" as const, importance: "must" as const }];
    const gaps = [{ requirementId: "r1", classification: "blocking" as const, rationale: "", transferFrom: [], learningPlan: "" }];
    expect(decide({ ...base, requirements, gaps }).decision).toBe("review");
  });
});

describe("evaluateJob", () => {
  it("works without AI using deterministic matching and caps the decision at review", async () => {
    const report = await evaluateJob({ job: job(), profile, profileVersion: 1, config });
    const kafka = report.requirements.find((r) => r.text.startsWith("Kafka"))!;
    const goReq = report.requirements.find((r) => r.text.includes("Go"))!;
    expect(report.matches.find((m) => m.requirementId === goReq.id)?.coverage).toBe("covered");
    expect(report.matches.find((m) => m.requirementId === kafka.id)?.coverage).toBe("gap");
    expect(report.decision).not.toBe("apply");
    expect(report.aiProvider).toBeNull();
  });

  it("validates AI citations and downgrades unsupported transferable gaps", async () => {
    const provider = new MockProvider((req) => {
      if (req.system.includes("Estrai i requisiti")) {
        return JSON.stringify({
          language: "en",
          domain: "fintech payments",
          requirements: [
            { text: "Go backend development", category: "skill", importance: "must", minYears: 5 },
            { text: "Kafka event streaming", category: "skill", importance: "must" },
            { text: "Rust", category: "skill", importance: "nice" },
          ],
        });
      }
      return JSON.stringify({
        matches: [
          { requirementId: "req_1", coverage: "covered", evidenceIds: ["ach_go", "ghost_id"] },
          { requirementId: "req_2", coverage: "gap", evidenceIds: [] },
          { requirementId: "req_3", coverage: "gap", evidenceIds: [] },
        ],
        gaps: [
          { requirementId: "req_2", classification: "transferable", rationale: "RabbitMQ pipelines", transferFrom: ["ach_queue"] },
          { requirementId: "req_3", classification: "transferable", rationale: "invented", transferFrom: ["nope"] },
        ],
        domainFit: 0.9,
        rationale: "Strong Go/fintech match.",
      });
    });
    const gateway = new AiGateway({ provider, redactor: new Redactor(profile.identity) });
    const report = await evaluateJob({ job: job(), profile, profileVersion: 3, config, gateway });

    expect(report.matches[0]?.evidenceIds).toEqual(["ach_go"]);
    expect(report.gaps.find((g) => g.requirementId === "req_2")?.classification).toBe("transferable");
    expect(report.gaps.find((g) => g.requirementId === "req_3")?.classification).toBe("unknown");
    expect(report.decision).toBe("apply");
    expect(report.aiProvider).toBe("mock:mock");
    expect(report.promptVersions.requirements).toBe("job.requirements@1");
    expect(report.promptVersions.assessment).toBe("fit.assess@1");
    expect(provider.requests.every((r) => !r.user.includes("Mario") && !r.user.includes("mario@example.com"))).toBe(true);
  });

  it("asks about omitted adjacent work for PM-style gaps on lead roles", async () => {
    const { heuristicOmissionHints } = await import("../src/omissions");
    const requirements = [
      {
        id: "r1",
        text: "Esperienza di almeno 3-5 anni nel ruolo di Project Manager, PMO o Delivery Manager in contesti ICT",
        category: "experience" as const,
        importance: "must" as const,
      },
    ];
    const gaps = [
      {
        requirementId: "r1",
        classification: "blocking" as const,
        rationale: "Nessun titolo PM documentato",
        transferFrom: [],
        learningPlan: "",
      },
    ];
    const hints = heuristicOmissionHints(requirements, gaps, profile);
    expect(hints.length).toBeGreaterThan(0);
    expect(hints[0]?.question).toMatch(/Project|Delivery|KPI|commessa/i);
    expect(hints[0]?.experienceId).toBe("exp_fin");
    expect(hints[0]?.draftFact).not.toMatch(/^(Progetta|Guida)\b/);
  });

  it("skips AI calls entirely when a hard filter fails", async () => {
    const provider = new MockProvider(() => "{}");
    const gateway = new AiGateway({ provider, redactor: new Redactor({}) });
    const report = await evaluateJob({ job: job({ remote: "onsite" }), profile, profileVersion: 1, config, gateway });
    expect(report.decision).toBe("skip");
    expect(provider.requests).toHaveLength(0);
  });
});
