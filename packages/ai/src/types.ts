import type { z } from "zod";

export interface AiGenerateRequest {
  system: string;
  user: string;
  /** Hint for providers supporting native JSON mode. */
  json: boolean;
}

export interface AiProvider {
  readonly id: string;
  readonly model: string;
  generate(request: AiGenerateRequest): Promise<string>;
}

export interface PromptDefinition<I, O> {
  id: string;
  version: string;
  system: string;
  render(input: I): string;
  schema: z.ZodType<O>;
  /** Names of profile/job fields included in the payload, for the AI call log. */
  sentFields(input: I): string[];
}

export class AiUnavailableError extends Error {
  constructor(message = "Nessun provider AI configurato") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

export class AiOutputError extends Error {
  constructor(message: string, readonly raw: string) {
    super(message);
    this.name = "AiOutputError";
  }
}
