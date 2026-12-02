import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { containsTerm } from "@jopper/connectors";
import {
  normalizeText,
  tokenize,
  type Application,
  type ApplicationStatus,
  type CandidateProfile,
  type Job,
  type RemotePolicy,
  type SavedSearch,
} from "@jopper/domain";
import type { JopperContext } from "./context";

const SENT_STATUSES = new Set<ApplicationStatus>(["submitted", "interview", "offer", "rejected"]);
const PURSUING_STATUSES = new Set<ApplicationStatus>(["draft", "documents_ready", "approved_for_fill", "filling", "awaiting_submit"]);
const STATUS_BOOST: Record<string, number> = { offer: 4, interview: 3, submitted: 2, rejected: 1 };
const STATUS_LABEL: Record<string, string> = {
  submitted: "inviata",
  interview: "colloquio",
  offer: "offerta",
  rejected: "rifiutata",
};
const REMOTE_LABEL: Record<RemotePolicy, string> = {
  remote: "remoto",
  hybrid: "ibrido",
  onsite: "in sede",
  unknown: "non indicata",
};
const GENERIC_ROLE_TOKENS = new Set([
  "engineer",
  "engineers",
  "developer",
  "developers",
  "dev",
  "manager",
  "lead",
  "leader",
  "senior",
  "junior",
  "staff",
  "principal",
  "specialist",
  "consultant",
  "architect",
  "analyst",
  "head",
  "director",
  "officer",
  "intern",
  "internship",
  "associate",
  "ingegnere",
  "sviluppatore",
  "responsabile",
]);
const SKILL_NOISE = new Set(["it", "and", "the", "per", "con", "del", "della"]);

export const SEARCH_MEMORY_FILENAME = "search-memory.md";

export interface SearchMemoryEntry {
  company: string;
  title: string;
  location: string;
  statusLabel: string;
  at: string | null;
}

export interface SearchMemoryFit {
  company: string;
  title: string;
  location: string;
  score: number;
}

export interface SearchMemory {
  updatedAt: string;
  summary: string;
  roles: string[];
  positiveTerms: { term: string; weight: number }[];
  excludedCompanies: string[];
  avoidTerms: string[];
  locations: string[];
  remotePolicies: RemotePolicy[];
  preferredIndustries: string[];
  sent: SearchMemoryEntry[];
  bestFits: SearchMemoryFit[];
  notes: string;
}

export interface MemorySource {
  profile: CandidateProfile;
  sent: { application: Application; job: Job }[];
  /** Applications started but not yet sent. They inform roles and skills, and they are not listed as sent. */
  pursuing?: { job: Job }[];
  bestFits: { job: Job; score: number }[];
  notes: string;
  now?: Date;
}

/** LinkedIn captures often store the browser title (`Role | Company | LinkedIn`) and `linkedin.com` as the company. */
export function openingFromJob(job: { title: string; company: string }): { title: string; company: string } {
  const parts = job.title.split("|").map((part) => part.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  if (parts.length >= 2 && /linkedin/i.test(last)) {
    const title = parts[0] ?? job.title;
    const company = parts.length >= 3 && parts[1] ? parts[1] : job.company;
    return { title, company: /linkedin\.com/i.test(company) ? job.company : company };
  }
  return { title: job.title.trim(), company: job.company.trim() };
}

export interface MemoryJob {
  title: string;
  company: string;
  description?: string;
  descriptionIsPartial?: boolean;
}

export function searchMemoryPath(dataDir: string): string {
  return path.join(dataDir, "vault", SEARCH_MEMORY_FILENAME);
}

export function extractNotes(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const index = lines.findIndex((line) => line.trim() === "## Note");
  if (index < 0) return "";
  return lines.slice(index + 1).join("\n").trim();
}

export function notesDirectives(notes: string): { include: string[]; exclude: string[] } {
  const include: string[] = [];
  const exclude: string[] = [];
  for (const line of notes.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("+")) {
      const term = trimmed.slice(1).trim();
      if (term) include.push(term);
    } else if (trimmed.startsWith("-") || trimmed.startsWith("−")) {
      const term = trimmed.slice(1).trim();
      if (term) exclude.push(term);
    }
  }
  return { include, exclude };
}

