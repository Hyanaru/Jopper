"use client";

import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export type EvaluateTaskView = {
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  percent: number;
  label: string;
};

export function evaluateTaskView(task: {
  status: string;
  payload: Record<string, unknown>;
  error?: string | null;
} | null): EvaluateTaskView | null {
  if (!task || (task.status !== "queued" && task.status !== "running")) return null;
  const raw = task.payload._progress as { percent?: number; label?: string } | undefined;
  if (task.status === "queued") {
    return { status: "queued", percent: Math.max(5, raw?.percent ?? 5), label: raw?.label ?? "In coda nel worker…" };
  }
  return {
    status: "running",
    percent: Math.max(10, Math.min(99, raw?.percent ?? 12)),
    label: raw?.label ?? "Valutazione in corso…",
  };
}

export function EvaluateProgressBanner({ task }: { task: EvaluateTaskView }) {
  const percent = task.status === "queued" ? Math.min(task.percent, 8) : task.percent;
  return (
    <div className="rounded-xl border border-primary/25 bg-primary/5 px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
            <p className="text-sm font-medium">
              {task.status === "queued" ? "Valutazione in coda" : "Valutazione in corso"}
            </p>
            <span className="rounded-md bg-background/80 px-1.5 py-0.5 text-xs font-medium tabular-nums text-foreground">
              {percent}%
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{task.label}</p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide",
            task.status === "queued" ? "border-warning/40 text-warning" : "border-primary/40 text-primary",
          )}
        >
          {task.status === "queued" ? "coda" : "attivo"}
        </span>
      </div>
      <Progress value={percent} className="mt-3 h-2.5" aria-label={`Avanzamento valutazione ${percent}%`} />
      <p className="mt-2 text-xs text-muted-foreground">La pagina si aggiorna da sola mentre il worker avanza.</p>
    </div>
  );
}
