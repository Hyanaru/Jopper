import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

/** Status of a queued fit study or CV preparation. The extension polls this after the popup closes. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return extensionRoute(request, async (ctx) => {
    const task = ctx.store.tasks.get(id);
    if (!task) throw new Error("Richiesta non trovata");
    return {
      id: task.id,
      type: task.type,
      status: task.status,
      error: task.error,
      result: task.result,
      title: String(task.payload.title ?? ""),
      company: String(task.payload.company ?? ""),
      jobId: String(task.payload.jobId ?? ""),
    };
  });
}
