import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { DecisionBadge, statusLabel } from "@/components/badges";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { getContext } from "@/lib/server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Candidature" };

const STAGE_TONE: Record<string, string> = {
  awaiting_submit: "border-warning/40 bg-warning/10",
  submitted: "border-success/30 bg-success/10 text-success",
  interview: "border-primary/30 bg-primary/10 text-primary",
  offer: "border-success/40 bg-success/15 text-success",
};

export default async function ApplicationsPage() {
  const ctx = await getContext();
  const apps = ctx.store.applications.list().map((app) => {
    const job = ctx.store.jobs.get(app.jobId);
    const fit = job ? ctx.store.fitReports.latestForJob(job.id) : null;
    const docs = ctx.store.documents.listForApplication(app.id);
    const done = app.checklist.filter((c) => c.done).length;
    return { app, job, fit, docs, done };
  });

  return (
    <>
      <PageHeader title="Candidature" description="Poche, curate. Ogni candidatura passa da documenti approvati e invio finale manuale." />
      {apps.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-5" />}
          title="Nessuna candidatura"
          description="Apri un'offerta valutata e premi Prepara candidatura."
          action={
            <Link href="/jobs" className="text-sm font-medium text-primary hover:underline">
              Vai alle offerte
            </Link>
          }
        />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {apps.map(({ app, job, fit, docs, done }) => (
            <li key={app.id}>
              <Link
                href={`/applications/${app.id}`}
                className="grid gap-x-6 gap-y-2 px-4 py-3.5 transition-colors hover:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{job?.title ?? "Offerta rimossa"}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {job?.company} · aggiornata {new Date(app.updatedAt).toLocaleDateString("it-IT")}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    {docs.some((d) => d.kind === "cv" && d.status === "approved") ? "CV ✓" : "CV —"} · {docs.some((d) => d.kind === "cover_letter" && d.status === "approved") ? "Lettera ✓" : "Lettera —"}
                  </span>
                  <span className="tabular-nums">
                    checklist {done}/{app.checklist.length}
                  </span>
                </div>
                <div className="flex items-center gap-2 sm:w-64 sm:justify-end">
                  <DecisionBadge decision={fit?.decision} />
                  <Badge variant="outline" className={cn("font-normal", STAGE_TONE[app.status])}>
                    {statusLabel(app.status)}
                  </Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
