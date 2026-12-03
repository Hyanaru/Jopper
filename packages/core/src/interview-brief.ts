import { interviewBriefPrompt, type InterviewNarrativeOutput } from "@jopper/ai";
import {
  buildEvidenceIndex,
  newId,
  nowIso,
  type CandidateProfile,
  type Coverage,
  type FitReport,
  type InterviewBrief,
  type InterviewLink,
  type InterviewTopic,
  type Job,
  type PositionAxis,
  type SkillGauge,
} from "@jopper/domain";
import type { JopperContext } from "./context";

const LEVEL = { basic: 0.35, intermediate: 0.55, advanced: 0.78, expert: 0.95 } as const;
const SENIORITY_SCORE: Record<string, number> = {
  intern: 0.2,
  junior: 0.35,
  mid: 0.52,
  senior: 0.72,
  lead: 0.84,
  principal: 0.92,
  executive: 0.96,
};
/** Solid level to hold in the interview. The chart compares the current fit with this line. */
const INTERVIEW_BAR = 0.8;
/** Below this gap the skill is close enough to the role and is not flagged. */
const SHARPEN_GAP = 0.22;

export function skillNeedsWork(skill: { role: number; you: number }): boolean {
  return skill.role - skill.you >= SHARPEN_GAP;
}

export interface InterviewMaterial {
  applicationId: string;
  job: Job;
  profile: CandidateProfile;
  fit: FitReport | null;
}

export function buildLocalInterviewBrief(input: InterviewMaterial): InterviewBrief {
  const topics = topicsFrom(input);
  const skills = skillsFrom(input, topics);
  const position = positionFrom(input, skills);
  const sharpen = skills.filter(skillNeedsWork).slice(0, 3);
  const where = [input.job.company, input.job.location].filter(Boolean).join(", ");
  let summary = `${input.job.title}${where ? ` — ${where}` : ""}.`;
  if (input.fit?.rationale) summary += ` ${humanize(input.fit.rationale)}`;
  const focus = sharpen.length
    ? `Prima del colloquio chiudi lo scarto su ${sharpen.map((skill) => skill.name).join(", ")}.`
    : "I punti mappati sono in linea. Prepara due episodi con un risultato misurabile.";

  return {
    id: `local_${input.applicationId}`,
    applicationId: input.applicationId,
    summary: summary.trim(),
    focus,
    topics,
    skills,
    position,
    source: "local",
    aiProvider: null,
    createdAt: nowIso(),
  };
}

export async function prepareInterviewBrief(ctx: JopperContext, applicationId: string): Promise<InterviewBrief> {
  const material = loadMaterial(ctx, applicationId);
  const local = buildLocalInterviewBrief(material);
  const gateway = ctx.gateway();
  if (!gateway.available) {
    const saved = persist(ctx, { ...local, id: newId("ivw"), createdAt: nowIso() });
    return saved;
  }
  const narrative = await gateway.run(interviewBriefPrompt, {
    job: {
      title: material.job.title,
      company: material.job.company,
      location: material.job.location,
      description: material.job.description.slice(0, 8_000),
    },
    requirements: (material.fit?.requirements ?? []).slice(0, 20).map((requirement) => ({
      text: requirement.text,
      importance: requirement.importance,
      coverage: material.fit?.matches.find((match) => match.requirementId === requirement.id)?.coverage ?? "unknown",
      note: material.fit?.matches.find((match) => match.requirementId === requirement.id)?.note ?? "",
    })),
    experiences: catalog(material.profile).map((label) => ({
      label,
      text: textForLabel(material.profile, label).slice(0, 400),
      skills: skillsForLabel(material.profile, label),
    })),
    draft: {
      summary: local.summary,
      topics: local.topics.map((topic) => ({ title: topic.title, why: topic.why, links: topic.links.map((link) => link.label) })),
    },
  });
  return persist(ctx, mergeNarrative(local, narrative.output, narrative.provider, catalog(material.profile)));
}

function loadMaterial(ctx: JopperContext, applicationId: string): InterviewMaterial {
  const app = ctx.store.applications.get(applicationId);
  if (!app) throw new Error("Candidatura non trovata");
  if (app.status !== "interview") throw new Error("La preparazione è disponibile quando la candidatura è in colloquio");
  const job = ctx.store.jobs.get(app.jobId);
  if (!job) throw new Error("Offerta non trovata");
  return { applicationId, job, profile: ctx.profile().profile, fit: ctx.store.fitReports.latestForJob(job.id) };
}

