import type { CopilotEvent } from "@jopper/autofill";
import { api, getConnection } from "./api";

/** The in-page overlay reports confirmed answers here (the popup may already be closed). */
chrome.runtime.onMessage.addListener((msg: { kind?: string; event?: CopilotEvent }, sender) => {
  if (msg?.kind !== "jopper" || !msg.event || sender.id !== chrome.runtime.id) return;
  const event = msg.event;
  if (event.type !== "confirmed") return;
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
});
