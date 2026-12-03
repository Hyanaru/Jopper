import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { buildLocalInterviewBrief } from "@jopper/core";
import { remoteLabel } from "@/components/badges";
import { ConceptMap } from "@/components/interviews/concept-map";
import { PositionChart } from "@/components/interviews/position-chart";
import { PrepareButton } from "@/components/interviews/prepare-button";
import { SkillChart } from "@/components/interviews/skill-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getContext } from "@/lib/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Colloquio" };

export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  const app = ctx.store.applications.get(id);
  if (!app) notFound();
  const job = ctx.store.jobs.get(app.jobId);
  if (!job) notFound();
  if (app.status !== "interview") {
    return (
      <div className="space-y-4">
        <Back />
        <h1 className="text-2xl font-semibold tracking-tight">Non è un colloquio</h1>
        <p className="max-w-lg text-sm text-muted-foreground">
          {job.title} presso {job.company} non è in stato colloquio. Quando lo segni, la preparazione si apre qui.
        </p>
        <Link href={`/applications/${app.id}`} className="text-sm font-medium text-primary hover:underline">
          Apri la candidatura
        </Link>
      </div>
    );
  }

  const { profile } = ctx.profile();
  const fit = ctx.store.fitReports.latestForJob(job.id);
  const saved = ctx.store.interviewBriefs.latestForApplication(app.id);
  const brief = saved ?? buildLocalInterviewBrief({ applicationId: app.id, job, profile, fit });
  const role = `${job.title} · ${job.company}`;

  return (
    <div className="min-w-0 space-y-8">
      <div className="space-y-4">
        <Back />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-primary/30 bg-primary/10 font-normal text-primary">
              Colloquio
            </Badge>
            <Badge variant="outline" className="font-normal">
              {brief.source === "ai" ? `Affinata${brief.aiProvider ? ` · ${brief.aiProvider}` : ""}` : "Bozza dal profilo e dall'annuncio"}
            </Badge>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{job.title}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>
              {job.company}
              {job.location ? ` · ${job.location}` : ""} · {remoteLabel(job.remote)}
            </span>
            <Link href={`/applications/${app.id}`} className="text-primary hover:underline">
              Candidatura
            </Link>
            {!job.url.startsWith("manual://") ? (
              <a href={job.applyUrl || job.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                Annuncio <ExternalLink className="size-3.5" />
              </a>
            ) : null}
          </p>
        </div>
        <PrepareButton applicationId={app.id} />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sintesi</CardTitle>
          <CardDescription>{brief.focus}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed whitespace-pre-line">{brief.summary}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Annuncio</CardTitle>
          <CardDescription>
            {job.descriptionIsPartial ? "Testo parziale, salvato al momento della raccolta." : "Descrizione salvata con l'offerta."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {job.description.trim() ? (
            <div className="max-h-80 overflow-y-auto rounded-lg bg-muted/40 p-4 text-sm leading-relaxed whitespace-pre-wrap">{job.description}</div>
          ) : (
            <p className="text-sm text-muted-foreground">La descrizione non è stata salvata. Aprila dalla pagina originale dell&apos;annuncio.</p>
          )}
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Mappa di ripasso</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Argomenti da ripassare e l&apos;episodio del tuo percorso da cui farli partire.</p>
        </div>
        <ConceptMap role={role} topics={brief.topics} />
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>La posizione</CardTitle>
            <CardDescription>La superficie è il fit attuale. Il tratteggio è un livello solido da tenere al colloquio.</CardDescription>
          </CardHeader>
          <CardContent>
            <PositionChart axes={brief.position} />
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Competenze da affinare</CardTitle>
            <CardDescription>Ordinate dallo scarto più ampio. In giallo quelle sotto il livello che la posizione chiede.</CardDescription>
          </CardHeader>
          <CardContent>
            <SkillChart skills={brief.skills} />
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function Back() {
  return (
    <Link href="/interviews" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" /> Colloqui
    </Link>
  );
}
