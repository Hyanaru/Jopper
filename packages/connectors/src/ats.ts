import type { JobInput, Salary } from "@jopper/domain";
import { decodeEntities, detectRemote, htmlToText } from "./html";
import type { HttpClient } from "./http";

// ---------------------------------------------------------------------------
// Greenhouse Job Board API (public, no auth): https://developers.greenhouse.io/job-board.html
// ---------------------------------------------------------------------------

interface GreenhouseJob {
  id: number;
  title: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  absolute_url: string;
  content?: string;
  company_name?: string;
}

export async function fetchGreenhouseBoard(http: HttpClient, boardToken: string): Promise<JobInput[]> {
  const token = encodeURIComponent(boardToken);
  const [board, jobs] = await Promise.all([
    http.getJson<{ name?: string }>(`https://boards-api.greenhouse.io/v1/boards/${token}`).catch(() => ({ name: undefined })),
    http.getJson<{ jobs: GreenhouseJob[] }>(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`),
  ]);
  return jobs.jobs.map((job) => greenhouseToJob(job, board.name ?? job.company_name ?? boardToken));
}

export async function fetchGreenhouseJob(http: HttpClient, boardToken: string, jobId: string): Promise<JobInput> {
  const token = encodeURIComponent(boardToken);
  const [board, job] = await Promise.all([
    http.getJson<{ name?: string }>(`https://boards-api.greenhouse.io/v1/boards/${token}`).catch(() => ({ name: undefined })),
    http.getJson<GreenhouseJob>(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs/${encodeURIComponent(jobId)}`),
  ]);
  return greenhouseToJob(job, board.name ?? job.company_name ?? boardToken);
}

function greenhouseToJob(job: GreenhouseJob, company: string): JobInput {
  const description = htmlToText(decodeEntities(job.content ?? ""));
  const location = job.location?.name ?? "";
  return {
    source: "greenhouse",
    sourceId: String(job.id),
    url: job.absolute_url,
    applyUrl: job.absolute_url,
    company,
    title: job.title,
    location,
    remote: detectRemote(location, job.title, description.slice(0, 1500)),
    description,
    postedAt: job.first_published ?? job.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Lever Postings API (public, no auth): https://github.com/lever/postings-api
// ---------------------------------------------------------------------------

interface LeverPosting {
  id: string;
  text: string;
  categories?: { location?: string; commitment?: string; team?: string; allLocations?: string[] };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: "remote" | "hybrid" | "onsite" | "unspecified";
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
}

const leverBase = (region: "global" | "eu") => (region === "eu" ? "https://api.eu.lever.co" : "https://api.lever.co");

export async function fetchLeverSite(http: HttpClient, site: string, region: "global" | "eu" = "global"): Promise<JobInput[]> {
  const postings: LeverPosting[] = [];
  for (let skip = 0; skip < 1000; skip += 100) {
    const page = await http.getJson<LeverPosting[]>(`${leverBase(region)}/v0/postings/${encodeURIComponent(site)}?mode=json&skip=${skip}&limit=100`);
    postings.push(...page);
    if (page.length < 100) break;
  }
  return postings.map((p) => leverToJob(p, site));
}

export async function fetchLeverJob(http: HttpClient, site: string, id: string, region: "global" | "eu" = "global"): Promise<JobInput> {
  const posting = await http.getJson<LeverPosting>(`${leverBase(region)}/v0/postings/${encodeURIComponent(site)}/${encodeURIComponent(id)}?mode=json`);
  return leverToJob(posting, site);
}

function leverToJob(p: LeverPosting, site: string): JobInput {
  const lists = (p.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`).join("\n\n");
  const description = [p.descriptionPlain, lists, p.additionalPlain].filter(Boolean).join("\n\n").trim();
  const location = p.categories?.allLocations?.join(", ") || p.categories?.location || "";
  const remote = p.workplaceType && p.workplaceType !== "unspecified" ? p.workplaceType : detectRemote(location, p.text);
  return {
    source: "lever",
    sourceId: p.id,
    url: p.hostedUrl,
    applyUrl: p.applyUrl ?? `${p.hostedUrl}/apply`,
    company: site,
    title: p.text,
    location,
    remote,
    description,
    salary: toSalary(p.salaryRange),
    postedAt: p.createdAt ? new Date(p.createdAt).toISOString() : undefined,
    tags: [p.categories?.team, p.categories?.commitment].filter((x): x is string => Boolean(x)),
  };
}

function toSalary(range?: { min?: number; max?: number; currency?: string; interval?: string }): Salary | undefined {
  if (!range || (!range.min && !range.max)) return undefined;
  const interval = range.interval ?? "";
  const period: Salary["period"] = /hour/.test(interval) ? "hour" : /month/.test(interval) ? "month" : /day/.test(interval) ? "day" : "year";
  return { min: range.min, max: range.max, currency: range.currency ?? "EUR", period };
}

// ---------------------------------------------------------------------------
// SmartRecruiters Posting API (public, no auth): https://developers.smartrecruiters.com/docs/posting-api
// ---------------------------------------------------------------------------

interface SrListItem {
  id: string;
  name: string;
  company?: { identifier?: string; name?: string };
  releasedDate?: string;
  location?: { city?: string; region?: string; country?: string; remote?: boolean; hybrid?: boolean; fullLocation?: string };
  ref?: string;
}

interface SrDetail extends SrListItem {
  applyUrl?: string;
  postingUrl?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
}

export async function fetchSmartRecruitersCompany(
  http: HttpClient,
  companyId: string,
  options: { query?: string; shouldFetchDetail?: (item: { title: string; location: string }) => boolean } = {},
): Promise<JobInput[]> {
  const items: SrListItem[] = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const q = options.query ? `&q=${encodeURIComponent(options.query)}` : "";
    const page = await http.getJson<{ content: SrListItem[]; totalFound: number }>(
      `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(companyId)}/postings?limit=100&offset=${offset}${q}`,
    );
    items.push(...page.content);
    if (items.length >= page.totalFound || page.content.length === 0) break;
  }
  const results: JobInput[] = [];
  for (const item of items) {
    const location = srLocation(item);
    // Details cost one request each: only fetch those that pass the cheap title/location pre-filter.
    if (options.shouldFetchDetail && !options.shouldFetchDetail({ title: item.name, location })) continue;
    results.push(await fetchSmartRecruitersJob(http, companyId, item.id));
  }
  return results;
}

export async function fetchSmartRecruitersJob(http: HttpClient, companyId: string, postingId: string): Promise<JobInput> {
  const d = await http.getJson<SrDetail>(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(companyId)}/postings/${encodeURIComponent(postingId)}`);
  const sections = d.jobAd?.sections ?? {};
  const description = ["jobDescription", "qualifications", "additionalInformation", "companyDescription"]
    .map((key) => sections[key])
    .filter((s): s is { title?: string; text?: string } => Boolean(s?.text))
    .map((s) => `${s.title ?? ""}\n${htmlToText(s.text ?? "")}`.trim())
    .join("\n\n");
  const location = srLocation(d);
  const url = d.postingUrl ?? `https://jobs.smartrecruiters.com/${companyId}/${d.id}`;
  return {
    source: "smartrecruiters",
    sourceId: d.id,
    url,
    applyUrl: d.applyUrl ?? url,
    company: d.company?.name ?? companyId,
    title: d.name,
    location,
    remote: d.location?.remote ? "remote" : d.location?.hybrid ? "hybrid" : detectRemote(location, d.name),
    description,
    postedAt: d.releasedDate,
  };
}

function srLocation(item: SrListItem): string {
  return item.location?.fullLocation ?? [item.location?.city, item.location?.region, item.location?.country].filter(Boolean).join(", ");
}

// ---------------------------------------------------------------------------
// Adzuna (aggregator, API key): https://developer.adzuna.com/
// ---------------------------------------------------------------------------

interface AdzunaResult {
  id: string;
  title: string;
  description: string;
  redirect_url: string;
  created?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  salary_min?: number;
  salary_max?: number;
  salary_is_predicted?: string | number;
}

export async function fetchAdzuna(
  http: HttpClient,
  params: { country: string; appId: string; appKey: string; what: string; where?: string; maxDaysOld?: number; pages?: number },
): Promise<JobInput[]> {
  const results: JobInput[] = [];
  for (let page = 1; page <= (params.pages ?? 2); page++) {
    const qs = new URLSearchParams({
      app_id: params.appId,
      app_key: params.appKey,
      results_per_page: "50",
      what: params.what,
      "content-type": "application/json",
      sort_by: "date",
    });
    if (params.where) qs.set("where", params.where);
    if (params.maxDaysOld) qs.set("max_days_old", String(params.maxDaysOld));
    const data = await http.getJson<{ results: AdzunaResult[] }>(`https://api.adzuna.com/v1/api/jobs/${params.country.toLowerCase()}/search/${page}?${qs}`);
    for (const r of data.results) {
      const location = r.location?.display_name ?? "";
      const description = htmlToText(r.description);
      results.push({
        source: "adzuna",
        sourceId: r.id,
        url: r.redirect_url,
        company: r.company?.display_name ?? "Sconosciuta",
        title: htmlToText(r.title),
        location,
        remote: detectRemote(location, r.title, description),
        description,
        // Adzuna only returns a snippet: the full text is fetched when the job is opened or evaluated.
        descriptionIsPartial: true,
        salary:
          (r.salary_min || r.salary_max) && String(r.salary_is_predicted) !== "1"
            ? { min: r.salary_min, max: r.salary_max, currency: "EUR", period: "year" }
            : undefined,
        postedAt: r.created,
      });
    }
    if (data.results.length < 50) break;
  }
  return results;
}
