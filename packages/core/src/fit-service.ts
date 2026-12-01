import type { FitReport } from "@jopper/domain";
import { evaluateJob } from "@jopper/scoring";
import type { JopperContext } from "./context";
import { enrichPartialJob } from "./discovery-service";

export async function evaluateAndStore(ctx: JopperContext, jobId: string): Promise<FitReport> {
  let job = ctx.store.jobs.get(jobId);
  if (!job) throw new Error("Offerta non trovata");
  if (job.descriptionIsPartial) job = await enrichPartialJob(ctx, jobId);
  const { version, profile } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo: la valutazione confronta l'offerta con le tue evidenze");
  const report = await evaluateJob({ job, profile, profileVersion: version, config: ctx.store.settings.get().scoring, gateway: ctx.gateway() });
  ctx.store.fitReports.save(report);
  if (job.status === "new") ctx.store.jobs.setStatus(job.id, report.decision === "skip" ? "skipped" : "evaluated", "system");
  return report;
}
