import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const DECISION: Record<string, { label: string; className: string }> = {
  apply: { label: "Candidati", className: "bg-success/12 text-success border-success/25" },
  review: { label: "Da valutare", className: "bg-warning/15 text-[color-mix(in_oklch,var(--warning),black_35%)] border-warning/30 dark:text-warning" },
  skip: { label: "Scarta", className: "bg-muted text-muted-foreground" },
};

export function DecisionBadge({ decision, className }: { decision: string | null | undefined; className?: string }) {
  if (!decision) return <Badge variant="outline" className={cn("font-normal text-muted-foreground", className)}>Non valutata</Badge>;
  const d = DECISION[decision] ?? { label: decision, className: "" };
  return (
    <Badge variant="outline" className={cn("font-medium", d.className, className)}>
      {d.label}
    </Badge>
  );
}

export function ScorePill({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-sm text-muted-foreground">—</span>;
  const pct = Math.round(value * 100);
  return (
    <span className="inline-flex items-center gap-2 text-sm font-medium tabular-nums">
      <span className="relative h-1.5 w-12 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className={cn("absolute inset-y-0 left-0 rounded-full", pct >= 68 ? "bg-success" : pct >= 50 ? "bg-warning" : "bg-muted-foreground/50")} style={{ width: `${pct}%` }} />
      </span>
      {pct}
    </span>
  );
}

const REMOTE_LABEL: Record<string, string> = { remote: "Remoto", hybrid: "Ibrido", onsite: "In sede", unknown: "—" };
export function remoteLabel(value: string) {
  return REMOTE_LABEL[value] ?? value;
}

const STATUS_LABEL: Record<string, string> = {
  new: "Nuova",
  evaluated: "Valutata",
  shortlisted: "In shortlist",
  applying: "In preparazione",
  applied: "Inviata",
  skipped: "Scartata",
  archived: "Archiviata",
  draft: "Bozza",
  documents_ready: "Documenti pronti",
  approved_for_fill: "Approvata per compilazione",
  filling: "In compilazione",
  awaiting_submit: "In attesa di invio manuale",
  submitted: "Inviata",
  interview: "Colloquio",
  offer: "Offerta",
  rejected: "Rifiutata",
  withdrawn: "Ritirata",
};
export function statusLabel(value: string) {
  return STATUS_LABEL[value] ?? value;
}
