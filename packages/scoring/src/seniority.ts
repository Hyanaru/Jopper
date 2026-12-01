import { SENIORITY_ORDER, type Seniority } from "@jopper/domain";

export function detectSeniorityFromTitle(title: string): Seniority | undefined {
  const t = title.toLowerCase();
  if (/\b(intern|internship|stage|stagista|tirocini)/.test(t)) return "intern";
  if (/\b(junior|jr\.?|entry[- ]level|graduate|neolaureat)/.test(t)) return "junior";
  if (/\b(principal|staff|distinguished)\b/.test(t)) return "principal";
  if (/\b(head of|director|vp|vice president|chief|cto|cio)\b/.test(t)) return "executive";
  if (/\b(lead|manager|team lead|tech lead|responsabile)\b/.test(t)) return "lead";
  if (/\b(senior|sr\.?|esperto)\b/.test(t)) return "senior";
  if (/\b(mid|medior|intermediate)\b/.test(t)) return "mid";
  return undefined;
}

export function seniorityIndex(value: Seniority): number {
  return SENIORITY_ORDER.indexOf(value);
}

export function requiredYearsFromText(text: string): number | undefined {
  const matches = [...text.matchAll(/(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:years?|yrs?|anni)/gi)].map((m) => Number(m[1]));
  const plausible = matches.filter((n) => n > 0 && n <= 20);
  return plausible.length ? Math.max(...plausible) : undefined;
}
