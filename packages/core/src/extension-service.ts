import { buildEvidenceIndex, type RemotePolicy } from "@jopper/domain";
import { triageCard } from "@jopper/scoring";
import type { JopperContext } from "./context";
import { addCapturedJob } from "./discovery-service";
import { generateCv, setDocumentStatus } from "./document-service";
import { evaluateAndStore } from "./fit-service";

export interface VisibleJobCard {
  url: string;
  title: string;
  company: string;
  location?: string;
  description?: string;
  remote?: RemotePolicy;
  easyApply?: boolean;
}

/** Ranks job cards already visible in the user's browser. Nothing is fetched from LinkedIn. */
export function triageVisibleJobs(ctx: JopperContext, cards: VisibleJobCard[]) {
  const { version, profile } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo: senza evidenze non posso dire quali offerte aprire");
  return cards.map((card) => {
    const result = triageCard(profile, card);
    return { url: card.url, title: card.title, company: card.company, easyApply: Boolean(card.easyApply), open: result.open, reasons: result.reasons };
  });
}

const GAP_LABEL = {
  transferable: "Trasferibile",
  learnable_7_days: "Imparabile in 7 giorni",
  blocking: "Bloccante",
  unknown: "Da verificare",
} as const;

/**
 * Saves the open offer and queues the fit study or the CV preparation.
 * Returns immediately: the worker finishes the job after the extension popup is closed.
 */
export function queueCapturedWork(ctx: JopperContext, input: Parameters<typeof addCapturedJob>[1], type: "evaluate" | "prepare_application") {
  const { version } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo");
  const { job } = addCapturedJob(ctx, input, "extension");
  const existing = ctx.store.tasks
    .list(100)
    .find((t) => t.type === type && (t.status === "queued" || t.status === "running") && t.payload.jobId === job.id);
  const task = existing ?? ctx.store.tasks.enqueue(type, { jobId: job.id, title: job.title, company: job.company });
  return { taskId: task.id, jobId: job.id, title: job.title, company: job.company, jobUrl: `/jobs/${job.id}`, already: Boolean(existing) };
}

/**
 * Stores the offer open in the browser and runs the full fit study against the saved profile.
 * Does not create an application or a CV.
 */
export async function studyCapturedJob(ctx: JopperContext, input: Parameters<typeof addCapturedJob>[1]) {
  const { version, profile } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo");
  const { job } = addCapturedJob(ctx, input, "extension");
  const report = await evaluateAndStore(ctx, job.id);
  const evidence = new Map(buildEvidenceIndex(profile).map((e) => [e.id, e.text]));
  return {
    jobId: job.id,
    title: job.title,
    company: job.company,
    decision: report.decision,
    score: report.scores.total,
    scores: report.scores,
    rationale: report.rationale,
    aiProvider: report.aiProvider,
    failures: report.hardFilter.failures.map((f) => f.detail),
    jobUrl: `/jobs/${job.id}`,
    requirements: report.requirements.map((req) => {
      const match = report.matches.find((m) => m.requirementId === req.id);
      const gap = report.gaps.find((g) => g.requirementId === req.id);
      const evidenceIds = match?.evidenceIds ?? [];
      return {
        text: req.text,
        importance: req.importance,
        coverage: match?.coverage ?? "gap",
        gap: gap ? GAP_LABEL[gap.classification] : "",
        rationale: gap?.rationale ?? "",
        evidence: evidenceIds.slice(0, 2).map((id) => evidence.get(id) ?? "").filter(Boolean),
      };
    }),
  };
}

/** Scores a job already stored and, when it is worth pursuing, builds and approves the tailored CV. */
export async function prepareStoredApplication(ctx: JopperContext, jobId: string) {
  const { version } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo");
  const job = ctx.store.jobs.get(jobId);
  if (!job) throw new Error("Offerta non trovata");
  const report = await evaluateAndStore(ctx, job.id);
  const base = {
    jobId: job.id,
    title: job.title,
    company: job.company,
    decision: report.decision,
    score: report.scores.total,
    reasons: report.hardFilter.passed ? [report.rationale] : report.hardFilter.failures.map((f) => f.detail),
    jobUrl: `/jobs/${job.id}`,
  };
  if (report.decision === "skip") return { ...base, applicationId: null as string | null, documentId: null as string | null };
  const app = ctx.store.applications.create(job.id);
  const cv = await generateCv(ctx, app.id);
  setDocumentStatus(ctx, cv.id, "approved");
  const current = ctx.store.applications.get(app.id)!;
  if (current.status === "documents_ready") ctx.store.applications.transition(app.id, "approved_for_fill");
  return { ...base, applicationId: app.id, documentId: cv.id };
}

export async function prepareCapturedApplication(ctx: JopperContext, input: Parameters<typeof addCapturedJob>[1]) {
  const { job } = addCapturedJob(ctx, input, "extension");
  return prepareStoredApplication(ctx, job.id);
}
