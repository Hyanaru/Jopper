import { z } from "zod";
import { triageVisibleJobs } from "@jopper/core";
import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

const Card = z.object({
  url: z.url(),
  title: z.string().min(2).max(300),
  company: z.string().max(200).default(""),
  location: z.string().max(200).default(""),
  description: z.string().max(20_000).default(""),
  remote: z.enum(["remote", "hybrid", "onsite", "unknown"]).default("unknown"),
  easyApply: z.boolean().default(false),
});

export async function POST(request: Request) {
  return extensionRoute(request, async (ctx) => {
    const body = z.object({ jobs: z.array(Card).max(80) }).parse(await request.json());
    const jobs = triageVisibleJobs(ctx, body.jobs);
    return { jobs, opened: jobs.filter((j) => j.open).length };
  });
}
