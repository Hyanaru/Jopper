import { readFileSync } from "node:fs";
import path from "node:path";
import { formAnswersPrompt } from "@jopper/ai";
import { classifyField, labelSimilarity, matchOption, normalizeLabel, type FileProposal, type FormField, type ProfileFieldKey, type ProposedAnswer } from "@jopper/autofill";
import type { CoverLetterContent } from "@jopper/documents";
import { buildEvidenceIndex, newId, totalYearsOfExperience, type CandidateProfile } from "@jopper/domain";
import type { JopperContext } from "./context";

const CONFIDENCE_THRESHOLD = 0.7;
const FILL_STATES = new Set(["approved_for_fill", "filling", "awaiting_submit"]);

function profileValue(profile: CandidateProfile, key: ProfileFieldKey): string {
  const id = profile.identity;
  const [first = "", ...rest] = id.fullName.trim().split(/\s+/);
  const current = profile.experiences.find((e) => e.end === null) ?? profile.experiences[0];
  switch (key) {
    case "first_name":
      return first;
    case "last_name":
      return rest.join(" ");
    case "full_name":
      return id.fullName;
    case "email":
      return id.email;
    case "phone":
      return id.phone;
    case "linkedin":
      return id.linkedinUrl;
    case "github":
      return id.githubUrl;
    case "website":
      return id.websiteUrl;
    case "city":
      return id.city;
    case "country":
      return id.country;
    case "address":
      return id.address;
    case "current_company":
      return current?.company ?? "";
    case "current_title":
      return current?.title ?? "";
  }
}

function answer(field: FormField, patch: Partial<ProposedAnswer>): ProposedAnswer {
  return {
    fieldId: field.fieldId,
    label: field.label,
    type: field.type,
    required: field.required,
    options: field.options,
    value: "",
    source: "none",
    confidence: 0,
    needsUser: true,
    reason: "",
    ...patch,
  };
}

/** Prefer PDF for uploads; fall back to DOCX. */
function approvedFile(ctx: JopperContext, applicationId: string, kind: "cv" | "cover_letter") {
  const doc = ctx.store.documents.approved(applicationId, kind);
  if (!doc) return null;
  const file = doc.files.find((f) => f.format === "pdf") ?? doc.files.find((f) => f.format === "docx");
  return file ? { doc, file } : null;
}

export function assertFillAllowed(ctx: JopperContext, applicationId: string) {
  const app = ctx.store.applications.get(applicationId);
  if (!app) throw new Error("Candidatura non trovata");
  if (!FILL_STATES.has(app.status)) throw new Error("La candidatura deve essere approvata per la compilazione (documenti approvati) prima di compilare il form");
  if (!ctx.store.documents.approved(applicationId, "cv")) throw new Error("Nessun CV approvato");
  return app;
}

/**
 * Proposes values for every field: confirmed answers → profile facts → stored answers → AI (non-sensitive only).
 * Nothing is filled here; the page overlay shows the proposals and the user confirms.
 */
