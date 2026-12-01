import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase } from "lucide-react";
import type { JobStatus } from "@jopper/domain";
import { DecisionBadge, ScorePill, remoteLabel, statusLabel } from "@/components/badges";
import { AddJobDialog } from "@/components/jobs/add-job-dialog";
import { JobFilters } from "@/components/jobs/job-filters";
import { EmptyState, PageHeader } from "@/components/page-header";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Offerte" };

const ACTIVE: JobStatus[] = ["new", "evaluated", "shortlisted", "applying"];

export default async function JobsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const ctx = await getContext();
  const view = params.view ?? "active";
  const status: JobStatus[] | undefined = view === "active" ? ACTIVE : view === "all" ? undefined : [view as JobStatus];
  const decision = params.decision ? [params.decision as "apply" | "review" | "skip" | "none"] : undefined;
  const jobs = ctx.store.jobs.list({ status, decision, query: params.q });

  return (
    <>
      <PageHeader
        title="Offerte"
        description="Dalle ricerche salvate, da un link o catturate con l'estensione. Ordinate per data di scoperta."
        actions={<AddJobDialog />}
      />
      <JobFilters />
      {jobs.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="size-5" />}
          title="Nessuna offerta"
          description="Aggiungi il link di un'offerta, configura una ricerca o modifica i filtri."
        />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {jobs.map((job) => (
            <li key={job.id}>
              <Link
                href={`/jobs/${job.id}`}
                className="grid gap-x-6 gap-y-2 px-4 py-3.5 transition-colors hover:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{job.title}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {job.company}
                    {job.location ? ` · ${job.location}` : ""}
                    {job.remote !== "unknown" ? ` · ${remoteLabel(job.remote)}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground sm:justify-end">
                  <span className="rounded border px-1.5 py-0.5 font-mono uppercase">{job.source}</span>
                  <span>{statusLabel(job.status)}</span>
                </div>
                <div className="flex items-center gap-3 sm:w-48 sm:justify-end">
                  <ScorePill value={job.latestFit?.total} />
                  <DecisionBadge decision={job.latestFit?.decision} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