/** How much of the role's distinctive words appear in the title. Generic words like "engineer" do not count on their own. */
export function roleOverlap(title: string, role: string): number {
  const titleTokens = tokenize(title);
  const roleTokens = tokenize(role);
  const specificRole = roleTokens.filter((token) => !GENERIC_ROLE_TOKENS.has(token));
  const specificTitle = titleTokens.filter((token) => !GENERIC_ROLE_TOKENS.has(token));
  if (specificRole.length === 0) return roleTokens.length > 0 && roleTokens.every((token) => titleTokens.includes(token)) ? 1 : 0;
  if (specificTitle.length === 0) return 0;
  const titleSet = new Set(specificTitle);
  const shared = specificRole.filter((token) => titleSet.has(token)).length;
  return shared / Math.min(specificRole.length, specificTitle.length);
}

export function memoryKeywords(memory: SearchMemory): string[] {
  const roleTokens = unique(memory.roles.flatMap((role) => tokenize(role).filter((token) => !GENERIC_ROLE_TOKENS.has(token) && token.length > 2)));
  const skills = memory.positiveTerms
    .map((item) => item.term)
    .filter((term) => !roleTokens.some((token) => normalizeText(token) === normalizeText(term)));
  const keywords = unique([...roleTokens.slice(0, 4), ...skills.slice(0, 4)]);
  if (keywords.length) return keywords.slice(0, 8);
  return memory.roles.slice(0, 3);
}

export function describeSearchMemory(memory: Omit<SearchMemory, "summary">): string {
  const parts: string[] = [];
  if (memory.roles.length) parts.push(`ruoli come ${memory.roles.slice(0, 3).join(", ")}`);
  if (memory.positiveTerms.length) parts.push(`competenze come ${memory.positiveTerms.slice(0, 4).map((item) => item.term).join(", ")}`);
  if (memory.sent.length) parts.push(`${memory.sent.length} ${memory.sent.length === 1 ? "candidatura inviata" : "candidature inviate"}`);
  if (memory.bestFits.length) parts.push(`${memory.bestFits.length} ${memory.bestFits.length === 1 ? "offerta con fit alto" : "offerte con fit alto"}`);
  if (!parts.length) return "Non ci sono ancora candidature né preferenze abbastanza specifiche. Completa il profilo e segna le candidature come inviate.";
  return `Ricerca orientata a ${parts.join("; ")}.`;
}

