import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createHttpClient } from "@jopper/connectors";
import { openStore, type Store } from "@jopper/db";
import { CandidateProfile, SavedSearch, type Application, type ApplicationStatus, type FitReport } from "@jopper/domain";
import { job, profile as fixtureProfile } from "../../scoring/test/fixtures";
import {
  applyMemoryToSearch,
  buildSearchMemory,
  createContext,
  discoverForSearch,
  extractNotes,
  filterDiscoveredJobs,
  refreshSearchMemory,
  rejectionReason,
  renderSearchMemory,
  searchMemoryPath,
} from "../src";

const profile = CandidateProfile.parse({
  ...fixtureProfile,
  preferences: {
    ...fixtureProfile.preferences,
    preferredIndustries: ["fintech"],
    avoidIndustries: ["gambling"],
  },
});

function application(status: ApplicationStatus, at = "2026-11-01T00:00:00.000Z"): Application {
  return {
    id: "app_1",
    jobId: "job_1",
    status,
    checklist: [],
    notes: "",
    createdAt: at,
    updatedAt: at,
    approvedAt: null,
    submittedAt: at,
  };
}

function memoryFrom(notes = "") {
  return buildSearchMemory({
    profile,
    notes,
    now: new Date("2026-12-02T09:00:00.000Z"),
    sent: [{ application: application("submitted"), job: job() }],
    bestFits: [{ job: job({ id: "job_fit", company: "Northwind", title: "Platform Engineer", url: "https://x.test/fit" }), score: 0.82 }],
  });
}

describe("search memory", () => {
  it("synthesizes roles, skills and exclusions from the profile, sent applications and high fits", () => {
    const memory = memoryFrom("Preferisco aziende di prodotto.\n+ platform\n- consulenza");
    expect(memory.summary).toMatch(/backend/i);
    expect(memory.roles).toEqual(expect.arrayContaining(["backend", "Senior Backend Engineer", "Platform Engineer"]));
    expect(memory.positiveTerms.map((item) => item.term)).toEqual(expect.arrayContaining(["Go", "Kubernetes", "platform"]));
    expect(memory.positiveTerms.find((item) => item.term === "Go")!.weight).toBeGreaterThan(memory.positiveTerms.find((item) => item.term === "Node.js")!.weight);
    expect(memory.excludedCompanies).toEqual(["EvilCorp"]);
    expect(memory.avoidTerms).toEqual(["gambling", "consulenza"]);
    expect(memory.locations).toEqual(["Milano"]);
    expect(memory.remotePolicies).toEqual(["remote", "hybrid"]);
    expect(memory.sent[0]).toMatchObject({ company: "FinBank", statusLabel: "inviata" });
    const captured = buildSearchMemory({
      profile,
      notes: "",
      sent: [{ application: application("offer"), job: job({ title: "Software Engineer | LIA | LinkedIn", company: "linkedin.com" }) }],
      bestFits: [],
    });
    expect(captured.sent[0]).toMatchObject({ title: "Software Engineer", company: "LIA", statusLabel: "offerta" });
    expect(captured.roles).toContain("Software Engineer");
    expect(captured.roles.some((role) => role.includes("|"))).toBe(false);
    expect(memory.bestFits[0]).toMatchObject({ company: "Northwind", score: 0.82 });

    const markdown = renderSearchMemory(memory);
    expect(markdown).toContain("## Candidature inviate");
    expect(markdown).toContain("## Fit alto");
    expect(markdown).toContain("82/100");
    expect(extractNotes(markdown)).toBe("Preferisco aziende di prodotto.\n+ platform\n- consulenza");
  });

  it("keeps a term written in the notes even when older applications outweigh it", () => {
    const crowded = CandidateProfile.parse({
      ...profile,
      skills: Array.from({ length: 14 }, (_, index) => ({ name: `Skill${index}`, level: "expert" as const })),
    });
    const memory = buildSearchMemory({ profile: crowded, notes: "+ platform", sent: [], bestFits: [] });
    expect(memory.positiveTerms[0]?.term).toBe("platform");
    expect(memory.positiveTerms).toHaveLength(12);
  });

  it("fills a blank search from the memory and keeps an explicit query", () => {
    const memory = memoryFrom();
    const blank = SavedSearch.parse({ id: "s", name: "Aperta", sources: [{ type: "lever", site: "acme", region: "global" }] });
    const plan = applyMemoryToSearch(blank, memory);
    expect(plan.guidedByMemory).toBe(true);
    expect(plan.search.keywords).toEqual(expect.arrayContaining(["backend", "Go"]));
    expect(plan.search.locations).toEqual(["Milano"]);
    expect(plan.search.remotePolicies).toEqual(["remote", "hybrid"]);
    expect(plan.adzunaQueries).toEqual(plan.search.keywords.slice(0, 3));

    const explicit = applyMemoryToSearch({ ...blank, keywords: ["designer"], locations: ["Roma"], remotePolicies: ["onsite"] }, memory);
    expect(explicit.guidedByMemory).toBe(false);
    expect(explicit.search.keywords).toEqual(["designer"]);
    expect(explicit.search.locations).toEqual(["Roma"]);
    expect(explicit.search.remotePolicies).toEqual(["onsite"]);
  });

  it("drops excluded companies, avoided terms, roles already applied to, and off-target jobs only when the memory is guiding", () => {
    const memory = memoryFrom();
    const base = { title: "Account Executive", company: "Other", description: "Enterprise sales" };
    expect(rejectionReason({ ...base, company: "Evil Corp" }, memory, false)).toMatch(/azienda esclusa/);
    expect(rejectionReason({ ...base, description: "Online gambling platform" }, memory, false)).toMatch(/gambling/);
    expect(rejectionReason({ title: "Backend Engineer", company: "FinBank", description: "Go" }, memory, false)).toMatch(/già candidato/);
    expect(rejectionReason({ title: "Engineering Manager", company: "FinBank", description: "People management" }, memory, false)).toBeNull();
    expect(rejectionReason(base, memory, true)).toMatch(/fuori da ruoli/);
    expect(rejectionReason(base, memory, false)).toBeNull();
    expect(rejectionReason({ title: "Platform Engineer", company: "Other", description: "Go services on Kubernetes" }, memory, true)).toBeNull();
    expect(
      rejectionReason({ title: "Backend Engineer", company: "Other", description: "Snippet", descriptionIsPartial: true }, memory, true),
    ).toBeNull();

    const filtered = filterDiscoveredJobs(
      [
        { title: "Backend Engineer", company: "Other", description: "Go" },
        { title: "Account Executive", company: "Other", description: "Enterprise sales" },
      ],
      memory,
      { guided: true },
    );
    expect(filtered.jobs.map((item) => item.title)).toEqual(["Backend Engineer"]);
    expect(filtered.dropped).toHaveLength(1);
  });
});

