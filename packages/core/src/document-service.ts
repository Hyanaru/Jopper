import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { coverLetterPrompt, tailorCvPrompt } from "@jopper/ai";
import {
  buildCvTemplateData,
  convertDocxToPdf,
  coverLetterFromText,
  coverLetterToText,
  cvToHtml,
  htmlToPdf,
  proseToHtml,
  createCoverLetterDocx,
  createDefaultCvTemplate,
  createReferenceCvTemplate,
  cvToMarkdown,
  cvLanguage,
  heuristicTailoredCv,
  inspectTemplate,
  qualityReport,
  renderDocxTemplate,
  validateCoverLetter,
  validateTailoredCv,
  type CoverLetterContent,
  type TailoredCv,
} from "@jopper/documents";
import { buildEvidenceIndex, newId, nowIso, type Application, type DocumentArtifact, type DocumentKind, type FitReport, type Job } from "@jopper/domain";
import type { JopperContext } from "./context";

const STYLE_EXAMPLE_CHARS = 3500;

function load(ctx: JopperContext, applicationId: string): { app: Application; job: Job; report: FitReport | null } {
  const app = ctx.store.applications.get(applicationId);
  if (!app) throw new Error("Candidatura non trovata");
  const job = ctx.store.jobs.get(app.jobId);
  if (!job) throw new Error("Offerta non trovata");
  return { app, job, report: ctx.store.fitReports.latestForJob(job.id) };
}

function styleExamples(ctx: JopperContext, kind: "cv_example" | "cover_example"): string[] {
  return ctx.vault
    .list(kind)
    .slice(0, 2)
    .map((d) => ctx.vault.text(d.id).slice(0, STYLE_EXAMPLE_CHARS))
    .filter(Boolean);
}