function persist(ctx: JopperContext, brief: InterviewBrief): InterviewBrief {
  ctx.store.interviewBriefs.save(brief);
  return brief;
}

function mergeNarrative(local: InterviewBrief, narrative: InterviewNarrativeOutput, provider: string, labels: string[]): InterviewBrief {
  const topics: InterviewTopic[] = narrative.topics.slice(0, 8).map((topic, index) => {
    const previous = local.topics.find((item) => sameLabel(item.title, topic.title)) ?? local.topics[index];
    const links = topic.links
      .map((link) => {
        const canonical = labels.find((label) => sameLabel(label, link.label));
        return canonical && link.bridge.trim() ? { label: canonical, bridge: link.bridge.trim() } : null;
      })
      .filter((link): link is InterviewLink => Boolean(link))
      .slice(0, 3);
    return {
      id: `topic_${index}`,
      title: topic.title.trim() || previous?.title || "Argomento",
      why: topic.why.trim() || previous?.why || "",
      review: topic.review.map((item) => item.trim()).filter(Boolean).slice(0, 4).length
        ? topic.review.map((item) => item.trim()).filter(Boolean).slice(0, 4)
        : (previous?.review ?? []),
      links: links.length ? links : (previous?.links ?? []),
      priority: topic.priority,
    };
  });
  return {
    ...local,
    id: newId("ivw"),
    summary: narrative.summary.trim() || local.summary,
    focus: narrative.focus.trim() || local.focus,
    topics: topics.length ? topics : local.topics,
    source: "ai",
    aiProvider: provider,
    createdAt: nowIso(),
  };
}

function topicsFrom(input: InterviewMaterial): InterviewTopic[] {
  const evidence = buildEvidenceIndex(input.profile);
  const byId = new Map(evidence.map((item) => [item.id, item]));
  if (input.fit && input.fit.requirements.length) {
    const ranked = input.fit.requirements
      .map((requirement) => {
        const match = input.fit?.matches.find((item) => item.requirementId === requirement.id);
        const gap = input.fit?.gaps.find((item) => item.requirementId === requirement.id);
        const coverage = match?.coverage ?? "gap";
        const weight = coverage === "gap" ? 0 : coverage === "partial" ? 1 : requirement.importance === "must" ? 2 : 3;
        return { requirement, match, gap, coverage, weight };
      })
      .sort((a, b) => a.weight - b.weight)
      .slice(0, 7);
    return ranked.map((item, index) => {
      const evidenceIds = [...(item.match?.evidenceIds ?? []), ...(item.gap?.transferFrom ?? [])];
      const links = linksFromEvidence(input.profile, byId, evidenceIds, item.match?.note || item.gap?.rationale || "");
      const fallback = links.length ? links : linksFromSkills(input.profile, item.requirement.text);
      return {
        id: `topic_${index}`,
        title: clip(item.requirement.text, 80),
        why: humanize(item.gap?.rationale || (item.coverage === "covered" ? "È un punto che la posizione chiede e che puoi raccontare con un esempio." : "La posizione lo cita e nel profilo non è ancora esplicito.")),
        review: reviewFor(item.requirement.text, item.coverage, item.gap?.learningPlan ?? "").map(humanize),
        links: fallback.slice(0, 3),
        priority: item.coverage === "gap" || item.gap?.classification === "blocking" ? "alta" : item.coverage === "partial" ? "media" : "bassa",
      };
    });
  }
  const mentioned = input.profile.skills.filter((skill) => mentions(input.job.description, skill.name)).slice(0, 6);
  const seeds = mentioned.length ? mentioned.map((skill) => skill.name) : input.job.tags.slice(0, 4);
  if (!seeds.length) {
    return [
      {
        id: "topic_0",
        title: "Il ruolo, con parole tue",
        why: "Senza un fit report la mappa parte dall'annuncio e dalle esperienze più recenti.",
        review: ["Segna 5 domande che ti farebbero su questa descrizione", "Prepara due episodi con un risultato misurabile"],
        links: recentExperiences(input.profile),
        priority: "media",
      },
    ];
  }
  return seeds.map((name, index) => ({
    id: `topic_${index}`,
    title: name,
    why: `${input.job.title} cita ${name}.`,
    review: reviewFor(name, "partial", ""),
    links: linksFromSkills(input.profile, name).slice(0, 3),
    priority: "media" as const,
  }));
}

