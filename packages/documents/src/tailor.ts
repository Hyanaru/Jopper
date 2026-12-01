import type { TailoredCvOutput } from "@jopper/ai";
import { buildEvidenceIndex, normalizeText, tokenize, type CandidateProfile, type FitReport, type Job } from "@jopper/domain";
import type { CvTemplateData } from "./template";

/** Validated, evidence-backed CV content. This (not free text) is what gets stored and rendered. */
export interface TailoredCv {
  language: string;
  headline: string;
  summary: string;
  experiences: { experienceId: string; bullets: { text: string; evidenceIds: string[] }[] }[];
  skills: string[];
  projectIds: string[];
}

export interface ValidationResult<T> {
  value: T;
  issues: string[];
}

/**
 * Enforces the no-invention rule on AI output: unknown experiences are dropped, bullets must cite evidence
 * belonging to their experience, and skills must exist in the profile.
 */
export function validateTailoredCv(output: TailoredCvOutput, profile: CandidateProfile): ValidationResult<TailoredCv> {
  const issues: string[] = [];
  const evidence = buildEvidenceIndex(profile);
  const bySource = new Map<string, Set<string>>();
  for (const e of evidence) {
    if (!bySource.has(e.sourceId)) bySource.set(e.sourceId, new Set());
    bySource.get(e.sourceId)!.add(e.id);
  }
  const skillNames = new Map<string, string>();
  for (const s of profile.skills) {
    skillNames.set(normalizeText(s.name), s.name);
    for (const a of s.aliases) skillNames.set(normalizeText(a), s.name);
  }
  for (const exp of profile.experiences) for (const s of [...exp.skills, ...exp.achievements.flatMap((a) => a.skills)]) skillNames.set(normalizeText(s), skillNames.get(normalizeText(s)) ?? s);

  const experiences: TailoredCv["experiences"] = [];
  for (const exp of output.experiences) {
    const allowed = bySource.get(exp.experienceId);
    if (!allowed || !profile.experiences.some((e) => e.id === exp.experienceId)) {
      issues.push(`Esperienza sconosciuta ignorata: ${exp.experienceId}`);
      continue;
    }
    const bullets = exp.bullets.flatMap((b) => {
      const ids = b.evidenceIds.filter((id) => allowed.has(id));
      if (ids.length === 0) {
        issues.push(`Bullet senza evidenza valida rimosso: "${b.text.slice(0, 80)}"`);
        return [];
      }
      return [{ text: b.text.trim(), evidenceIds: ids }];
    });
    experiences.push({ experienceId: exp.experienceId, bullets });
  }
  // Experiences the model omitted stay in the CV (dates must not have holes), just without bullets.
  for (const exp of profile.experiences) {
    if (!experiences.some((e) => e.experienceId === exp.id)) experiences.push({ experienceId: exp.id, bullets: [] });
  }
  experiences.sort((a, b) => profile.experiences.findIndex((e) => e.id === a.experienceId) - profile.experiences.findIndex((e) => e.id === b.experienceId));

  const skills: string[] = [];
  for (const s of output.skills) {
    const canonical = skillNames.get(normalizeText(s));
    if (!canonical) issues.push(`Skill non presente nel profilo rimossa: ${s}`);
    else if (!skills.includes(canonical)) skills.push(canonical);
  }
  const projectIds = output.projectIds.filter((id) => profile.projects.some((p) => p.id === id));
  return { value: { language: output.language, headline: output.headline, summary: output.summary, experiences, skills, projectIds }, issues };
}

