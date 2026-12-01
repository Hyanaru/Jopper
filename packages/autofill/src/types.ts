/** A form control discovered by the page copilot (`window.__jopperCopilot.scan()`). */
export interface FormField {
  fieldId: string;
  label: string;
  type: string;
  name: string;
  required: boolean;
  options: string[];
  autocomplete: string;
  value: string;
}

export type PageBlocker = "captcha" | "login";

export interface ScanResult {
  url: string;
  fields: FormField[];
  blockers: PageBlocker[];
}

export type AnswerSource = "profile" | "stored" | "user" | "ai" | "document" | "none";

export interface ProposedAnswer {
  fieldId: string;
  label: string;
  type: string;
  required: boolean;
  options: string[];
  value: string;
  source: AnswerSource;
  confidence: number;
  needsUser: boolean;
  reason: string;
}

export interface FileProposal {
  fieldId: string;
  label: string;
  kind: "cv" | "cover_letter";
  name: string;
  mime: string;
  /** Local path (Playwright uses setInputFiles); the extension receives base64 instead. */
  path?: string;
  base64?: string;
}

export interface ReviewPayload {
  applicationId: string;
  title: string;
  answers: ProposedAnswer[];
  files: FileProposal[];
}

export interface ConfirmedEvent {
  type: "confirmed";
  applicationId: string;
  answers: { fieldId: string; label: string; value: string; source: string }[];
  files: string[];
  failed: string[];
}

export interface CancelledEvent {
  type: "cancelled";
  applicationId: string;
}

export type CopilotEvent = ConfirmedEvent | CancelledEvent;
