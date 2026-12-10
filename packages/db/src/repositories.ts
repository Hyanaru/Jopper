import type Database from "better-sqlite3";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import {
  AppSettings,
  CandidateProfile,
  DEFAULT_CHECKLIST,
  SavedSearch,
  canTransition,
  canonicalizeUrl,
  jobFingerprint,
  JobInput,
  newId,
  nowIso,
  type AiCallRecord,
  type Application,
  type ApplicationStatus,
  type AuditEvent,
  type DocumentArtifact,
  type DocumentKind,
  FitReport,
  InterviewBrief,
  type Job,
  type JobStatus,
  type Task,
  type TaskType,
} from "@jopper/domain";
import type { FieldCipher } from "./crypto";
import * as t from "./schema";

type Db = BetterSQLite3Database<typeof t>;

export interface ProfileVersion {
  version: number;
  note: string;
  createdAt: string;
  profile: CandidateProfile;
}

export interface JobListFilter {
  status?: JobStatus[];
  decision?: ("apply" | "review" | "skip" | "none")[];
  query?: string;
  limit?: number;
}

export interface JobWithFit extends Job {
  latestFit: { decision: string; total: number; createdAt: string } | null;
}

export type FormAnswers = Record<string, { label: string; value: string; source: string; confirmed: boolean }>;