export function buildSearchMemory(source: MemorySource): SearchMemory {
  const { profile } = source;
  const directives = notesDirectives(source.notes);
  const roles: string[] = [];
  const addRole = (value: string) => {
    const role = value.trim().replace(/\s+/g, " ");
    if (!role) return;
    const key = normalizeText(role);
    if (roles.some((existing) => normalizeText(existing) === key)) return;
    roles.push(role);
  };
  for (const role of profile.preferences.targetRoles) addRole(role);
  for (const row of source.sent) addRole(openingFromJob(row.job).title);
  for (const row of source.pursuing ?? []) addRole(openingFromJob(row.job).title);
  for (const row of source.bestFits) addRole(openingFromJob(row.job).title);

  const terms = new Map<string, { term: string; weight: number }>();
  const addTerm = (value: string, weight: number) => {
    const term = value.trim();
    const key = normalizeText(term);
    if (key.length < 2 || key.length > 40 || GENERIC_ROLE_TOKENS.has(key) || SKILL_NOISE.has(key)) return;
    const current = terms.get(key);
    if (current) current.weight += weight;
    else terms.set(key, { term, weight });
  };
  for (const skill of profile.skills) {
    const weight = skill.level === "expert" ? 3 : skill.level === "advanced" ? 2 : skill.level === "intermediate" ? 1 : 0;
    if (!weight) continue;
    addTerm(skill.name, weight);
    for (const alias of skill.aliases) addTerm(alias, weight);
  }
  for (const experience of profile.experiences) {
    for (const skill of experience.skills) addTerm(skill, 1);
    for (const achievement of experience.achievements) for (const skill of achievement.skills) addTerm(skill, 1);
  }
  const evidence: { job: Job; boost: number }[] = [
    ...source.sent.map((row) => ({ job: row.job, boost: STATUS_BOOST[row.application.status] ?? 1 })),
    ...(source.pursuing ?? []).map((row) => ({ job: row.job, boost: 1 })),
    ...source.bestFits.map((row) => ({ job: row.job, boost: 2 })),
  ];
  for (const item of evidence) {
    const haystack = normalizeText(`${item.job.title} ${item.job.description}`);
    for (const term of terms.values()) {
      if (containsTerm(haystack, term.term)) term.weight += item.boost;
    }
  }
  for (const term of directives.include) addTerm(term, 3);

  const excludedCompanies: string[] = [];
  const addCompany = (value: string) => {
    const company = value.trim();
    if (normalizeText(company).length < 2) return;
    if (excludedCompanies.some((existing) => normalizeText(existing) === normalizeText(company))) return;
    excludedCompanies.push(company);
  };
  for (const company of profile.preferences.constraints.excludedCompanies) addCompany(company);

  const avoidTerms: string[] = [];
  const addAvoid = (value: string) => {
    const term = value.trim();
    if (normalizeText(term).length < 2) return;
    if (avoidTerms.some((existing) => normalizeText(existing) === normalizeText(term))) return;
    avoidTerms.push(term);
  };
  for (const industry of profile.preferences.avoidIndustries) addAvoid(industry);
  for (const term of directives.exclude) addAvoid(term);

  const remotePolicies = remotePoliciesFromProfile(profile);
  const sent = source.sent.slice(0, 80).map((row) => ({
    ...openingFromJob(row.job),
    location: row.job.location,
    statusLabel: STATUS_LABEL[row.application.status] ?? row.application.status,
    at: (row.application.submittedAt ?? row.application.updatedAt).slice(0, 10),
  }));
  const bestFits = source.bestFits.slice(0, 8).map((row) => ({
    ...openingFromJob(row.job),
    location: row.job.location,
    score: row.score,
  }));
  const draft = {
    updatedAt: (source.now ?? new Date()).toISOString(),
    roles: roles.slice(0, 12),
    positiveTerms: rankTerms(terms, directives.include),
    excludedCompanies,
    avoidTerms,
    locations: unique(profile.preferences.constraints.allowedLocations),
    remotePolicies,
    preferredIndustries: unique(profile.preferences.preferredIndustries),
    sent,
    bestFits,
    notes: source.notes.trim(),
  };
  return { ...draft, summary: describeSearchMemory(draft) };
}

