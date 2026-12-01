import { z } from "zod";

export const ApplicationStatus = z.enum([
  "draft",
  "documents_ready",
  "approved_for_fill",
  "filling",
  "awaiting_submit",
  "submitted",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatus>;

const TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  draft: ["documents_ready", "withdrawn"],
  documents_ready: ["draft", "approved_for_fill", "withdrawn"],
  approved_for_fill: ["documents_ready", "filling", "awaiting_submit", "withdrawn"],
  filling: ["approved_for_fill", "awaiting_submit", "withdrawn"],
  awaiting_submit: ["approved_for_fill", "submitted", "withdrawn"],
  submitted: ["interview", "rejected", "withdrawn"],
  interview: ["offer", "rejected", "withdrawn"],
  offer: ["withdrawn"],
  rejected: [],
  withdrawn: ["draft"],
};

export function canTransition(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function allowedTransitions(from: ApplicationStatus): ApplicationStatus[] {
  return TRANSITIONS[from];
}

export const ChecklistItem = z.object({
  id: z.string(),
  label: z.string(),
  done: z.boolean().default(false),
});
export type ChecklistItem = z.infer<typeof ChecklistItem>;

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: "fit_reviewed", label: "Fit report letto e gap accettati", done: false },
  { id: "cv_approved", label: "CV approvato", done: false },
  { id: "cover_approved", label: "Cover letter approvata (o non richiesta)", done: false },
  { id: "answers_checked", label: "Risposte del form verificate", done: false },
  { id: "final_submit_manual", label: "Invio finale eseguito manualmente", done: false },
];

export const Application = z.object({
  id: z.string(),
  jobId: z.string(),
  status: ApplicationStatus,
  checklist: z.array(ChecklistItem),
  notes: z.string().default(""),
  createdAt: z.string(),
  updatedAt: z.string(),
  approvedAt: z.string().nullable().default(null),
  submittedAt: z.string().nullable().default(null),
});
export type Application = z.infer<typeof Application>;

export const DocumentKind = z.enum(["cv", "cover_letter"]);
export type DocumentKind = z.infer<typeof DocumentKind>;

export const QualityReport = z.object({
  wordCount: z.number(),
  mustKeywordCoverage: z.number().min(0).max(1),
  missingMustKeywords: z.array(z.string()),
  leftoverPlaceholders: z.array(z.string()),
  cliches: z.array(z.string()),
  unsupportedClaims: z.array(z.string()),
  lengthVsExamples: z.number().nullable(),
  warnings: z.array(z.string()),
});
export type QualityReport = z.infer<typeof QualityReport>;

export const DocumentArtifact = z.object({
  id: z.string(),
  applicationId: z.string(),
  kind: DocumentKind,
  version: z.number().int().min(1),
  status: z.enum(["draft", "approved", "rejected"]),
  /** Structured content (tailored CV / cover letter) as generated and validated. */
  content: z.unknown(),
  files: z.array(z.object({ format: z.enum(["docx", "pdf", "md"]), path: z.string(), sha256: z.string() })),
  quality: QualityReport.nullable(),
  aiProvider: z.string().nullable(),
  promptVersion: z.string().nullable(),
  createdAt: z.string(),
});
export type DocumentArtifact = z.infer<typeof DocumentArtifact>;
