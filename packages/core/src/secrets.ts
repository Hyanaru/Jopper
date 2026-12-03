import type { Store } from "@jopper/db";
import type { AppSettings } from "@jopper/domain";

/** Saved ciphertext wins. Otherwise the named environment variable. */
export function revealSecret(store: Store, encrypted: string, envName: string, env: NodeJS.ProcessEnv = process.env): string {
  if (encrypted) {
    try {
      const value = store.openSecret(encrypted);
      if (value) return value;
    } catch {
      // A key saved with another master key is ignored; the env var can still work.
    }
  }
  return env[envName] ?? "";
}

export function revealAiKey(store: Store, settings: AppSettings = store.settings.get()): string {
  if (settings.ai.kind === "none") return "";
  return revealSecret(store, settings.ai.apiKeyEnc, settings.ai.apiKeyEnv);
}

export function revealAdzuna(store: Store, settings: AppSettings = store.settings.get()): { appId: string; appKey: string } | undefined {
  const appId = revealSecret(store, settings.adzuna.appIdEnc, settings.adzuna.appIdEnv);
  const appKey = revealSecret(store, settings.adzuna.appKeyEnc, settings.adzuna.appKeyEnv);
  return appId && appKey ? { appId, appKey } : undefined;
}
