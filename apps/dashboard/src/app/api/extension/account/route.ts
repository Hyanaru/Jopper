import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

/** Returns the local registration account to the extension. Never logged. */
export async function GET(request: Request) {
  return extensionRoute(request, async (ctx) => {
    const account = ctx.store.settings.get().account;
    if (!account.email || !account.passwordEnc) throw new Error("Imposta email e password in Impostazioni, sezione Account per le registrazioni");
    return { email: account.email, password: ctx.store.openSecret(account.passwordEnc) };
  });
}
