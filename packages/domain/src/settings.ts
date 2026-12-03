import { z } from "zod";
import { ScoringConfig } from "./fit";

const storedKey = {
  /** Env var used when no key has been saved in Impostazioni. */
  apiKeyEnv: z.string().default("OPENAI_API_KEY"),
  /** AES-GCM ciphertext. Empty means "use the env var". The clear token is never stored. */
  apiKeyEnc: z.string().default(""),
};

export const AiProviderSettings = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("cursor"),
    model: z.string().default("composer-2.5"),
    ...storedKey,
    apiKeyEnv: z.string().default("CURSOR_API_KEY"),
  }),
  z.object({
    kind: z.literal("chatgpt"),
    model: z.string().default("gpt-4o"),
    ...storedKey,
  }),
  z.object({
    kind: z.literal("openai_compatible"),
    baseUrl: z.string().url(),
    model: z.string(),
    ...storedKey,
  }),
]);
export type AiProviderSettings = z.infer<typeof AiProviderSettings>;

export const PrivacySettings = z.object({
  /** PII fields that may be sent to the AI provider in clear. Default: none, everything is pseudonymized. */
  allowedPiiFields: z.array(z.string()).default([]),
  redactEmailsAndPhonesInText: z.boolean().default(true),
  storeRedactedPayloads: z.boolean().default(true),
});
export type PrivacySettings = z.infer<typeof PrivacySettings>;

export const BrowserSettings = z.object({
  /** Hosts where the Playwright runner may operate. LinkedIn is intentionally excluded: use the extension. */
  playwrightAllowlist: z
    .array(z.string())
    .default([
      "boards.greenhouse.io",
      "job-boards.greenhouse.io",
      "job-boards.eu.greenhouse.io",
      "jobs.lever.co",
      "jobs.eu.lever.co",
      "jobs.smartrecruiters.com",
    ]),
  /** Hosts the generic URL importer may fetch during scheduled discovery. Manual imports are always single-page. */
  crawlAllowlist: z.array(z.string()).default([]),
  browserChannel: z.enum(["chrome", "msedge", "chromium"]).default("chrome"),
});
export type BrowserSettings = z.infer<typeof BrowserSettings>;

export const AppSettings = z.object({
  ai: AiProviderSettings.default({ kind: "none" }),
  privacy: PrivacySettings.default(PrivacySettings.parse({})),
  scoring: ScoringConfig.default(ScoringConfig.parse({})),
  browser: BrowserSettings.default(BrowserSettings.parse({})),
  adzuna: z
    .object({
      appIdEnv: z.string().default("ADZUNA_APP_ID"),
      appKeyEnv: z.string().default("ADZUNA_APP_KEY"),
      appIdEnc: z.string().default(""),
      appKeyEnc: z.string().default(""),
    })
    .default({ appIdEnv: "ADZUNA_APP_ID", appKeyEnv: "ADZUNA_APP_KEY", appIdEnc: "", appKeyEnc: "" }),
  cvTemplatePath: z.string().nullable().default(null),
  extensionToken: z.string().nullable().default(null),
  /** Login/registration identity. The password is AES-GCM ciphertext, never the clear value. */
  account: z
    .object({
      email: z.string().default(""),
      passwordEnc: z.string().default(""),
    })
    .default({ email: "", passwordEnc: "" }),
});
export type AppSettings = z.infer<typeof AppSettings>;

export function defaultSettings(): AppSettings {
  return AppSettings.parse({});
}
