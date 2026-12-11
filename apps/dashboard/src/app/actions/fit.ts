"use server";

import { revalidatePath } from "next/cache";
import { acceptOmittedEvidence, evaluateAndStore } from "@jopper/core";
import { getContext, runAction } from "@/lib/server";

export async function evaluateJobAction(jobId: string) {
  return runAction(async () => {
    const ctx = await getContext();
    if (!ctx.store.jobs.get(jobId)) throw new Error("Offerta non trovata");
    if (ctx.profile().version === 0) throw new Error("Salva prima il profilo: la valutazione confronta l'offerta con le tue evidenze");
    // Run on the worker so Rivaluta does not block the UI on multi-step Cursor calls.
    if (!ctx.store.tasks.hasPending("evaluate", "jobId", jobId)) {
      ctx.store.tasks.enqueue("evaluate", {
        jobId,
        keepVisible: true,
        _progress: { percent: 5, label: "In coda nel worker…" },
      });
    }
    revalidatePath(`/jobs/${jobId}`);
    revalidatePath("/jobs");
    return { queued: true as const };
  }, "Valutazione in coda");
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
    const result = await acceptOmittedEvidence(await getContext(), {
      ...input,
      reevaluate: false,
    });
    const ctx = await getContext();
    if (!ctx.store.tasks.hasPending("evaluate", "jobId", input.jobId)) {
      ctx.store.tasks.enqueue("evaluate", {
        jobId: input.jobId,
        keepVisible: true,
        _progress: { percent: 5, label: "In coda nel worker…" },
      });
    }
    revalidatePath(`/jobs/${input.jobId}`);
    revalidatePath("/jobs");
    revalidatePath("/profile");
    return result;
  }, "Fatto elaborato nel vault: rivalutazione in coda");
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
