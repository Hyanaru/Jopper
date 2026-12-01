import { randomBytes } from "node:crypto";

const SERVICE = "jopper";
const ACCOUNT = "master-key";

/**
 * Resolves the 32-byte master key: JOPPER_MASTER_KEY (base64) first, otherwise the OS credential store
 * (Windows Credential Manager), generating and storing a new key on first run.
 */
export async function resolveMasterKey(): Promise<Buffer> {
  const fromEnv = process.env.JOPPER_MASTER_KEY;
  if (fromEnv) {
    const key = Buffer.from(fromEnv, "base64");
    if (key.length !== 32) throw new Error("JOPPER_MASTER_KEY must be 32 bytes encoded in base64");
    return key;
  }
  let Entry: typeof import("@napi-rs/keyring").Entry;
  try {
    ({ Entry } = await import("@napi-rs/keyring"));
  } catch (error) {
    throw new Error(`OS credential store unavailable; set JOPPER_MASTER_KEY. Cause: ${String(error)}`);
  }
  const entry = new Entry(SERVICE, ACCOUNT);
  const existing = entry.getPassword();
  if (existing) return Buffer.from(existing, "base64");
  const key = randomBytes(32);
  entry.setPassword(key.toString("base64"));
  return key;
}
