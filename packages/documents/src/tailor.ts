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
  projects: { projectId: string; name: string; description: string }[];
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
export function validateTailoredCv(output: TailoredCvOutput & { projects?: TailoredCvOutput["projects"]; projectIds?: string[] }, profile: CandidateProfile): ValidationResult<TailoredCv> {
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
  const projects = selectedProjects(output, profile, issues);
  return { value: { language: output.language, headline: output.headline, summary: output.summary, experiences, skills, projects, projectIds: projects.map((p) => p.projectId) }, issues };
}

function selectedProjects(output: TailoredCvOutput, profile: CandidateProfile, issues: string[]): TailoredCv["projects"] {
  const byId = new Map(profile.projects.map((p) => [p.id, p]));
  const chosen: TailoredCv["projects"] = [];
  const seen = new Set<string>();
  for (const item of output.projects ?? []) {
    const source = byId.get(item.projectId);
    if (!source) {
      issues.push(`Progetto sconosciuto ignorato: ${item.projectId}`);
      continue;
    }
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    chosen.push({ projectId: source.id, name: item.name.trim() || source.name, description: item.description.trim() || source.description });
  }
  for (const id of output.projectIds ?? []) {
    const source = byId.get(id);
    if (!source) {
      issues.push(`Progetto sconosciuto ignorato: ${id}`);
      continue;
    }
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    chosen.push({ projectId: source.id, name: source.name, description: source.description });
  }
  return chosen;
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
    projects: [],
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
  const education = profile.education.map((e) => ({ degree: e.degree, field: e.field, institution: e.institution, period: [e.start, e.end].filter(Boolean).join(" – ") }));
  const certifications = profile.certifications.map(({ name, issuer, year }) => ({ name, issuer, year }));
  const languages = profile.languages.map((l) => ({ name: l.name, level: l.level }));
  const byProject = new Map(profile.projects.map((p) => [p.id, p]));
  const selected = cv.projects?.length
    ? cv.projects
    : (cv.projectIds ?? []).flatMap((id) => {
        const source = byProject.get(id);
        return source ? [{ projectId: source.id, name: source.name, description: source.description }] : [];
      });
  const projects = selected.flatMap((item) => {
    const source = byProject.get(item.projectId);
    if (!source) return [];
    return [{ name: item.name.trim() || source.name, description: item.description.trim() || source.description }];
  });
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
    education,
    languages,
    languagesText: languages.map((l) => `${l.name} (${l.level})`).join(" · "),
    certifications,
    projects,
    ...sectionLabels(cv.language, { projects: projects.length > 0, formation: education.length > 0 || certifications.length > 0, languages: languages.length > 0 }),
  };
}

const SECTION_LABELS = {
  it: {
    profileHeading: "Profilo professionale",
    skillsHeading: "Competenze principali",
    experienceHeading: "Esperienza professionale",
    projectsIntro: "Progetti selezionati",
    formationIntro: "Formazione e certificazioni",
    languagesIntro: "Lingue",
  },
  en: {
    profileHeading: "Professional profile",
    skillsHeading: "Core skills",
    experienceHeading: "Professional experience",
    projectsIntro: "Selected projects",
    formationIntro: "Education and certifications",
    languagesIntro: "Languages",
  },
} as const;

function sectionLabels(language: string, present: { projects: boolean; formation: boolean; languages: boolean }) {
  const labels = language === "it" ? SECTION_LABELS.it : SECTION_LABELS.en;
  return {
    language: language === "it" ? ("it" as const) : ("en" as const),
    profileHeading: labels.profileHeading,
    skillsHeading: labels.skillsHeading,
    experienceHeading: labels.experienceHeading,
    projectsIntro: present.projects ? labels.projectsIntro : "",
    formationIntro: present.formation ? labels.formationIntro : "",
    languagesIntro: present.languages ? labels.languagesIntro : "",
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
