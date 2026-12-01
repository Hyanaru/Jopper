import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

let cached: string | null = null;

/** Source of the page copilot, injected verbatim (no bundler transforms) into pages. */
export function copilotScriptSource(): string {
  cached ??= readFileSync(fileURLToPath(new URL("../page/copilot.js", import.meta.url)), "utf8");
  return cached;
}
