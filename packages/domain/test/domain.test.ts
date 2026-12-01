import { describe, expect, it } from "vitest";
import {
  CandidateProfile,
  buildEvidenceIndex,
  canTransition,
  canonicalizeUrl,
  jobFingerprint,
  totalYearsOfExperience,
} from "../src";

describe("canonicalizeUrl", () => {
  it("strips tracking parameters, fragments and trailing slashes", () => {
    expect(canonicalizeUrl("https://www.Example.com/jobs/123/?utm_source=x&gh_src=y&b=2&a=1#apply")).toBe("https://example.com/jobs/123?a=1&b=2");
  });

  it("collapses LinkedIn job URL variants", () => {
    const a = canonicalizeUrl("https://www.linkedin.com/jobs/view/senior-engineer-at-acme-4012345678/?trk=abc");
    const b = canonicalizeUrl("https://it.linkedin.com/jobs/view/4012345678");
    expect(a).toBe("https://linkedin.com/jobs/view/4012345678");
    expect(b).toBe(a);
  });
});

describe("jobFingerprint", () => {
  it("ignores legal suffixes, gender markers and secondary location parts", () => {
    expect(jobFingerprint("Acme S.p.A.", "Backend Engineer (m/f/d)", "Milano, Lombardia")).toBe(jobFingerprint("acme", "Backend Engineer", "Milano"));
  });
});

describe("profile", () => {
  const profile = CandidateProfile.parse({
    experiences: [
      {
        id: "exp_a",
        company: "Acme",
        title: "Engineer",
        start: "2020-01",
        end: "2022-01",
        achievements: [{ id: "ach_1", text: "Cut latency by 40%", skills: ["Go"] }],
        skills: ["Kubernetes"],
      },
    ],
    skills: [{ name: "TypeScript", level: "advanced" }],
  });

  it("computes years of experience", () => {
    expect(totalYearsOfExperience(profile)).toBe(2);
  });

  it("builds evidence with metrics and inherited skills", () => {
    const evidence = buildEvidenceIndex(profile);
    const ach = evidence.find((e) => e.id === "ach_1");
    expect(ach?.hasMetrics).toBe(true);
    expect(ach?.skills).toEqual(["Go", "Kubernetes"]);
    expect(evidence.some((e) => e.id === "skill:typescript")).toBe(true);
  });
});

describe("application state machine", () => {
  it("never allows jumping straight from draft to submitted", () => {
    expect(canTransition("draft", "submitted")).toBe(false);
    expect(canTransition("awaiting_submit", "submitted")).toBe(true);
  });
});
