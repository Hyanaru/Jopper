import { enrichFactPrompt, type FactEnrichmentOutput } from "@jopper/ai";
import { newId, nowIso, type CandidateProfile } from "@jopper/domain";
import type { JopperContext } from "./context";
import { withIds } from "./profile-service";

export interface AcceptOmissionInput {
  jobId: string;
  requirementId: string;
  experienceId: string;
  /** Free text the user confirmed (may be rough notes). */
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
  enriched: boolean;
  primaryFact: string;
  fitDecision?: string;
}

/**
 * Persists a user-confirmed fact: optionally AI-enriches it for a polyvalent vault,
 * writes experience_notes, adds achievement(s) to the profile, then optional re-fit.
 * Never invents content beyond rephrasing and tagging what the user wrote.
 */
export async function acceptOmittedEvidence(ctx: JopperContext, input: AcceptOmissionInput): Promise<AcceptOmissionResult> {
  const rawText = input.text.replace(/\s+/g, " ").trim();
  if (!rawText) throw new Error("Scrivi il fatto da aggiungere");
  const { profile } = ctx.profile();
  const experience = profile.experiences.find((e) => e.id === input.experienceId);
  if (!experience) throw new Error("Esperienza non trovata nel profilo");
  const job = ctx.store.jobs.get(input.jobId);
  if (!job) throw new Error("Offerta non trovata");
  const requirement =
    ctx.store.fitReports.latestForJob(job.id)?.requirements.find((r) => r.id === input.requirementId)?.text ?? input.requirementId;

  const enrichment = await enrichConfirmedFact(ctx, {
    rawText,
    metricsHint: (input.metrics ?? "").trim(),
    skillsHint: (input.skills ?? []).map((s) => s.trim()).filter(Boolean),
    experience,
    job: { title: job.title, company: job.company },
    requirement,
  });

  const achievementId = newId("ach");
  const facts = [enrichment.primaryFact, ...enrichment.additionalFacts].map((f) => f.trim()).filter(Boolean);
  const nextSkills = [...new Set([...enrichment.skills, ...enrichment.capabilityTags].map((s) => s.trim()).filter(Boolean))];

  const updated: CandidateProfile = withIds({
    ...profile,
    experiences: profile.experiences.map((e) =>
      e.id === experience.id
        ? {
            ...e,
            achievements: [
              ...e.achievements,
              ...facts.map((text, index) => ({
                id: index === 0 ? achievementId : newId("ach"),
                text,
                metrics: index === 0 ? enrichment.metrics : "",
                skills: nextSkills,
              })),
            ],
            skills: [...new Set([...e.skills, ...nextSkills])],
          }
        : e,
    ),
    skills: mergeProfileSkills(profile, nextSkills),
  });

  const vaultBody = renderVaultNote({
    job,
    requirement,
    experience,
    rawText,
    enrichment,
  });
  const slug = `${job.company}-${experience.company}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const vaultDoc = await ctx.vault.import(`fit-nota-${slug || "esperienza"}.md`, Buffer.from(vaultBody, "utf8"), "experience_notes");
  const saved = ctx.store.profile.save(updated, `Fit: arricchito vault su ${experience.company}`);
  ctx.store.audit.record({
    actor: "user",
    action: "profile.omission_accepted",
    entityType: "job",
    entityId: input.jobId,
    details: {
      requirementId: input.requirementId,
      experienceId: experience.id,
      achievementId,
      vaultDocumentId: vaultDoc.id,
      enriched: enrichment.source === "ai",
      facts: facts.length,
    },
  });

  let fitDecision: string | undefined;
  if (input.reevaluate !== false) {
    const { evaluateAndStore } = await import("./fit-service");
    const report = await evaluateAndStore(ctx, input.jobId, { keepVisible: true });
    fitDecision = report.decision;
  }

  return {
    profileVersion: saved.version,
    vaultDocumentId: vaultDoc.id,
    achievementId,
    enriched: enrichment.source === "ai",
    primaryFact: enrichment.primaryFact,
    fitDecision,
  };
}

type Enrichment = FactEnrichmentOutput & { source: "ai" | "local" };

async function enrichConfirmedFact(
  ctx: JopperContext,
  args: {
    rawText: string;
    metricsHint: string;
    skillsHint: string[];
    experience: { title: string; company: string; start: string; end: string | null; description: string; achievements: { text: string }[]; skills: string[] };
    job: { title: string; company: string };
    requirement: string;
  },
): Promise<Enrichment> {
  const localPrimary = toImpersonalFallback(args.rawText);
  const local: Enrichment = {
    source: "local",
    primaryFact: localPrimary,
    additionalFacts: [],
    metrics: args.metricsHint,
    skills: args.skillsHint,
    capabilityTags: [],
    vault: {
      summary: localPrimary,
      activities: [localPrimary],
      outcomes: [],
      adaptableTo: [],
    },
    uncertainties: localPrimary !== args.rawText ? ["Registro locale: apertura riformulata in forma impersonale"] : [],
  };

  const gateway = ctx.gateway();
  if (!gateway.available) return local;
  try {
    const { output } = await gateway.run(enrichFactPrompt, {
      rawText: args.rawText,
      metricsHint: args.metricsHint,
      skillsHint: args.skillsHint,
      experience: {
        title: args.experience.title,
        company: args.experience.company,
        period: `${args.experience.start} – ${args.experience.end ?? "present"}`,
        description: args.experience.description.slice(0, 600),
        existingAchievements: args.experience.achievements.map((a) => a.text).slice(0, 8),
        skills: args.experience.skills,
      },
      job: args.job,
      requirement: args.requirement,
    });
    const primaryFact = sanitizeImpersonal(output.primaryFact.trim()) || args.rawText;
    const rejectedPersonal = isPersonalItalianOpening(output.primaryFact.trim());
    return {
      source: "ai",
      primaryFact,
      additionalFacts: uniqueStrings(
        output.additionalFacts.map((f) => sanitizeImpersonal(f.trim())).filter((f) => f && f !== primaryFact),
      ),
      metrics: output.metrics.trim() || args.metricsHint,
      skills: uniqueStrings([...output.skills, ...args.skillsHint]),
      capabilityTags: uniqueStrings(output.capabilityTags),
      vault: {
        summary: output.vault.summary.trim() || primaryFact,
        activities: uniqueStrings(output.vault.activities),
        outcomes: uniqueStrings(output.vault.outcomes),
        adaptableTo: uniqueStrings(output.vault.adaptableTo),
      },
      uncertainties: [
        ...output.uncertainties,
        ...(rejectedPersonal ? ["Registro personale corretto sull'output AI: usato testo compatibile"] : []),
      ],
    };
  } catch {
    return local;
  }
}

function renderVaultNote(args: {
  job: { title: string; company: string };
  requirement: string;
  experience: { title: string; company: string };
  rawText: string;
  enrichment: Enrichment;
}): string {
  const { enrichment } = args;
  const lines = [
    `# Nota da fit · ${args.job.company}`,
    "",
    `- Offerta: ${args.job.title} (${args.job.company})`,
    `- Requisito: ${args.requirement}`,
    `- Esperienza: ${args.experience.title} @ ${args.experience.company}`,
    `- Salvato: ${nowIso()}`,
    `- Elaborazione: ${enrichment.source === "ai" ? "AI (senza invenzione)" : "testo originale"}`,
    "",
    "## Sintesi",
    enrichment.vault.summary,
    "",
    "## Fatto principale (profilo)",
    enrichment.primaryFact,
  ];
  if (enrichment.additionalFacts.length) {
    lines.push("", "## Fatti aggiuntivi", ...enrichment.additionalFacts.map((f) => `- ${f}`));
  }
  if (enrichment.metrics) lines.push("", `## Metriche`, enrichment.metrics);
  if (enrichment.skills.length || enrichment.capabilityTags.length) {
    lines.push("", "## Competenze e capacità trasversali");
    if (enrichment.skills.length) lines.push(`- Skill: ${enrichment.skills.join(", ")}`);
    if (enrichment.capabilityTags.length) lines.push(`- Tag capacità: ${enrichment.capabilityTags.join(", ")}`);
  }
  if (enrichment.vault.activities.length) {
    lines.push("", "## Attività", ...enrichment.vault.activities.map((a) => `- ${a}`));
  }
  if (enrichment.vault.outcomes.length) {
    lines.push("", "## Esiti", ...enrichment.vault.outcomes.map((o) => `- ${o}`));
  }
  if (enrichment.vault.adaptableTo.length) {
    lines.push("", "## Spendibile per figure", ...enrichment.vault.adaptableTo.map((r) => `- ${r}`));
  }
  lines.push("", "## Testo originale dell'utente", args.rawText);
  if (enrichment.uncertainties.length) {
    lines.push("", "## Da verificare", ...enrichment.uncertainties.map((u) => `- ${u}`));
  }
  return lines.join("\n");
}