function skillsFrom(input: InterviewMaterial, topics: InterviewTopic[]): SkillGauge[] {
  const rows: SkillGauge[] = [];
  const push = (name: string, role: number, you: number) => {
    const clean = clip(name, 42);
    if (!clean || rows.some((row) => sameLabel(row.name, clean))) return;
    rows.push({ name: clean, role: clamp(role), you: clamp(you) });
  };
  if (input.fit) {
    for (const requirement of input.fit.requirements) {
      if (requirement.category !== "skill" && requirement.category !== "language" && requirement.category !== "domain") continue;
      const coverage = input.fit.matches.find((match) => match.requirementId === requirement.id)?.coverage ?? "gap";
      push(requirement.text, roleScore(requirement.importance, requirement.minYears), youScore(input.profile, requirement.text, coverage));
    }
  }
  if (!rows.length) {
    for (const topic of topics) push(topic.title, topic.priority === "alta" ? 0.88 : 0.7, youScore(input.profile, topic.title, null));
    for (const skill of input.profile.skills) {
      if (!mentions(input.job.description, skill.name)) continue;
      push(skill.name, 0.8, LEVEL[skill.level]);
    }
  }
  return rows.sort((a, b) => b.role - b.you - (a.role - a.you)).slice(0, 8);
}

function positionFrom(input: InterviewMaterial, skills: SkillGauge[]): PositionAxis[] {
  const fit = input.fit?.scores;
  const skillYou = fit?.skills ?? average(skills.map((skill) => skill.you)) ?? 0.4;
  const impactYou =
    fit?.impact ??
    (input.profile.experiences.some((experience) => experience.achievements.some((item) => item.metrics || /\d/.test(item.text))) ? 0.7 : 0.35);
  const domainYou =
    fit?.domain ??
    (input.profile.experiences.some((experience) => experience.industry && mentions(`${input.job.title} ${input.job.description}`, experience.industry)) ? 0.78 : 0.42);
  const seniorityYou = fit?.seniority ?? SENIORITY_SCORE[input.profile.currentSeniority ?? "mid"] ?? 0.5;
  const preferencesYou = fit?.preferences ?? (remoteFits(input) ? 0.8 : 0.45);
  return [
    { name: "Competenze", role: INTERVIEW_BAR, you: clamp(skillYou) },
    { name: "Impatto", role: INTERVIEW_BAR, you: clamp(impactYou) },
    { name: "Dominio", role: INTERVIEW_BAR, you: clamp(domainYou) },
    { name: "Seniority", role: INTERVIEW_BAR, you: clamp(seniorityYou) },
    { name: "Preferenze", role: 0.75, you: clamp(preferencesYou) },
  ];
}

function linksFromEvidence(
  profile: CandidateProfile,
  byId: Map<string, { sourceId: string; text: string }>,
  evidenceIds: string[],
  note: string,
): InterviewLink[] {
  const seen = new Set<string>();
  const links: InterviewLink[] = [];
  for (const id of evidenceIds) {
    const item = byId.get(id);
    if (!item || seen.has(item.sourceId)) continue;
    seen.add(item.sourceId);
    const label = labelForSource(profile, item.sourceId);
    if (!label) continue;
    links.push({ label, bridge: humanize(note || `Parti da questo episodio: ${clip(item.text, 180)}`) });
  }
  return links;
}

function linksFromSkills(profile: CandidateProfile, text: string): InterviewLink[] {
  const links: InterviewLink[] = [];
  for (const experience of profile.experiences) {
    const hit = experience.skills.some((skill) => mentions(text, skill) || mentions(skill, text)) || mentions(experience.description, text);
    if (!hit) continue;
    const achievement = experience.achievements.find((item) => item.skills.some((skill) => mentions(text, skill) || mentions(skill, text)));
    links.push({
      label: `${experience.title} · ${experience.company}`,
      bridge: achievement ? clip(achievement.text, 180) : `Lo hai usato come ${experience.title} in ${experience.company}.`,
    });
  }
  return links.slice(0, 3);
}

function recentExperiences(profile: CandidateProfile): InterviewLink[] {
  return [...profile.experiences]
    .sort((a, b) => b.start.localeCompare(a.start))
    .slice(0, 2)
    .map((experience) => ({
      label: `${experience.title} · ${experience.company}`,
      bridge: experience.achievements[0]?.text
        ? clip(experience.achievements[0].text, 180)
        : clip(experience.description, 180) || `Racconta cosa facevi come ${experience.title}.`,
    }));
}

