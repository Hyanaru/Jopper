import { z } from "zod";
import { confirmAnswers } from "@jopper/core";
import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return extensionRoute(request, async (ctx) => {
    const body = z
      .object({ answers: z.array(z.object({ label: z.string().max(500), value: z.string().max(20_000), source: z.string().max(20) })).max(150) })
      .parse(await request.json());
    confirmAnswers(ctx, id, body.answers, { actor: "extension" });
    return { ok: true };
  });
}
