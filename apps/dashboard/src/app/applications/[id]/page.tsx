import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { buildEvidenceIndex } from "@jopper/domain";
import { DecisionBadge, ScorePill, statusLabel } from "@/components/badges";
import { ApplicationChecklist } from "@/components/applications/checklist";
import { DocumentPanel } from "@/components/applications/document-panel";
import { FillPanel } from "@/components/applications/fill-panel";
import { StatusControls } from "@/components/applications/status-controls";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Candidatura" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const app = ctx.store.applications.get(id);
  if (!app) notFound();
  const job = ctx.store.jobs.get(app.jobId);
  if (!job) notFound();
  const fit = ctx.store.fitReports.latestForJob(job.id);
  const docs = ctx.store.documents.listForApplication(id);
  const { profile } = ctx.profile();
  const evidence = Object.fromEntries(buildEvidenceIndex(profile).map((e) => [e.id, e.text]));
  const experiences = Object.fromEntries(profile.experiences.map((e) => [e.id, { title: e.title, company: e.company, evidenceIds: e.achievements.map((a) => a.id) }]));
  const settings = ctx.store.settings.get();
  const formAnswers = ctx.store.applications.getFormAnswers(id);
  const tasks = ctx.store.tasks.list(100).filter((t) => t.type === "fill_application" && t.payload.applicationId === id);
  const host = (() => {
    try {
      return new URL(job.applyUrl || job.url).hostname;
    } catch {
      return "";
    }
  })();
  const playwrightAllowed = Boolean(host) && settings.browser.playwrightAllowlist.some((h) => host === h || host.endsWith(`.${h}`));
  const aiAvailable = ctx.gateway().available;
  const strip = <T extends { files: { path: string }[] }>(d: T) => ({ ...d, files: d.files.map((f) => ({ ...f, path: "" })) });

  return (
    <div className="space-y-6">
      <Link href="/applications" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Candidature
      </Link>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-normal">
              {statusLabel(app.status)}
            </Badge>
            <DecisionBadge decision={fit?.decision} />
            <ScorePill value={fit?.scores.total} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{job.title}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{job.company}</span>
            <Link href={`/jobs/${job.id}`} className="text-primary hover:underline">
              Fit report
            </Link>
            {app.status === "interview" ? (
              <Link href={`/interviews/${app.id}`} className="font-medium text-primary hover:underline">
                Preparazione colloquio
              </Link>
            ) : null}
            {!job.url.startsWith("manual://") ? (
              <a href={job.applyUrl || job.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                Pagina candidatura <ExternalLink className="size-3.5" />
              </a>
            ) : null}
          </p>
        </div>
        <StatusControls applicationId={app.id} status={app.status} cvApproved={docs.some((d) => d.kind === "cv" && d.status === "approved")} hasCv={docs.some((d) => d.kind === "cv")} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Tabs defaultValue={["approved_for_fill", "filling", "awaiting_submit"].includes(app.status) ? "fill" : "cv"} className="min-w-0">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="cv">CV</TabsTrigger>
            <TabsTrigger value="cover">Cover letter</TabsTrigger>
            <TabsTrigger value="fill">Compilazione</TabsTrigger>
          </TabsList>
          <TabsContent value="cv" className="mt-4">
            <DocumentPanel
              kind="cv"
              applicationId={app.id}
              docs={docs.filter((d) => d.kind === "cv").map(strip)}
              evidence={evidence}
              experiences={experiences}
              aiAvailable={aiAvailable}
            />
          </TabsContent>
          <TabsContent value="cover" className="mt-4">
            <DocumentPanel
              kind="cover_letter"
              applicationId={app.id}
              docs={docs.filter((d) => d.kind === "cover_letter").map(strip)}
              evidence={evidence}
              experiences={experiences}
              aiAvailable={aiAvailable}
            />
          </TabsContent>
          <TabsContent value="fill" className="mt-4">
            <FillPanel
              applicationId={app.id}
              status={app.status}
              source={job.source}
              host={host}
              playwrightAllowed={playwrightAllowed}
              answers={formAnswers}
              tasks={tasks.map((t) => ({ id: t.id, status: t.status, error: t.error, createdAt: t.createdAt, result: t.result as { message?: string } | null }))}
            />
          </TabsContent>
        </Tabs>
        <ApplicationChecklist applicationId={app.id} items={app.checklist} notes={app.notes} />
      </div>
    </div>
  );
}
