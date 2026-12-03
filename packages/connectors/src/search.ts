import { normalizeText, type JobInput, type SavedSearch } from "@jopper/domain";
import { fetchAdzuna, fetchGreenhouseBoard, fetchLeverSite, fetchSmartRecruitersCompany } from "./ats";
import type { HttpClient } from "./http";

export interface SearchCredentials {
  adzuna?: { appId: string; appKey: string };
}

export interface SearchRunResult {
  jobs: JobInput[];
  errors: { source: string; error: string }[];
  fetched: number;
}

export function containsTerm(haystack: string, term: string): boolean {
  const t = normalizeText(term);
  if (!t) return false;
  return new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(haystack);
}

/** Cheap pre-filter on title/location (used before fetching expensive details). */
export function titleMatches(search: SavedSearch, title: string, location: string): boolean {
  const t = normalizeText(title);
  if (search.excludeKeywords.some((k) => containsTerm(t, k))) return false;
  if (search.locations.length && location) {
    const loc = normalizeText(location);
    const remoteOk = search.remotePolicies.includes("remote") && /remote|remoto|anywhere/.test(loc);
    if (!remoteOk && !search.locations.some((l) => loc.includes(normalizeText(l)))) return false;
  }
  return search.keywords.length === 0 || search.keywords.some((k) => containsTerm(t, k));
}

export function matchesSearch(search: SavedSearch, job: JobInput, now = new Date()): boolean {
  const title = normalizeText(job.title);
  const body = normalizeText(`${job.title} ${job.description ?? ""}`);
  if (search.excludeKeywords.some((k) => containsTerm(title, k))) return false;
  if (search.keywords.length && !search.keywords.some((k) => containsTerm(title, k) || containsTerm(body, k))) return false;
  const remote = job.remote ?? "unknown";
  if (search.remotePolicies.length && remote !== "unknown" && !search.remotePolicies.includes(remote)) return false;
  if (search.locations.length && remote !== "remote") {
    const loc = normalizeText(job.location ?? "");
    if (loc && !search.locations.some((l) => loc.includes(normalizeText(l)))) return false;
  }
  if (job.postedAt) {
    const ageDays = (now.getTime() - new Date(job.postedAt).getTime()) / 86_400_000;
    if (Number.isFinite(ageDays) && ageDays > search.maxDaysOld) return false;
  }
  return true;
}

export async function runSearch(http: HttpClient, search: SavedSearch, credentials: SearchCredentials = {}): Promise<SearchRunResult> {
  const collected: JobInput[] = [];
  const errors: SearchRunResult["errors"] = [];
  for (const source of search.sources) {
    const label = `${source.type}:${"boardToken" in source ? source.boardToken : "site" in source ? source.site : "companyId" in source ? source.companyId : source.country}`;
    try {
      switch (source.type) {
        case "greenhouse":
          collected.push(...(await fetchGreenhouseBoard(http, source.boardToken)));
          break;
        case "lever":
          collected.push(...(await fetchLeverSite(http, source.site, source.region)));
          break;
        case "smartrecruiters":
          collected.push(
            ...(await fetchSmartRecruitersCompany(http, source.companyId, {
              shouldFetchDetail: ({ title, location }) => titleMatches(search, title, location),
            })),
          );
          break;
        case "adzuna": {
          if (!credentials.adzuna) throw new Error("Credenziali Adzuna mancanti (ADZUNA_APP_ID / ADZUNA_APP_KEY)");
          const what = search.keywords.join(" ") || "*";
          const wheres = search.locations.length ? search.locations : [undefined];
          for (const where of wheres) {
            collected.push(...(await fetchAdzuna(http, { country: source.country, ...credentials.adzuna, what, where, maxDaysOld: search.maxDaysOld })));
          }
          break;
        }
      }
    } catch (error) {
      errors.push({ source: label, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { jobs: collected.filter((job) => matchesSearch(search, job)), errors, fetched: collected.length };
}
