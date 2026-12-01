import { createHash } from "node:crypto";
import { z } from "zod";
import { newId, nowIso, type AiCallRecord } from "@jopper/domain";
import { extractJson } from "./json";
import { Redactor } from "./redaction";
import { AiOutputError, AiUnavailableError, type AiProvider, type PromptDefinition } from "./types";

export interface AiGatewayOptions {
  provider: AiProvider | null;
  redactor: Redactor;
  record?: (call: AiCallRecord) => void;
  storeRedactedPayloads?: boolean;
  maxAttempts?: number;
}

export interface AiRunResult<O> {
  output: O;
  provider: string;
  promptVersion: string;
}

/** Single choke point for all AI traffic: redaction, schema validation, retries and the call log. */
export class AiGateway {
  constructor(private readonly options: AiGatewayOptions) {}

  get available(): boolean {
    return this.options.provider !== null;
  }

  get providerLabel(): string | null {
    const p = this.options.provider;
    return p ? `${p.id}:${p.model}` : null;
  }

  get redactor(): Redactor {
    return this.options.redactor;
  }

  async run<I, O>(prompt: PromptDefinition<I, O>, input: I): Promise<AiRunResult<O>> {
    const provider = this.options.provider;
    if (!provider) throw new AiUnavailableError();
    const redactor = this.options.redactor;
    const jsonSchema = JSON.stringify(z.toJSONSchema(prompt.schema as z.ZodType, { io: "input", unrepresentable: "any" }));
    const system = redactor.redact(
      `${prompt.system}\n\nRispondi SOLO con un oggetto JSON valido conforme a questo JSON Schema, senza testo aggiuntivo:\n${jsonSchema}`,
    );
    const baseUser = redactor.redact(prompt.render(input));
    const attempts = this.options.maxAttempts ?? 2;
    let user = baseUser;
    let lastError = "";
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const started = Date.now();
      let raw = "";
      try {
        raw = await provider.generate({ system, user, json: true });
      } catch (error) {
        this.log(provider, prompt, input, system, user, started, null, "error", String(error));
        throw error;
      }
      try {
        const parsed = prompt.schema.parse(extractJson(raw));
        this.log(provider, prompt, input, system, user, started, raw, "ok", null);
        return { output: redactor.restoreDeep(parsed), provider: `${provider.id}:${provider.model}`, promptVersion: `${prompt.id}@${prompt.version}` };
      } catch (error) {
        lastError = error instanceof z.ZodError ? z.prettifyError(error) : String(error);
        this.log(provider, prompt, input, system, user, started, raw, "invalid_output", lastError);
        user = `${baseUser}\n\nLa risposta precedente non era valida:\n${lastError}\nCorreggi e restituisci solo il JSON.`;
      }
    }
    throw new AiOutputError(`Output AI non valido per ${prompt.id}: ${lastError}`, lastError);
  }

  private log<I, O>(
    provider: AiProvider,
    prompt: PromptDefinition<I, O>,
    input: I,
    system: string,
    user: string,
    started: number,
    raw: string | null,
    status: AiCallRecord["status"],
    error: string | null,
  ) {
    if (!this.options.record) return;
    const payload = `${system}\n\n${user}`;
    this.options.record({
      id: newId("ai"),
      at: nowIso(),
      provider: provider.id,
      model: provider.model,
      purpose: prompt.id,
      promptVersion: prompt.version,
      sentFields: prompt.sentFields(input),
      redactedPayload: this.options.storeRedactedPayloads === false ? "" : payload,
      payloadSha256: sha256(payload),
      responseSha256: raw === null ? null : sha256(raw),
      durationMs: Date.now() - started,
      status,
      error,
    });
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
