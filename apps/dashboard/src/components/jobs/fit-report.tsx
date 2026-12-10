import { AlertTriangle, CheckCircle2, CircleDashed, CircleSlash, GraduationCap, Repeat2 } from "lucide-react";
import type { FitReport } from "@jopper/domain";
import { DecisionBadge } from "@/components/badges";
import { OmissionHintCard } from "@/components/jobs/omission-hint-card";
import { ManualEvidenceForm } from "@/components/jobs/manual-evidence-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const SCORE_LABELS: [keyof FitReport["scores"], string][] = [
  ["skills", "Competenze"],
  ["impact", "Impatto dimostrato"],
  ["domain", "Dominio"],
  ["seniority", "Seniority"],
  ["preferences", "Preferenze"],
];

const GAP_META = {
  transferable: { label: "Trasferibile", icon: Repeat2, className: "text-primary" },
  learnable_7_days: { label: "Imparabile in 7 giorni", icon: GraduationCap, className: "text-success" },
  blocking: { label: "Bloccante", icon: CircleSlash, className: "text-destructive" },
  unknown: { label: "Da verificare", icon: CircleDashed, className: "text-muted-foreground" },
} as const;

export function FitReportView({
  report,
  evidence,
  stale,
  jobId,
  experiences,
}: {
  report: FitReport;
  evidence: Record<string, string>;
  stale: boolean;
  jobId: string;
  experiences?: { id: string; label: string }[];
}) {
  const experienceOptions = experiences ?? [];
  const total = Math.round(report.scores.total * 100);
  const hintsByReq = new Map((report.omissionHints ?? []).map((h) => [h.requirementId, h]));
  return (
    <div className="space-y-6">
      {stale ? (
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertTitle>Profilo cambiato</AlertTitle>
          <AlertDescription>Questa valutazione usa la versione v{report.profileVersion} del profilo. Rivaluta per aggiornarla.</AlertDescription>
        </Alert>
      ) : null}
      {!report.hardFilter.passed ? (
        <Alert variant="destructive">
          <CircleSlash className="size-4" />
          <AlertTitle>Vincoli bloccanti non rispettati</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {report.hardFilter.failures.map((f) => (
                <li key={f.rule}>{f.detail}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>Fit report</CardTitle>
            <CardDescription>
              {report.aiProvider ? `Valutato con ${report.aiProvider}` : "Valutazione euristica locale"} · {new Date(report.createdAt).toLocaleString("it-IT")}
            </CardDescription>
          </div>
          <div className="text-right">
            <p className="text-3xl font-semibold tracking-tight tabular-nums">{total}</p>
            <DecisionBadge decision={report.decision} />
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            {SCORE_LABELS.map(([key, label]) => {
              const value = Math.round(report.scores[key] * 100);
              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium tabular-nums">{value}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full rounded-full", value >= 68 ? "bg-success" : value >= 50 ? "bg-warning" : "bg-muted-foreground/40")} style={{ width: `${value}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          {report.rationale ? <p className="rounded-lg bg-muted/50 p-3 text-sm leading-relaxed whitespace-pre-line">{report.rationale}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Requisiti ed evidenze</CardTitle>
          <CardDescription>
            Ogni requisito è collegato ai fatti del tuo profilo. Se manca qualcosa che hai fatto ma non hai documentato, conferma l&apos;ipotesi o aggiungi tu il fatto: va nel vault e nel profilo, poi il fit si aggiorna.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y">
            {report.requirements.map((req) => {
              const match = report.matches.find((m) => m.requirementId === req.id);
              const gap = report.gaps.find((g) => g.requirementId === req.id);
              const meta = gap ? GAP_META[gap.classification] : null;
              return (
                <li key={req.id} className="space-y-2 px-6 py-4">
                  <div className="flex items-start gap-3">
                    {match?.coverage === "covered" ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Coperto" />
                    ) : meta ? (
                      <meta.icon className={cn("mt-0.5 size-4 shrink-0", meta.className)} aria-label={meta.label} />
                    ) : (
                      <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{req.text}</p>
                        <Badge variant={req.importance === "must" ? "secondary" : "outline"} className="text-[11px] font-normal">
                          {req.importance === "must" ? "obbligatorio" : "preferenziale"}
                        </Badge>
                        {match?.coverage === "partial" ? (
                          <Badge variant="outline" className="text-[11px] font-normal">
                            parziale
                          </Badge>
                        ) : null}
                        {meta && match?.coverage !== "covered" ? (
                          <Badge variant="outline" className={cn("text-[11px] font-normal", meta.className)}>
                            {meta.label}
                          </Badge>
                        ) : null}
                      </div>
                      {match && match.evidenceIds.length > 0 ? (
                        <ul className="space-y-1">
                          {match.evidenceIds.slice(0, 3).map((id) => (
                            <li key={id} className="border-l-2 border-success/40 pl-2 text-xs text-muted-foreground">
                              {evidence[id] ?? id}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {gap && match?.coverage !== "covered" ? (
                        <div className="space-y-1 text-xs text-muted-foreground">
                          <p>{gap.rationale}</p>
                          {gap.transferFrom.map((id) => (
                            <p key={id} className="border-l-2 border-primary/40 pl-2">
                              {evidence[id] ?? id}
                            </p>
                          ))}
                          {gap.learningPlan ? (
                            <p className="rounded-md bg-success/8 p-2 text-foreground/80">
                              <span className="font-medium">Piano: </span>
                              {gap.learningPlan}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      {match?.note ? <p className="text-xs text-muted-foreground italic">{match.note}</p> : null}
                      {match?.coverage !== "covered" ? (
                        <div className="space-y-2 pt-2">
                          {hintsByReq.get(req.id) ? (
                            <OmissionHintCard jobId={jobId} hint={hintsByReq.get(req.id)!} experiences={experienceOptions} />
                          ) : null}
                          <ManualEvidenceForm
                            jobId={jobId}
                            requirementId={req.id}
                            experiences={experienceOptions}
                            defaultExperienceId={hintsByReq.get(req.id)?.experienceId ?? experienceOptions[0]?.id}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
