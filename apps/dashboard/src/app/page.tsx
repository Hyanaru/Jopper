import Link from "next/link";
import { ArrowRight, Briefcase, CheckCircle2, Circle, FileText, Radar, Sparkles, UserRound } from "lucide-react";
import { DecisionBadge, ScorePill } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRefresh } from "@/components/live-refresh";
import { getContext } from "@/lib/server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function Stat({ label, value, href, hint }: { label: string; value: number; href: string; hint?: string }) {
  return (
    <Link href={href} className="group rounded-xl border bg-card p-4 transition-colors hover:bg-muted/40">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </Link>
  );
}

export default async function OverviewPage() {
  const ctx = await getContext();
  const { version, profile } = ctx.profile();
  const settings = ctx.store.settings.get();
  const counts = ctx.store.jobs.counts();
  const apps = ctx.store.applications.list();
  const searches = ctx.store.searches.list();
  const toApply = ctx.store.jobs.list({ status: ["evaluated", "shortlisted"], decision: ["apply"], limit: 100 });
  const toReview = ctx.store.jobs.list({ status: ["evaluated", "shortlisted"], decision: ["review"], limit: 100 });
  const unevaluated = ctx.store.jobs.list({ status: ["new"], limit: 100 });
  const activeTasks = ctx.store.tasks.list(200).filter((t) => (t.status === "queued" || t.status === "running") && (t.type === "evaluate" || t.type === "prepare_application"));
  const awaitingSubmit = apps.filter((a) => a.status === "awaiting_submit");
  const inProgress = apps.filter((a) => ["draft", "documents_ready", "approved_for_fill", "filling"].includes(a.status));
  const sent = apps.filter((a) => ["submitted", "interview", "offer"].includes(a.status));

  const setup = [
    { done: version > 0, label: "Profilo salvato", href: "/profile", icon: UserRound },
    { done: profile.experiences.some((e) => e.achievements.length > 0), label: "Risultati concreti nelle esperienze", href: "/profile", icon: Sparkles },
    { done: ctx.vault.list("cv_example").length > 0, label: "Esempi di CV caricati", href: "/profile", icon: FileText },
    { done: Boolean(settings.cvTemplatePath), label: "Template CV personale", href: "/profile", icon: FileText },
    { done: settings.ai.kind !== "none", label: "Provider AI configurato", href: "/settings", icon: Sparkles },
    { done: searches.some((s) => s.enabled), label: "Almeno una ricerca attiva", href: "/searches", icon: Radar },
  ];
  const setupDone = setup.filter((s) => s.done).length;
  const jobTitle = (id: string) => ctx.store.jobs.get(id);

  return (
    <>
      <LiveRefresh active={activeTasks.length > 0} />
      <PageHeader title="Panoramica" description="Poche candidature, fatte bene. Qui trovi cosa merita la tua attenzione adesso." />
      {activeTasks.length ? (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Elaborazioni in corso</CardTitle>
            <CardDescription>Partite dall&apos;estensione. Restano qui anche se chiudi il popup.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {activeTasks.map((t) => (
                <li key={t.id}>
                  <Link href={`/jobs/${String(t.payload.jobId ?? "")}`} className="flex items-center justify-between gap-3 px-6 py-3 text-sm hover:bg-muted/40">
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{String(t.payload.title ?? "Offerta")}</span>
                      <span className="text-muted-foreground"> · {String(t.payload.company ?? "")}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{t.type === "prepare_application" ? "CV" : "Fit"} · {t.status === "running" ? "in corso" : "in coda"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Da candidarsi" value={toApply.length} href="/jobs?decision=apply" hint="fit alto, decisione: candidati" />
        <Stat label="Da valutare" value={toReview.length} href="/jobs?decision=review" hint="fit plausibile, serve il tuo parere" />
        <Stat label="In preparazione" value={inProgress.length} href="/applications" />
        <Stat label="Inviate" value={sent.length} href="/applications" hint={`${counts.skipped ?? 0} offerte scartate`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {awaitingSubmit.length ? (
            <Card className="border-warning/40">
              <CardHeader>
                <CardTitle>In attesa del tuo invio</CardTitle>
                <CardDescription>Form compilati: controlla e premi tu Invia, poi segna la candidatura come inviata.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ul className="divide-y">
                  {awaitingSubmit.map((a) => {
                    const job = jobTitle(a.jobId);
                    return (
                      <li key={a.id}>
                        <Link href={`/applications/${a.id}`} className="flex items-center justify-between gap-3 px-6 py-3 text-sm hover:bg-muted/40">
                          <span className="min-w-0 truncate">
                            <span className="font-medium">{job?.title}</span> <span className="text-muted-foreground">· {job?.company}</span>
                          </span>
                          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div className="space-y-1.5">
                <CardTitle>Migliori opportunità</CardTitle>
                <CardDescription>Ordinate per fit. Apri il report per vedere evidenze e gap colmabili.</CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/jobs">
                  Tutte <ArrowRight className="size-4" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {[...toApply, ...toReview].length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-6 pb-8 pt-2 text-center text-sm text-muted-foreground">
                  <Briefcase className="size-5" />
                  {unevaluated.length ? `${unevaluated.length} offerte in attesa di valutazione.` : "Nessuna offerta valutata. Aggiungi un link o avvia una ricerca."}
                </div>
              ) : (
                <ul className="divide-y">
                  {[...toApply, ...toReview]
                    .sort((a, b) => (b.latestFit?.total ?? 0) - (a.latestFit?.total ?? 0))
                    .slice(0, 8)
                    .map((job) => (
                      <li key={job.id}>
                        <Link href={`/jobs/${job.id}`} className="flex items-center gap-3 px-6 py-3 hover:bg-muted/40">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{job.title}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {job.company}
                              {job.location ? ` · ${job.location}` : ""}
                            </p>
                          </div>
                          <ScorePill value={job.latestFit?.total} />
                          <DecisionBadge decision={job.latestFit?.decision} className="hidden sm:inline-flex" />
                        </Link>
                      </li>
                    ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Preparazione <span className="text-sm font-normal text-muted-foreground tabular-nums">{setupDone}/{setup.length}</span>
              </CardTitle>
              <CardDescription>Più il profilo è concreto, migliori sono valutazioni e documenti.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1">
                {setup.map((s) => (
                  <li key={s.label}>
                    <Link href={s.href} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50">
                      {s.done ? <CheckCircle2 className="size-4 text-success" /> : <Circle className="size-4 text-muted-foreground/60" />}
                      <span className={cn(s.done && "text-muted-foreground")}>{s.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Attività in background</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              <p>
                {searches.filter((s) => s.enabled).length} ricerche attive · {activeTasks.length} elaborazioni dall&apos;estensione
              </p>
              <p className="text-xs">
                Ricerche pianificate, valutazioni e browser assistito girano nel worker: <code className="rounded bg-muted px-1">pnpm worker</code>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
