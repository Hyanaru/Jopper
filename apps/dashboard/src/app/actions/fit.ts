"use server";

import { revalidatePath } from "next/cache";
import { evaluateAndStore } from "@jopper/core";
import { getContext, runAction } from "@/lib/server";

export async function evaluateJobAction(jobId: string) {
  return runAction(async () => {
    const ctx = await getContext();
    const report = await evaluateAndStore(ctx, jobId);
    revalidatePath(`/jobs/${jobId}`);
    revalidatePath("/jobs");
    return { decision: report.decision, total: report.scores.total };
  });
}

/** The only path from a job to an application: an explicit user action. */
export async function createApplicationAction(jobId: string) {
  return runAction(async () => {
    const ctx = await getContext();
    const app = ctx.store.applications.create(jobId);
    revalidatePath("/applications");
    revalidatePath(`/jobs/${jobId}`);
    return app.id;
  });
}
