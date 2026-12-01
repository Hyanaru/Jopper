import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CopilotEvent, ReviewPayload, ScanResult } from "@jopper/autofill";
import { copilotScriptSource } from "@jopper/autofill/script";

const FIXTURE = pathToFileURL(path.join(import.meta.dirname, "fixtures", "form.html")).toString();

async function launch(): Promise<Browser | null> {
  for (const channel of ["msedge", "chrome", undefined]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {
      /* try next */
    }
  }
  return null;
}

let browser: Browser | null = null;
let page: Page;
let events: CopilotEvent[];

beforeAll(async () => {
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
});

beforeEach(async (ctx) => {
  if (!browser) return ctx.skip();
  page = await browser.newPage();
  events = [];
  await page.exposeFunction("__jopperReport", (json: string) => events.push(JSON.parse(json) as CopilotEvent));
  await page.addInitScript({ content: copilotScriptSource() });
  await page.goto(FIXTURE);
});

const scan = () => page.evaluate("window.__jopperCopilot.scan()") as Promise<ScanResult>;

describe("page copilot (real browser)", () => {
  it("detects fields with labels, groups and options, skipping hidden inputs", async () => {
    const { fields, blockers } = await scan();
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]));
    expect(blockers).toEqual([]);
    expect(byName.first_name).toMatchObject({ label: "First Name", required: true, type: "text" });
    expect(byName.phone!.label).toBe("Phone");
    expect(byName.country!.options).toEqual(["Germany", "Italy"]);
    expect(byName.auth).toMatchObject({ type: "radio", label: "Are you legally authorized to work in the EU?", options: ["Yes", "No"] });
    expect(byName.resume!.type).toBe("file");
    expect(byName.consent!.label).toContain("privacy policy");
    expect(byName.token).toBeUndefined();
  });

  it("fills only after a trusted click in the overlay and never submits", async () => {
    const { fields } = await scan();
    const id = (name: string) => fields.find((f) => f.name === name)!.fieldId;
    const payload: ReviewPayload = {
      applicationId: "app_test",
      title: "Senior Backend Engineer · FinBank",
      answers: [
        { fieldId: id("first_name"), label: "First Name", type: "text", required: true, options: [], value: "Mario", source: "profile", confidence: 0.95, needsUser: false, reason: "" },
        { fieldId: id("country"), label: "Country", type: "select", required: false, options: ["Germany", "Italy"], value: "Italy", source: "profile", confidence: 0.95, needsUser: false, reason: "" },
        { fieldId: id("auth"), label: "Authorized", type: "radio", required: false, options: ["Yes", "No"], value: "Yes", source: "ai", confidence: 0.9, needsUser: false, reason: "" },
        { fieldId: id("why"), label: "Why", type: "textarea", required: false, options: [], value: "Payments are my domain.", source: "ai", confidence: 0.8, needsUser: false, reason: "" },
        { fieldId: id("consent"), label: "Consent", type: "checkbox", required: false, options: [], value: "", source: "none", confidence: 0, needsUser: true, reason: "Consenso legale" },
      ],
      files: [{ fieldId: id("resume"), label: "Resume/CV", kind: "cv", name: "cv.pdf", mime: "application/pdf", base64: "JVBERi0xLjQK" }],
    };
    await page.evaluate(`window.__jopperCopilot.review(${JSON.stringify(payload)})`);

    // A page script clicking "confirm" must not count as user consent.
    await page.evaluate("document.querySelector('[data-jopper-overlay]').shadowRoot.querySelector('button.primary').click()");
    expect(await page.inputValue("#first_name")).toBe("");

    await page.locator("[data-jopper-overlay] button.primary").click();
    await expect.poll(() => events.length).toBe(1);
    const event = events[0]!;
    expect(event.type).toBe("confirmed");
    if (event.type !== "confirmed") return;
    expect(event.answers.map((a) => a.label)).toEqual(["First Name", "Country", "Authorized", "Why"]);
    expect(event.failed).toEqual([]);

    expect(await page.inputValue("#first_name")).toBe("Mario");
    expect(await page.evaluate("window.reactValue")).toBe("Mario");
    expect(await page.inputValue("#country")).toBe("IT");
    expect(await page.isChecked("input[name=auth][value='1']")).toBe(true);
    expect(await page.inputValue("#why")).toBe("Payments are my domain.");
    expect(await page.isChecked("input[name=consent]")).toBe(false);
    expect(await page.evaluate("document.getElementById('resume').files[0].name")).toBe("cv.pdf");
    expect(await page.evaluate("window.submits")).toBe(0);
    expect(await page.locator("[data-jopper-overlay] h2").innerText()).toBe("Compilati 5 campi");
  });

  it("captures a job posting from JSON-LD and flags visible CAPTCHAs", async () => {
    const job = (await page.evaluate("window.__jopperCopilot.captureJob()")) as Record<string, string>;
    expect(job).toMatchObject({ title: "Senior Backend Engineer", company: "FinBank", location: "Milano, IT" });
    expect(job.description).toContain("Kubernetes");

    await page.evaluate(
      "(() => { const f = document.createElement('iframe'); f.src = 'about:blank#https://www.google.com/recaptcha/api2/anchor?size=normal'; f.style.width='304px'; f.style.height='78px'; document.body.append(f); })()",
    );
    // The src check is on the URL string, so emulate a challenge frame URL.
    await page.evaluate("document.querySelector('iframe').setAttribute('src', 'https://www.google.com/recaptcha/api2/bframe?k=x')");
    expect((await scan()).blockers).toContain("captcha");
  });
});
