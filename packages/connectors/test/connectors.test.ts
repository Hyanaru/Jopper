import { describe, expect, it } from "vitest";
import { SavedSearch } from "@jopper/domain";
import {
  NeedsBrowserCaptureError,
  classifyUrl,
  createHttpClient,
  htmlToText,
  importJobFromUrl,
  isAllowed,
  matchesSearch,
  parseJobPage,
  parseRobots,
  runSearch,
} from "../src";

function mockFetch(routes: Record<string, unknown | ((url: string) => Response)>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const key = Object.keys(routes).find((k) => url.startsWith(k));
    if (!key) return new Response("not found", { status: 404 });
    const route = routes[key];
    if (typeof route === "function") return (route as (u: string) => Response)(url);
    return typeof route === "string" ? new Response(route, { status: 200 }) : Response.json(route);
  }) as typeof fetch;
}

const http = (routes: Parameters<typeof mockFetch>[0]) => createHttpClient({ fetchImpl: mockFetch(routes), perHostIntervalMs: 0 });

describe("classifyUrl", () => {
  it("recognizes ATS and LinkedIn URLs", () => {
    expect(classifyUrl("https://boards.greenhouse.io/acme/jobs/123?gh_src=x")).toEqual({ kind: "greenhouse", boardToken: "acme", jobId: "123" });
    expect(classifyUrl("https://jobs.eu.lever.co/acme/abc-def")).toEqual({ kind: "lever", site: "acme", id: "abc-def", region: "eu" });
    expect(classifyUrl("https://jobs.smartrecruiters.com/Acme/7444-backend-engineer")).toEqual({ kind: "smartrecruiters", companyId: "Acme", postingId: "7444" });
    expect(classifyUrl("https://www.linkedin.com/jobs/view/4012345678/")).toEqual({ kind: "linkedin", jobId: "4012345678" });
    expect(classifyUrl("https://careers.acme.com/job/1")).toEqual({ kind: "generic" });
  });
});

describe("importJobFromUrl", () => {
  it("never fetches LinkedIn", async () => {
    let called = false;
    const client = createHttpClient({ fetchImpl: (async () => ((called = true), new Response(""))) as unknown as typeof fetch });
    await expect(importJobFromUrl(client, "https://www.linkedin.com/jobs/view/1")).rejects.toBeInstanceOf(NeedsBrowserCaptureError);
    expect(called).toBe(false);
  });

  it("uses the Greenhouse API for Greenhouse URLs", async () => {
    const job = await importJobFromUrl(
      http({
        "https://boards-api.greenhouse.io/v1/boards/acme/jobs/9": {
          id: 9,
          title: "Backend Engineer",
          location: { name: "Milan, Italy (Hybrid)" },
          absolute_url: "https://boards.greenhouse.io/acme/jobs/9",
          content: "&lt;p&gt;We use &lt;strong&gt;Go&lt;/strong&gt;&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Kubernetes&lt;/li&gt;&lt;/ul&gt;",
        },
        "https://boards-api.greenhouse.io/v1/boards/acme": { name: "Acme Corp" },
      }),
      "https://boards.greenhouse.io/acme/jobs/9",
    );
    expect(job.company).toBe("Acme Corp");
    expect(job.remote).toBe("hybrid");
    expect(job.description).toContain("We use Go");
    expect(job.description).toContain("- Kubernetes");
  });

  it("respects robots.txt for generic pages", async () => {
    const client = http({
      "https://careers.acme.com/robots.txt": "User-agent: *\nDisallow: /jobs/",
      "https://careers.acme.com/jobs/1": "<html></html>",
    });
    await expect(importJobFromUrl(client, "https://careers.acme.com/jobs/1")).rejects.toThrow(/robots/);
  });
});

