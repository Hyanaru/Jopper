import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

const CANDIDATES = [
  process.env.JOPPER_SOFFICE,
  "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
  "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
  "/Applications/LibreOffice.app/Contents/MacOS/soffice",
  "/usr/bin/soffice",
  "/usr/bin/libreoffice",
].filter((p): p is string => Boolean(p));

export function findSoffice(): string | null {
  return CANDIDATES.find((p) => existsSync(p)) ?? null;
}

/** Converts DOCX to PDF locally with LibreOffice (headless). Returns null when LibreOffice is not installed. */
export async function convertDocxToPdf(docxPath: string): Promise<{ path: string } | { path: null; reason: string }> {
  const soffice = findSoffice();
  if (!soffice) return { path: null, reason: "LibreOffice non trovato: installalo o imposta JOPPER_SOFFICE per esportare in PDF" };
  const outDir = path.dirname(docxPath);
  // A dedicated profile dir avoids clashing with a LibreOffice instance the user has open.
  const profileDir = `file:///${path.join(outDir, ".lo-profile").replace(/\\/g, "/")}`;
  await run(soffice, [`-env:UserInstallation=${profileDir}`, "--headless", "--convert-to", "pdf", "--outdir", outDir, docxPath], { timeout: 120_000 });
  const pdf = docxPath.replace(/\.docx$/i, ".pdf");
  return existsSync(pdf) ? { path: pdf } : { path: null, reason: "Conversione PDF fallita" };
}