/** Deterministic tailoring used without AI: ranks existing achievements against the job requirements. */
export function heuristicTailoredCv(profile: CandidateProfile, job: Job, report: FitReport | null, language: string): TailoredCv {
  const reqText = (report?.requirements.map((r) => r.text).join(" ") ?? "") + " " + job.description.slice(0, 4000);
  const reqTokens = new Set(tokenize(reqText));
  const relevance = (text: string, skills: string[]) =>
    tokenize(text).filter((t) => reqTokens.has(t)).length + skills.filter((s) => reqTokens.has(normalizeText(s))).length * 2;
  const desc = normalizeText(job.description);
  return {
    language,
    headline: profile.headline,
    summary: profile.summary,
    experiences: profile.experiences.map((exp) => ({
      experienceId: exp.id,
      bullets: [...exp.achievements]
        .sort((a, b) => relevance(b.text, b.skills) - relevance(a.text, a.skills))
        .slice(0, 4)
        .map((a) => ({ text: a.metrics && !/\d/.test(a.text) ? `${a.text} (${a.metrics})` : a.text, evidenceIds: [a.id] })),
    })),
    skills: [...profile.skills].sort((a, b) => Number(desc.includes(normalizeText(b.name))) - Number(desc.includes(normalizeText(a.name)))).map((s) => s.name).slice(0, 20),
    projectIds: [],
  };
}

const PRESENT: Record<string, string> = { it: "oggi", en: "Present", de: "heute", fr: "aujourd'hui", es: "actualidad" };

export function formatPeriod(start: string, end: string | null, language: string): string {
  const fmt = (v: string) => {
    const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(v);
    return m ? (m[2] ? `${m[2].padStart(2, "0")}/${m[1]}` : m[1]!) : v;
  };
  if (!start) return "";
  return `${fmt(start)} – ${end ? fmt(end) : (PRESENT[language] ?? PRESENT.en)}`;
}

/** Merges validated content with facts taken verbatim from the profile (companies, titles, dates, contacts). */
export function buildCvTemplateData(profile: CandidateProfile, cv: TailoredCv, job: Job): CvTemplateData {
  const id = profile.identity;
  return {
    fullName: id.fullName,
    headline: cv.headline || profile.headline,
    email: id.email,
    phone: id.phone,
    location: [id.city, id.country].filter(Boolean).join(", "),
    linkedin: id.linkedinUrl.replace(/^https?:\/\/(www\.)?/, ""),
    github: id.githubUrl.replace(/^https?:\/\/(www\.)?/, ""),
    website: id.websiteUrl.replace(/^https?:\/\//, ""),
    summary: cv.summary || profile.summary,
    targetRole: job.title,
    targetCompany: job.company,
    experiences: cv.experiences.flatMap((item) => {
      const exp = profile.experiences.find((e) => e.id === item.experienceId);
      if (!exp) return [];
      return [{ title: exp.title, company: exp.company, location: exp.location, period: formatPeriod(exp.start, exp.end, cv.language), bullets: item.bullets.map((b) => ({ text: b.text })) }];
    }),
    skills: cv.skills.join(" · "),
    skillList: cv.skills.map((name) => ({ name })),
    education: profile.education.map((e) => ({ degree: e.degree, field: e.field, institution: e.institution, period: [e.start, e.end].filter(Boolean).join(" – ") })),
    languages: profile.languages.map((l) => ({ name: l.name, level: l.level })),
    languagesText: profile.languages.map((l) => `${l.name} (${l.level})`).join(" · "),
    certifications: profile.certifications.map(({ name, issuer, year }) => ({ name, issuer, year })),
    projects: profile.projects.filter((p) => cv.projectIds.includes(p.id)).map((p) => ({ name: p.name, description: p.description })),
  };
}

export function cvToMarkdown(data: CvTemplateData): string {
  const lines = [`# ${data.fullName}`, data.headline, [data.location, data.email, data.phone, data.linkedin].filter(Boolean).join(" · "), "", data.summary, ""];
  for (const exp of data.experiences) {
    lines.push(`## ${exp.title} — ${exp.company}`, `${exp.period}${exp.location ? ` · ${exp.location}` : ""}`);
    for (const b of exp.bullets) lines.push(`- ${b.text}`);
    lines.push("");
  }
  if (data.skills) lines.push("## Skills", data.skills, "");
  if (data.education.length) lines.push("## Education", ...data.education.map((e) => `- ${e.degree} ${e.field} — ${e.institution} ${e.period}`), "");
  if (data.languagesText) lines.push("## Languages", data.languagesText);
  return lines.join("\n");
}
