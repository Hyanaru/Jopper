import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const dataDir = process.env.JOPPER_E2E_DATA_DIR ?? path.join(os.tmpdir(), "jopper-e2e");
const channel = process.env.PW_CHANNEL ?? "msedge";

/**
 * E2E against a dashboard seeded with demo data in a throwaway data dir.
 * If a dev server is already running on :3000 it is reused (make sure it also points at test data).
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
  ],
  webServer: {
    command: "pnpm --filter @jopper/worker seed:demo -- --force && pnpm dev",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      JOPPER_DATA_DIR: dataDir,
      JOPPER_MASTER_KEY: process.env.JOPPER_MASTER_KEY ?? "ZTJlLXRlc3Qta2V5LWUyZS10ZXN0LWtleS1lMmUtdGVzdA==",
    },
  },
});
