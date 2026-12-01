import { normalizeText, type CandidateProfile, type HardFilterResult, type Job, type Salary } from "@jopper/domain";
import { detectSeniorityFromTitle, seniorityIndex } from "./seniority";

const WORK_AUTH_PATTERNS: { country: string; aliases: string[]; re: RegExp }[] = [
  { country: "US", aliases: ["us", "usa", "united states", "stati uniti"], re: /(authori[sz]ed|eligible|legally able) to work in the (us|u\.s\.|united states)/i },
  { country: "UK", aliases: ["uk", "united kingdom", "regno unito", "gb"], re: /(right|authori[sz]ed|eligible) to work in the (uk|united kingdom)/i },
  { country: "CA", aliases: ["ca", "canada"], re: /(authori[sz]ed|eligible) to work in canada/i },
  { country: "EU", aliases: ["eu", "european union", "unione europea", "it", "italy", "italia"], re: /(eu work permit|authori[sz]ed to work in the (eu|european union))/i },
];

export function annualize(salary: Salary | undefined): { min?: number; max?: number } | null {
  if (!salary) return null;
  const factor = { year: 1, month: 12, day: 220, hour: 1760 }[salary.period];
  return { min: salary.min ? salary.min * factor : undefined, max: salary.max ? salary.max * factor : undefined };
}

/** Deterministic, configurable deal-breakers. Runs before (and independently of) any AI call. */
export function hardFilter(job: Job, profile: CandidateProfile): HardFilterResult {
  const c = profile.preferences.constraints;
  const failures: HardFilterResult["failures"] = [];
  const company = normalizeText(job.company);

  if (c.excludedCompanies.some((x) => normalizeText(x) && company.includes(normalizeText(x)))) {
    failures.push({ rule: "excluded_company", detail: `${job.company} è nella lista delle aziende escluse` });
  }

  if (job.remote !== "unknown" && !c.acceptedRemotePolicies.includes(job.remote)) {
    failures.push({ rule: "remote_policy", detail: `Modalità "${job.remote}" non accettata` });
  }

  if ((job.remote === "hybrid" || job.remote === "onsite") && c.allowedLocations.length && job.location && !profile.preferences.relocation) {
    const loc = normalizeText(job.location);
    if (!c.allowedLocations.some((l) => loc.includes(normalizeText(l)))) {
      failures.push({ rule: "location", detail: `${job.location} non è tra le località ammesse` });
    }
  }

  if (c.minSalary) {
    const annual = annualize(job.salary);
    const top = annual?.max ?? annual?.min;
    if (top && job.salary?.currency === c.minSalary.currency && top < c.minSalary.amount) {
      failures.push({ rule: "salary", detail: `Retribuzione massima ${Math.round(top)} ${c.minSalary.currency} sotto la soglia ${c.minSalary.amount}` });
    }
  }

  const jobSeniority = detectSeniorityFromTitle(job.title);
  if (jobSeniority && c.minSeniority && seniorityIndex(jobSeniority) < seniorityIndex(c.minSeniority)) {
    failures.push({ rule: "seniority_min", detail: `Ruolo ${jobSeniority}, minimo richiesto ${c.minSeniority}` });
  }
  if (jobSeniority && c.maxSeniority && seniorityIndex(jobSeniority) > seniorityIndex(c.maxSeniority)) {
    failures.push({ rule: "seniority_max", detail: `Ruolo ${jobSeniority}, massimo ${c.maxSeniority}` });
  }

  if (c.workAuthorizationCountries.length) {
    const allowed = c.workAuthorizationCountries.map((x) => x.toLowerCase());
    for (const pattern of WORK_AUTH_PATTERNS) {
      if (pattern.re.test(job.description) && !pattern.aliases.some((a) => allowed.includes(a))) {
        failures.push({ rule: "work_authorization", detail: `Richiesta autorizzazione al lavoro in ${pattern.country}` });
      }
    }
  }

  return { passed: failures.length === 0, failures };
}