export function createRepositories(db: Db, sqlite: Database.Database, cipher: FieldCipher) {
  const audit = {
    record(event: Omit<AuditEvent, "id" | "at"> & { at?: string }): AuditEvent {
      const full: AuditEvent = { id: newId("evt"), at: event.at ?? nowIso(), ...event, details: event.details ?? {} };
      db.insert(t.auditEvents)
        .values({ ...full, details: full.details })
        .run();
      return full;
    },
    list(limit = 200): AuditEvent[] {
      return db.select().from(t.auditEvents).orderBy(desc(t.auditEvents.at)).limit(limit).all() as AuditEvent[];
    },
  };

  const profile = {
    current(): ProfileVersion | null {
      const row = db.select().from(t.profileVersions).orderBy(desc(t.profileVersions.version)).limit(1).get();
      return row ? decodeProfile(row) : null;
    },
    get(version: number): ProfileVersion | null {
      const row = db.select().from(t.profileVersions).where(eq(t.profileVersions.version, version)).get();
      return row ? decodeProfile(row) : null;
    },
    save(data: CandidateProfile, note = ""): ProfileVersion {
      const parsed = CandidateProfile.parse(data);
      const createdAt = nowIso();
      const result = db
        .insert(t.profileVersions)
        .values({ dataEnc: cipher.encrypt(JSON.stringify(parsed)), note, createdAt })
        .returning({ version: t.profileVersions.version })
        .get();
      audit.record({ actor: "user", action: "profile.saved", entityType: "profile", entityId: String(result.version), details: { note } });
      return { version: result.version, note, createdAt, profile: parsed };
    },
    versions(): Omit<ProfileVersion, "profile">[] {
      return db
        .select({ version: t.profileVersions.version, note: t.profileVersions.note, createdAt: t.profileVersions.createdAt })
        .from(t.profileVersions)
        .orderBy(desc(t.profileVersions.version))
        .all();
    },
  };

  function decodeProfile(row: typeof t.profileVersions.$inferSelect): ProfileVersion {
    return {
      version: row.version,
      note: row.note,
      createdAt: row.createdAt,
      profile: CandidateProfile.parse(JSON.parse(cipher.decrypt(row.dataEnc))),
    };
  }

  function rowToJob(row: typeof t.jobs.$inferSelect): Job {
    return {
      ...row,
      remote: row.remote as Job["remote"],
      source: row.source as Job["source"],
      status: row.status as JobStatus,
      salary: (row.salary ?? undefined) as Job["salary"],
      postedAt: row.postedAt ?? undefined,
      tags: row.tags ?? [],
    };
  }

  function indexJob(job: Job) {
    sqlite.prepare("DELETE FROM jobs_fts WHERE job_id = ?").run(job.id);
    sqlite.prepare("INSERT INTO jobs_fts (job_id, title, company, description) VALUES (?, ?, ?, ?)").run(job.id, job.title, job.company, job.description);
  }

  const jobs = {
    /** Inserts or merges a job. Duplicates are detected by canonical URL first, then by company/title/location fingerprint. */
    upsert(input: JobInput, searchId: string | null = null): { job: Job; created: boolean } {
      const parsed = JobInput.parse(input);
      const canonicalUrl = canonicalizeUrl(parsed.url);
      const fingerprint = jobFingerprint(parsed.company, parsed.title, parsed.location);
      const existing =
        db.select().from(t.jobs).where(eq(t.jobs.canonicalUrl, canonicalUrl)).get() ??
        db.select().from(t.jobs).where(eq(t.jobs.fingerprint, fingerprint)).get();
      const now = nowIso();
      if (existing) {
        const keepOldDescription =
          (!existing.descriptionIsPartial && parsed.descriptionIsPartial) || parsed.description.length < existing.description.length * 0.6;
        db.update(t.jobs)
          .set({
            description: keepOldDescription ? existing.description : parsed.description,
            descriptionIsPartial: keepOldDescription ? existing.descriptionIsPartial : parsed.descriptionIsPartial,
            applyUrl: existing.applyUrl || parsed.applyUrl,
            salary: existing.salary ?? parsed.salary ?? null,
            remote: existing.remote === "unknown" ? parsed.remote : existing.remote,
            updatedAt: now,
          })
          .where(eq(t.jobs.id, existing.id))
          .run();
        const job = jobs.get(existing.id)!;
        indexJob(job);
        return { job, created: false };
      }
      const job: Job = { ...parsed, id: newId("job"), canonicalUrl, fingerprint, status: "new", fetchedAt: now, updatedAt: now, searchId };
      db.insert(t.jobs)
        .values({ ...job, salary: job.salary ?? null, postedAt: job.postedAt ?? null })
        .run();
      indexJob(job);
      audit.record({ actor: "system", action: "job.created", entityType: "job", entityId: job.id, details: { source: job.source, url: job.url } });
      return { job, created: true };
    },
    get(id: string): Job | null {
      const row = db.select().from(t.jobs).where(eq(t.jobs.id, id)).get();
      return row ? rowToJob(row) : null;
    },
    findByUrl(url: string): Job | null {
      const row = db.select().from(t.jobs).where(eq(t.jobs.canonicalUrl, canonicalizeUrl(url))).get();
      return row ? rowToJob(row) : null;
    },
    setStatus(id: string, status: JobStatus, actor: AuditEvent["actor"] = "user") {
      db.update(t.jobs).set({ status, updatedAt: nowIso() }).where(eq(t.jobs.id, id)).run();
      audit.record({ actor, action: "job.status", entityType: "job", entityId: id, details: { status } });
    },
    list(filter: JobListFilter = {}): JobWithFit[] {
      let ids: string[] | null = null;
      if (filter.query?.trim()) {
        const match = filter.query
          .trim()
          .split(/\s+/)
          .map((w) => `"${w.replace(/"/g, "")}"*`)
          .join(" ");
        ids = (sqlite.prepare("SELECT job_id FROM jobs_fts WHERE jobs_fts MATCH ? ORDER BY rank LIMIT 500").all(match) as { job_id: string }[]).map(
          (r) => r.job_id,
        );
        if (ids.length === 0) return [];
      }
      const conditions = [];
      if (filter.status?.length) conditions.push(inArray(t.jobs.status, filter.status));
      if (ids) conditions.push(inArray(t.jobs.id, ids));
      const rows = db
        .select()
        .from(t.jobs)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(t.jobs.fetchedAt))
        .limit(filter.limit ?? 300)
        .all();
      const fits = latestFitsFor(rows.map((r) => r.id));
      const result = rows.map((row) => ({ ...rowToJob(row), latestFit: fits.get(row.id) ?? null }));
      if (!filter.decision?.length) return result;
      return result.filter((job) => filter.decision!.includes((job.latestFit?.decision ?? "none") as "none"));
    },
    counts(): Record<string, number> {
      const rows = sqlite.prepare("SELECT status, COUNT(*) AS n FROM jobs GROUP BY status").all() as { status: string; n: number }[];
      return Object.fromEntries(rows.map((r) => [r.status, r.n]));
    },
  };

  function latestFitsFor(jobIds: string[]) {
    const map = new Map<string, { decision: string; total: number; createdAt: string }>();
    if (jobIds.length === 0) return map;
    const rows = db
      .select({ jobId: t.fitReports.jobId, decision: t.fitReports.decision, total: t.fitReports.total, createdAt: t.fitReports.createdAt })
      .from(t.fitReports)
      .where(inArray(t.fitReports.jobId, jobIds))
      .orderBy(desc(t.fitReports.createdAt))
      .all();
    for (const row of rows) if (!map.has(row.jobId)) map.set(row.jobId, row);
    return map;
  }

  const searches = {
    list(): SavedSearch[] {
      return db
        .select()
        .from(t.savedSearches)
        .all()
        .map((row) => SavedSearch.parse({ ...(row.data as object), lastRunAt: row.lastRunAt }));
    },
    get(id: string): SavedSearch | null {
      const row = db.select().from(t.savedSearches).where(eq(t.savedSearches.id, id)).get();
      return row ? SavedSearch.parse({ ...(row.data as object), lastRunAt: row.lastRunAt }) : null;
    },
    save(input: Omit<SavedSearch, "id"> & { id?: string }): SavedSearch {
      const search = SavedSearch.parse({ ...input, id: input.id ?? newId("srch") });
      db.insert(t.savedSearches)
        .values({ id: search.id, data: search, enabled: search.enabled, lastRunAt: search.lastRunAt })
        .onConflictDoUpdate({ target: t.savedSearches.id, set: { data: search, enabled: search.enabled } })
        .run();
      audit.record({ actor: "user", action: "search.saved", entityType: "search", entityId: search.id, details: { name: search.name } });
      return search;
    },
    markRun(id: string, at = nowIso()) {
      db.update(t.savedSearches).set({ lastRunAt: at }).where(eq(t.savedSearches.id, id)).run();
    },
    remove(id: string) {
      db.delete(t.savedSearches).where(eq(t.savedSearches.id, id)).run();
      audit.record({ actor: "user", action: "search.deleted", entityType: "search", entityId: id, details: {} });
    },
  };

  const fitReports = {
    save(report: FitReport) {
      db.insert(t.fitReports)
        .values({ id: report.id, jobId: report.jobId, decision: report.decision, total: report.scores.total, data: report, createdAt: report.createdAt })
        .run();
      audit.record({
        actor: "system",
        action: "fit.evaluated",
        entityType: "job",
        entityId: report.jobId,
        details: { decision: report.decision, total: report.scores.total },
      });
    },
    latestForJob(jobId: string): FitReport | null {
      const row = db.select().from(t.fitReports).where(eq(t.fitReports.jobId, jobId)).orderBy(desc(t.fitReports.createdAt)).limit(1).get();
      return row ? FitReport.parse(row.data) : null;
    },
    historyForJob(jobId: string): FitReport[] {
      return db
        .select()
        .from(t.fitReports)
        .where(eq(t.fitReports.jobId, jobId))
        .orderBy(desc(t.fitReports.createdAt))
        .all()
        .map((row) => FitReport.parse(row.data));
    },
  };

  function rowToApplication(row: typeof t.applications.$inferSelect): Application {
    return { ...(row.data as Application), id: row.id, jobId: row.jobId, status: row.status as ApplicationStatus, createdAt: row.createdAt, updatedAt: row.updatedAt };
  }

  const interviewBriefs = {
    save(brief: InterviewBrief) {
      db.insert(t.interviewBriefs).values({ id: brief.id, applicationId: brief.applicationId, data: brief, createdAt: brief.createdAt }).run();
      audit.record({
        actor: brief.source === "ai" ? "ai" : "user",
        action: brief.source === "ai" ? "interview.ai_prepared" : "interview.prepared",
        entityType: "application",
        entityId: brief.applicationId,
        details: { source: brief.source, topics: brief.topics.length },
      });
    },
    latestForApplication(applicationId: string): InterviewBrief | null {
      const row = db
        .select()
        .from(t.interviewBriefs)
        .where(eq(t.interviewBriefs.applicationId, applicationId))
        .orderBy(desc(t.interviewBriefs.createdAt))
        .limit(1)
        .get();
      return row ? InterviewBrief.parse(row.data) : null;
    },
  };

  const applicationsRepo = {
    /** Only the user can promote a job to an application; this is called from user actions only. */
    create(jobId: string): Application {
      const existing = db.select().from(t.applications).where(eq(t.applications.jobId, jobId)).get();
      if (existing && existing.status !== "withdrawn") return rowToApplication(existing);
      const now = nowIso();
      const app: Application = {
        id: newId("app"),
        jobId,
        status: "draft",
        checklist: DEFAULT_CHECKLIST.map((item) => ({ ...item })),
        notes: "",
        createdAt: now,
        updatedAt: now,
        approvedAt: null,
        submittedAt: null,
      };
      db.insert(t.applications).values({ id: app.id, jobId, status: app.status, data: app, createdAt: now, updatedAt: now }).run();
      jobs.setStatus(jobId, "applying");
      audit.record({ actor: "user", action: "application.created", entityType: "application", entityId: app.id, details: { jobId } });
      return app;
    },
    get(id: string): Application | null {
      const row = db.select().from(t.applications).where(eq(t.applications.id, id)).get();
      return row ? rowToApplication(row) : null;
    },
    forJob(jobId: string): Application | null {
      const row = db.select().from(t.applications).where(eq(t.applications.jobId, jobId)).orderBy(desc(t.applications.createdAt)).get();
      return row ? rowToApplication(row) : null;
    },
    list(): Application[] {
      return db.select().from(t.applications).orderBy(desc(t.applications.updatedAt)).all().map(rowToApplication);
    },
    transition(id: string, to: ApplicationStatus, actor: AuditEvent["actor"] = "user"): Application {
      const app = applicationsRepo.get(id);
      if (!app) throw new Error(`Application ${id} not found`);
      if (app.status === to) return app;
      if (!canTransition(app.status, to)) throw new Error(`Transizione non consentita: ${app.status} -> ${to}`);
      const now = nowIso();
      const updated: Application = {
        ...app,
        status: to,
        updatedAt: now,
        approvedAt: to === "approved_for_fill" ? now : app.approvedAt,
        submittedAt: to === "submitted" ? now : app.submittedAt,
      };
      db.update(t.applications).set({ status: to, data: updated, updatedAt: now }).where(eq(t.applications.id, id)).run();
      if (to === "submitted") jobs.setStatus(app.jobId, "applied", actor);
      audit.record({ actor, action: "application.transition", entityType: "application", entityId: id, details: { from: app.status, to } });
      return updated;
    },
    update(id: string, patch: Partial<Pick<Application, "checklist" | "notes">>): Application {
      const app = applicationsRepo.get(id);
      if (!app) throw new Error(`Application ${id} not found`);
      const updated = { ...app, ...patch, updatedAt: nowIso() };
      db.update(t.applications).set({ data: updated, updatedAt: updated.updatedAt }).where(eq(t.applications.id, id)).run();
      return updated;
    },
    getFormAnswers(id: string): FormAnswers {
      const row = db.select({ enc: t.applications.formAnswersEnc }).from(t.applications).where(eq(t.applications.id, id)).get();
      return row?.enc ? (JSON.parse(cipher.decrypt(row.enc)) as FormAnswers) : {};
    },
    saveFormAnswers(id: string, answers: FormAnswers) {
      db.update(t.applications).set({ formAnswersEnc: cipher.encrypt(JSON.stringify(answers)), updatedAt: nowIso() }).where(eq(t.applications.id, id)).run();
    },
  };

  const documentsRepo = {
    nextVersion(applicationId: string, kind: DocumentKind): number {
      const row = sqlite.prepare("SELECT MAX(version) AS v FROM documents WHERE application_id = ? AND kind = ?").get(applicationId, kind) as { v: number | null };
      return (row.v ?? 0) + 1;
    },
    save(doc: DocumentArtifact) {
      db.insert(t.documents)
        .values({ id: doc.id, applicationId: doc.applicationId, kind: doc.kind, version: doc.version, status: doc.status, data: doc, createdAt: doc.createdAt })
        .run();
      audit.record({ actor: "system", action: "document.generated", entityType: "document", entityId: doc.id, details: { kind: doc.kind, version: doc.version } });
    },
    get(id: string): DocumentArtifact | null {
      const row = db.select().from(t.documents).where(eq(t.documents.id, id)).get();
      return row ? ({ ...(row.data as DocumentArtifact), status: row.status as DocumentArtifact["status"] }) : null;
    },
    listForApplication(applicationId: string): DocumentArtifact[] {
      return db
        .select()
        .from(t.documents)
        .where(eq(t.documents.applicationId, applicationId))
        .orderBy(desc(t.documents.version))
        .all()
        .map((row) => ({ ...(row.data as DocumentArtifact), status: row.status as DocumentArtifact["status"] }));
    },
    setStatus(id: string, status: DocumentArtifact["status"]) {
      const doc = documentsRepo.get(id);
      if (!doc) throw new Error(`Document ${id} not found`);
      if (status === "approved") {
        // Only one approved version per kind and application.
        sqlite
          .prepare("UPDATE documents SET status = 'draft' WHERE application_id = ? AND kind = ? AND status = 'approved'")
          .run(doc.applicationId, doc.kind);
      }
      db.update(t.documents).set({ status, data: { ...doc, status } }).where(eq(t.documents.id, id)).run();
      audit.record({ actor: "user", action: `document.${status}`, entityType: "document", entityId: id, details: { kind: doc.kind, version: doc.version } });
    },
    approved(applicationId: string, kind: DocumentKind): DocumentArtifact | null {
      return documentsRepo.listForApplication(applicationId).find((d) => d.kind === kind && d.status === "approved") ?? null;
    },
  };

  const aiCallsRepo = {
    record(call: AiCallRecord) {
      db.insert(t.aiCalls).values({ id: call.id, at: call.at, provider: call.provider, purpose: call.purpose, status: call.status, data: call }).run();
    },
    list(limit = 200): AiCallRecord[] {
      return db
        .select()
        .from(t.aiCalls)
        .orderBy(desc(t.aiCalls.at))
        .limit(limit)
        .all()
        .map((row) => row.data as AiCallRecord);
    },
  };

  const tasksRepo = {
    enqueue(type: TaskType, payload: Record<string, unknown>): Task {
      const task: Task = { id: newId("task"), type, payload, status: "queued", attempts: 0, error: null, result: null, createdAt: nowIso(), startedAt: null, finishedAt: null };
      db.insert(t.tasks).values({ ...task, result: null }).run();
      return task;
    },
    /** Atomically claims the oldest queued task. */
    claimNext(types?: TaskType[]): Task | null {
      return sqlite.transaction(() => {
        const row = db
          .select()
          .from(t.tasks)
          .where(types?.length ? and(eq(t.tasks.status, "queued"), inArray(t.tasks.type, types)) : eq(t.tasks.status, "queued"))
          .orderBy(t.tasks.createdAt)
          .limit(1)
          .get();
        if (!row) return null;
        const startedAt = nowIso();
        db.update(t.tasks)
          .set({ status: "running", startedAt, attempts: sql`${t.tasks.attempts} + 1` })
          .where(eq(t.tasks.id, row.id))
          .run();
        return { ...(row as Task), status: "running" as const, startedAt, attempts: row.attempts + 1 };
      })();
    },
    complete(id: string, result: unknown) {
      db.update(t.tasks).set({ status: "done", result: result ?? null, finishedAt: nowIso() }).where(eq(t.tasks.id, id)).run();
    },
    fail(id: string, error: string) {
      db.update(t.tasks).set({ status: "failed", error, finishedAt: nowIso() }).where(eq(t.tasks.id, id)).run();
    },
    /** Updates progress fields on a running task payload (percent 0–100 + label). */
    setProgress(id: string, progress: { percent: number; label: string }) {
      const row = db.select().from(t.tasks).where(eq(t.tasks.id, id)).get();
      if (!row || row.status !== "running") return;
      const payload = { ...(row.payload as Record<string, unknown>), _progress: { percent: Math.max(0, Math.min(100, Math.round(progress.percent))), label: progress.label } };
      db.update(t.tasks).set({ payload }).where(eq(t.tasks.id, id)).run();
    },
    latestForJob(jobId: string, type?: TaskType): Task | null {
      const rows = db.select().from(t.tasks).orderBy(desc(t.tasks.createdAt)).limit(40).all() as Task[];
      return rows.find((task) => task.payload.jobId === jobId && (!type || task.type === type)) ?? null;
    },
    get(id: string): Task | null {
      return (db.select().from(t.tasks).where(eq(t.tasks.id, id)).get() as Task | undefined) ?? null;
    },
    list(limit = 50): Task[] {
      return db.select().from(t.tasks).orderBy(desc(t.tasks.createdAt)).limit(limit).all() as Task[];
    },
    hasPending(type: TaskType, key: string, value: string): boolean {
      const row = sqlite
        .prepare(`SELECT 1 FROM tasks WHERE type = ? AND status IN ('queued','running') AND json_extract(payload, ?) = ? LIMIT 1`)
        .get(type, `$.${key}`, value);
      return Boolean(row);
    },
    /** Tasks left in "running" by a crashed worker go back to the queue. */
    requeueStale(olderThanMinutes = 30): number {
      const cutoff = new Date(Date.now() - olderThanMinutes * 60_000).toISOString();
      // Browser sessions are not resumed automatically: reopening a window unprompted would surprise the user.
      sqlite
        .prepare("UPDATE tasks SET status = 'failed', error = 'Interrotto dal riavvio del worker', finished_at = ? WHERE status = 'running' AND type = 'fill_application'")
        .run(nowIso());
      return sqlite.prepare("UPDATE tasks SET status = 'queued' WHERE status = 'running' AND started_at < ?").run(cutoff).changes;
    },
  };

  const settingsRepo = {
    get(): AppSettings {
      const row = db.select().from(t.settings).where(eq(t.settings.key, "app")).get();
      const parsed = AppSettings.parse(row?.value ?? {});
      return { ...parsed, account: parsed.account ?? { email: "", passwordEnc: "" } };
    },
    save(next: AppSettings): AppSettings {
      const parsed = AppSettings.parse(next);
      db.insert(t.settings).values({ key: "app", value: parsed }).onConflictDoUpdate({ target: t.settings.key, set: { value: parsed } }).run();
      audit.record({ actor: "user", action: "settings.saved", entityType: "settings", entityId: "app", details: {} });
      return parsed;
    },
    update(patch: (current: AppSettings) => AppSettings): AppSettings {
      return settingsRepo.save(patch(settingsRepo.get()));
    },
  };

  return {
    audit,
    profile,
    jobs,
    searches,
    fitReports,
    interviewBriefs,
    applications: applicationsRepo,
    documents: documentsRepo,
    aiCalls: aiCallsRepo,
    tasks: tasksRepo,
    settings: settingsRepo,
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
