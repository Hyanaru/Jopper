import type { Metadata } from "next";
import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { buildLocalInterviewBrief, skillNeedsWork } from "@jopper/core";
import { remoteLabel } from "@/components/badges";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Colloqui" };

export default async function InterviewsPage() {
  const ctx = await getContext();
  const { profile } = ctx.profile();
  const rows = ctx.store.applications
    .list()
    .filter((app) => app.status === "interview")
    .map((app) => {
      const job = ctx.store.jobs.get(app.jobId);
      const fit = job ? ctx.store.fitReports.latestForJob(job.id) : null;
      const saved = ctx.store.interviewBriefs.latestForApplication(app.id);
      const brief = saved ?? (job ? buildLocalInterviewBrief({ applicationId: app.id, job, profile, fit }) : null);
      const sharpen = brief?.skills.filter(skillNeedsWork).slice(0, 3) ?? [];
      return { app, job, brief, sharpen };
    });

  return (
    <>
      <PageHeader
        title="Colloqui"
        description="Le candidature in colloquio, con l'annuncio, una sintesi e gli argomenti da ripassare collegati a quello che hai già fatto."
      />
      {rows.length === 0 ? (
        <EmptyState
          icon={<MessagesSquare className="size-5" />}
          title="Nessun colloquio"
          description="Quando segni una candidatura come colloquio, la preparazione compare qui."
          action={
            <Link href="/applications" className="text-sm font-medium text-primary hover:underline">
              Vai alle candidature
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-3">
          {rows.map(({ app, job, brief, sharpen }) => (
            <li key={app.id}>
              <Link href={`/interviews/${app.id}`} className="block rounded-xl border bg-card px-4 py-4 transition-colors hover:bg-muted/40">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{job?.title ?? "Offerta rimossa"}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {job?.company}
                      {job?.location ? ` · ${job.location}` : ""}
                      {job ? ` · ${remoteLabel(job.remote)}` : ""}
                    </p>
                  </div>
                  <Badge variant="outline" className="font-normal">
                    {brief?.source === "ai" ? "Preparazione AI" : "Bozza dal profilo"}
                  </Badge>
                </div>
                {sharpen.length ? (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Da affinare: <span className="text-foreground">{sharpen.map((skill) => skill.name).join(" · ")}</span>
                  </p>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">Nessuno scarto evidente sulle competenze mappate.</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
