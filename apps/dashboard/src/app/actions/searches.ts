"use server";

import { revalidatePath } from "next/cache";
import { discoverForSearch } from "@jopper/core";
import { SavedSearch } from "@jopper/domain";
import { getContext, runAction } from "@/lib/server";

export async function saveSearchAction(input: unknown) {
  return runAction(async () => {
    const ctx = await getContext();
    const parsed = SavedSearch.omit({ id: true }).extend({ id: SavedSearch.shape.id.optional() }).parse(input);
    const saved = ctx.store.searches.save(parsed);
    revalidatePath("/searches");
    return saved.id;
  }, "Ricerca salvata");
}

export async function deleteSearchAction(id: string) {
  return runAction(async () => {
    const ctx = await getContext();
    ctx.store.searches.remove(id);
    revalidatePath("/searches");
  });
}

/** Runs a search immediately and queues evaluation of new jobs for the worker. */
export async function runSearchNowAction(id: string) {
  return runAction(async () => {
    const ctx = await getContext();
    const result = await discoverForSearch(ctx, id);
    for (const jobId of result.newJobIds) ctx.store.tasks.enqueue("evaluate", { jobId });
    revalidatePath("/searches");
    revalidatePath("/jobs");
    return result;
  });
}