describe("parseJobPage", () => {
  it("extracts schema.org JobPosting data", () => {
    const html = `<html><head><script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage" },
        {
          "@type": "JobPosting",
          title: "Data Engineer",
          description: "<p>Build pipelines with <b>Python</b></p>",
          hiringOrganization: { name: "Beta SpA" },
          jobLocation: { address: { addressLocality: "Torino", addressCountry: "IT" } },
          jobLocationType: "TELECOMMUTE",
          baseSalary: { currency: "EUR", value: { minValue: 40000, maxValue: 50000, unitText: "YEAR" } },
          datePosted: "2026-11-20",
        },
      ],
    })}</script></head><body></body></html>`;
    const job = parseJobPage(html, "https://beta.it/jobs/1");
    expect(job).toMatchObject({ title: "Data Engineer", company: "Beta SpA", location: "Torino, IT", remote: "remote" });
    expect(job.salary).toMatchObject({ min: 40000, max: 50000 });
    expect(job.description).toBe("Build pipelines with Python");
  });
});

describe("robots", () => {
  it("applies longest match with allow precedence", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /careers\nAllow: /careers/jobs\nDisallow: /*.pdf$");
    expect(isAllowed(rules, "/careers/jobs/1")).toBe(true);
    expect(isAllowed(rules, "/careers/team")).toBe(false);
    expect(isAllowed(rules, "/files/cv.pdf")).toBe(false);
    expect(isAllowed(rules, "/about")).toBe(true);
  });
});

describe("search", () => {
  const search = SavedSearch.parse({
    id: "s",
    name: "Backend Milano",
    keywords: ["backend", "golang"],
    excludeKeywords: ["intern"],
    locations: ["Milano", "Milan"],
    remotePolicies: ["remote", "hybrid"],
    maxDaysOld: 30,
    sources: [{ type: "lever", site: "acme" }],
  });
  const now = new Date("2026-12-01");

  it("filters by keywords, exclusions, location, remote policy and age", () => {
    const base = { source: "lever" as const, url: "u", company: "Acme", title: "Senior Backend Engineer", location: "Milan", remote: "hybrid" as const, postedAt: "2026-11-25" };
    expect(matchesSearch(search, base, now)).toBe(true);
    expect(matchesSearch(search, { ...base, title: "Backend Intern" }, now)).toBe(false);
    expect(matchesSearch(search, { ...base, location: "Roma" }, now)).toBe(false);
    expect(matchesSearch(search, { ...base, location: "Roma", remote: "remote" }, now)).toBe(true);
    expect(matchesSearch(search, { ...base, remote: "onsite" }, now)).toBe(false);
    expect(matchesSearch(search, { ...base, postedAt: "2026-09-01" }, now)).toBe(false);
    expect(matchesSearch(search, { ...base, title: "Frontend Engineer", description: "We love golang" }, now)).toBe(true);
  });

  it("runs Lever sources and reports per-source errors", async () => {
    const recent = new Date().getTime() - 86_400_000;
    const result = await runSearch(
      http({
        "https://api.lever.co/v0/postings/acme": [
          { id: "1", text: "Backend Engineer", categories: { location: "Milan" }, workplaceType: "hybrid", hostedUrl: "https://jobs.lever.co/acme/1", createdAt: recent, descriptionPlain: "Go" },
          { id: "2", text: "Designer", categories: { location: "Milan" }, workplaceType: "hybrid", hostedUrl: "https://jobs.lever.co/acme/2", createdAt: recent },
        ],
      }),
      { ...search, sources: [{ type: "lever", site: "acme", region: "global" }, { type: "greenhouse", boardToken: "missing" }] },
    );
    expect(result.fetched).toBe(2);
    expect(result.jobs.map((j) => j.title)).toEqual(["Backend Engineer"]);
    expect(result.errors[0]?.source).toBe("greenhouse:missing");
  });
});

describe("htmlToText", () => {
  it("keeps list structure and strips scripts", () => {
    expect(htmlToText("<h2>Req</h2><ul><li>Go</li><li>SQL</li></ul><script>x()</script>")).toBe("Req\n- Go\n- SQL");
  });
});
