import { timingSafeEqual } from "node:crypto";
import type { JopperContext } from "@jopper/core";
import { getContext } from "@/lib/server";

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const allowed = /^(chrome|moz|safari-web)-extension:\/\//.test(origin);
  return allowed
    ? {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": "content-type, x-jopper-token",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        vary: "origin",
      }
    : {};
}

export function preflight(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

function tokenMatches(expected: string | null, given: string | null) {
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Wraps an extension endpoint: pairing-token auth, CORS for extension origins only, JSON errors. */
export async function extensionRoute(request: Request, handler: (ctx: JopperContext) => Promise<unknown>): Promise<Response> {
  const headers = { ...corsHeaders(request), "content-type": "application/json", "cache-control": "no-store" };
  const ctx = await getContext();
  if (!tokenMatches(ctx.store.settings.get().extensionToken, request.headers.get("x-jopper-token"))) {
    return new Response(JSON.stringify({ error: "Token non valido: rigeneralo in Impostazioni > Estensione" }), { status: 401, headers });
  }
  try {
    return new Response(JSON.stringify(await handler(ctx)), { status: 200, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 400, headers });
  }
}
