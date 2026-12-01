import type { AiProviderSettings } from "@jopper/domain";
import { AiUnavailableError, type AiGenerateRequest, type AiProvider } from "./types";

/**
 * Cursor SDK adapter. The agent runs text-only (no tools) on an empty virtual filesystem,
 * so it cannot read local files such as the Jopper database: it only sees the redacted prompt.
 */
export class CursorSdkProvider implements AiProvider {
  readonly id = "cursor";
  constructor(
    readonly model: string,
    private readonly apiKey: string,
  ) {}

  async generate(request: AiGenerateRequest): Promise<string> {
    const { Agent, emptyFs } = await import("@cursor/sdk");
    const message = `${request.system}\n\n---\n\n${request.user}`;
    const result = await Agent.prompt(message, {
      apiKey: this.apiKey,
      model: { id: this.model },
      name: "jopper",
      tools: [],
      local: { fs: emptyFs(), settingSources: [] },
    });
    if (result.status !== "finished") {
      throw new Error(`Cursor run ${result.id} ended with status ${result.status}${result.error ? `: ${JSON.stringify(result.error)}` : ""}`);
    }
    return result.result ?? "";
  }
}

/** Any provider exposing the OpenAI Chat Completions API (OpenAI, Azure OpenAI, OpenRouter, Ollama, LM Studio...). */
export class OpenAICompatibleProvider implements AiProvider {
  readonly id = "openai_compatible";
  constructor(
    private readonly baseUrl: string,
    readonly model: string,
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async generate(request: AiGenerateRequest): Promise<string> {
    const response = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}) },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        ...(request.json ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!response.ok) throw new Error(`AI provider HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? "";
  }
}

/** Deterministic provider for tests and offline demos. */
export class MockProvider implements AiProvider {
  readonly id = "mock";
  readonly model = "mock";
  readonly requests: AiGenerateRequest[] = [];
  constructor(private readonly handler: (request: AiGenerateRequest) => string | Promise<string>) {}
  async generate(request: AiGenerateRequest): Promise<string> {
    this.requests.push(request);
    return this.handler(request);
  }
}

export function createProvider(settings: AiProviderSettings, env: NodeJS.ProcessEnv = process.env): AiProvider | null {
  switch (settings.kind) {
    case "none":
      return null;
    case "cursor": {
      const key = env[settings.apiKeyEnv];
      if (!key) throw new AiUnavailableError(`Variabile ${settings.apiKeyEnv} non impostata`);
      return new CursorSdkProvider(settings.model, key);
    }
    case "openai_compatible":
      return new OpenAICompatibleProvider(settings.baseUrl, settings.model, env[settings.apiKeyEnv] ?? "");
  }
}
