"use server";

import { revalidatePath } from "next/cache";
import { prepareInterviewBrief } from "@jopper/core";
import { getContext, runAction } from "@/lib/server";

export async function prepareInterviewAction(applicationId: string) {
  return runAction(async () => {
    const brief = await prepareInterviewBrief(await getContext(), applicationId);
    revalidatePath("/interviews");
    revalidatePath(`/interviews/${applicationId}`);
    return { source: brief.source };
  });
}
