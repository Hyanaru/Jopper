import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

export function findWorkspaceRoot(start = process.cwd()): string {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start);
    dir = parent;
  }
}

export function getDataDir(): string {
  const dir = process.env.JOPPER_DATA_DIR ? path.resolve(process.env.JOPPER_DATA_DIR) : path.join(findWorkspaceRoot(), "data");
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function dataPath(...segments: string[]): string {
  const full = path.join(getDataDir(), ...segments);
  mkdirSync(path.dirname(full), { recursive: true });
  return full;
}
