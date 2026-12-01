import type { CandidateProfile } from "./profile";

export type EvidenceKind = "achievement" | "experience" | "project" | "education" | "certification" | "skill";

/** A verifiable fact about the candidate. Every generated claim must point to at least one evidence id. */
export interface Evidence {
  id: string;
  kind: EvidenceKind;
  text: string;
  skills: string[];
  /** Experience/project id the evidence belongs to. */
  sourceId: string;
  hasMetrics: boolean;
  industry?: string;
}

export function buildEvidenceIndex(profile: CandidateProfile): Evidence[] {
  const items: Evidence[] = [];
  for (const exp of profile.experiences) {
    items.push({
      id: exp.id,
      kind: "experience",
      text: `${exp.title} @ ${exp.company} (${exp.start} - ${exp.end ?? "present"}). ${exp.description}`.trim(),
      skills: exp.skills,
      sourceId: exp.id,
      hasMetrics: false,
      industry: exp.industry || undefined,
    });
    for (const ach of exp.achievements) {
      items.push({
        id: ach.id,
        kind: "achievement",
        text: ach.metrics && !ach.text.includes(ach.metrics) ? `${ach.text} — ${ach.metrics}` : ach.text,
        skills: [...ach.skills, ...exp.skills],
        sourceId: exp.id,
        hasMetrics: Boolean(ach.metrics) || /\d/.test(ach.text),
        industry: exp.industry || undefined,
      });
    }
  }
  for (const project of profile.projects) {
    items.push({
      id: project.id,
      kind: "project",
      text: `${project.name}: ${project.description}`,
      skills: project.skills,
      sourceId: project.id,
      hasMetrics: /\d/.test(project.description),
    });
  }
  for (const edu of profile.education) {
    items.push({
      id: edu.id,
      kind: "education",
      text: `${edu.degree} ${edu.field} — ${edu.institution} ${edu.notes}`.trim(),
      skills: [],
      sourceId: edu.id,
      hasMetrics: false,
    });
  }
  for (const cert of profile.certifications) {
    items.push({
      id: cert.id,
      kind: "certification",
      text: `${cert.name} ${cert.issuer} ${cert.year}`.trim(),
      skills: [],
      sourceId: cert.id,
      hasMetrics: false,
    });
  }
  for (const skill of profile.skills) {
    items.push({
      id: `skill:${skill.name.toLowerCase()}`,
      kind: "skill",
      text: `${skill.name} (${skill.level}${skill.years ? `, ${skill.years}y` : ""})`,
      skills: [skill.name, ...skill.aliases],
      sourceId: `skill:${skill.name.toLowerCase()}`,
      hasMetrics: false,
    });
  }
  return items;
}
