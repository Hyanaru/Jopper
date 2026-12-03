"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { AppSettings, type AppSettings as Settings } from "@jopper/domain";
import { getContext, runAction } from "@/lib/server";

function keepSecrets(current: Settings, next: Settings): Settings {
  const ai =
    next.ai.kind === "none"
      ? next.ai
      : { ...next.ai, apiKeyEnc: current.ai.kind === next.ai.kind ? current.ai.apiKeyEnc : "" };
  return {
    ...next,
    ai,
    adzuna: { ...next.adzuna, appIdEnc: current.adzuna.appIdEnc, appKeyEnc: current.adzuna.appKeyEnc },
  };
}

/** Saves everything except secrets, which stay encrypted and are updated by their own actions. */
export async function saveSettingsAction(input: unknown) {
  return runAction(async () => {
    const ctx = await getContext();
    const current = ctx.store.settings.get();
    const parsed = keepSecrets(
      current,
      AppSettings.parse({
        ...(input as object),
        extensionToken: current.extensionToken,
        cvTemplatePath: current.cvTemplatePath,
        account: current.account,
      }),
    );
    if (parsed.ai.kind !== "none" && !/^[A-Z][A-Z0-9_]{0,40}$/.test(parsed.ai.apiKeyEnv)) {
      throw new Error("Il nome della variabile d'ambiente non è valido. Il token si incolla nel campo Token.");
    }
    if (parsed.scoring.reviewThreshold > parsed.scoring.applyThreshold) throw new Error("La soglia 'da valutare' deve essere ≤ della soglia 'candidati'");
    parsed.browser.playwrightAllowlist = parsed.browser.playwrightAllowlist.filter((h) => !/linkedin\.com$/i.test(h));
    ctx.store.settings.save(parsed);
    ctx.store.audit.record({ actor: "user", action: "settings.updated", entityType: "settings", entityId: null, details: { ai: parsed.ai.kind } });
    revalidatePath("/", "layout");
  }, "Impostazioni salvate");
}

export async function rotateExtensionTokenAction(revoke = false) {
  return runAction(async () => {
    const ctx = await getContext();
    const token = revoke ? null : `jpr_${randomBytes(24).toString("base64url")}`;
    ctx.store.settings.update((s) => ({ ...s, extensionToken: token }));
    ctx.store.audit.record({ actor: "user", action: revoke ? "extension.token_revoked" : "extension.token_rotated", entityType: "settings", entityId: null, details: {} });
    revalidatePath("/settings");
    return token;
  });
}

/** Stores the provider token encrypted. An empty token keeps the one already saved. */
export async function saveAiTokenAction(token: string, clear = false) {
  return runAction(async () => {
    const ctx = await getContext();
    const current = ctx.store.settings.get();
    if (current.ai.kind === "none") throw new Error("Scegli prima un provider e salva");
    const value = token.trim();
    ctx.store.settings.update((s) => {
      if (s.ai.kind === "none") return s;
      return { ...s, ai: { ...s.ai, apiKeyEnc: clear || !value ? "" : ctx.store.seal(value) } };
    });
    ctx.store.audit.record({ actor: "user", action: clear ? "settings.ai_token_cleared" : "settings.ai_token_saved", entityType: "settings", entityId: null, details: { provider: current.ai.kind } });
    revalidatePath("/settings");
  }, clear ? "Token rimosso" : "Token salvato");
}

/** Stores Adzuna credentials encrypted. An empty field keeps the saved value. */
export async function saveAdzunaAction(appId: string, appKey: string, clear = false) {
  return runAction(async () => {
    const ctx = await getContext();
    const id = appId.trim();
    const key = appKey.trim();
    ctx.store.settings.update((s) => ({
      ...s,
      adzuna: {
        ...s.adzuna,
        appIdEnc: clear ? "" : id ? ctx.store.seal(id) : s.adzuna.appIdEnc,
        appKeyEnc: clear ? "" : key ? ctx.store.seal(key) : s.adzuna.appKeyEnc,
      },
    }));
    ctx.store.audit.record({ actor: "user", action: clear ? "settings.adzuna_cleared" : "settings.adzuna_saved", entityType: "settings", entityId: null, details: {} });
    revalidatePath("/settings");
  }, clear ? "Credenziali Adzuna rimosse" : "Credenziali Adzuna salvate");
}

/** Stores the account used to register on career sites. An empty password keeps the one already saved. */
export async function saveAccountAction(email: string, password: string, clearPassword = false) {
  return runAction(async () => {
    const ctx = await getContext();
    const clean = email.trim();
    if (clean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error("Email non valida");
    ctx.store.settings.update((s) => ({
      ...s,
      account: {
        email: clean,
        passwordEnc: clearPassword ? "" : password ? ctx.store.seal(password) : s.account.passwordEnc,
      },
    }));
    ctx.store.audit.record({ actor: "user", action: "account.saved", entityType: "settings", entityId: null, details: { hasPassword: Boolean(password) && !clearPassword } });
    revalidatePath("/settings");
  }, "Account salvato");
}

export async function resetTemplateAction() {
  return runAction(async () => {
    const ctx = await getContext();
    ctx.store.settings.update((s) => ({ ...s, cvTemplatePath: null }));
    revalidatePath("/settings");
  });
}

export async function restoreBackupAction(formData: FormData) {
  return runAction(async () => {
    const file = formData.get("file");
    const passphrase = String(formData.get("passphrase") ?? "");
    if (!(file instanceof File)) throw new Error("Seleziona un file di backup");
    const ctx = await getContext();
    ctx.store.restoreEncryptedBackup(await file.text(), passphrase);
    ctx.store.audit.record({ actor: "user", action: "data.restored", entityType: "store", entityId: null, details: {} });
    revalidatePath("/", "layout");
  }, "Backup ripristinato");
}

export async function wipeDataAction(confirmation: string) {
  return runAction(async () => {
    if (confirmation !== "ELIMINA") throw new Error('Scrivi ELIMINA per confermare');
    const ctx = await getContext();
    ctx.store.wipeAll({ includeFiles: true });
    revalidatePath("/", "layout");
  }, "Tutti i dati locali sono stati eliminati");
}
