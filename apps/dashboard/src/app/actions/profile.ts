"use server";

import { writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { importVaultDocuments, proposeProfileFromDocuments, withIds, type ProfileProposal } from "@jopper/core";
import { createReferenceCvTemplate, inspectTemplate, type VaultDocumentKind } from "@jopper/documents";
import type { CandidateProfile } from "@jopper/domain";
import { getContext, runAction } from "@/lib/server";

const KINDS: VaultDocumentKind[] = ["source_cv", "cv_example", "cover_example", "cv_template", "experience_notes"];

export async function importDocumentsAction(formData: FormData) {
  return runAction(async () => {
    const kind = String(formData.get("kind")) as VaultDocumentKind;
    if (!KINDS.includes(kind)) throw new Error("Tipo documento non valido");
    const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) throw new Error("Seleziona almeno un file");
    const ctx = await getContext();
    const docs = await importVaultDocuments(
      ctx,
      await Promise.all(files.map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) }))),
      kind,
    );
    if (kind === "cv_template" && docs[0]) {
      const doc = docs[0];
      let target = doc.originalPath;
      let valid = false;
      if (doc.format === "docx") {
        try {
          valid = inspectTemplate(readFileSync(target)).valid;
        } catch {
          valid = false;
        }
      }
      if (!valid) {
        target = path.join(path.dirname(doc.originalPath), "template.docx");
        writeFileSync(target, await createReferenceCvTemplate());
      }
      ctx.store.settings.update((s) => ({ ...s, cvTemplatePath: target }));
    }
    revalidatePath("/profile");
    return docs.length;
  }, "Documenti importati");
}

export async function removeDocumentAction(id: string) {
  return runAction(async () => {
    const ctx = await getContext();
    ctx.vault.remove(id);
    ctx.store.audit.record({ actor: "user", action: "vault.removed", entityType: "vault_document", entityId: id, details: {} });
    revalidatePath("/profile");
  });
}

export async function proposeProfileAction(documentIds: string[]) {
  return runAction<ProfileProposal>(async () => proposeProfileFromDocuments(await getContext(), documentIds));
}

export async function saveProfileAction(profile: CandidateProfile, note: string) {
  return runAction(async () => {
    const ctx = await getContext();
    const saved = ctx.store.profile.save(withIds(profile), note);
    revalidatePath("/profile");
    revalidatePath("/");
    return saved.version;
  }, "Profilo salvato");
}
