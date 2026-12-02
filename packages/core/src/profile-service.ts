import { normalizeProfilePrompt, type NormalizedProfileOutput } from "@jopper/ai";
import { expandArchives, guessContacts, type VaultDocument, type VaultDocumentKind } from "@jopper/documents";
import { CandidateProfile, newId, type Experience } from "@jopper/domain";
import type { JopperContext } from "./context";

export interface ProfileProposal {
  profile: CandidateProfile;
  uncertainties: string[];
  changes: string[];
  sourceDocumentIds: string[];
}

export async function importVaultDocuments(ctx: JopperContext, files: { name: string; data: Buffer }[], kind: VaultDocumentKind): Promise<VaultDocument[]> {
  const imported: VaultDocument[] = [];
  for (const file of expandArchives(files)) {
    const doc = await ctx.vault.import(file.name, file.data, kind);
    ctx.store.audit.record({ actor: "user", action: "vault.imported", entityType: "vault_document", entityId: doc.id, details: { name: doc.name, kind } });
    imported.push(doc);
  }
  return imported;
}

/**
 * Builds a profile proposal from imported CVs. Contacts are extracted locally; the AI only sees redacted text.
 * Nothing is persisted: the user reviews the proposal and saves it explicitly as a new profile version.
 */
export async function proposeProfileFromDocuments(ctx: JopperContext, documentIds: string[]): Promise<ProfileProposal> {
  const docs = documentIds.map((id) => ({ id, name: ctx.vault.get(id)?.name ?? id, text: ctx.vault.text(id) })).filter((d) => d.text);
  if (docs.length === 0) throw new Error("Nessun testo estratto dai documenti selezionati");
  const current = ctx.profile().profile;

  const contacts = guessContacts(docs.map((d) => d.text).join("\n"));
  const identity = {
    ...current.identity,
    email: current.identity.email || contacts.email || "",
    phone: current.identity.phone || contacts.phone || "",
    linkedinUrl: current.identity.linkedinUrl || contacts.linkedinUrl || "",
    githubUrl: current.identity.githubUrl || contacts.githubUrl || "",
  };
  const gateway = ctx.gateway();
  const { output } = await gateway.run(normalizeProfilePrompt, { documents: docs.map(({ name, text }) => ({ name, text })) });
  const merged = mergeNormalized(CandidateProfile.parse({ ...current, identity }), output);
  return { ...merged, uncertainties: output.uncertainties, sourceDocumentIds: documentIds };
}

/** Merges AI-normalized data into the existing profile without dropping what the user already curated. */
export function mergeNormalized(current: CandidateProfile, incoming: NormalizedProfileOutput): Omit<ProfileProposal, "uncertainties" | "sourceDocumentIds"> {
  const changes: string[] = [];
  const key = (company: string, title: string, start: string) => `${company.toLowerCase().trim()}|${title.toLowerCase().trim()}|${start.slice(0, 4)}`;
  const experiences: Experience[] = current.experiences.map((e) => ({ ...e, achievements: [...e.achievements] }));
  for (const exp of incoming.experiences) {
    const existing = experiences.find((e) => key(e.company, e.title, e.start) === key(exp.company, exp.title, exp.start));
    if (existing) {
      const known = new Set(existing.achievements.map((a) => a.text.toLowerCase()));
      const added = exp.achievements.filter((a) => !known.has(a.text.toLowerCase()));
      existing.achievements.push(...added.map((a) => ({ ...a, id: newId("ach") })));
      existing.skills = [...new Set([...existing.skills, ...exp.skills])];
      if (added.length) changes.push(`+${added.length} risultati in ${exp.title} @ ${exp.company}`);
      continue;
    }
    experiences.push({ ...exp, id: newId("exp"), achievements: exp.achievements.map((a) => ({ ...a, id: newId("ach") })) });
    changes.push(`Nuova esperienza: ${exp.title} @ ${exp.company}`);
  }
  experiences.sort((a, b) => (b.end ?? "9999").localeCompare(a.end ?? "9999") || b.start.localeCompare(a.start));

  const skillNames = new Set(current.skills.map((s) => s.name.toLowerCase()));
  const newSkills = incoming.skills.filter((s) => !skillNames.has(s.name.toLowerCase()));
  if (newSkills.length) changes.push(`+${newSkills.length} skill`);

  const eduKeys = new Set(current.education.map((e) => e.institution.toLowerCase()));
  const newEdu = incoming.education.filter((e) => !eduKeys.has(e.institution.toLowerCase()));
  if (newEdu.length) changes.push(`+${newEdu.length} titoli di studio`);

  const langKeys = new Set(current.languages.map((l) => l.name.toLowerCase()));
  const certKeys = new Set(current.certifications.map((c) => c.name.toLowerCase()));
  const projKeys = new Set(current.projects.map((p) => p.name.toLowerCase()));

  const profile = CandidateProfile.parse({
    ...current,
    headline: current.headline || incoming.headline,
    summary: current.summary || incoming.summary,
    currentSeniority: current.currentSeniority ?? incoming.currentSeniority,
    experiences,
    skills: [...current.skills, ...newSkills.map((s) => ({ ...s, aliases: [] }))],
    education: [...current.education, ...newEdu.map((e) => ({ ...e, id: newId("edu"), notes: "" }))],
    languages: [...current.languages, ...incoming.languages.filter((l) => !langKeys.has(l.name.toLowerCase()))],
    certifications: [...current.certifications, ...incoming.certifications.filter((c) => !certKeys.has(c.name.toLowerCase())).map((c) => ({ ...c, id: newId("cert") }))],
    projects: [...current.projects, ...incoming.projects.filter((p) => !projKeys.has(p.name.toLowerCase())).map((p) => ({ ...p, id: newId("proj") }))],
  });
  return { profile, changes };
}

/** Ensures every nested entity has an id (manual edits from the UI may omit them). */
export function withIds(input: unknown): CandidateProfile {
  const profile = CandidateProfile.parse(input);
  return {
    ...profile,
    experiences: profile.experiences.map((e) => ({
      ...e,
      id: e.id || newId("exp"),
      achievements: e.achievements.map((a) => ({ ...a, id: a.id || newId("ach") })),
    })),
    projects: profile.projects.map((p) => ({ ...p, id: p.id || newId("proj") })),
    education: profile.education.map((e) => ({ ...e, id: e.id || newId("edu") })),
    certifications: profile.certifications.map((c) => ({ ...c, id: c.id || newId("cert") })),
    answers: profile.answers.map((a) => ({ ...a, id: a.id || newId("ans") })),
  };
}
