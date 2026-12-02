import type { ReviewPayload, ScanResult } from "@jopper/autofill";
import { api, DEFAULT_SERVER, getConnection, saveConnection, type Connection } from "./api";

interface CopilotWindow extends Window {
  __jopperCopilot: {
    scan(): ScanResult;
    review(p: ReviewPayload): void;
    message(title: string, body: string, tone?: string): void;
    captureJob(): Promise<{ url: string; applyUrl: string; title: string; company: string; location: string; remote: string; description: string }>;
    collectJobs(): Promise<{ url: string; title: string; company: string; location: string; description: string; remote: string; easyApply: boolean }[]>;
    fillAccount(email: string, password: string): number;
    openEasyApply(): string;
    clickContinue(): string;
  };
}

interface AppSummary {
  id: string;
  status: string;
  title: string;
  company: string;
  url: string;
  applyUrl: string;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = (text: string, tone: "ok" | "err" | "" = "", link?: string) => {
  const el = $("status");
  el.className = tone;
  el.textContent = text;
  if (link) {
    const a = document.createElement("a");
    a.href = link;
    a.target = "_blank";
    a.textContent = " Apri in Jopper";
    el.append(a);
  }
};

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) throw new Error("Apri la pagina dell'offerta o del form");
  return tab as chrome.tabs.Tab & { id: number; url: string };
}

interface FrameResult<T> {
  frameId: number;
  result: T;
}

async function inject<T>(tabId: number, func: () => T, allFrames = false): Promise<FrameResult<T>[]> {
  await chrome.scripting.executeScript({ target: { tabId, allFrames }, files: ["copilot.js"] });
  const results = await chrome.scripting.executeScript({ target: { tabId, allFrames }, func });
  return results.map((r) => ({ frameId: r.frameId, result: r.result as T }));
}

async function inPage<T>(tabId: number, func: () => T): Promise<T> {
  const [first] = await inject(tabId, func);
  if (!first) throw new Error("Non riesco a leggere la pagina. Ricarica l'annuncio e riprova");
  return first.result;
}

async function loadApplications(conn: Connection, tabUrl: string) {
  const select = $<HTMLSelectElement>("application");
  select.replaceChildren();
  const { applications } = await api<{ applications: AppSummary[] }>(conn, "/api/extension/applications");
  const host = new URL(tabUrl).hostname;
  const ready = applications.filter((a) => ["approved_for_fill", "filling", "awaiting_submit"].includes(a.status));
  if (!ready.length) {
    select.append(new Option("Nessuna candidatura approvata per la compilazione", ""));
    $<HTMLButtonElement>("fill").disabled = true;
    return;
  }
  $<HTMLButtonElement>("fill").disabled = false;
  const sameHost = (a: AppSummary) => [a.url, a.applyUrl].some((u) => {
    try {
      return new URL(u).hostname === host;
    } catch {
      return false;
    }
  });
  for (const a of [...ready].sort((x, y) => Number(sameHost(y)) - Number(sameHost(x)))) {
    select.append(new Option(`${a.title} · ${a.company}`, a.id));
  }
}

async function showMain(conn: Connection) {
  $("setup").hidden = true;
  $("main").hidden = false;
  const tab = await activeTab().catch(() => null);
  $("host").textContent = tab ? new URL(tab.url).hostname : "";
  if (tab) await loadApplications(conn, tab.url).catch((e: Error) => status(e.message, "err"));
}

function showSetup(conn: Connection | null) {
  $("setup").hidden = false;
  $("main").hidden = true;
  if (!conn) return;
  $<HTMLInputElement>("server").value = conn.server;
  $<HTMLInputElement>("token").value = conn.token;
}

async function init() {
  const conn = await getConnection();
  if (!conn) {
    showSetup(null);
    return;
  }
  try {
    await api(conn, "/api/extension/status");
    await showMain(conn);
  } catch (e) {
    showSetup(conn);
    status(`Token conservato, dashboard non collegata: ${(e as Error).message}`, "err");
  }
}

$("connect").addEventListener("click", async () => {
  const conn = { server: $<HTMLInputElement>("server").value.trim() || DEFAULT_SERVER, token: $<HTMLInputElement>("token").value.trim() };
  if (!conn.token) {
    status("Incolla il token di Impostazioni, Estensione", "err");
    return;
  }
  await saveConnection(conn);
  try {
    await api(conn, "/api/extension/status");
    status("Collegato. Il token resta salvato in questo browser.", "ok");
    await showMain(conn);
  } catch (e) {
    showSetup(conn);
    status(`Token salvato, ma rifiutato: ${(e as Error).message}`, "err");
  }
});

$("disconnect").addEventListener("click", async () => {
  await chrome.storage.local.remove(["token"]);
  $<HTMLInputElement>("token").value = "";
  showSetup(null);
  status("Scollegato. Il token è stato rimosso da questo browser.", "ok");
});

