import path from "node:path";
import { documentFile } from "@jopper/core";
import { getContext } from "@/lib/server";

const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  md: "text/markdown; charset=utf-8",
} as const;

export async function GET(request: Request, { params }: { params: Promise<{ id: string; format: string }> }) {
  const { id, format } = await params;
  if (!(format in MIME)) return new Response("Formato non supportato", { status: 400 });
  const file = documentFile(await getContext(), id, format as keyof typeof MIME);
  if (!file) return new Response("Non trovato", { status: 404 });
  const inline = new URL(request.url).searchParams.has("inline");
  return new Response(new Uint8Array(file.data), {
    headers: {
      "content-type": MIME[format as keyof typeof MIME],
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${path.basename(file.path)}"`,
      "cache-control": "no-store",
    },
  });
}
