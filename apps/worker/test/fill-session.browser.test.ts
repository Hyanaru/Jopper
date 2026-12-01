import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type BrowserContext } from "playwright";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addCapturedJob, createContext, generateCv, setDocumentStatus } from "@jopper/core";
import { openStore, type Store } from "@jopper/db";
import { CandidateProfile } from "@jopper/domain";
import { runFillSession } from "../src/browser-runner";

const html = readFileSync(path.join(import.meta.dirname, "fixtures", "form.html"), "utf8");
const silent = { info: () => undefined, warn: () => undefined };

async function hasEdge() {
  try {
    const b = await chromium.launch({ channel: "msedge", headless: true });
    await b.close();
    return true;
  } catch {
    return false;
  }
}

describe("supervised Playwright fill session", () => {
  let dir: string;
  let store: Store;

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "jopper-session-"));
    store = await openStore({ dataDir: dir, masterKey: randomBytes(32) });
  });
  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("fills an allowlisted ATS form after in-page confirmation and leaves submit to the user", async (t) => {
    if (!(await hasEdge())) return t.skip();
    store.settings.update((s) => ({ ...s, browser: { ...s.browser, browserChannel: "msedge" } }));
    store.profile.save(
      CandidateProfile.parse({
        identity: { fullName: "Mario Rossi", email: "mario@example.com", phone: "+39 333 1234567", country: "Italy" },
        headline: "Backend Engineer",
        experiences: [{ id: "exp_1", company: "PayCo", title: "Backend Engineer", start: "2020-01", end: null, achievements: [{ id: "ach_1", text: "Built Go APIs" }] }],
      }),
    );
    const ctx = createContext(store, { provider: null });
    const { job } = addCapturedJob(ctx, {
      source: "lever",
      url: "https://jobs.lever.co/finbank/123",
      company: "FinBank",
      title: "Senior Backend Engineer",
      description: "Backend role building payments with Go and Kubernetes. ".repeat(4),
    });
    const app = store.applications.create(job.id);
    setDocumentStatus(ctx, (await generateCv(ctx, app.id)).id, "approved");
    store.applications.transition(app.id, "approved_for_fill");

    let context: BrowserContext | null = null;
    let observed: { first: string; country: string; file: string; submits: number } | null = null;
    const result = await runFillSession(ctx, app.id, silent, {
      headless: true,
      prepareContext: async (c) => {
        context = c;
        await c.route("https://jobs.lever.co/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
        // Plays the user: waits for the overlay, confirms, inspects the page, then closes the window.
        void (async () => {
          const page = c.pages()[0] ?? (await c.waitForEvent("page"));
          await page.locator("[data-jopper-overlay] button.primary").click({ timeout: 20_000 });
          await page.locator("[data-jopper-overlay] h2", { hasText: "Compilati" }).waitFor();
          await page.waitForTimeout(500);
          observed = (await page.evaluate(
            "({ first: document.getElementById('first_name').value, country: document.getElementById('country').value, file: document.getElementById('resume').files[0]?.name ?? '', submits: window.submits })",
          )) as typeof observed;
          await page.close();
        })();
      },
    });
    await (context as BrowserContext | null)?.close();

    expect(result.steps).toBe(1);
    expect(observed).toMatchObject({ first: "Mario", country: "IT", submits: 0 });
    expect(observed!.file).toMatch(/^CV_Mario-Rossi_FinBank_v1\.(docx|pdf)$/);
    expect(store.applications.get(app.id)!.status).toBe("awaiting_submit");
    const answers = store.applications.getFormAnswers(app.id);
    expect(answers["first name"]?.value).toBe("Mario");
    expect(answers["email"]?.value).toBe("mario@example.com");
  }, 60_000);

  it("refuses LinkedIn and non-allowlisted hosts before opening a browser", async () => {
    store.profile.save(CandidateProfile.parse({ identity: { fullName: "Mario Rossi" }, experiences: [{ id: "e", company: "A", title: "B", start: "2020" }] }));
    const ctx = createContext(store, { provider: null });
    const { job } = addCapturedJob(ctx, {
      source: "linkedin",
      url: "https://www.linkedin.com/jobs/view/123",
      company: "X",
      title: "Engineer",
      description: "A sufficiently long description of a job posting on LinkedIn for testing. ".repeat(2),
    });
    const app = store.applications.create(job.id);
    setDocumentStatus(ctx, (await generateCv(ctx, app.id)).id, "approved");
    store.applications.transition(app.id, "approved_for_fill");
    await expect(runFillSession(ctx, app.id, silent, { headless: true })).rejects.toThrow(/LinkedIn/);
  });
});
