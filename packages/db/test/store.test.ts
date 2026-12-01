import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CandidateProfile } from "@jopper/domain";
import { decryptWithPassphrase, openStore, type Store } from "../src";

let store: Store;
let dir: string;

beforeEach(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), "jopper-db-"));
  store = await openStore({ dataDir: dir, masterKey: randomBytes(32) });
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("profile storage", () => {
  it("encrypts profile data at rest and versions it", () => {
    const profile = CandidateProfile.parse({ identity: { fullName: "Mario Rossi", email: "mario@example.com" } });
    store.profile.save(profile, "first");
    store.profile.save({ ...profile, headline: "Engineer" }, "second");
    const raw = store.sqlite.prepare("SELECT data_enc FROM profile_versions").all() as { data_enc: string }[];
    expect(raw.every((r) => !r.data_enc.includes("Mario"))).toBe(true);
    expect(store.profile.current()?.version).toBe(2);
    expect(store.profile.current()?.profile.headline).toBe("Engineer");
    expect(store.profile.versions()).toHaveLength(2);
  });
});

describe("jobs", () => {
  const base = { source: "greenhouse" as const, company: "Acme", title: "Backend Engineer", location: "Milano", description: "Go and Kubernetes" };

  it("deduplicates by canonical url and by fingerprint", () => {
    const a = store.jobs.upsert({ ...base, url: "https://boards.greenhouse.io/acme/jobs/1?gh_src=x" });
    const b = store.jobs.upsert({ ...base, url: "https://boards.greenhouse.io/acme/jobs/1" });
    const c = store.jobs.upsert({ ...base, source: "adzuna", url: "https://adzuna.it/land/999", description: "short", descriptionIsPartial: true });
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(c.created).toBe(false);
    expect(c.job.description).toBe("Go and Kubernetes");
    expect(store.jobs.list()).toHaveLength(1);
  });

  it("supports full-text search", () => {
    store.jobs.upsert({ ...base, url: "https://x.test/1" });
    store.jobs.upsert({ ...base, title: "Data Analyst", description: "SQL dashboards", url: "https://x.test/2" });
    expect(store.jobs.list({ query: "kuber" }).map((j) => j.title)).toEqual(["Backend Engineer"]);
  });
});

describe("applications", () => {
  it("enforces transitions and encrypts form answers", () => {
    const { job } = store.jobs.upsert({ source: "manual", company: "Acme", title: "PM", url: "https://x.test/pm" });
    const app = store.applications.create(job.id);
    expect(() => store.applications.transition(app.id, "submitted")).toThrow();
    store.applications.saveFormAnswers(app.id, { email: { label: "Email", value: "mario@example.com", source: "profile", confirmed: true } });
    const raw = store.sqlite.prepare("SELECT form_answers_enc FROM applications").get() as { form_answers_enc: string };
    expect(raw.form_answers_enc).not.toContain("mario@");
    expect(store.applications.getFormAnswers(app.id).email?.value).toBe("mario@example.com");
  });
});

describe("tasks", () => {
  it("claims tasks once", () => {
    store.tasks.enqueue("discover", { searchId: "s1" });
    expect(store.tasks.hasPending("discover", "searchId", "s1")).toBe(true);
    const first = store.tasks.claimNext();
    expect(first?.status).toBe("running");
    expect(store.tasks.claimNext()).toBeNull();
    store.tasks.complete(first!.id, { ok: true });
    expect(store.tasks.get(first!.id)?.status).toBe("done");
  });
});

describe("export, backup and wipe", () => {
  it("exports an encrypted backup and wipes everything", () => {
    store.profile.save(CandidateProfile.parse({ identity: { fullName: "Mario Rossi" } }));
    const backup = store.exportEncryptedBackup("correct horse battery staple");
    expect(backup).not.toContain("Mario");
    expect(decryptWithPassphrase(backup, "correct horse battery staple")).toContain("Mario Rossi");
    store.wipeAll();
    expect(store.profile.current()).toBeNull();
    expect(store.jobs.list()).toHaveLength(0);
  });
});