export async function proposeAnswers(
  ctx: JopperContext,
  applicationId: string,
  fields: FormField[],
  opts: { inlineFiles?: boolean } = {},
): Promise<{ answers: ProposedAnswer[]; files: FileProposal[]; title: string }> {
  const app = assertFillAllowed(ctx, applicationId);
  const job = ctx.store.jobs.get(app.jobId)!;
  const { profile } = ctx.profile();
  const previous = ctx.store.applications.getFormAnswers(applicationId);
  const answers: ProposedAnswer[] = [];
  const files: FileProposal[] = [];
  const open: FormField[] = [];
  const usedFileKinds = new Set<string>();

  for (const field of fields) {
    const cls = classifyField(field);
    if (cls.kind === "file") {
      if (usedFileKinds.has(cls.doc)) continue;
      const found = approvedFile(ctx, applicationId, cls.doc);
      if (!found) {
        if (cls.doc === "cover_letter") answers.push(answer(field, { reason: "Nessuna cover letter approvata da allegare" }));
        continue;
      }
      usedFileKinds.add(cls.doc);
      const ext = path.extname(found.file.path).slice(1);
      files.push({
        fieldId: field.fieldId,
        label: field.label || (cls.doc === "cv" ? "CV" : "Cover letter"),
        kind: cls.doc,
        name: path.basename(found.file.path),
        mime: ext === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ...(opts.inlineFiles ? { base64: readFileSync(found.file.path).toString("base64") } : { path: found.file.path }),
      });
      continue;
    }
    if (field.type === "file") continue;

    const prev = previous[normalizeLabel(field.label)];
    if (prev?.confirmed && prev.value) {
      const v = matchOption(prev.value, field.options);
      if (v) {
        answers.push(answer(field, { value: v, source: "user", confidence: 1, needsUser: false, reason: "Già confermata per questa candidatura" }));
        continue;
      }
    }

    if (cls.kind === "profile") {
      const v = matchOption(profileValue(profile, cls.key), field.options);
      answers.push(v ? answer(field, { value: v, source: "profile", confidence: 0.95, needsUser: false }) : answer(field, { reason: "Dato non presente nel profilo" }));
      continue;
    }
    if (cls.kind === "cover_letter_text") {
      const cover = ctx.store.documents.approved(applicationId, "cover_letter");
      const content = cover?.content as CoverLetterContent | undefined;
      const text = content ? [content.greeting, ...content.paragraphs.map((p) => p.text), content.closing].filter(Boolean).join("\n\n") : "";
      answers.push(text ? answer(field, { value: text, source: "document", confidence: 0.95, needsUser: false }) : answer(field, { reason: "Approva prima una cover letter" }));
      continue;
    }

    const stored = profile.answers
      .map((a) => ({ a, score: labelSimilarity(a.question, field.label) }))
      .filter((x) => x.score >= 0.5)
      .sort((x, y) => y.score - x.score)[0];
    if (stored) {
      const v = matchOption(stored.a.answer, field.options);
      if (v) {
        const sensitive = cls.kind === "sensitive" || stored.a.sensitive;
        answers.push(
          answer(field, {
            value: v,
            source: "stored",
            confidence: Math.min(0.95, 0.5 + stored.score / 2),
            needsUser: sensitive || stored.score < 0.6,
            reason: `Da risposta salvata: "${stored.a.question}"`,
          }),
        );
        continue;
      }
    }
    if (cls.kind === "sensitive") {
      answers.push(answer(field, { reason: cls.reason }));
      continue;
    }
    if (cls.kind === "salary") {
      answers.push(answer(field, { reason: "Retribuzione: salva una risposta nel profilo o inseriscila tu" }));
      continue;
    }
    open.push(field);
  }

  if (open.length) {
    const gateway = ctx.gateway();
    if (!gateway.available) {
      for (const f of open) answers.push(answer(f, { reason: "Nessun provider AI: rispondi tu" }));
    } else {
      const evidence = buildEvidenceIndex(profile).filter((e) => e.kind !== "skill");
      const c = profile.preferences.constraints;
      try {
        const result = await gateway.run(formAnswersPrompt, {
          job: { title: job.title, company: job.company },
          questions: open.map((f) => ({ fieldId: f.fieldId, label: f.label, type: f.type, options: f.options, required: f.required })),
          storedAnswers: profile.answers.filter((a) => !a.sensitive).map((a) => ({ question: a.question, answer: a.answer })),
          evidence: evidence.slice(0, 40).map((e) => ({ id: e.id, text: e.text })),
          facts: {
            yearsOfExperience: String(Math.round(totalYearsOfExperience(profile))),
            seniority: profile.currentSeniority ?? "",
            noticePeriod: profile.preferences.noticePeriod,
            willingToRelocate: profile.preferences.relocation ? "yes" : "no",
            workAuthorization: c.workAuthorizationCountries.join(", "),
            languages: profile.languages.map((l) => `${l.name} ${l.level}`).join(", "),
          },
        });
        for (const f of open) {
          const a = result.output.answers.find((x) => x.fieldId === f.fieldId);
          const v = a ? matchOption(a.value, f.options) : null;
          if (!a || !v) {
            answers.push(answer(f, { reason: a?.reason || "Nessuna risposta affidabile" }));
            continue;
          }
          answers.push(
            answer(f, {
              value: v,
              source: "ai",
              confidence: a.confidence,
              needsUser: a.needsUser || a.confidence < CONFIDENCE_THRESHOLD,
              reason: a.reason,
            }),
          );
        }
      } catch (err) {
        for (const f of open) answers.push(answer(f, { reason: `AI non disponibile: ${(err as Error).message}` }));
      }
    }
  }

  const order = new Map(fields.map((f, i) => [f.fieldId, i]));
  answers.sort((a, b) => (order.get(a.fieldId) ?? 0) - (order.get(b.fieldId) ?? 0));
  if (app.status === "approved_for_fill") ctx.store.applications.transition(applicationId, "filling", "system");
  ctx.store.audit.record({
    actor: "system",
    action: "form.proposed",
    entityType: "application",
    entityId: applicationId,
    details: { fields: fields.length, proposed: answers.filter((a) => a.value).length, needsUser: answers.filter((a) => a.needsUser).length, files: files.length },
  });
  return { answers, files, title: `${job.title} · ${job.company}` };
}

/**
 * Stores what the user confirmed in the overlay (encrypted). Optionally remembers free-text answers
 * in the profile so the same question is answered next time.
 */
export function confirmAnswers(
  ctx: JopperContext,
  applicationId: string,
  confirmed: { label: string; value: string; source: string }[],
  opts: { remember?: boolean; actor?: "user" | "extension" | "worker" } = {},
) {
  const app = assertFillAllowed(ctx, applicationId);
  const current = ctx.store.applications.getFormAnswers(applicationId);
  for (const c of confirmed) current[normalizeLabel(c.label)] = { label: c.label, value: c.value, source: c.source, confirmed: true };
  ctx.store.applications.saveFormAnswers(applicationId, current);

  if (opts.remember) {
    const { profile } = ctx.profile();
    const fresh = confirmed.filter(
      (c) => (c.source === "user" || c.source === "ai") && c.value.length < 1000 && !profile.answers.some((a) => labelSimilarity(a.question, c.label) >= 0.8),
    );
    if (fresh.length) {
      ctx.store.profile.save(
        { ...profile, answers: [...profile.answers, ...fresh.map((c) => ({ id: newId("ans"), question: c.label, answer: c.value, tags: ["form"], sensitive: false }))] },
        `Risposte salvate dalla candidatura ${applicationId}`,
      );
    }
  }
  if (app.status === "filling" || app.status === "approved_for_fill") ctx.store.applications.transition(applicationId, "awaiting_submit", opts.actor ?? "user");
  const checklist = ctx.store.applications.get(applicationId)!.checklist;
  ctx.store.applications.update(applicationId, { checklist: checklist.map((c) => (c.id === "answers_checked" ? { ...c, done: true } : c)) });
  ctx.store.audit.record({ actor: opts.actor ?? "user", action: "form.confirmed", entityType: "application", entityId: applicationId, details: { answers: confirmed.length } });
}
