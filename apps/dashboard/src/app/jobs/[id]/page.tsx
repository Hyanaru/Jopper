import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { buildEvidenceIndex } from "@jopper/domain";
import { DecisionBadge, remoteLabel, statusLabel } from "@/components/badges";
import { EvaluateProgressBanner, evaluateTaskView } from "@/components/jobs/evaluate-progress";
import { FitReportView } from "@/components/jobs/fit-report";
import { JobActions } from "@/components/jobs/job-actions";
import { Badge } from "@/components/ui/badge";
import { LiveRefresh } from "@/components/live-refresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const ctx = await getContext();
  const job = ctx.store.jobs.get((await params).id);
  return { title: job ? `${job.title} · ${job.company}` : "Offerta" };
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const job = ctx.store.jobs.get(id);
  if (!job) notFound();
  const report = ctx.store.fitReports.latestForJob(id);
  const application = ctx.store.applications.forJob(id);
  const { profile, version } = ctx.profile();
  const evidence = Object.fromEntries(buildEvidenceIndex(profile).map((e) => [e.id, e.text]));
  const evaluateTask = ctx.store.tasks.list(40).find((t) => t.type === "evaluate" && t.payload.jobId === id && (t.status === "queued" || t.status === "running")) ?? null;
  const progress = evaluateTaskView(evaluateTask);
  const pending = Boolean(progress);

  return (
    <div className="space-y-6">
      <LiveRefresh active={pending} intervalMs={1500} />
      {progress ? <EvaluateProgressBanner task={progress} /> : null}
      <Link href="/jobs" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Offerte
      </Link>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <DecisionBadge decision={report?.decision} />
            <Badge variant="outline" className="font-normal">
              {statusLabel(job.status)}
            </Badge>
            {job.descriptionIsPartial ? (
              <Badge variant="outline" className="border-warning/40 font-normal">
                Descrizione parziale
              </Badge>
            ) : null}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{job.title}</h1>
          <p className="text-muted-foreground">
            {job.company}
            {job.location ? ` · ${job.location}` : ""}
            {job.remote !== "unknown" ? ` · ${remoteLabel(job.remote)}` : ""}
          </p>
          {!job.url.startsWith("manual://") ? (
            <a href={job.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
              Apri annuncio originale <ExternalLink className="size-3.5" />
            </a>
          ) : null}
        </div>
        <JobActions
          jobId={job.id}
          status={job.status}
          hasReport={Boolean(report)}
          applicationId={application?.id ?? null}
          profileReady={version > 0}
          evaluatePending={pending}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          {report ? (
            <FitReportView
              report={report}
              evidence={evidence}
              stale={report.profileVersion !== version}
              jobId={job.id}
              experiences={profile.experiences.map((e) => ({
                id: e.id,
                label: `${e.title} · ${e.company}${e.end ? "" : " (attuale)"}`,
              }))}
            />
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                Nessuna valutazione ancora. Premi <strong>Valuta fit</strong> per confrontare l&apos;offerta con le evidenze del tuo profilo.
              </CardContent>
            </Card>
          )}
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Descrizione</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="max-h-[70vh] overflow-y-auto pr-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{job.description || "—"}</div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