export function applicationDir(ctx: JopperContext, applicationId: string): string {
  if (!/^app_[a-z0-9]+$/.test(applicationId)) throw new Error("Invalid application id");
  const dir = path.join(ctx.store.dataDir, "applications", applicationId);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export async function resolveCvTemplate(ctx: JopperContext): Promise<{ buffer: Buffer; source: "user" | "default" }> {
  const configured = ctx.store.settings.get().cvTemplatePath;
  if (configured && existsSync(configured)) return { buffer: readFileSync(configured), source: "user" };
  const fallback = path.join(ctx.store.dataDir, "templates", "cv-template-default.docx");
  if (!existsSync(fallback)) {
    mkdirSync(path.dirname(fallback), { recursive: true });
    writeFileSync(fallback, await createDefaultCvTemplate());
  }
  return { buffer: readFileSync(fallback), source: "default" };
}

function slug(v: string) {
  return v
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

async function writeFiles(dir: string, base: string, docx: Buffer, markdown: string, html?: string): Promise<{ files: DocumentArtifact["files"]; pdfNote: string | null }> {
  const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
  const docxPath = path.join(dir, `${base}.docx`);
  const mdPath = path.join(dir, `${base}.md`);
  writeFileSync(docxPath, docx);
  writeFileSync(mdPath, markdown);
  const files: DocumentArtifact["files"] = [
    { format: "docx", path: docxPath, sha256: sha(docx) },
    { format: "md", path: mdPath, sha256: sha(markdown) },
  ];
  let pdfNote: string | null = null;
  try {
    const pdfPath = path.join(dir, `${base}.pdf`);
    const pdf = html ? await htmlToPdf(html, pdfPath) : await convertDocxToPdf(docxPath);
    const produced = "reason" in pdf ? (html ? await convertDocxToPdf(docxPath) : pdf) : pdf;
    if ("reason" in produced) pdfNote = produced.reason;
    else files.push({ format: "pdf", path: produced.path, sha256: sha(readFileSync(produced.path)) });
  } catch (err) {
    pdfNote = `PDF non generato: ${(err as Error).message}`;
  }
  return { files, pdfNote };
}

function safeInspect(buffer: Buffer) {
  try {
    return inspectTemplate(buffer);
  } catch {
    return { tags: [] as string[], unknownTags: [] as string[], missingRequired: ["fullName", "experiences"], valid: false };
  }
}

function jobLanguage(job: Job): "it" | "en" {
  return cvLanguage(`${job.title}\n${job.description}`);
}

async function renderCv(ctx: JopperContext, applicationId: string, cv: TailoredCv, issues: string[], meta: { aiProvider: string | null; promptVersion: string | null }) {
  const { job, report } = load(ctx, applicationId);
  const { profile } = ctx.profile();
  const data = buildCvTemplateData(profile, cv, job);
  let template = await resolveCvTemplate(ctx);
  let inspection = safeInspect(template.buffer);
  let replacedInvalid = false;
  if (!inspection.valid) {
    template = { buffer: await createReferenceCvTemplate(), source: "default" };
    inspection = inspectTemplate(template.buffer);
    replacedInvalid = true;
  }
  const docx = renderDocxTemplate(template.buffer, data);
  const markdown = cvToMarkdown(data);
  const version = ctx.store.documents.nextVersion(applicationId, "cv");
  const base = `CV_${slug(profile.identity.fullName || "candidato")}_${slug(job.company)}_v${version}`;
  const { files, pdfNote } = await writeFiles(applicationDir(ctx, applicationId), base, docx, markdown, cvToHtml(data));
  const quality = qualityReport({ text: markdown, report, exampleTexts: styleExamples(ctx, "cv_example"), validationIssues: issues });
  if (inspection.unknownTags.length) quality.warnings.push(`Tag sconosciuti nel template (lasciati vuoti): ${inspection.unknownTags.join(", ")}`);
  if (replacedInvalid) quality.warnings.push("Il file caricato non è un template con segnaposto: usato il layout del CV di riferimento (profilo, competenze, esperienza, progetti, formazione, lingue)");
  else if (template.source === "default") quality.warnings.push("Usato il template predefinito: carica il tuo template in Profilo > Importa documenti");
  if (pdfNote) quality.warnings.push(pdfNote);
  const artifact: DocumentArtifact = {
    id: newId("doc"),
    applicationId,
    kind: "cv",
    version,
    status: "draft",
    content: cv,
    files,
    quality,
    aiProvider: meta.aiProvider,
    promptVersion: meta.promptVersion,
    createdAt: nowIso(),
  };
  ctx.store.documents.save(artifact);
  return artifact;
}

/** Generates a new CV version tailored to the job. Without AI, achievements are ranked deterministically. */
export async function generateCv(ctx: JopperContext, applicationId: string): Promise<DocumentArtifact> {
  const { job, report } = load(ctx, applicationId);
  const { profile, version } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo");
  const language = jobLanguage(job);
  const gateway = ctx.gateway();
  if (!gateway.available) {
    return renderCv(ctx, applicationId, heuristicTailoredCv(profile, job, report, language), [], { aiProvider: null, promptVersion: null });
  }
  const result = await gateway.run(tailorCvPrompt, {
    job: {
      title: job.title,
      company: job.company,
      language,
      requirements: (report?.requirements ?? []).map((r) => ({ id: r.id, text: r.text, importance: r.importance })),
    },
    fitSummary: report?.rationale ?? "",
    experiences: profile.experiences.map((e) => ({
      id: e.id,
      company: e.company,
      title: e.title,
      period: `${e.start} - ${e.end ?? "present"}`,
      description: e.description,
      achievements: e.achievements.map((a) => ({ id: a.id, text: a.text, metrics: a.metrics })),
      skills: e.skills,
    })),
    projects: profile.projects.map((p) => ({ id: p.id, name: p.name, description: p.description })),
    skills: profile.skills.map((s) => s.name),
    headline: profile.headline,
    summary: profile.summary,
    styleExamples: styleExamples(ctx, "cv_example"),
  });
  const { value, issues } = validateTailoredCv(result.output, profile);
  value.language = language;
  return renderCv(ctx, applicationId, value, issues, { aiProvider: result.provider, promptVersion: result.promptVersion });
}

/** Re-renders a CV after the user edited bullets/summary; evidence validation still applies. */
export async function reviseCv(ctx: JopperContext, applicationId: string, cv: TailoredCv): Promise<DocumentArtifact> {
  const { profile } = ctx.profile();
  const { value, issues } = validateTailoredCv({ ...cv, experiences: cv.experiences.map((e) => ({ ...e, bullets: e.bullets.filter((b) => b.text.trim()) })) }, profile);
  return renderCv(ctx, applicationId, value, issues, { aiProvider: null, promptVersion: "user-edit" });
}

async function renderCoverLetter(ctx: JopperContext, applicationId: string, content: CoverLetterContent, issues: string[], meta: { aiProvider: string | null; promptVersion: string | null }) {
  const { job, report } = load(ctx, applicationId);
  const { profile } = ctx.profile();
  const id = profile.identity;
  const docx = await createCoverLetterDocx({
    fullName: id.fullName,
    contactLine: [id.email, id.phone, [id.city, id.country].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    date: new Date().toLocaleDateString(content.language === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "long", year: "numeric" }),
    company: job.company,
    role: job.title,
    greeting: content.greeting,
    paragraphs: content.paragraphs.map((p) => p.text),
    closing: content.closing,
  });
  const text = coverLetterToText(content);
  const version = ctx.store.documents.nextVersion(applicationId, "cover_letter");
  const base = `CoverLetter_${slug(id.fullName || "candidato")}_${slug(job.company)}_v${version}`;
  const { files, pdfNote } = await writeFiles(applicationDir(ctx, applicationId), base, docx, text, proseToHtml(id.fullName || "Lettera", text));
  const quality = qualityReport({ text, report, exampleTexts: styleExamples(ctx, "cover_example"), validationIssues: issues });
  if (pdfNote) quality.warnings.push(pdfNote);
  const artifact: DocumentArtifact = {
    id: newId("doc"),
    applicationId,
    kind: "cover_letter",
    version,
    status: "draft",
    content,
    files,
    quality,
    aiProvider: meta.aiProvider,
    promptVersion: meta.promptVersion,
    createdAt: nowIso(),
  };
  ctx.store.documents.save(artifact);
  return artifact;
}

export async function generateCoverLetter(ctx: JopperContext, applicationId: string, motivationNotes = ""): Promise<DocumentArtifact> {
  const { job, report } = load(ctx, applicationId);
  const { profile, version } = ctx.profile();
  if (version === 0) throw new Error("Salva prima il profilo");
  const gateway = ctx.gateway();
  if (!gateway.available) throw new Error("La cover letter richiede un provider AI (Impostazioni). In alternativa scrivila a mano.");
  const evidence = buildEvidenceIndex(profile).filter((e) => e.kind !== "skill");
  const result = await gateway.run(coverLetterPrompt, {
    job: { title: job.title, company: job.company, language: jobLanguage(job), description: job.description.slice(0, 6000) },
    fitSummary: report?.rationale ?? "",
    gapsToAddress: (report?.gaps ?? [])
      .filter((g) => g.classification === "transferable" || g.classification === "learnable_7_days")
      .map((g) => ({
        requirement: report?.requirements.find((r) => r.id === g.requirementId)?.text ?? "",
        classification: g.classification,
        plan: g.learningPlan || g.rationale,
      })),
    evidence: evidence.slice(0, 60).map((e) => ({ id: e.id, text: e.text })),
    motivationNotes,
    styleExamples: styleExamples(ctx, "cover_example"),
  });
  const { value, issues } = validateCoverLetter(result.output, profile);
  return renderCoverLetter(ctx, applicationId, value, issues, { aiProvider: result.provider, promptVersion: result.promptVersion });
}

export async function saveManualCoverLetter(ctx: JopperContext, applicationId: string, text: string): Promise<DocumentArtifact> {
  if (text.trim().length < 200) throw new Error("La cover letter è troppo corta");
  const { job } = load(ctx, applicationId);
  return renderCoverLetter(ctx, applicationId, coverLetterFromText(text, jobLanguage(job)), [], { aiProvider: null, promptVersion: "user-edit" });
}

const CHECKLIST_FOR: Record<DocumentKind, string> = { cv: "cv_approved", cover_letter: "cover_approved" };

/** Approving the CV is what moves an application to documents_ready. */
export function setDocumentStatus(ctx: JopperContext, documentId: string, status: "approved" | "rejected" | "draft") {
  const doc = ctx.store.documents.get(documentId);
  if (!doc) throw new Error("Documento non trovato");
  ctx.store.documents.setStatus(documentId, status);
  const app = ctx.store.applications.get(doc.applicationId)!;
  const approvedKinds = new Set((["cv", "cover_letter"] as const).filter((k) => ctx.store.documents.approved(app.id, k)));
  ctx.store.applications.update(app.id, {
    checklist: app.checklist.map((c) => (c.id === CHECKLIST_FOR[doc.kind] ? { ...c, done: approvedKinds.has(doc.kind) } : c)),
  });
  if (approvedKinds.has("cv") && app.status === "draft") ctx.store.applications.transition(app.id, "documents_ready");
  if (!approvedKinds.has("cv") && app.status === "documents_ready") ctx.store.applications.transition(app.id, "draft");
}

export function documentFile(ctx: JopperContext, documentId: string, format: "docx" | "pdf" | "md") {
  const doc = ctx.store.documents.get(documentId);
  const file = doc?.files.find((f) => f.format === format);
  if (!doc || !file) return null;
  const root = path.resolve(ctx.store.dataDir, "applications");
  const resolved = path.resolve(file.path);
  if (!resolved.startsWith(root) || !existsSync(resolved)) return null;
  return { doc, path: resolved, data: readFileSync(resolved) };
}
