import type { CopilotEvent } from "@jopper/autofill";
import { api, getConnection, type Connection } from "./api";

interface CapturedJob {
  url: string;
  applyUrl: string;
  title: string;
  company: string;
  location: string;
  remote: string;
  description: string;
}

interface RunMessage {
  kind: "jopper-run";
  action: "fit" | "prepare" | "capture" | "match";
  tabId: number;
  job?: CapturedJob;
}

interface TaskView {
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  error: string | null;
  result: { decision?: string; total?: number; title?: string; company?: string; documentId?: string | null; applicationId?: string | null; reasons?: string[] } | null;
  title: string;
  company: string;
}

interface Watch {
  taskId: string;
  jobUrl: string;
  action: "fit" | "prepare";
}

const DECISION: Record<string, string> = { apply: "Candidati", review: "Da valutare", skip: "Scarta" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The in-page overlay reports confirmed answers here (the popup may already be closed). */
chrome.runtime.onMessage.addListener((msg: { kind?: string; event?: CopilotEvent; action?: RunMessage["action"]; tabId?: number; job?: CapturedJob; taskId?: string; jobUrl?: string }, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg?.kind === "jopper" && msg.event?.type === "confirmed") {
    const event = msg.event;
    void (async () => {
      const conn = await getConnection();
      if (!conn) return;
      try {
        await api(conn, `/api/extension/applications/${encodeURIComponent(event.applicationId)}/answers`, {
          body: { answers: event.answers, files: event.files, failed: event.failed },
        });
      } catch (err) {
        console.warn("Jopper: salvataggio risposte fallito", err);
      }
    })();
    return;
  }
  if (msg?.kind === "jopper-watch" && msg.taskId && msg.jobUrl && (msg.action === "fit" || msg.action === "prepare")) {
    void getConnection().then((conn) => conn && watch(conn, { taskId: msg.taskId!, jobUrl: msg.jobUrl!, action: msg.action as "fit" | "prepare" }));
    sendResponse({ ok: true });
    return true;
  }
  if (msg?.kind !== "jopper-run" || !msg.action || !msg.tabId) return;
  const run: RunMessage = { kind: "jopper-run", action: msg.action, tabId: msg.tabId, job: msg.job };
  void handleRun(run).catch((err) => notify("jopper-error", "Jopper", (err as Error).message, "http://127.0.0.1:3000"));
  sendResponse({ ok: true });
  return true;
});

async function notify(id: string, title: string, message: string, url: string) {
  await chrome.storage.session.set({ [`note:${id}`]: url });
  await chrome.notifications.create(id, { type: "basic", iconUrl: chrome.runtime.getURL("icon.png"), title, message });
}

chrome.notifications.onClicked.addListener((id) => {
  void chrome.storage.session.get(`note:${id}`).then((stored) => {
    const url = stored[`note:${id}`];
    if (typeof url === "string") void chrome.tabs.create({ url });
  });
});

async function handleRun(msg: RunMessage) {
  const conn = await getConnection();
  if (!conn) throw new Error("Estensione non collegata");
  if (msg.action === "match") {
    await runMatch(conn, msg.tabId);
    return;
  }
  if (!msg.job) throw new Error("Offerta non letta");
  const path = msg.action === "fit" ? "/api/extension/fit" : msg.action === "prepare" ? "/api/extension/prepare" : "/api/extension/jobs";
  const saved = await api<{ taskId?: string; jobUrl?: string; url?: string; title?: string; created?: boolean }>(conn, path, { body: msg.job });
  const jobUrl = saved.jobUrl || saved.url || `${conn.server}/`;
  if (msg.action === "capture") {
    await notify(`cap-${Date.now()}`, "Offerta salvata", msg.job.title, jobUrl);
    return;
  }
  if (!saved.taskId) throw new Error("Richiesta non accodata");
  await watch(conn, { taskId: saved.taskId, jobUrl, action: msg.action });
}

async function watch(conn: Connection, watchItem: Watch) {
  const key = "jopperWatches";
  const stored = await chrome.storage.local.get(key);
  const current = (stored[key] as Watch[] | undefined) ?? [];
  await chrome.storage.local.set({ [key]: [...current.filter((w) => w.taskId !== watchItem.taskId), watchItem] });
  await chrome.alarms.create("jopper-watch", { delayInMinutes: 0.5, periodInMinutes: 0.5 });
  for (let i = 0; i < 80; i++) {
    await chrome.runtime.getPlatformInfo();
    const done = await settle(conn, watchItem);
    if (done) return;
    await sleep(3000);
  }
}

async function settle(conn: Connection, item: Watch): Promise<boolean> {
  const task = await api<TaskView>(conn, `/api/extension/tasks/${item.taskId}`);
  if (task.status === "queued" || task.status === "running") return false;
  const key = "jopperWatches";
  const stored = await chrome.storage.local.get(key);
  const current = ((stored[key] as Watch[] | undefined) ?? []).filter((w) => w.taskId !== item.taskId);
  await chrome.storage.local.set({ [key]: current });
  if (!current.length) await chrome.alarms.clear("jopper-watch");
  const title = task.title || "Offerta";
  if (task.status === "failed") {
    await notify(item.taskId, title, task.error || "Elaborazione non riuscita", item.jobUrl);
    return true;
  }
  const decision = DECISION[task.result?.decision ?? ""] ?? "Completata";
  const score = task.result?.total != null ? ` ${Math.round(task.result.total * 100)}` : "";
  if (item.action === "prepare" && task.result?.documentId) {
    await chrome.downloads.download({
      url: `${conn.server}/api/documents/${task.result.documentId}/docx`,
      filename: `Jopper-${title.replace(/[^\w]+/g, "-").slice(0, 40)}.docx`,
      conflictAction: "uniquify",
    });
  }
  const message = item.action === "prepare" && task.result?.documentId ? `${decision}${score}. CV scaricato, l'invio resta a te.` : `${decision}${score}. Apri il report in Jopper.`;
  await notify(item.taskId, `${title}${task.company ? ` · ${task.company}` : ""}`, message, item.jobUrl);
  return true;
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== "jopper-watch") return;
  void (async () => {
    const conn = await getConnection();
    if (!conn) return;
    const stored = await chrome.storage.local.get("jopperWatches");
    for (const item of (stored.jopperWatches as Watch[] | undefined) ?? []) await settle(conn, item).catch(() => undefined);
  })();
});

async function runMatch(conn: Connection, tabId: number) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["copilot.js"] });
  const [collected] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () =>
      (
        window as unknown as {
          __jopperCopilot: { collectJobs(): Promise<{ url: string; title: string; company: string; location: string; description: string; remote: string; easyApply: boolean }[]> };
        }
      ).__jopperCopilot.collectJobs(),
  });
  const jobs = collected?.result ?? [];
  if (!jobs.length) throw new Error("Non vedo la lista a sinistra. Resta sulla ricerca LinkedIn");
  const triage = await api<{ jobs: { url: string; title: string; open: boolean }[] }>(conn, "/api/extension/triage", { body: { jobs } });
  const chosen = triage.jobs.filter((j) => j.open);
  for (const job of chosen) await chrome.tabs.create({ url: job.url, active: false });
  await notify(`match-${Date.now()}`, "Match LinkedIn", chosen.length ? `Lette ${jobs.length} offerte, aperte ${chosen.length} schede` : `Lette ${jobs.length} offerte, nessun match`, conn.server);
}
