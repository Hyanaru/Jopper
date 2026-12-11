"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { EvaluateTaskView } from "@/components/jobs/evaluate-progress-shared";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

const POLL_MS = 2500;

/** Polls a tiny JSON endpoint for progress; full page refresh only when the task ends. */
export function EvaluateProgressBanner({ jobId, initial }: { jobId: string; initial: EvaluateTaskView }) {
  const router = useRouter();
  const [task, setTask] = useState(initial);
  const wasActive = useRef(true);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(tick, ms);
    };

    const tick = async () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.hidden) {
        schedule(POLL_MS);
        return;
      }
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/evaluate-progress`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { active: boolean; task: EvaluateTaskView | null };
        if (cancelled) return;
        if (data.task) {
          setTask(data.task);
          wasActive.current = true;
          schedule(POLL_MS);
          return;
        }
        if (wasActive.current) {
          wasActive.current = false;
          router.refresh();
        }
      } catch {
        if (!cancelled) schedule(POLL_MS * 2);
      }
    };

    const onVisibility = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    schedule(POLL_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [jobId, router]);

  const percent = task.status === "queued" ? Math.min(task.percent, 8) : task.percent;
  return (
    <div className="rounded-xl border border-primary/25 bg-primary/5 px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
            <p className="text-sm font-medium">{task.status === "queued" ? "Valutazione in coda" : "Valutazione in corso"}</p>
            <span className="rounded-md bg-background/80 px-1.5 py-0.5 text-xs font-medium tabular-nums text-foreground">{percent}%</span>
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
      <p className="mt-2 text-xs text-muted-foreground">Aggiornamento leggero ogni pochi secondi; la pagina intera si ricarica solo a fine task.</p>
    </div>
  );
}
