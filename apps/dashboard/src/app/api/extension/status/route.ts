import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

export async function GET(request: Request) {
  return extensionRoute(request, async (ctx) => ({ ok: true, profileReady: ctx.profile().version > 0 }));
}
