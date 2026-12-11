"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Reloads the server page while a background task is still running. Pauses when the tab is hidden. */
export function LiveRefresh({ active, intervalMs = 5000 }: { active: boolean; intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(tick, intervalMs);
    };

    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) {
        schedule();
        return;
      }
      router.refresh();
      schedule();
    };

    const onVisibility = () => {
      if (!document.hidden) tick();
    };

    document.addEventListener("visibilitychange", onVisibility);
    schedule();
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, intervalMs, router]);
  return null;
}
