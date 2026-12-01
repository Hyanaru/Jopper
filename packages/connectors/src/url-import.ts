import * as cheerio from "cheerio";
import type { JobInput, RemotePolicy } from "@jopper/domain";
import { fetchGreenhouseJob, fetchLeverJob, fetchSmartRecruitersJob } from "./ats";
import { detectRemote, htmlToText } from "./html";
import type { HttpClient } from "./http";
import { robotsAllows } from "./robots";

export type UrlKind =
  | { kind: "greenhouse"; boardToken: string; jobId: string }
  | { kind: "lever"; site: string; id: string; region: "global" | "eu" }
  | { kind: "smartrecruiters"; companyId: string; postingId: string }
  | { kind: "linkedin"; jobId: string | null }
  | { kind: "generic" };

export function classifyUrl(raw: string): UrlKind {
  const url = new URL(raw);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (/(^|\.)linkedin\.com$/.test(host)) {
    const id = /\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("currentJobId");
    return { kind: "linkedin", jobId: id ?? null };
  }
  if (/^(boards|job-boards)(\.eu)?\.greenhouse\.io$/.test(host) && parts[1] === "jobs" && parts[0] && parts[2]) {
    return { kind: "greenhouse", boardToken: parts[0], jobId: parts[2] };
  }
  if (/^jobs(\.eu)?\.lever\.co$/.test(host) && parts[0] && parts[1]) {
    return { kind: "lever", site: parts[0], id: parts[1], region: host.includes(".eu.") ? "eu" : "global" };
  }
  if (host === "jobs.smartrecruiters.com" && parts[0] && parts[1]) {
    const postingId = /^(\d+)/.exec(parts[1])?.[1];
    if (postingId) return { kind: "smartrecruiters", companyId: parts[0], postingId };
  }
  return { kind: "generic" };
}

export class NeedsBrowserCaptureError extends Error {
  constructor(readonly url: string) {
    super(
      "LinkedIn non viene scaricato automaticamente: apri l'offerta nel browser e usa l'estensione Jopper (\"Cattura offerta\"), oppure incolla la descrizione a mano.",
    );
    this.name = "NeedsBrowserCaptureError";
  }
}

export class RobotsDisallowedError extends Error {
  constructor(readonly url: string) {
    super(`robots.txt di ${new URL(url).host} non consente di scaricare questa pagina: usa l'estensione o incolla la descrizione.`);
    this.name = "RobotsDisallowedError";
  }
}

/** Imports a single job from a URL the user provided. Known ATS use their public APIs; other sites get one polite page fetch. */
export async function importJobFromUrl(http: HttpClient, rawUrl: string): Promise<JobInput> {
  const kind = classifyUrl(rawUrl);
  switch (kind.kind) {
    case "linkedin":
      throw new NeedsBrowserCaptureError(rawUrl);
    case "greenhouse":
      return fetchGreenhouseJob(http, kind.boardToken, kind.jobId);
    case "lever":
      return fetchLeverJob(http, kind.site, kind.id, kind.region);
    case "smartrecruiters":
      return fetchSmartRecruitersJob(http, kind.companyId, kind.postingId);
    case "generic":
      return importGenericPage(http, rawUrl);
  }
}

export async function importGenericPage(http: HttpClient, url: string): Promise<JobInput> {
  if (!(await robotsAllows(http, url))) throw new RobotsDisallowedError(url);
  const page = await http.getText(url, { headers: { accept: "text/html,application/xhtml+xml" } });
  if (page.status >= 400) throw new Error(`La pagina ha risposto HTTP ${page.status}`);
  return parseJobPage(page.text, page.finalUrl);
}

interface JsonLdJobPosting {
  "@type"?: string | string[];
  title?: string;
  description?: string;
  datePosted?: string;
  hiringOrganization?: { name?: string } | string;
  jobLocation?: JsonLdPlace | JsonLdPlace[];
  jobLocationType?: string;
  applicantLocationRequirements?: unknown;
  baseSalary?: { currency?: string; value?: { minValue?: number; maxValue?: number; value?: number; unitText?: string } };
  url?: string;
  directApply?: boolean;
}
interface JsonLdPlace {
  address?: { addressLocality?: string; addressRegion?: string; addressCountry?: string | { name?: string } } | string;
}

export function parseJobPage(html: string, url: string): JobInput {
  const $ = cheerio.load(html);
  const posting = findJobPosting($);
  if (posting) {
    const places = Array.isArray(posting.jobLocation) ? posting.jobLocation : posting.jobLocation ? [posting.jobLocation] : [];
    const location = places.map(placeToString).filter(Boolean).join("; ");
    const description = htmlToText(posting.description ?? "");
    const remote: RemotePolicy = posting.jobLocationType === "TELECOMMUTE" ? "remote" : detectRemote(location, posting.title, description.slice(0, 1500));
    const company = typeof posting.hiringOrganization === "string" ? posting.hiringOrganization : posting.hiringOrganization?.name;
    const value = posting.baseSalary?.value;
    const unit = value?.unitText?.toUpperCase() ?? "YEAR";
    return {
      source: "url",
      url,
      applyUrl: posting.url ?? url,
      company: company || siteName($, url),
      title: posting.title ?? ($("h1").first().text().trim() || "Senza titolo"),
      location,
      remote,
      description,
      postedAt: posting.datePosted,
      salary:
        value && (value.minValue || value.maxValue || value.value)
          ? {
              min: value.minValue ?? value.value,
              max: value.maxValue ?? value.value,
              currency: posting.baseSalary?.currency ?? "EUR",
              period: unit === "HOUR" ? "hour" : unit === "MONTH" ? "month" : unit === "DAY" ? "day" : "year",
            }
          : undefined,
    };
  }
  $("script, style, noscript, nav, header, footer, form, aside").remove();
  const main = $("main").first().length ? $("main").first() : $("article").first().length ? $("article").first() : $("body");
  const description = htmlToText(main.html() ?? "");
  const title = $('meta[property="og:title"]').attr("content")?.trim() || $("h1").first().text().trim() || $("title").text().trim() || "Senza titolo";
  return {
    source: "url",
    url,
    applyUrl: url,
    company: siteName($, url),
    title,
    location: "",
    remote: detectRemote(title, description.slice(0, 2000)),
    description: description.slice(0, 30_000),
    // Without structured data we cannot be sure the text is only the job description.
    descriptionIsPartial: description.length < 400,
  };
}

function findJobPosting($: cheerio.CheerioAPI): JsonLdJobPosting | null {
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data = JSON.parse($(el).text()) as unknown;
      const found = walk(data);
      if (found) return found;
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }
  return null;
}

function walk(node: unknown): JsonLdJobPosting | null {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = walk(item);
      if (found) return found;
    }
    return null;
  }
  if (node && typeof node === "object") {
    const obj = node as Record<string, unknown>;
    const type = obj["@type"];
    if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return obj as JsonLdJobPosting;
    if (obj["@graph"]) return walk(obj["@graph"]);
  }
  return null;
}

function placeToString(place: JsonLdPlace): string {
  if (typeof place.address === "string") return place.address;
  const a = place.address;
  if (!a) return "";
  const country = typeof a.addressCountry === "string" ? a.addressCountry : a.addressCountry?.name;
  return [a.addressLocality, a.addressRegion, country].filter(Boolean).join(", ");
}

function siteName($: cheerio.CheerioAPI, url: string): string {
  return $('meta[property="og:site_name"]').attr("content")?.trim() || new URL(url).hostname.replace(/^www\./, "").split(".")[0] || "Sconosciuta";
}
