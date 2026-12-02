"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Reloads the server page while a background task is still running. */
export function LiveRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}
