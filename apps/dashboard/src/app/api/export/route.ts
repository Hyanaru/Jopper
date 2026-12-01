import { getContext } from "@/lib/server";

/** Local data export. Same-origin only: the dashboard listens on 127.0.0.1. */
export async function GET(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) return new Response("Forbidden", { status: 403 });
  const ctx = await getContext();
  const stamp = new Date().toISOString().slice(0, 10);
  ctx.store.audit.record({ actor: "user", action: "data.exported", entityType: "store", entityId: null, details: { encrypted: false } });
  return new Response(JSON.stringify(ctx.store.exportAll(), null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="jopper-export-${stamp}.json"`,
      "cache-control": "no-store",
    },
  });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== new URL(request.url).host) return new Response("Forbidden", { status: 403 });
  const form = await request.formData();
  const passphrase = String(form.get("passphrase") ?? "");
  const ctx = await getContext();
  try {
    const envelope = ctx.store.exportEncryptedBackup(passphrase);
    ctx.store.audit.record({ actor: "user", action: "data.exported", entityType: "store", entityId: null, details: { encrypted: true } });
    return new Response(envelope, {
      headers: {
        "content-type": "application/json",
        "content-disposition": `attachment; filename="jopper-backup-${new Date().toISOString().slice(0, 10)}.jopper"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return new Response((err as Error).message, { status: 400 });
  }
}
