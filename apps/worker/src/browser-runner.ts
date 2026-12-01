import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright";
import { applyUrlFor, assertAutomatable, isHostAllowed, isSafeRevealClick, type CopilotEvent, type ReviewPayload, type ScanResult } from "@jopper/autofill";
import { copilotScriptSource } from "@jopper/autofill/script";
import { assertFillAllowed, confirmAnswers, proposeAnswers, type JopperContext } from "@jopper/core";

export interface FillSessionResult {
  message: string;
  steps: number;
  filled: number;
  blocked: string[];
}

interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
}

const BLOCKER_TIMEOUT_MS = 10 * 60_000;
const REVIEW_TIMEOUT_MS = 30 * 60_000;
const MAX_STEPS = 8;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const js = (expr: string, arg?: unknown) => (arg === undefined ? expr : `${expr}(${JSON.stringify(arg)})`);

async function scan(page: Page): Promise<ScanResult> {
  return (await page.evaluate(js("window.__jopperCopilot.scan()"))) as ScanResult;
}

async function message(page: Page, title: string, body: string, tone?: "warn") {
  await page.evaluate(`window.__jopperCopilot.message(${JSON.stringify(title)}, ${JSON.stringify(body)}, ${JSON.stringify(tone ?? "")})`).catch(() => undefined);
}

/** If the form is behind an "Apply" button, reveal it. Never clicks anything submit-like. */
async function revealForm(page: Page, log: Logger): Promise<boolean> {
  const candidates = page.locator("a, button");
  const count = Math.min(await candidates.count(), 200);
  for (let i = 0; i < count; i++) {
    const el = candidates.nth(i);
    if (!(await el.isVisible().catch(() => false))) continue;
    const info = await el.evaluate((n) => ({
      tag: n.tagName,
      type: n.getAttribute("type") ?? "",
      text: (n.textContent ?? "").trim(),
      insideForm: Boolean(n.closest("form")),
      href: n.getAttribute("href") ?? "",
    }));
    if (!isSafeRevealClick(info)) continue;
    log.info(`Apro il form tramite "${info.text}"`);
    if (info.tag === "A" && info.href && !info.href.startsWith("#")) await page.goto(new URL(info.href, page.url()).toString());
    else await el.click();
    await page.waitForLoadState("domcontentloaded");
    await sleep(1500);
    return true;
  }
  return false;
}

async function waitForBlockers(page: Page, blockers: string[], log: Logger): Promise<ScanResult | null> {
  log.warn(`Pagina bloccata (${blockers.join(", ")}): attendo l'intervento dell'utente`);
  await message(
    page,
    blockers.includes("login") ? "Serve il tuo login" : "Verifica anti-bot",
    blockers.includes("login") ? "Accedi tu all'account: Jopper riprende appena vede il form." : "Risolvi tu il CAPTCHA: Jopper non tenta di aggirarlo e riprende dopo.",
    "warn",
  );
  const deadline = Date.now() + BLOCKER_TIMEOUT_MS;
  while (Date.now() < deadline && !page.isClosed()) {
    await sleep(3000);
    const result = await scan(page).catch(() => null);
    if (result && result.blockers.length === 0 && result.fields.length > 0) return result;
  }
  return null;
}

/**
 * Supervised fill session in a visible browser. For each form step: scan → propose → in-page review →
 * fill confirmed values and files. The submit button is never touched; the window stays open for the user.
 */
export interface FillSessionOptions {
  /** Tests only: real sessions are always visible. */
  headless?: boolean;
  /** Tests only: e.g. route fixtures before the first navigation. */
  prepareContext?: (context: BrowserContext) => Promise<void>;
}

