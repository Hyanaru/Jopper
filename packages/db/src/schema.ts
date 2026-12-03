import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profileVersions = sqliteTable("profile_versions", {
  version: integer("version").primaryKey({ autoIncrement: true }),
  dataEnc: text("data_enc").notNull(),
  note: text("note").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  source: text("source").notNull(),
  sourceId: text("source_id").notNull().default(""),
  url: text("url").notNull(),
  canonicalUrl: text("canonical_url").notNull().unique(),
  applyUrl: text("apply_url").notNull().default(""),
  company: text("company").notNull(),
  title: text("title").notNull(),
  location: text("location").notNull().default(""),
  remote: text("remote").notNull().default("unknown"),
  description: text("description").notNull().default(""),
  descriptionIsPartial: integer("description_is_partial", { mode: "boolean" }).notNull().default(false),
  salary: text("salary", { mode: "json" }),
  language: text("language").notNull().default(""),
  postedAt: text("posted_at"),
  tags: text("tags", { mode: "json" }).$type<string[]>().notNull(),
  fingerprint: text("fingerprint").notNull(),
  status: text("status").notNull(),
  searchId: text("search_id"),
  fetchedAt: text("fetched_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const savedSearches = sqliteTable("saved_searches", {
  id: text("id").primaryKey(),
  data: text("data", { mode: "json" }).notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull(),
  lastRunAt: text("last_run_at"),
});

export const fitReports = sqliteTable("fit_reports", {
  id: text("id").primaryKey(),
  jobId: text("job_id").notNull(),
  decision: text("decision").notNull(),
  total: real("total").notNull(),
  data: text("data", { mode: "json" }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const applications = sqliteTable("applications", {
  id: text("id").primaryKey(),
  jobId: text("job_id").notNull(),
  status: text("status").notNull(),
  data: text("data", { mode: "json" }).notNull(),
  formAnswersEnc: text("form_answers_enc"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  applicationId: text("application_id").notNull(),
  kind: text("kind").notNull(),
  version: integer("version").notNull(),
  status: text("status").notNull(),
  data: text("data", { mode: "json" }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const auditEvents = sqliteTable("audit_events", {
  id: text("id").primaryKey(),
  at: text("at").notNull(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  details: text("details", { mode: "json" }).notNull(),
});

export const aiCalls = sqliteTable("ai_calls", {
  id: text("id").primaryKey(),
  at: text("at").notNull(),
  provider: text("provider").notNull(),
  purpose: text("purpose").notNull(),
  status: text("status").notNull(),
  data: text("data", { mode: "json" }).notNull(),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  payload: text("payload", { mode: "json" }).notNull(),
  status: text("status").notNull(),
  attempts: integer("attempts").notNull().default(0),
  error: text("error"),
  result: text("result", { mode: "json" }),
  createdAt: text("created_at").notNull(),
  startedAt: text("started_at"),
  finishedAt: text("finished_at"),
});

export const interviewBriefs = sqliteTable("interview_briefs", {
  id: text("id").primaryKey(),
  applicationId: text("application_id").notNull(),
  data: text("data", { mode: "json" }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
});
