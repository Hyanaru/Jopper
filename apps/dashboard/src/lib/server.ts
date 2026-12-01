import { createContext, type JopperContext } from "@jopper/core";
import { getStore } from "@jopper/db";

const globalForJopper = globalThis as unknown as { __jopperContext?: Promise<JopperContext> };

/** Server-only singleton: one SQLite connection per Next.js server process. */
export function getContext(): Promise<JopperContext> {
  if (typeof window !== "undefined") throw new Error("getContext() is server-only");
  globalForJopper.__jopperContext ??= getStore().then((store) => createContext(store));
  return globalForJopper.__jopperContext;
}

export type ActionResult<T = undefined> = { ok: true; data: T; message?: string } | { ok: false; error: string };

export async function runAction<T>(fn: () => Promise<T> | T, message?: string): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn(), message };
  } catch (error) {
    console.error(error);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