function reviewFor(title: string, coverage: Coverage | "gap", learningPlan: string): string[] {
  const fromPlan = learningPlan
    .split(/\n|•/g)
    .map((line) => line.replace(/^[-–]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 3);
  if (fromPlan.length) return fromPlan;
  if (coverage === "covered") return [`Scegli un esempio con un numero su «${clip(title, 60)}»: contesto, azione, risultato`];
  if (coverage === "partial") return [`Prepara il passaggio da quello che hai già fatto a «${clip(title, 60)}»`, "Tieni pronta una frase su cosa ti manca ancora"];
  return [`Ripassa i concetti base di «${clip(title, 60)}»`, "Prepara un mini esempio, anche piccolo, da raccontare in due minuti"];
}

function catalog(profile: CandidateProfile): string[] {
  return [
    ...profile.experiences.map((experience) => `${experience.title} · ${experience.company}`),
    ...profile.projects.map((project) => project.name),
    ...profile.education.map((item) => `${item.degree} ${item.field} · ${item.institution}`.replace(/\s+/g, " ").trim()),
  ].filter((label) => label.replace(/[·.\s]/g, "").length > 0);
}

function textForLabel(profile: CandidateProfile, label: string): string {
  const experience = profile.experiences.find((item) => sameLabel(`${item.title} · ${item.company}`, label));
  if (experience) return `${experience.description} ${experience.achievements.map((item) => item.text).join(" ")}`.trim();
  const project = profile.projects.find((item) => sameLabel(item.name, label));
  if (project) return project.description;
  return "";
}

function skillsForLabel(profile: CandidateProfile, label: string): string[] {
  const experience = profile.experiences.find((item) => sameLabel(`${item.title} · ${item.company}`, label));
  if (experience) return experience.skills;
  const project = profile.projects.find((item) => sameLabel(item.name, label));
  return project?.skills ?? [];
}

function labelForSource(profile: CandidateProfile, sourceId: string): string | null {
  const experience = profile.experiences.find((item) => item.id === sourceId);
  if (experience) return `${experience.title} · ${experience.company}`;
  const project = profile.projects.find((item) => item.id === sourceId);
  if (project) return project.name;
  const education = profile.education.find((item) => item.id === sourceId);
  if (education) return `${education.degree} ${education.field} · ${education.institution}`.replace(/\s+/g, " ").trim();
  return null;
}

function youScore(profile: CandidateProfile, text: string, coverage: Coverage | null): number {
  const skill = profile.skills.find((item) => mentions(text, item.name) || mentions(item.name, text) || item.aliases.some((alias) => mentions(text, alias)));
  const fromLevel = skill ? LEVEL[skill.level] : null;
  if (coverage === "covered") return Math.max(fromLevel ?? 0.72, 0.72);
  if (coverage === "partial") return Math.min(fromLevel ?? 0.48, 0.62);
  if (coverage === "gap") return Math.min(fromLevel ?? 0.16, 0.4);
  return fromLevel ?? 0.2;
}

function roleScore(importance: "must" | "nice", minYears?: number): number {
  const base = importance === "must" ? 0.88 : 0.58;
  return minYears && minYears >= 5 ? Math.min(1, base + 0.06) : base;
}

function remoteFits(input: InterviewMaterial): boolean {
  const accepted = input.profile.preferences.constraints.acceptedRemotePolicies;
  if (!accepted.length || input.job.remote === "unknown") return true;
  return accepted.includes(input.job.remote);
}

function mentions(haystack: string, needle: string): boolean {
  const token = norm(needle);
  if (token.length < 2) return false;
  const text = norm(haystack);
  if (token.length <= 3) return new RegExp(`(^|[^a-z0-9])${escapeRegExp(token)}([^a-z0-9]|$)`).test(text);
  return text.includes(token);
}

function sameLabel(a: string, b: string): boolean {
  const clean = (value: string) => norm(value).replace(/[^a-z0-9]+/g, " ").trim();
  const left = clean(a);
  const right = clean(b);
  if (!left || !right) return false;
  return left === right || (left.length > 8 && right.length > 8 && (left.includes(right) || right.includes(left)));
}

function norm(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function humanize(value: string): string {
  return value
    .replace(/\bcome\s+req_[a-z0-9]+\s*:/gi, "Stesso ripasso:")
    .replace(/\b(?:stesso\s+)?piano\s+di\s+req_[a-z0-9]+\b/gi, "lo stesso ripasso")
    .replace(/\breq_[a-z0-9]+\b/gi, "quel punto")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function clip(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trim()}…`;
}

function clamp(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
