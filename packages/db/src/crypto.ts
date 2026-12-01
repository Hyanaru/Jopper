import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const VERSION = "v1";

export interface FieldCipher {
  encrypt(plain: string): string;
  decrypt(payload: string): string;
}

export function createFieldCipher(key: Buffer): FieldCipher {
  if (key.length !== 32) throw new Error("Master key must be 32 bytes");
  return {
    encrypt: (plain) => seal(plain, key),
    decrypt: (payload) => open(payload, key),
  };
}

function seal(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${Buffer.concat([iv, tag, body]).toString("base64")}`;
}

function open(payload: string, key: Buffer): string {
  const [version, data] = payload.split(":", 2);
  if (version !== VERSION || !data) throw new Error("Unsupported ciphertext format");
  const raw = Buffer.from(data, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

export function encryptWithPassphrase(plain: string, passphrase: string): string {
  if (passphrase.length < 12) throw new Error("La passphrase del backup deve avere almeno 12 caratteri");
  const salt = randomBytes(16);
  const key = scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return JSON.stringify({ format: "jopper-backup", version: 1, kdf: "scrypt", salt: salt.toString("base64"), data: seal(plain, key) });
}

export function decryptWithPassphrase(envelope: string, passphrase: string): string {
  const parsed = JSON.parse(envelope) as { format: string; salt: string; data: string };
  if (parsed.format !== "jopper-backup") throw new Error("Not a Jopper backup");
  const key = scryptSync(passphrase, Buffer.from(parsed.salt, "base64"), 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return open(parsed.data, key);
}
