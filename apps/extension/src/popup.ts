import type { ReviewPayload, ScanResult } from "@jopper/autofill";
import { api, DEFAULT_SERVER, getConnection, saveConnection, type Connection } from "./api";

interface CopilotWindow extends Window {
  __jopperCopilot: {
    scan(): ScanResult;
    review(p: ReviewPayload): void;
    message(title: string, body: string, tone?: string): void;
    captureJob(): { url: string; applyUrl: string; title: string; company: string; location: string; remote: string; description: string };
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

async function inject<T>(tabId: number, func: () => T): Promise<T> {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["copilot.js"] });
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func });
  return res?.result as T;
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

async function init() {
  const conn = await getConnection();
  if (!conn) {
    $("setup").hidden = false;
    return;
  }
  try {
    await api(conn, "/api/extension/status");
    await showMain(conn);
  } catch (e) {
    $("setup").hidden = false;
    $<HTMLInputElement>("server").value = conn.server;
    status(`Dashboard non raggiungibile: ${(e as Error).message}`, "err");
  }
}

$("connect").addEventListener("click", async () => {
  const conn = { server: $<HTMLInputElement>("server").value.trim() || DEFAULT_SERVER, token: $<HTMLInputElement>("token").value.trim() };
  try {
    await api(conn, "/api/extension/status");
    await saveConnection(conn);
    status("Collegato", "ok");
    await showMain(conn);
  } catch (e) {
    status((e as Error).message, "err");
  }
});

$("disconnect").addEventListener("click", async () => {
  await chrome.storage.local.remove(["token"]);
  $("main").hidden = true;
  $("setup").hidden = false;
  status("");
});

$("capture").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("capture");
  button.disabled = true;
  try {
    const conn = (await getConnection())!;
    const tab = await activeTab();
    status("Lettura della pagina...");
    const job = await inject(tab.id, () => (window as unknown as CopilotWindow).__jopperCopilot.captureJob());
    if (!job?.description || job.description.length < 80) throw new Error("Descrizione non trovata: apri il dettaglio dell'offerta (su LinkedIn espandi \"Mostra di più\")");
    const res = await api<{ jobId: string; created: boolean; url: string }>(conn, "/api/extension/jobs", { body: job });
    status(res.created ? `Salvata: ${job.title}` : "Già presente, aggiornata", "ok", res.url);
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

$("fill").addEventListener("click", async () => {
  const button = $<HTMLButtonElement>("fill");
  const applicationId = $<HTMLSelectElement>("application").value;
  if (!applicationId) return;
  button.disabled = true;
  try {
    const conn = (await getConnection())!;
    const tab = await activeTab();
    status("Analisi del form...");
    const scan = await inject(tab.id, () => (window as unknown as CopilotWindow).__jopperCopilot.scan());
    if (scan.blockers.length) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (b: string[]) => (window as unknown as CopilotWindow).__jopperCopilot.message("Serve il tuo intervento", b.includes("login") ? "Accedi tu, poi riprova." : "Risolvi tu il CAPTCHA, poi riprova.", "warn"),
        args: [scan.blockers],
      });
      throw new Error("Pagina bloccata da login o CAPTCHA");
    }
    if (!scan.fields.length) throw new Error("Nessun campo trovato: apri il form (es. Candidatura semplice) e riprova");
    status(`Proposte per ${scan.fields.length} campi...`);
    const payload = await api<ReviewPayload>(conn, `/api/extension/applications/${applicationId}/propose`, { body: { fields: scan.fields, pageUrl: scan.url } });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (p: ReviewPayload) => (window as unknown as CopilotWindow).__jopperCopilot.review(p),
      args: [payload],
    });
    status("Verifica le proposte nella pagina, poi premi tu Invia.", "ok");
  } catch (e) {
    status((e as Error).message, "err");
  } finally {
    button.disabled = false;
  }
});

void init();
