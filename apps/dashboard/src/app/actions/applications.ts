"use server";

import { revalidatePath } from "next/cache";
import { applyUrlFor, assertAutomatable } from "@jopper/autofill";
import { assertFillAllowed, generateCoverLetter, generateCv, reviseCv, saveManualCoverLetter, setDocumentStatus } from "@jopper/core";
import type { TailoredCv } from "@jopper/documents";
import type { ApplicationStatus } from "@jopper/domain";
import { getContext, runAction } from "@/lib/server";

const refresh = (id: string) => {
  revalidatePath(`/applications/${id}`);
  revalidatePath("/applications");
};

export async function generateCvAction(applicationId: string) {
  return runAction(async () => {
    const doc = await generateCv(await getContext(), applicationId);
    refresh(applicationId);
    return doc.version;
  });
}

export async function reviseCvAction(applicationId: string, cv: TailoredCv) {
  return runAction(async () => {
    const doc = await reviseCv(await getContext(), applicationId, cv);
    refresh(applicationId);
    return doc.version;
  });
}

export async function generateCoverLetterAction(applicationId: string, notes: string) {
  return runAction(async () => {
    const doc = await generateCoverLetter(await getContext(), applicationId, notes);
    refresh(applicationId);
    return doc.version;
  });
}

export async function saveManualCoverLetterAction(applicationId: string, text: string) {
  return runAction(async () => {
    const doc = await saveManualCoverLetter(await getContext(), applicationId, text);
    refresh(applicationId);
    return doc.version;
  });
}

export async function setDocumentStatusAction(applicationId: string, documentId: string, status: "approved" | "rejected" | "draft") {
  return runAction(async () => {
    setDocumentStatus(await getContext(), documentId, status);
    refresh(applicationId);
  });
}

export async function transitionApplicationAction(applicationId: string, to: ApplicationStatus) {
  return runAction(async () => {
    const ctx = await getContext();
    const app = ctx.store.applications.get(applicationId);
    if (!app) throw new Error("Candidatura non trovata");
    if (to === "approved_for_fill" && !ctx.store.documents.approved(applicationId, "cv")) throw new Error("Approva prima il CV");
    if (to === "submitted" && !app.checklist.find((c) => c.id === "final_submit_manual")?.done) {
      throw new Error("Spunta prima \"Invio finale eseguito manualmente\" nella checklist");
    }
    ctx.store.applications.transition(applicationId, to);
    refresh(applicationId);
    revalidatePath(`/jobs/${app.jobId}`);
  });
}

/** Queues a supervised, visible browser session run by the worker on an allowlisted ATS. */
export async function startBrowserFillAction(applicationId: string) {
  return runAction(async () => {
    const ctx = await getContext();
    const app = assertFillAllowed(ctx, applicationId);
    const job = ctx.store.jobs.get(app.jobId)!;
    assertAutomatable(applyUrlFor(job), ctx.store.settings.get().browser.playwrightAllowlist);
    if (ctx.store.tasks.hasPending("fill_application", "applicationId", applicationId)) throw new Error("Sessione già in coda o in corso");
    ctx.store.tasks.enqueue("fill_application", { applicationId });
    ctx.store.audit.record({ actor: "user", action: "form.browser_session_requested", entityType: "application", entityId: applicationId, details: {} });
    refresh(applicationId);
  });
}

export async function toggleChecklistAction(applicationId: string, itemId: string, done: boolean) {
  return runAction(async () => {
    const ctx = await getContext();
    const app = ctx.store.applications.get(applicationId);
    if (!app) throw new Error("Candidatura non trovata");
    ctx.store.applications.update(applicationId, { checklist: app.checklist.map((c) => (c.id === itemId ? { ...c, done } : c)) });
    refresh(applicationId);
  });
}

export async function saveNotesAction(applicationId: string, notes: string) {
  return runAction(async () => {
    (await getContext()).store.applications.update(applicationId, { notes });
    refresh(applicationId);
  });
}