function mergeProfileSkills(profile: CandidateProfile, names: string[]) {
  const existing = new Map(profile.skills.map((s) => [s.name.toLowerCase(), s]));
  for (const name of names) {
    const key = name.toLowerCase();
    if (!existing.has(key)) existing.set(key, { name, level: "intermediate", aliases: [] });
  }
  return [...existing.values()];
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const clean = value.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

const PERSONAL_IT = /^(Progetta|Guida|Implementa|Mantiene|Coordina|Sviluppa|Gestisce|Dirige|Crea|Definisce)\b/i;

function isPersonalItalianOpening(text: string): boolean {
  return PERSONAL_IT.test(text.trim());
}

/** Prefer the user/original text over a third-person AI rewrite. */
function sanitizeImpersonal(text: string): string {
  if (!text || isPersonalItalianOpening(text)) return "";
  return text;
}

/** Minimal offline rewrite when AI is unavailable — never invents content. */
function toImpersonalFallback(text: string): string {
  const map: [RegExp, string][] = [
    [/^Progetta e mantiene\b/i, "Progettazione e sviluppo"],
    [/^Progetta e implementa\b/i, "Progettazione e sviluppo"],
    [/^Progetta la\b/i, "Progettazione della"],
    [/^Progetta il\b/i, "Progettazione del"],
    [/^Progetta\b/i, "Progettazione di"],
    [/^Implementa la\b/i, "Implementazione della"],
    [/^Implementa il\b/i, "Implementazione del"],
    [/^Implementa\b/i, "Implementazione di"],
    [/^Mantiene\b/i, "Manutenzione di"],
    [/^Coordina\b/i, "Coordinamento di"],
    [/^Sviluppa\b/i, "Sviluppo di"],
    [/^Gestisce la\b/i, "Gestione della"],
    [/^Gestisce il\b/i, "Gestione del"],
    [/^Gestisce le\b/i, "Gestione delle"],
    [/^Gestisce i\b/i, "Gestione dei"],
    [/^Gestisce gli\b/i, "Gestione degli"],
    [/^Gestisce l['']/i, "Gestione dell'"],
    [/^Gestisce\b/i, "Gestione di"],
    [/^Guida la\b/i, "Responsabilità sulla"],
    [/^Guida\b/i, "Responsabilità su"],
    [/^Dirige\b/i, "Direzione di"],
    [/^Crea\b/i, "Creazione di"],
    [/^Definisce\b/i, "Definizione di"],
  ];
  for (const [pattern, replacement] of map) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  return text;
}
