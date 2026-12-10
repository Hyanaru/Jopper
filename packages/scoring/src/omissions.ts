import type { CandidateProfile, Gap, OmissionHint, Requirement } from "@jopper/domain";
import { newId } from "@jopper/domain";

const LEADISH = /architect|technical lead|tech lead|team lead|engineering manager|delivery|project manager|pmo|product owner|scrum/i;
const PMISH = /project manager|pmo|delivery|commessa|kpi|stakeholder|pianific|budget|gantt|scrum|agile/i;

/**
 * Local fallback when AI is off: ask about omitted adjacent work in lead/architect roles for open gaps.
 */
export function heuristicOmissionHints(
  requirements: Requirement[],
  gaps: Gap[],
  profile: CandidateProfile,
): OmissionHint[] {
  const experiences = [...profile.experiences].sort((a, b) => b.start.localeCompare(a.start));
  const lead = experiences.find((e) => LEADISH.test(e.title)) ?? experiences[0] ?? null;
  const hints: OmissionHint[] = [];
  for (const gap of gaps) {
    if (gap.classification === "learnable_7_days") continue;
    const req = requirements.find((r) => r.id === gap.requirementId);
    if (!req || req.importance !== "must") continue;
    if (!PMISH.test(req.text) && !PMISH.test(gap.rationale) && req.category !== "experience") continue;
    if (!lead) continue;
    const already = [...lead.achievements.map((a) => a.text), lead.description].join(" ");
    if (PMISH.test(already) && /project manager|pmo|delivery manager/i.test(req.text) === false) {
      // Role already mentions adjacent work; still ask if the title itself is missing.
    }
    hints.push({
      id: newId("omit"),
      requirementId: req.id,
      experienceId: lead.id,
      question: `Nel ruolo ${lead.title} @ ${lead.company}, hai svolto anche attività da Project/Delivery Manager (gestione commessa, piano, KPI, stakeholder) anche se non compare nel CV?`,
      draftFact:
        "Gestione della commessa e del piano di delivery, con monitoraggio KPI e coordinamento stakeholder, oltre alle responsabilità tecniche del ruolo.",
      reason: `Il requisito chiede esperienza PM/PMO/Delivery; il percorso documentato è ${lead.title}, dove queste attività spesso convivono ma restano omesse.`,
      skills: ["Project management", "Delivery", "KPI"].filter((s) => !lead.skills.some((x) => x.toLowerCase() === s.toLowerCase())),
    });
  }
  return hints.slice(0, 5);
}
