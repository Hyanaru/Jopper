import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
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

const BROWSERS = [
  process.env.JOPPER_BROWSER,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter((p): p is string => Boolean(p));

export function findSoffice(): string | null {
  return CANDIDATES.find((p) => existsSync(p)) ?? null;
}

export function findBrowser(): string | null {
  return BROWSERS.find((p) => existsSync(p)) ?? null;
}

export function pdfEngineAvailable(): boolean {
  return Boolean(findBrowser() || findSoffice());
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

/**
 * Prints styled HTML to PDF with Chrome or Edge. LibreOffice is not required.
 * A throwaway profile avoids clashing with the browser the user already has open.
 */
export async function htmlToPdf(html: string, pdfPath: string): Promise<{ path: string } | { path: null; reason: string }> {
  const browser = findBrowser();
  if (!browser) return { path: null, reason: "Chrome o Edge non trovati: imposta JOPPER_BROWSER per esportare in PDF" };
  const dir = mkdtempSync(path.join(tmpdir(), "jopper-pdf-"));
  const htmlPath = path.join(dir, "document.html");
  writeFileSync(htmlPath, html, "utf8");
  try {
    await run(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-pdf-header-footer",
        `--user-data-dir=${path.join(dir, "profile")}`,
        `--print-to-pdf=${pdfPath}`,
        pathToFileURL(htmlPath).href,
      ],
      { timeout: 60_000 },
    );
    return existsSync(pdfPath) && statSync(pdfPath).size > 1000 ? { path: pdfPath } : { path: null, reason: "Il browser non ha scritto il PDF" };
  } catch (err) {
    return { path: null, reason: `PDF non generato: ${(err as Error).message}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
