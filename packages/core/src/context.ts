import path from "node:path";
import { AiGateway, Redactor, createProvider, type AiProvider } from "@jopper/ai";
import type { Store } from "@jopper/db";
import { DocumentVault } from "@jopper/documents";
import { emptyProfile, type CandidateProfile } from "@jopper/domain";
import { revealAiKey } from "./secrets";

export interface JopperContext {
  store: Store;
  vault: DocumentVault;
  /** Builds a gateway bound to the current settings and profile identity (for redaction). */
  gateway(): AiGateway;
  profile(): { version: number; profile: CandidateProfile };
}

export interface ContextOptions {
  /** Override the configured provider (tests). `null` disables AI. */
  provider?: AiProvider | null;
}

export function createContext(store: Store, options: ContextOptions = {}): JopperContext {
  const vault = new DocumentVault(path.join(store.dataDir, "vault"));
  const profile = () => {
    const current = store.profile.current();
    return current ? { version: current.version, profile: current.profile } : { version: 0, profile: emptyProfile() };
  };
  return {
    store,
    vault,
    profile,
    gateway() {
      const settings = store.settings.get();
      let provider: AiProvider | null;
      if (options.provider !== undefined) provider = options.provider;
      else {
        try {
          provider = createProvider(settings.ai, process.env, revealAiKey(store, settings));
        } catch {
          provider = null;
        }
      }
      return new AiGateway({
        provider,
        redactor: new Redactor(profile().profile.identity, {
          allowedFields: settings.privacy.allowedPiiFields,
          scrubEmailsAndPhones: settings.privacy.redactEmailsAndPhonesInText,
        }),
        record: (call) => store.aiCalls.record(call),
        storeRedactedPayloads: settings.privacy.storeRedactedPayloads,
      });
    },
  };
}
