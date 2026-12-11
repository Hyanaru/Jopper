export type EvaluateTaskView = {
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  percent: number;
  label: string;
};

/** Pure helper — safe to call from Server Components. */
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
