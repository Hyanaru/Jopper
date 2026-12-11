import { NextResponse } from "next/server";
import { evaluateTaskView } from "@/components/jobs/evaluate-progress-shared";
import { getContext } from "@/lib/server";

/** Lightweight poll target — avoids full RSC page refresh while evaluate runs. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx.store.jobs.get(id)) {
    return NextResponse.json({ active: false, task: null }, { status: 404 });
  }
  const evaluateTask =
    ctx.store.tasks.list(40).find((t) => t.type === "evaluate" && t.payload.jobId === id && (t.status === "queued" || t.status === "running")) ?? null;
  const task = evaluateTaskView(evaluateTask);
  return NextResponse.json(
    { active: Boolean(task), task },
    { headers: { "Cache-Control": "no-store" } },
  );
}
