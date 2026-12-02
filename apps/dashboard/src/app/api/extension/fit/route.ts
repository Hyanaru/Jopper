import { z } from "zod";
import { queueCapturedWork } from "@jopper/core";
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

/** Fit study for the job description the user already has open. Nothing is fetched from LinkedIn. */
export async function POST(request: Request) {
  return extensionRoute(request, async (ctx) => {
    const body = Captured.parse(await request.json());
    const isLinkedIn = /(^|\.)linkedin\.com$/.test(new URL(body.url).hostname);
    const result = queueCapturedWork(
      ctx,
      { ...body, source: isLinkedIn ? "linkedin" : "url", applyUrl: body.applyUrl || body.url, descriptionIsPartial: false },
      "evaluate",
    );
    const origin = new URL(request.url).origin;
    return { ...result, jobUrl: `${origin}${result.jobUrl}` };
  });
}
