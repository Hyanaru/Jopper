"use client";

import { useTransition } from "react";
import { Puzzle, Loader2, MonitorPlay, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import type { ApplicationStatus } from "@jopper/domain";
import { startBrowserFillAction } from "@/app/actions/applications";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FILL_STATES: ApplicationStatus[] = ["approved_for_fill", "filling", "awaiting_submit"];

const TASK_LABEL: Record<string, string> = { queued: "In coda", running: "Browser aperto", done: "Completata", failed: "Fallita", cancelled: "Annullata" };
const SOURCE_LABEL: Record<string, string> = { profile: "profilo", stored: "risposta salvata", user: "da te", ai: "AI", document: "documento" };

interface Props {
  applicationId: string;
  status: ApplicationStatus;
  source: string;
  host: string;
  playwrightAllowed: boolean;
  answers: Record<string, { label: string; value: string; source: string; confirmed: boolean }>;
  tasks: { id: string; status: string; error: string | null; createdAt: string; result: { message?: string } | null }[];
}

export function FillPanel({ applicationId, status, source, host, playwrightAllowed, answers, tasks }: Props) {
  const [pending, startTransition] = useTransition();
  const unlocked = FILL_STATES.includes(status);
  const entries = Object.values(answers);
  const active = tasks.some((t) => t.status === "queued" || t.status === "running");

  return (
    <div className="space-y-4">
      <Alert>
        <ShieldCheck className="size-4" />
        <AlertTitle>L&apos;invio finale è sempre tuo</AlertTitle>
        <AlertDescription>
          Jopper propone le risposte, tu le confermi nella pagina, poi premi tu il pulsante di invio. Si ferma su login, CAPTCHA e domande sensibili.
        </AlertDescription>
      </Alert>
      {!unlocked ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Approva il CV e porta la candidatura in <strong>Approvata per compilazione</strong> per sbloccare la compilazione.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className={source === "linkedin" ? "border-primary/40" : undefined}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Puzzle className="size-4" /> Estensione browser
                {source === "linkedin" ? <Badge variant="secondary" className="font-normal">consigliata</Badge> : null}
              </CardTitle>
              <CardDescription>Per LinkedIn (Candidatura semplice) e qualsiasi sito, nel tuo browser e con la tua sessione.</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="list-decimal space-y-1 pl-4 text-sm text-muted-foreground">
                <li>Apri la pagina della candidatura{host ? ` (${host})` : ""}.</li>
                <li>Su LinkedIn apri il modulo &quot;Candidatura semplice&quot;.</li>
                <li>Icona Jopper → scegli questa candidatura → Prepara compilazione.</li>
                <li>Ripeti a ogni step del modulo, poi invia tu.</li>
              </ol>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <MonitorPlay className="size-4" /> Browser assistito
              </CardTitle>
              <CardDescription>Apre una finestra visibile su career site supportati (Greenhouse, Lever, SmartRecruiters).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {playwrightAllowed ? (
                <>
                  <Button
                    disabled={pending || active}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await startBrowserFillAction(applicationId);
                        if (res.ok) toast.success("Sessione in coda: la finestra si apre a breve");
                        else toast.error(res.error);
                      })
                    }
                  >
                    {pending ? <Loader2 className="size-4 animate-spin" /> : <MonitorPlay className="size-4" />}
                    {active ? "Sessione attiva" : "Apri e compila"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Richiede il worker in esecuzione: <code className="rounded bg-muted px-1">pnpm worker</code>
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {source === "linkedin" ? "LinkedIn non viene automatizzato: usa l'estensione." : `${host || "Questo sito"} non è nell'allowlist Playwright (Impostazioni). Usa l'estensione.`}
                </p>
              )}
              {tasks.slice(0, 3).map((t) => (
                <div key={t.id} className="flex items-start justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{new Date(t.createdAt).toLocaleString("it-IT")}</span>
                  <span className="text-right">
                    <Badge variant="outline" className="font-normal">
                      {TASK_LABEL[t.status] ?? t.status}
                    </Badge>
                    {t.error || t.result?.message ? <span className="mt-1 block text-muted-foreground">{t.error ?? t.result?.message}</span> : null}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
      {entries.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Risposte confermate</CardTitle>
            <CardDescription>Salvate cifrate in locale; riusate se il form viene riaperto.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {entries.map((a) => (
                <li key={a.label} className="grid gap-1 px-6 py-3 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] sm:items-center sm:gap-4">
                  <span className="font-medium">{a.label}</span>
                  <span className="truncate text-muted-foreground" title={a.value}>
                    {a.value}
                  </span>
                  <Badge variant="outline" className="w-fit font-normal">
                    {SOURCE_LABEL[a.source] ?? a.source}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
