import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

export async function GET(request: Request) {
  return extensionRoute(request, async (ctx) => ({
    applications: ctx.store.applications
      .list()
      .filter((a) => !["withdrawn", "rejected"].includes(a.status))
      .flatMap((a) => {
        const job = ctx.store.jobs.get(a.jobId);
        return job ? [{ id: a.id, status: a.status, title: job.title, company: job.company, url: job.url, applyUrl: job.applyUrl }] : [];
      }),
  }));
}
