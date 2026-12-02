import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { newId, nowIso } from "@jopper/domain";
import { detectFormat, extractText } from "./importers";

export type VaultDocumentKind = "cv_example" | "cover_example" | "source_cv" | "cv_template" | "experience_notes";

export interface VaultDocument {
  id: string;
  name: string;
  kind: VaultDocumentKind;
  format: string;
  sha256: string;
  importedAt: string;
  textPath: string;
  originalPath: string;
}

/** Local file vault for imported CVs, cover letter examples and templates (inside the git-ignored data dir). */
export class DocumentVault {
  constructor(private readonly root: string) {
    mkdirSync(root, { recursive: true });
  }

  async import(name: string, data: Buffer, kind: VaultDocumentKind): Promise<VaultDocument> {
    const format = detectFormat(name);
    if (!format) throw new Error(`Formato non supportato: ${name}`);
    const sha256 = createHash("sha256").update(data).digest("hex");
    const duplicate = this.list().find((d) => d.sha256 === sha256 && d.kind === kind);
    if (duplicate) return duplicate;
    const id = newId("doc");
    const dir = path.join(this.root, id);
    mkdirSync(dir, { recursive: true });
    const originalPath = path.join(dir, `original.${format}`);
    writeFileSync(originalPath, data);
    const textPath = path.join(dir, "text.txt");
    writeFileSync(textPath, kind === "cv_template" ? "" : await extractText(name, data));
    const doc: VaultDocument = { id, name, kind, format, sha256, importedAt: nowIso(), textPath, originalPath };
    writeFileSync(path.join(dir, "meta.json"), JSON.stringify(doc, null, 2));
    return doc;
  }

  list(kind?: VaultDocumentKind): VaultDocument[] {
    if (!existsSync(this.root)) return [];
    return readdirSync(this.root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && existsSync(path.join(this.root, e.name, "meta.json")))
      .map((e) => JSON.parse(readFileSync(path.join(this.root, e.name, "meta.json"), "utf8")) as VaultDocument)
      .filter((d) => !kind || d.kind === kind)
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt));
  }

  get(id: string): VaultDocument | null {
    return this.list().find((d) => d.id === id) ?? null;
  }

  text(id: string): string {
    const doc = this.get(id);
    return doc ? readFileSync(doc.textPath, "utf8") : "";
  }

  remove(id: string) {
    if (!/^doc_[a-z0-9]+$/.test(id)) throw new Error("Invalid document id");
    rmSync(path.join(this.root, id), { recursive: true, force: true });
  }
}
