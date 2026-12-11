import { discoverForSearch, dueSearches, evaluateAndStore, importJobUrl, prepareStoredApplication, type JopperContext } from "@jopper/core";
import type { Task } from "@jopper/domain";

export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
}

/** Enqueues discovery for searches whose interval elapsed, at most one pending task per search. */
export function scheduleDueSearches(ctx: JopperContext, now = new Date()): number {
  let n = 0;
  for (const search of dueSearches(ctx, now)) {
    if (ctx.store.tasks.hasPending("discover", "searchId", search.id)) continue;
    ctx.store.tasks.enqueue("discover", { searchId: search.id });
    n++;
  }
  return n;
}

function enqueueEvaluation(ctx: JopperContext, jobId: string) {
  if (!ctx.store.tasks.hasPending("evaluate", "jobId", jobId)) ctx.store.tasks.enqueue("evaluate", { jobId });
}

/** Non-browser tasks. Browser fill sessions are handled separately because they wait on the user. */
export async function handleTask(ctx: JopperContext, task: Task, log: Logger): Promise<unknown> {
  switch (task.type) {
    case "discover": {
      const searchId = String(task.payload.searchId ?? "");
      const result = await discoverForSearch(ctx, searchId);
      for (const id of result.newJobIds) enqueueEvaluation(ctx, id);
      log.info(`Ricerca ${searchId}: ${result.newJobIds.length} nuove offerte`);
      return { newJobs: result.newJobIds.length, errors: result.errors };
    }
    case "import_url": {
      const { job, created } = await importJobUrl(ctx, String(task.payload.url ?? ""));
      if (created) enqueueEvaluation(ctx, job.id);
      return { jobId: job.id, created };
    }
    case "evaluate": {
      const jobId = String(task.payload.jobId ?? "");
      const job = ctx.store.jobs.get(jobId);
      if (!job) return { skipped: "missing job" };
      if (ctx.store.profile.current() === null) return { skipped: "no profile" };
      ctx.store.tasks.setProgress(task.id, { percent: 10, label: "Worker avviato…" });
      const report = await evaluateAndStore(ctx, jobId, {
        onProgress: (progress) => ctx.store.tasks.setProgress(task.id, progress),
        keepVisible: Boolean(task.payload.keepVisible),
      });
      log.info(`Valutata ${job.title} @ ${job.company}: ${report.decision} (${Math.round(report.scores.total * 100)})`);
      return { decision: report.decision, total: report.scores.total, title: job.title, company: job.company };
    }
    case "prepare_application": {
      const jobId = String(task.payload.jobId ?? "");
      const result = await prepareStoredApplication(ctx, jobId);
      log.info(`Preparata ${result.title} @ ${result.company}: ${result.decision}`);
      return result;
    }
    default:
      throw new Error(`Task non gestito qui: ${task.type}`);
  }
}
