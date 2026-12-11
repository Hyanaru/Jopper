import type { FitReport } from "@jopper/domain";
import { evaluateJob, type EvaluateProgress } from "@jopper/scoring";
import type { JopperContext } from "./context";
import { enrichPartialJob } from "./discovery-service";

export interface EvaluateAndStoreOptions {
  onProgress?: (progress: EvaluateProgress) => void;
  /**
   * When true (UI-triggered evaluate), keep the job in Attive even if the fit decision is skip.
   * Auto-discovery can still move brand-new jobs to skipped for triage.
   */
  keepVisible?: boolean;
}

export async function evaluateAndStore(ctx: JopperContext, jobId: string, options: EvaluateAndStoreOptions = {}): Promise<FitReport> {
  const progress = (percent: number, label: string) => options.onProgress?.({ percent, label });
  let job = ctx.store.jobs.get(jobId);
  if (!job) throw new Error("Offerta non trovata");
  progress(8, "Preparazione offerta…");
  if (job.descriptionIsPartial) {
    progress(12, "Recupero descrizione completa…");
    job = await enrichPartialJob(ctx, jobId);
  }
  const { version, profile } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo: la valutazione confronta l'offerta con le tue evidenze");
  progress(15, "Avvio valutazione…");
  const report = await evaluateJob({
    job,
    profile,
    profileVersion: version,
    config: ctx.store.settings.get().scoring,
    gateway: ctx.gateway(),
    onProgress: options.onProgress,
  });
  progress(98, "Aggiornamento stato offerta…");
  ctx.store.fitReports.save(report);
  // Keep pipeline statuses; only sync triage between new / evaluated / skipped.
  // keepVisible: studying a fit from the UI must not hide the offer from Attive.
  const nextStatus = report.decision === "skip" && !options.keepVisible ? "skipped" : "evaluated";
  if (job.status === "new" || job.status === "evaluated" || job.status === "skipped") {
    if (job.status !== nextStatus) ctx.store.jobs.setStatus(job.id, nextStatus, "system");
  }
  progress(100, "Completata");
  return report;
}
