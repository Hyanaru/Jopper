import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MockProvider, type AiGenerateRequest } from "@jopper/ai";
import { openStore, type Store } from "@jopper/db";
import { profile as fixtureProfile } from "../../scoring/test/fixtures";
import { acceptOmittedEvidence, addCapturedJob, createContext } from "../src";

const LONG_DESC =
  "We need a delivery-minded engineer who owns release cadence, stakeholder alignment, " +
  "and KPI tracking across product and engineering teams in a regulated environment.";

describe("acceptOmittedEvidence", () => {
  let dir: string;
  let store: Store;

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "jopper-enrich-"));
    store = await openStore({ dataDir: dir, masterKey: randomBytes(32) });
    store.profile.save(fixtureProfile);
  });
  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("falls back to the raw text when no AI provider is available", async () => {
    const ctx = createContext(store, { provider: null });
    const { job } = addCapturedJob(ctx, {
      source: "manual",
      url: "https://example.test/jobs/1",
      company: "Acme",
      title: "Delivery Manager",
      location: "Remote",
      remote: "remote",
      description: LONG_DESC,
    });

    const result = await acceptOmittedEvidence(ctx, {
      jobId: job.id,
      requirementId: "req_delivery",
      experienceId: "exp_fin",
      text: "Gestione della delivery e monitoraggio KPI di release",
      reevaluate: false,
    });

    expect(result.enriched).toBe(false);
    expect(result.primaryFact).toBe("Gestione della delivery e monitoraggio KPI di release");
    const profile = store.profile.current()!.profile;
    const exp = profile.experiences.find((e) => e.id === "exp_fin")!;
    expect(exp.achievements.some((a) => a.text.includes("Gestione della delivery"))).toBe(true);
    const body = ctx.vault.text(result.vaultDocumentId);
    expect(body).toContain("Testo originale dell'utente");
    expect(body).toContain("testo originale");
  });

  it("AI-enriches into impersonal facts, skills, and a polyvalent vault note", async () => {
    const provider = new MockProvider((req: AiGenerateRequest) => {
      if (!req.system.includes("vault poliedrico") && !req.system.includes("Trasformi una conferma")) {
        throw new Error(`Unexpected prompt: ${req.system.slice(0, 80)}`);
      }
      return JSON.stringify({
        primaryFact: "Gestione della delivery end-to-end con monitoraggio KPI di release",
        additionalFacts: ["Coordinamento stakeholder di business e engineering sulle priorità di rilascio"],
        metrics: "",
        skills: ["Delivery", "KPI"],
        capabilityTags: ["Project management", "Stakeholder management"],
        vault: {
          summary: "Ownership della delivery e dei KPI di release in contesto backend fintech.",
          activities: ["Monitoraggio KPI di release", "Coordinamento stakeholder"],
          outcomes: [],
          adaptableTo: ["Delivery Manager", "Technical Lead", "Project Manager"],
        },
        uncertainties: [],
      });
    });

    const ctx = createContext(store, { provider });
    const { job } = addCapturedJob(ctx, {
      source: "manual",
      url: "https://example.test/jobs/2",
      company: "Acme",
      title: "Delivery Manager",
      location: "Remote",
      remote: "remote",
      description: LONG_DESC,
    });

    const result = await acceptOmittedEvidence(ctx, {
      jobId: job.id,
      requirementId: "req_delivery",
      experienceId: "exp_fin",
      text: "ho gestito delivery e KPI delle release, allineavo stakeholder",
      skills: ["Delivery"],
      reevaluate: false,
    });

    expect(result.enriched).toBe(true);
    expect(result.primaryFact).toMatch(/^Gestione della delivery/);
    const profile = store.profile.current()!.profile;
    const exp = profile.experiences.find((e) => e.id === "exp_fin")!;
    const texts = exp.achievements.map((a) => a.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Gestione della delivery"),
        expect.stringContaining("Coordinamento stakeholder"),
      ]),
    );
    expect(exp.skills).toEqual(expect.arrayContaining(["Delivery", "KPI", "Project management", "Stakeholder management"]));
    expect(profile.skills.map((s) => s.name)).toEqual(
      expect.arrayContaining(["Project management", "Stakeholder management"]),
    );

    const body = ctx.vault.text(result.vaultDocumentId);
    expect(body).toContain("Spendibile per figure");
    expect(body).toContain("Delivery Manager");
    expect(body).toContain("ho gestito delivery e KPI");
    expect(body).toContain("AI (senza invenzione)");
  });

  it("rewrites third-person openings offline without inventing content", async () => {
    const ctx = createContext(store, { provider: null });
    const { job } = addCapturedJob(ctx, {
      source: "manual",
      url: "https://example.test/jobs/3",
      company: "Acme",
      title: "PM",
      location: "Remote",
      remote: "remote",
      description: LONG_DESC,
    });
    const result = await acceptOmittedEvidence(ctx, {
      jobId: job.id,
      requirementId: "r1",
      experienceId: "exp_fin",
      text: "Gestisce la delivery e i KPI",
      reevaluate: false,
    });
    expect(result.primaryFact).toBe("Gestione della delivery e i KPI");
  });
});
