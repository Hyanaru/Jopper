"use server";

import { revalidatePath } from "next/cache";
import { acceptOmittedEvidence, evaluateAndStore } from "@jopper/core";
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

export async function acceptOmissionAction(input: {
  jobId: string;
  requirementId: string;
  experienceId: string;
  text: string;
  metrics?: string;
  skills?: string[];
}) {
  return runAction(async () => {
    const result = await acceptOmittedEvidence(await getContext(), input);
    revalidatePath(`/jobs/${input.jobId}`);
    revalidatePath("/jobs");
    revalidatePath("/profile");
    return result;
  }, "Fatto aggiunto al profilo e al vault");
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
