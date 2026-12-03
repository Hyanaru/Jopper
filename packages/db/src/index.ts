import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { createFieldCipher, decryptWithPassphrase, encryptWithPassphrase } from "./crypto";
import { resolveMasterKey } from "./keystore";
import { migrate } from "./migrations";
import { getDataDir } from "./paths";
import { createRepositories, type Repositories } from "./repositories";
import * as schema from "./schema";

export * from "./crypto";
export * from "./paths";
export { resolveMasterKey } from "./keystore";
export type { FormAnswers, JobListFilter, JobWithFit, ProfileVersion, Repositories } from "./repositories";

export interface Store extends Repositories {
  sqlite: Database.Database;
  dataDir: string;
  close(): void;
  exportAll(): ExportBundle;
  exportEncryptedBackup(passphrase: string): string;
  restoreEncryptedBackup(envelope: string, passphrase: string): void;
  wipeAll(options?: { includeFiles?: boolean }): void;
  seal(plain: string): string;
  openSecret(payload: string): string;
}

export interface ExportBundle {
  exportedAt: string;
  profileVersions: ReturnType<Repositories["profile"]["versions"]>;
  currentProfile: unknown;
  jobs: unknown[];
  searches: unknown[];
  applications: { application: unknown; formAnswers: unknown; documents: unknown[] }[];
  fitReports: unknown[];
  interviewBriefs: unknown[];
  aiCalls: unknown[];
  audit: unknown[];
  settings: unknown;
}

export interface OpenStoreOptions {
  dataDir?: string;
  /** Override the master key (tests). Defaults to env/OS credential store. */
  masterKey?: Buffer;
  /** Use ":memory:" for tests. */
  filename?: string;
}

export async function openStore(options: OpenStoreOptions = {}): Promise<Store> {
  const dataDir = options.dataDir ?? getDataDir();
  const filename = options.filename ?? path.join(dataDir, "jopper.db");
  const sqlite = new Database(filename);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  migrate(sqlite);
  const db = drizzle(sqlite, { schema });
  const cipher = createFieldCipher(options.masterKey ?? (await resolveMasterKey()));
  const repos = createRepositories(db, sqlite, cipher);

  const exportAll = (): ExportBundle => ({
    exportedAt: new Date().toISOString(),
    profileVersions: repos.profile.versions(),
    currentProfile: repos.profile.current()?.profile ?? null,
    jobs: repos.jobs.list({ limit: 100_000 }),
    searches: repos.searches.list(),
    applications: repos.applications.list().map((application) => ({
      application,
      formAnswers: repos.applications.getFormAnswers(application.id),
      documents: repos.documents.listForApplication(application.id),
    })),
    fitReports: (sqlite.prepare("SELECT data FROM fit_reports").all() as { data: string }[]).map((r) => JSON.parse(r.data)),
    interviewBriefs: (sqlite.prepare("SELECT data FROM interview_briefs").all() as { data: string }[]).map((r) => JSON.parse(r.data)),
    aiCalls: repos.aiCalls.list(100_000),
    audit: repos.audit.list(100_000),
    settings: repos.settings.get(),
  });

  const wipeAll = ({ includeFiles = true } = {}) => {
    const tables = ["profile_versions", "jobs", "jobs_fts", "saved_searches", "fit_reports", "applications", "documents", "audit_events", "ai_calls", "tasks", "settings", "interview_briefs"];
    sqlite.transaction(() => {
      for (const table of tables) sqlite.exec(`DELETE FROM ${table}`);
    })();
    sqlite.exec("VACUUM");
    if (includeFiles && filename !== ":memory:") {
      for (const entry of readdirSync(dataDir)) {
        if (entry.startsWith("jopper.db") || entry === ".gitkeep") continue;
        rmSync(path.join(dataDir, entry), { recursive: true, force: true });
      }
    }
    repos.audit.record({ actor: "user", action: "data.wiped", entityType: "store", entityId: null, details: { includeFiles } });
  };

  return {
    ...repos,
    sqlite,
    dataDir,
    close: () => sqlite.close(),
    exportAll,
    exportEncryptedBackup: (passphrase) => encryptWithPassphrase(JSON.stringify(exportAll()), passphrase),
    restoreEncryptedBackup(envelope, passphrase) {
      const bundle = JSON.parse(decryptWithPassphrase(envelope, passphrase)) as ExportBundle;
      if (bundle.currentProfile) repos.profile.save(bundle.currentProfile as never, "restored from backup");
      for (const search of bundle.searches) repos.searches.save(search as never);
      for (const job of bundle.jobs as never[]) repos.jobs.upsert(job);
      if (bundle.settings) repos.settings.save(bundle.settings as never);
    },
    wipeAll,
    seal: (plain) => cipher.encrypt(plain),
    openSecret: (payload) => cipher.decrypt(payload),
  };
}

let shared: Promise<Store> | null = null;

/** Process-wide store (dashboard server, worker). */
export function getStore(): Promise<Store> {
  shared ??= openStore();
  return shared;
}

export function storeExists(dataDir = getDataDir()): boolean {
  return existsSync(path.join(dataDir, "jopper.db"));
}