export function renderSearchMemory(memory: SearchMemory): string {
  const lines = [
    "# Memoria di ricerca",
    "",
    `Aggiornata: ${memory.updatedAt}`,
    "",
    "Questo file è rigenerato da profilo, candidature inviate e offerte con decisione candidati. La ricerca lo usa insieme al profilo: senza parole chiave prende ruoli e competenze da qui; località e modalità vuote prendono i vincoli del profilo; aziende escluse, termini da evitare e ruoli già candidati vengono scartati. Si conserva solo la sezione Note.",
    "",
    memory.summary,
    "",
    "## Ruoli",
    ...bullets(memory.roles),
    "",
    "## Competenze",
    ...(memory.positiveTerms.length ? memory.positiveTerms.map((item) => `- ${item.term} (${item.weight})`) : ["- Nessuna"]),
    "",
    "## Preferenze",
    ...preferenceLines(memory),
    "",
    "## Da evitare",
    ...(memory.excludedCompanies.length ? memory.excludedCompanies.map((company) => `- Azienda: ${company}`) : []),
    ...(memory.avoidTerms.length ? memory.avoidTerms.map((term) => `- Termine: ${term}`) : []),
    ...(memory.excludedCompanies.length + memory.avoidTerms.length === 0 ? ["- Nessuno"] : []),
    "",
    "## Candidature inviate",
    ...(memory.sent.length
      ? memory.sent.map((item) => `- ${item.at ?? "s.d."} · ${item.company} · ${item.title} · ${item.statusLabel}${item.location ? ` · ${item.location}` : ""}`)
      : ["- Nessuna"]),
    "",
    "## Fit alto",
    ...(memory.bestFits.length
      ? memory.bestFits.map((item) => `- ${item.company} · ${item.title} · ${Math.round(item.score * 100)}/100${item.location ? ` · ${item.location}` : ""}`)
      : ["- Nessuna"]),
    "",
    "## Note",
    "",
    memory.notes,
    "",
  ];
  return lines.join("\n");
}

export interface MemorySearchPlan {
  search: SavedSearch;
  /** True when the saved search had no keywords and the memory supplied them. Alignment filtering applies only then. */
  guidedByMemory: boolean;
  adzunaQueries?: string[];
}

export function applyMemoryToSearch(search: SavedSearch, memory: SearchMemory): MemorySearchPlan {
  const inferred = search.keywords.length ? [] : memoryKeywords(memory);
  const guidedByMemory = inferred.length > 0;
  return {
    guidedByMemory,
    adzunaQueries: guidedByMemory ? inferred.slice(0, 3) : undefined,
    search: {
      ...search,
      keywords: guidedByMemory ? inferred : search.keywords,
      locations: search.locations.length ? search.locations : memory.locations,
      remotePolicies: search.remotePolicies.length ? search.remotePolicies : memory.remotePolicies,
    },
  };
}

export function rejectionReason(job: MemoryJob, memory: SearchMemory, guided: boolean): string | null {
  if (memory.excludedCompanies.some((company) => companyMatches(job.company, company))) return "azienda esclusa dalle preferenze";
  const haystack = normalizeText(`${job.title} ${job.company} ${job.description ?? ""}`);
  const avoid = memory.avoidTerms.find((term) => containsTerm(haystack, term));
  if (avoid) return `termine da evitare: ${avoid}`;
  if (memory.sent.some((sent) => companyMatches(job.company, sent.company) && roleOverlap(job.title, sent.title) >= 0.5)) {
    return "ruolo già candidato in questa azienda";
  }
  if (!guided) return null;
  const roleScore = memory.roles.reduce((best, role) => Math.max(best, roleOverlap(job.title, role)), 0);
  const skillHits = memory.positiveTerms.filter((item) => containsTerm(haystack, item.term)).length;
  const aligned = roleScore >= 0.5 || skillHits >= 2 || (memory.roles.length === 0 && skillHits >= 1);
  const partialPass = Boolean(job.descriptionIsPartial) && (roleScore >= 0.5 || skillHits >= 1);
  if (!aligned && !partialPass) return "fuori da ruoli e competenze della memoria";
  return null;
}

export function filterDiscoveredJobs<T extends MemoryJob>(
  jobs: T[],
  memory: SearchMemory,
  options: { guided: boolean },
): { jobs: T[]; dropped: { title: string; company: string; reason: string }[] } {
  const kept: T[] = [];
  const dropped: { title: string; company: string; reason: string }[] = [];
  for (const job of jobs) {
    const reason = rejectionReason(job, memory, options.guided);
    if (reason) dropped.push({ title: job.title, company: job.company, reason });
    else kept.push(job);
  }
  return { jobs: kept, dropped };
}

