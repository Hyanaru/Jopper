"use server";

import { revalidatePath } from "next/cache";
import { addCapturedJob, importJobUrl } from "@jopper/core";
import type { JobStatus, RemotePolicy } from "@jopper/domain";
import { getContext, runAction } from "@/lib/server";

export async function importUrlAction(url: string) {
  return runAction(async () => {
    const parsed = new URL(url.trim());
    if (!/^https?:$/.test(parsed.protocol)) throw new Error("URL non valido");
    const ctx = await getContext();
    const { job, created } = await importJobUrl(ctx, parsed.href);
    revalidatePath("/jobs");
    return { id: job.id, created };
  });
}

export async function addManualJobAction(input: { url: string; company: string; title: string; location: string; remote: RemotePolicy; description: string }) {
  return runAction(async () => {
    const ctx = await getContext();
    const url = input.url.trim() || `manual://${Date.now()}`;
    const source = /linkedin\.com/i.test(url) ? "linkedin" : "manual";
    const { job } = addCapturedJob(ctx, { ...input, url, source });
    revalidatePath("/jobs");
    return { id: job.id };
  });
}

export async function setJobStatusAction(jobId: string, status: JobStatus) {
  return runAction(async () => {
    const ctx = await getContext();
    ctx.store.jobs.setStatus(jobId, status);
    revalidatePath("/jobs");
    revalidatePath(`/jobs/${jobId}`);
  });
}