async function handoff(action: "fit" | "prepare" | "capture" | "match") {
  const conn = await getConnection();
  if (!conn) throw new Error("Estensione non collegata");
  const tab = await activeTab();
  if (action === "match") {
    await chrome.runtime.sendMessage({ kind: "jopper-run", action, tabId: tab.id });
    status("Confronto la lista in background. Puoi chiudere questa finestra.", "ok", conn.server);
    return;
  }
  status("Leggo l'annuncio aperto...");
  const job = await inPage(tab.id, () => (window as unknown as CopilotWindow).__jopperCopilot.captureJob());
  if (!job?.title || job.title.length < 2) throw new Error("Non leggo il titolo. Apri l'offerta nel pannello di destra");
  if (!job.description || job.description.length < 80) throw new Error("Descrizione troppo corta. Clicca Mostra tutto sull'annuncio e riprova");
  const path = action === "fit" ? "/api/extension/fit" : action === "prepare" ? "/api/extension/prepare" : "/api/extension/jobs";
  const saved = await api<{ taskId?: string; jobUrl?: string; url?: string; title?: string }>(conn, path, { body: job });
  const jobUrl = saved.jobUrl || saved.url || conn.server;
  if (saved.taskId && (action === "fit" || action === "prepare")) {
    void chrome.runtime.sendMessage({ kind: "jopper-watch", taskId: saved.taskId, jobUrl, action });
  }
  status(`Salvata in Jopper: ${saved.title || job.title}. Puoi chiudere questa finestra.`, "ok", jobUrl);
}

$("capture").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("capture");
  button.disabled = true;
  try {
    await handoff("capture");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

async function fillApplication(applicationId: string) {
  const button = $<HTMLButtonElement>("fill");
  button.disabled = true;
  try {
    const conn = (await getConnection())!;
    const tab = await activeTab();
    status("Analisi del form...");
    const frames = await inject(tab.id, () => (window as unknown as CopilotWindow).__jopperCopilot.scan(), true);
    const best = frames.filter((f) => f.result).sort((a, b) => b.result.fields.length - a.result.fields.length)[0];
    const scan = best?.result;
    if (!scan) throw new Error("Non riesco a leggere il form. Ricarica la pagina e riprova");
    if (scan.blockers.length) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: [best.frameId] },
        func: (b: string[]) => (window as unknown as CopilotWindow).__jopperCopilot.message("Serve il tuo intervento", b.includes("login") ? "Accedi tu, poi riprova." : "Risolvi tu il CAPTCHA, poi riprova.", "warn"),
        args: [scan.blockers],
      });
      throw new Error("Pagina bloccata da login o CAPTCHA");
    }
    if (!scan.fields.length) throw new Error("Nessun campo trovato: apri Candidatura semplice oppure la pagina aziendale e riprova");
    status(`Proposte per ${scan.fields.length} campi...`);
    const payload = await api<ReviewPayload>(conn, `/api/extension/applications/${applicationId}/propose`, { body: { fields: scan.fields, pageUrl: scan.url } });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [best.frameId] },
      func: (p: ReviewPayload) => (window as unknown as CopilotWindow).__jopperCopilot.review(p),
      args: [payload],
    });
    const hasFile = scan.fields.some((f) => f.type === "file");
    status(hasFile ? "Controlla i campi. Il CV va allegato da te: il browser non permette all'estensione di scegliere il file." : "Controlla i campi, poi premi Avanti. L'invio finale resta a te.", "ok");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
}

$("fill").addEventListener("click", () => {
  const applicationId = $<HTMLSelectElement>("application").value;
  if (!applicationId) {
    status("Nessuna candidatura pronta. Premi prima Prepara e compila", "err");
    return;
  }
  void fillApplication(applicationId);
});

$("account").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("account");
  button.disabled = true;
  try {
    const conn = (await getConnection())!;
    const tab = await activeTab();
    const creds = await api<{ email: string; password: string }>(conn, "/api/extension/account");
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["copilot.js"] });
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (email: string, password: string) => (window as unknown as CopilotWindow).__jopperCopilot.fillAccount(email, password),
      args: [creds.email, creds.password],
    });
    const filled = Number(res?.result ?? 0);
    if (!filled) throw new Error("Non vedo campi email o password in questa pagina");
    status(`Inseriti ${filled} campi. Controlla e premi tu Registrati o Accedi.`, "ok");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

$("fit").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("fit");
  button.disabled = true;
  try {
    await handoff("fit");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

$("match").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("match");
  button.disabled = true;
  try {
    await handoff("match");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

$("prepare").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("prepare");
  button.disabled = true;
  try {
    await handoff("prepare");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

$("next").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("next");
  button.disabled = true;
  try {
    const tab = await activeTab();
    const label = await inPage(tab.id, () => (window as unknown as CopilotWindow).__jopperCopilot.clickContinue());
    if (!label) throw new Error("Non trovo Avanti. Se il pulsante dice Invia, quello lo premi tu");
    await new Promise((r) => setTimeout(r, 1000));
    status(`Ho premuto "${label}". Se compaiono nuovi campi, premi Compila i campi visibili.`, "ok");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

void init();
