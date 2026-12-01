import { z } from "zod";
import { proposeAnswers } from "@jopper/core";
import { extensionRoute, preflight } from "@/lib/extension-api";

export const OPTIONS = preflight;

const Field = z.object({
  fieldId: z.string().max(40),
  label: z.string().max(500),
  type: z.string().max(30),
  name: z.string().max(200).default(""),
  required: z.boolean().default(false),
  options: z.array(z.string().max(300)).max(300).default([]),
  autocomplete: z.string().max(60).default(""),
  value: z.string().max(5000).default(""),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return extensionRoute(request, async (ctx) => {
    const body = z.object({ fields: z.array(Field).max(150), pageUrl: z.string().default("") }).parse(await request.json());
    const proposal = await proposeAnswers(ctx, id, body.fields, { inlineFiles: true });
    return { applicationId: id, title: proposal.title, answers: proposal.answers, files: proposal.files };
  });
}