export async function runFillSession(ctx: JopperContext, applicationId: string, log: Logger, opts: FillSessionOptions = {}): Promise<FillSessionResult> {
  const app = assertFillAllowed(ctx, applicationId);
  const job = ctx.store.jobs.get(app.jobId)!;
  const settings = ctx.store.settings.get();
  const allowlist = settings.browser.playwrightAllowlist;
  const target = applyUrlFor(job);
  assertAutomatable(target, allowlist);

  const profileDir = path.join(ctx.store.dataDir, "browser-profile");
  mkdirSync(profileDir, { recursive: true });
  const context: BrowserContext = await chromium.launchPersistentContext(profileDir, {
    headless: opts.headless ?? false,
    channel: settings.browser.browserChannel === "chromium" ? undefined : settings.browser.browserChannel,
    viewport: null,
    args: ["--disable-blink-features=AutomationControlled"],
  });
  await context.addInitScript({ content: copilotScriptSource() });
  await opts.prepareContext?.(context);
  const page = context.pages()[0] ?? (await context.newPage());

  let pending: ((e: CopilotEvent | null) => void) | null = null;
  await page.exposeFunction("__jopperReport", (json: string) => {
    try {
      pending?.(JSON.parse(json) as CopilotEvent);
    } catch {
      /* ignore malformed */
    }
  });
  page.on("close", () => pending?.(null));

  let leftAllowlist = false;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && !isHostAllowed(frame.url(), allowlist) && !frame.url().startsWith("about:")) {
      leftAllowlist = true;
      log.warn(`Uscito dall'allowlist (${frame.url()}): automazione sospesa`);
    }
  });

  const result: FillSessionResult = { message: "", steps: 0, filled: 0, blocked: [] };
  try {
    await page.goto(target, { waitUntil: "domcontentloaded" });
    await sleep(1500);
    let lastUrl = "";
    let lastSignature = "";

    while (result.steps < MAX_STEPS && !page.isClosed() && !leftAllowlist) {
      let scanned = await scan(page);
      if (scanned.fields.length < 2 && result.steps === 0 && (await revealForm(page, log))) scanned = await scan(page);
      if (scanned.blockers.length) {
        result.blocked.push(...scanned.blockers);
        const resumed = await waitForBlockers(page, scanned.blockers, log);
        if (!resumed) {
          result.message = "Sessione interrotta: login/CAPTCHA non completati";
          break;
        }
        scanned = resumed;
      }
      const signature = scanned.fields.map((f) => f.label).join("|");
      if (scanned.fields.length === 0 || (signature === lastSignature && scanned.url === lastUrl)) {
        if (result.steps === 0) {
          await message(page, "Nessun campo trovato", "Jopper non ha trovato un form di candidatura qui. Puoi compilare a mano o usare l'estensione.");
          result.message = "Nessun form rilevato";
          break;
        }
        // Wait for the user to move to the next step (multi-page ATS) or close the window.
        const moved = await Promise.race([
          page.waitForEvent("framenavigated", { timeout: REVIEW_TIMEOUT_MS }).then(() => true),
          page.waitForEvent("close", { timeout: REVIEW_TIMEOUT_MS }).then(() => false),
        ]).catch(() => false);
        if (!moved) break;
        await page.waitForLoadState("domcontentloaded").catch(() => undefined);
        await sleep(1500);
        lastSignature = "";
        continue;
      }
      lastSignature = signature;
      lastUrl = scanned.url;

      const proposal = await proposeAnswers(ctx, applicationId, scanned.fields, { inlineFiles: false });
      const payload: ReviewPayload = {
        applicationId,
        title: proposal.title,
        answers: proposal.answers,
        files: proposal.files.map(({ path: _p, ...f }) => f),
      };
      const event = await new Promise<CopilotEvent | null>((resolve) => {
        pending = resolve;
        setTimeout(() => resolve(null), REVIEW_TIMEOUT_MS);
        void page.evaluate(js("window.__jopperCopilot.review", payload)).catch(() => resolve(null));
      });
      pending = null;
      result.steps++;
      if (!event || event.type === "cancelled") {
        result.message = event ? "Compilazione annullata dall'utente" : "Nessuna conferma ricevuta";
        break;
      }
      for (const f of proposal.files) {
        if (!f.path || !event.files.includes(f.fieldId)) continue;
        await page.setInputFiles(`[data-jopper-id="${f.fieldId}"]`, f.path).catch((err) => log.warn(`Upload fallito: ${(err as Error).message}`));
      }
      result.filled += event.answers.length + event.files.length;
      confirmAnswers(ctx, applicationId, event.answers, { actor: "worker", remember: false });
      log.info(`Step ${result.steps}: compilati ${event.answers.length} campi e ${event.files.length} file`);
      result.message = "Compilato: verifica nel browser e premi tu Invia";
    }
  } catch (err) {
    log.warn(`Sessione browser: ${(err as Error).message}`);
    result.message ||= (err as Error).message;
  }
  // The window stays open for the human submit; close the context only once the user closes it.
  page.once("close", () => void context.close().catch(() => undefined));
  return result;
}
