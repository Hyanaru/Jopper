import { z } from "zod";

export const AuditEvent = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.enum(["user", "system", "ai", "worker", "extension"]),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  details: z.record(z.string(), z.unknown()).default({}),
});
export type AuditEvent = z.infer<typeof AuditEvent>;

/** One record per call to an external AI provider: what was sent, to whom, why. */
export const AiCallRecord = z.object({
  id: z.string(),
  at: z.string(),
  provider: z.string(),
  model: z.string(),
  purpose: z.string(),
  promptVersion: z.string(),
  sentFields: z.array(z.string()),
  redactedPayload: z.string(),
  payloadSha256: z.string(),
  responseSha256: z.string().nullable(),
  durationMs: z.number(),
  status: z.enum(["ok", "error", "invalid_output"]),
  error: z.string().nullable(),
});
export type AiCallRecord = z.infer<typeof AiCallRecord>;

export const TaskType = z.enum(["discover", "import_url", "evaluate", "prepare_application", "fill_application"]);
export type TaskType = z.infer<typeof TaskType>;

export const Task = z.object({
  id: z.string(),
  type: TaskType,
  payload: z.record(z.string(), z.unknown()),
  status: z.enum(["queued", "running", "done", "failed", "cancelled"]),
  attempts: z.number().int(),
  error: z.string().nullable(),
  result: z.unknown().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});
export type Task = z.infer<typeof Task>;
