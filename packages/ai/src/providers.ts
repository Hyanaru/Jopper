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

/** ChatGPT account token (Free, Plus, Pro) or an OpenAI API key. Plan tokens use the Responses API. */
export class ChatGptProvider implements AiProvider {
  readonly id = "chatgpt";
  constructor(
    readonly model: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async generate(request: AiGenerateRequest): Promise<string> {
    if (this.token.startsWith("sk-")) {
      return new OpenAICompatibleProvider("https://api.openai.com/v1", this.model, this.token, this.fetchImpl).generate(request);
    }
    const response = await this.fetchImpl("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.token}` },
      body: JSON.stringify({
        model: this.model,
        store: false,
        stream: true,
        instructions: request.json ? `${request.system}\n\nRespond with one JSON object and no other text.` : request.system,
        input: [{ type: "message", role: "user", content: request.user }],
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!response.ok) throw new Error(`ChatGPT HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
    return readResponseStream(response);
  }
}

export async function readResponseStream(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  const take = (payload: string) => {
    if (!payload || payload === "[DONE]") return;
    let event: { type?: string; delta?: string; error?: { message?: string }; response?: { output?: { content?: { text?: string }[] }[] } };
    try {
      event = JSON.parse(payload) as typeof event;
    } catch {
      return;
    }
    if (event.type === "error" || event.type === "response.failed") throw new Error(`ChatGPT: ${(event.error?.message ?? JSON.stringify(event)).slice(0, 500)}`);
    if (typeof event.delta === "string" && (event.type ?? "").includes("output_text")) text += event.delta;
    if (!text && event.type === "response.completed") {
      text = (event.response?.output ?? []).flatMap((item) => item.content ?? []).map((part) => part.text ?? "").join("");
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("data:")) take(trimmed.slice(5).trim());
    }
  }
  if (buffer.trim().startsWith("data:")) take(buffer.trim().slice(5).trim());
  return text;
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

export function createProvider(settings: AiProviderSettings, env: NodeJS.ProcessEnv = process.env, apiKey = ""): AiProvider | null {
  const key = apiKey || (settings.kind === "none" ? "" : env[settings.apiKeyEnv] ?? "");
  switch (settings.kind) {
    case "none":
      return null;
    case "cursor": {
      if (!key) throw new AiUnavailableError(`Token Cursor mancante. Incollalo in Impostazioni, oppure esporta ${settings.apiKeyEnv}.`);
      return new CursorSdkProvider(settings.model, key);
    }
    case "chatgpt": {
      if (!key) throw new AiUnavailableError(`Token ChatGPT mancante. Incollalo in Impostazioni, oppure esporta ${settings.apiKeyEnv}.`);
      return new ChatGptProvider(settings.model, key);
    }
    case "openai_compatible":
      return new OpenAICompatibleProvider(settings.baseUrl, settings.model, key);
  }
}
