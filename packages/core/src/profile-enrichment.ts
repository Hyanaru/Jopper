import { newId, nowIso, type CandidateProfile } from "@jopper/domain";
import type { JopperContext } from "./context";
import { withIds } from "./profile-service";
import { evaluateAndStore } from "./fit-service";

export interface AcceptOmissionInput {
  jobId: string;
  requirementId: string;
  experienceId: string;
  /** Impersonal fact text the user confirmed (may edit the draft). */
  text: string;
  metrics?: string;
  skills?: string[];
  /** When true, re-run fit after saving. Default true. */
  reevaluate?: boolean;
}

export interface AcceptOmissionResult {
  profileVersion: number;
  vaultDocumentId: string;
  achievementId: string;
  fitDecision?: string;
}

/**
 * Persists a user-confirmed fact: vault note + achievement on the chosen experience, then optional re-fit.
 * Never invents content — only stores what the user submitted.
 */
export async function acceptOmittedEvidence(ctx: JopperContext, input: AcceptOmissionInput): Promise<AcceptOmissionResult> {
  const text = input.text.replace(/\s+/g, " ").trim();
  if (!text) throw new Error("Scrivi il fatto da aggiungere");
  if (/^(Progetta|Guida|Implementa|Mantiene|Coordina|Sviluppa|Gestisce)\b/i.test(text)) {
    throw new Error("Usa il registro impersonale (es. «Gestione della commessa…»), non la terza persona");
  }
  const { profile } = ctx.profile();
  const experience = profile.experiences.find((e) => e.id === input.experienceId);
  if (!experience) throw new Error("Esperienza non trovata nel profilo");
  const job = ctx.store.jobs.get(input.jobId);
  if (!job) throw new Error("Offerta non trovata");

  const achievementId = newId("ach");
  const nextSkills = [...new Set([...(input.skills ?? []).map((s) => s.trim()).filter(Boolean)])];

  const updated: CandidateProfile = withIds({
    ...profile,
    experiences: profile.experiences.map((e) =>
      e.id === experience.id
        ? {
            ...e,
            achievements: [
              ...e.achievements,
              {
                id: achievementId,
                text,
                metrics: (input.metrics ?? "").trim(),
                skills: nextSkills,
              },
            ],
            skills: [...new Set([...e.skills, ...nextSkills])],
          }
        : e,
    ),
    skills: mergeProfileSkills(profile, nextSkills),
  });

  const note = [
    `# Nota da fit · ${job.company}`,
    "",
    `- Offerta: ${job.title} (${job.company})`,
    `- Requisito: ${input.requirementId}`,
    `- Esperienza: ${experience.title} @ ${experience.company}`,
    `- Salvato: ${nowIso()}`,
    "",
    text,
    input.metrics?.trim() ? `Metriche: ${input.metrics.trim()}` : "",
    nextSkills.length ? `Skill: ${nextSkills.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const slug = `${job.company}-${experience.company}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const vaultDoc = await ctx.vault.import(`fit-nota-${slug || "esperienza"}.md`, Buffer.from(note, "utf8"), "experience_notes");
  const saved = ctx.store.profile.save(updated, `Fit: aggiunto fatto su ${experience.company}`);
  ctx.store.audit.record({
    actor: "user",
    action: "profile.omission_accepted",
    entityType: "job",
    entityId: input.jobId,
    details: { requirementId: input.requirementId, experienceId: experience.id, achievementId, vaultDocumentId: vaultDoc.id },
  });

  let fitDecision: string | undefined;
  if (input.reevaluate !== false) {
    const report = await evaluateAndStore(ctx, input.jobId);
    fitDecision = report.decision;
  }

  return { profileVersion: saved.version, vaultDocumentId: vaultDoc.id, achievementId, fitDecision };
}

function mergeProfileSkills(profile: CandidateProfile, names: string[]) {
  const existing = new Map(profile.skills.map((s) => [s.name.toLowerCase(), s]));
  for (const name of names) {
    const key = name.toLowerCase();
    if (!existing.has(key)) existing.set(key, { name, level: "intermediate", aliases: [] });
  }
  return [...existing.values()];
}