export function refreshSearchMemory(ctx: JopperContext, options: { notes?: string } = {}): SearchMemory {
  const file = searchMemoryPath(ctx.store.dataDir);
  const notes = options.notes !== undefined ? options.notes : existsSync(file) ? extractNotes(readFileSync(file, "utf8")) : "";
  const withJob = (application: Application) => {
    const job = ctx.store.jobs.get(application.jobId);
    return job ? { application, job } : null;
  };
  const applications = ctx.store.applications.list();
  const sent = applications
    .filter((application) => SENT_STATUSES.has(application.status))
    .map(withJob)
    .filter((row): row is { application: Application; job: Job } => row !== null)
    .sort((a, b) => (b.application.submittedAt ?? b.application.updatedAt).localeCompare(a.application.submittedAt ?? a.application.updatedAt));
  const pursuing = applications
    .filter((application) => PURSUING_STATUSES.has(application.status))
    .map(withJob)
    .filter((row): row is { application: Application; job: Job } => row !== null);
  const activeIds = new Set([...sent, ...pursuing].map((row) => row.job.id));
  const bestFits = ctx.store.jobs
    .list({ decision: ["apply"], limit: 100 })
    .filter((job) => !activeIds.has(job.id) && job.status !== "skipped" && job.status !== "archived")
    .sort((a, b) => (b.latestFit?.total ?? 0) - (a.latestFit?.total ?? 0))
    .slice(0, 8)
    .map((job) => ({ job, score: job.latestFit?.total ?? 0 }));
  const memory = buildSearchMemory({ profile: ctx.profile().profile, sent, pursuing, bestFits, notes });
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, renderSearchMemory(memory));
  if (options.notes !== undefined) {
    ctx.store.audit.record({
      actor: "user",
      action: "search.memory_notes",
      entityType: "search",
      entityId: "memory",
      details: { chars: notes.trim().length },
    });
  }
  return memory;
}

function remotePoliciesFromProfile(profile: CandidateProfile): RemotePolicy[] {
  const preferred = profile.preferences.preferredRemotePolicy;
  if (preferred && preferred !== "unknown") return [preferred];
  const accepted = profile.preferences.constraints.acceptedRemotePolicies.filter((policy) => policy !== "unknown");
  if (accepted.length > 0 && accepted.length < 3) return accepted;
  return [];
}

function preferenceLines(memory: SearchMemory): string[] {
  const lines: string[] = [];
  if (memory.preferredIndustries.length) lines.push(`- Settori: ${memory.preferredIndustries.join(", ")}`);
  if (memory.locations.length) lines.push(`- Località: ${memory.locations.join(", ")}`);
  if (memory.remotePolicies.length) lines.push(`- Modalità: ${memory.remotePolicies.map((policy) => REMOTE_LABEL[policy]).join(", ")}`);
  return lines.length ? lines : ["- Nessuna oltre al profilo"];
}

function bullets(values: string[]): string[] {
  return values.length ? values.map((value) => `- ${value}`) : ["- Nessuno"];
}

/** Note terms are explicit, so they stay even when older applications outweigh them. */
function rankTerms(terms: Map<string, { term: string; weight: number }>, pinned: string[]): { term: string; weight: number }[] {
  const ranked = [...terms.values()].sort((a, b) => b.weight - a.weight || a.term.localeCompare(b.term, "it"));
  const pinnedKeys = new Set(pinned.map((term) => normalizeText(term)));
  const kept = ranked.filter((item) => pinnedKeys.has(normalizeText(item.term)));
  const rest = ranked.filter((item) => !pinnedKeys.has(normalizeText(item.term)));
  return [...kept, ...rest].slice(0, 12);
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    const key = normalizeText(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function companyMatches(company: string, blocked: string): boolean {
  const left = normalizeText(company);
  const right = normalizeText(blocked);
  if (!left || !right) return false;
  if (containsTerm(left, blocked)) return true;
  const squash = (value: string) => value.replace(/[^a-z0-9]/g, "");
  return squash(right).length >= 4 && squash(left) === squash(right);
}
