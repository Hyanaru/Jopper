import type { AiCallRecord } from "@jopper/domain";
import { EmptyState } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const PURPOSE: Record<string, string> = {
  "profile.normalize": "Lettura CV",
  "job.requirements": "Requisiti offerta",
  "fit.assess": "Valutazione fit",
  "cv.tailor": "CV su misura",
  "cover.letter": "Cover letter",
  "form.answers": "Risposte form",
};

export function AiCallLog({ calls }: { calls: AiCallRecord[] }) {
  if (!calls.length) {
    return <EmptyState title="Nessuna chiamata AI" description="Qui comparirà ogni invio a un provider esterno: cosa, a chi e perché." />;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Registro chiamate AI</CardTitle>
        <CardDescription>Ultime {calls.length}. Il testo mostrato è esattamente quello inviato, già pseudonimizzato.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <ul className="divide-y">
          {calls.map((c) => (
            <li key={c.id} className="px-6 py-3">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="font-medium">{PURPOSE[c.purpose] ?? c.purpose}</span>
                  <span className="text-muted-foreground">{c.provider}:{c.model}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {new Date(c.at).toLocaleString("it-IT")} · {(c.durationMs / 1000).toFixed(1)}s
                  </span>
                  <Badge
                    variant="outline"
                    className={cn("ml-auto font-normal", c.status === "ok" ? "border-success/30 text-success" : "border-destructive/30 text-destructive")}
                  >
                    {c.status}
                  </Badge>
                </summary>
                <div className="mt-3 space-y-2 text-xs">
                  <p className="text-muted-foreground">
                    Campi inviati: {c.sentFields.join(", ")} · prompt {c.promptVersion}
                  </p>
                  {c.error ? <p className="text-destructive">{c.error}</p> : null}
                  {c.redactedPayload ? (
                    <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">{c.redactedPayload}</pre>
                  ) : (
                    <p className="text-muted-foreground">Payload non conservato (impostazione privacy). SHA-256: {c.payloadSha256.slice(0, 16)}…</p>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
