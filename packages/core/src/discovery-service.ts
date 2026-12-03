import { createHttpClient, importGenericPage, importJobFromUrl, runSearch, type HttpClient } from "@jopper/connectors";
import { JobInput, type Job, type SavedSearch } from "@jopper/domain";
import type { JopperContext } from "./context";
import { applyMemoryToSearch, filterDiscoveredJobs, refreshSearchMemory } from "./search-memory";
import { revealAdzuna } from "./secrets";

let sharedHttp: HttpClient | null = null;
export function httpClient(): HttpClient {
  sharedHttp ??= createHttpClient();
  return sharedHttp;
}

export interface DiscoveryResult {
  searchId: string;
  fetched: number;
  matched: number;
  created: number;
  updated: number;
  dropped: number;
  guidedByMemory: boolean;
  errors: { source: string; error: string }[];
  newJobIds: string[];
}

export function dueSearches(ctx: JopperContext, now = new Date()): SavedSearch[] {
  return ctx.store.searches.list().filter((s) => {
    if (!s.enabled || s.sources.length === 0) return false;
    if (!s.lastRunAt) return true;
    return new Date(s.lastRunAt).getTime() + s.intervalMinutes * 60_000 <= now.getTime();
  });
}

export async function discoverForSearch(ctx: JopperContext, searchId: string, http = httpClient()): Promise<DiscoveryResult> {
  const search = ctx.store.searches.get(searchId);
  if (!search) throw new Error(`Ricerca ${searchId} non trovata`);
  const memory = refreshSearchMemory(ctx);
  const plan = applyMemoryToSearch(search, memory);
  const run = await runSearch(http, plan.search, { adzuna: revealAdzuna(ctx.store) });
  const filtered = filterDiscoveredJobs(run.jobs, memory, { guided: plan.guidedByMemory });
  let created = 0;
  let updated = 0;
  const newJobIds: string[] = [];
  for (const input of filtered.jobs) {
    const res = ctx.store.jobs.upsert(input, search.id);
    if (res.created) {
      created++;
      newJobIds.push(res.job.id);
    } else updated++;
  }
  ctx.store.searches.markRun(search.id);
  ctx.store.audit.record({
    actor: "worker",
    action: "search.run",
    entityType: "search",
    entityId: search.id,
    details: { fetched: run.fetched, matched: filtered.jobs.length, dropped: filtered.dropped.length, created, errors: run.errors },
  });
  return {
    searchId,
    fetched: run.fetched,
    matched: filtered.jobs.length,
    created,
    updated,
    dropped: filtered.dropped.length,
    guidedByMemory: plan.guidedByMemory,
    errors: run.errors,
    newJobIds,
  };
}

export async function importJobUrl(ctx: JopperContext, url: string, http = httpClient()): Promise<{ job: Job; created: boolean }> {
  const existing = ctx.store.jobs.findByUrl(url);
  if (existing && !existing.descriptionIsPartial) return { job: existing, created: false };
  const input = await importJobFromUrl(http, url);
  const result = ctx.store.jobs.upsert({ ...input, url: input.url || url });
  ctx.store.audit.record({ actor: "user", action: "job.imported_url", entityType: "job", entityId: result.job.id, details: { url } });
  return result;
}

/** Jobs captured by the browser extension (e.g. LinkedIn) or pasted by hand. */
export function addCapturedJob(ctx: JopperContext, input: JobInput, actor: "user" | "extension" = "user"): { job: Job; created: boolean } {
  const parsed = JobInput.parse(input);
  if (parsed.description.trim().length < 80) throw new Error("La descrizione è troppo corta per valutare l'offerta");
  const result = ctx.store.jobs.upsert(parsed);
  ctx.store.audit.record({ actor, action: "job.captured", entityType: "job", entityId: result.job.id, details: { source: parsed.source, url: parsed.url } });
  return result;
}

/** Tries to replace an aggregator snippet with the full description from the original page. */
export async function enrichPartialJob(ctx: JopperContext, jobId: string, http = httpClient()): Promise<Job> {
  const job = ctx.store.jobs.get(jobId);
  if (!job) throw new Error("Offerta non trovata");
  if (!job.descriptionIsPartial) return job;
  try {
    const full = await importGenericPage(http, job.applyUrl || job.url);
    if (full.description && full.description.length > job.description.length) {
      return ctx.store.jobs.upsert({ ...job, description: full.description, descriptionIsPartial: false }).job;
    }
  } catch {
    // Leave the snippet: the user can paste the full description or capture it with the extension.
  }
  return job;
}