describe("search memory file and discovery", () => {
  let dir: string;
  let store: Store;

  afterEach(() => {
    store?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("rewrites the vault file without dropping notes, and uses it while searching", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "jopper-memory-"));
    store = await openStore({ dataDir: dir, masterKey: randomBytes(32) });
    store.profile.save(profile, "profilo");
    const ctx = createContext(store, { provider: null });

    const sent = store.jobs.upsert({
      source: "manual",
      url: "https://jobs.lever.co/acme/existing",
      company: "acme",
      title: "Senior Backend Engineer",
      location: "Milano",
      remote: "hybrid",
      description: "Go and Kubernetes for payments",
    }).job;
    let app = store.applications.create(sent.id);
    for (const status of ["documents_ready", "approved_for_fill", "awaiting_submit", "submitted"] as const) {
      app = store.applications.transition(app.id, status);
    }

    const fitJob = store.jobs.upsert({
      source: "manual",
      url: "https://jobs.example/staff",
      company: "GoodCo",
      title: "Staff Backend Engineer",
      location: "Milano",
      remote: "remote",
      description: "Go platform",
    }).job;
    store.jobs.setStatus(fitJob.id, "evaluated");
    const report: FitReport = {
      id: "fit_1",
      jobId: fitJob.id,
      profileVersion: 1,
      hardFilter: { passed: true, failures: [] },
      requirements: [],
      matches: [],
      gaps: [],
      scores: { skills: 0.9, impact: 0.9, domain: 0.9, seniority: 0.9, preferences: 0.9, total: 0.9 },
      decision: "apply",
      rationale: "coperto",
      aiProvider: null,
      promptVersions: {},
      omissionHints: [],
      createdAt: "2026-12-01T00:00:00.000Z",
    };
    store.fitReports.save(report);

    const first = refreshSearchMemory(ctx, { notes: "+ platform\n- consulenza" });
    expect(first.sent.map((item) => item.title)).toContain("Senior Backend Engineer");
    expect(first.bestFits.map((item) => item.title)).toContain("Staff Backend Engineer");
    expect(first.avoidTerms).toContain("consulenza");

    const search = store.searches.save({
      name: "Senza keyword",
      enabled: true,
      keywords: [],
      excludeKeywords: [],
      locations: [],
      remotePolicies: [],
      sources: [{ type: "lever", site: "acme", region: "global" }],
      intervalMinutes: 720,
      maxDaysOld: 30,
      lastRunAt: null,
    });
    const recent = Date.now() - 86_400_000;
    const http = createHttpClient({
      perHostIntervalMs: 0,
      fetchImpl: (async (input: string | URL | Request) => {
        const url = String(input instanceof Request ? input.url : input);
        if (!url.startsWith("https://api.lever.co/v0/postings/acme")) return new Response("no", { status: 404 });
        return Response.json([
          {
            id: "1",
            text: "Senior Backend Engineer",
            categories: { location: "Milano" },
            workplaceType: "hybrid",
            hostedUrl: "https://jobs.lever.co/acme/1",
            createdAt: recent,
            descriptionPlain: "Go and Kubernetes",
          },
          {
            id: "2",
            text: "Platform Engineer",
            categories: { location: "Milano" },
            workplaceType: "hybrid",
            hostedUrl: "https://jobs.lever.co/acme/2",
            createdAt: recent,
            descriptionPlain: "Run Go services on Kubernetes",
          },
          {
            id: "3",
            text: "Account Executive",
            categories: { location: "Milano" },
            workplaceType: "hybrid",
            hostedUrl: "https://jobs.lever.co/acme/3",
            createdAt: recent,
            descriptionPlain: "Enterprise sales",
          },
        ]);
      }) as typeof fetch,
    });

    const result = await discoverForSearch(ctx, search.id, http);
    expect(result.guidedByMemory).toBe(true);
    expect(result.fetched).toBe(3);
    expect(result.created).toBe(1);
    expect(result.dropped).toBe(1);
    const titles = store.jobs.list().map((item) => item.title);
    expect(titles).toContain("Platform Engineer");
    expect(titles).not.toContain("Account Executive");

    const kept = refreshSearchMemory(ctx);
    expect(kept.notes).toBe("+ platform\n- consulenza");
    const markdown = readFileSync(searchMemoryPath(dir), "utf8");
    expect(markdown).toContain("# Memoria di ricerca");
    expect(markdown).toContain("Staff Backend Engineer");
    expect(markdown).toContain("EvilCorp");
    expect(extractNotes(markdown)).toBe("+ platform\n- consulenza");
  });
});
