import { createContext } from "@jopper/core";
import { getStore } from "@jopper/db";
import { runFillSession } from "./browser-runner";
import { handleTask, scheduleDueSearches, type Logger } from "./handlers";

const POLL_MS = 2000;
const SCHEDULE_MS = 60_000;

const log: Logger = {
  info: (m) => console.log(`[${new Date().toLocaleTimeString("it-IT")}] ${m}`),
  warn: (m) => console.warn(`[${new Date().toLocaleTimeString("it-IT")}] ! ${m}`),
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const store = await getStore();
  const ctx = createContext(store);
  // Single worker process: anything still "running" belongs to a previous run.
  const requeued = store.tasks.requeueStale(0);
  log.info(`Worker Jopper avviato (dati: ${store.dataDir})${requeued ? `, ${requeued} task ripresi` : ""}`);

  let stopping = false;
  let browserBusy = false;
  const stop = () => {
    stopping = true;
    log.info("Arresto in corso...");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  let lastSchedule = 0;
  while (!stopping) {
    if (Date.now() - lastSchedule > SCHEDULE_MS) {
      lastSchedule = Date.now();
      const n = scheduleDueSearches(ctx);
      if (n) log.info(`${n} ricerche in coda`);
    }

    // One visible browser session at a time: it needs the user in front of the screen.
    if (!browserBusy) {
      const fill = store.tasks.claimNext(["fill_application"]);
      if (fill) {
        browserBusy = true;
        const applicationId = String(fill.payload.applicationId ?? "");
        log.info(`Apro il browser per la candidatura ${applicationId}`);
        runFillSession(ctx, applicationId, log)
          .then((result) => store.tasks.complete(fill.id, result))
          .catch((err: Error) => {
            log.warn(err.message);
            store.tasks.fail(fill.id, err.message);
          })
          .finally(() => {
            browserBusy = false;
          });
      }
    }

    const task = store.tasks.claimNext(["discover", "import_url", "evaluate"]);
    if (!task) {
      await sleep(POLL_MS);
      continue;
    }
    try {
      store.tasks.complete(task.id, await handleTask(ctx, task, log));
    } catch (err) {
      log.warn(`${task.type} fallito: ${(err as Error).message}`);
      store.tasks.fail(task.id, (err as Error).message);
    }
  }
  store.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
