import { z } from "zod";
import { addCapturedJob } from "@jopper/core";
import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

const Captured = z.object({
  url: z.url(),
  applyUrl: z.string().default(""),
  title: z.string().min(2).max(300),
  company: z.string().min(1).max(200),
  location: z.string().max(200).default(""),
  remote: z.enum(["remote", "hybrid", "onsite", "unknown"]).default("unknown"),
  description: z.string().min(80).max(60_000),
});

export async function POST(request: Request) {
  return extensionRoute(request, async (ctx) => {
    const body = Captured.parse(await request.json());
    const isLinkedIn = /(^|\.)linkedin\.com$/.test(new URL(body.url).hostname);
    const { job, created } = addCapturedJob(
      ctx,
      { ...body, source: isLinkedIn ? "linkedin" : "url", applyUrl: body.applyUrl || body.url },
      "extension",
    );
    if (created) ctx.store.tasks.enqueue("evaluate", { jobId: job.id });
    return { jobId: job.id, created, url: `${new URL(request.url).origin}/jobs/${job.id}` };
  });
}
