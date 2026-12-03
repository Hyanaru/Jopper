import { describe, expect, it } from "vitest";
import type { AiCallRecord } from "@jopper/domain";
import { AiGateway, AiOutputError, AiUnavailableError, ChatGptProvider, MockProvider, Redactor, extractJson, extractRequirementsPrompt } from "../src";

const identity = {
  fullName: "Mario Rossi",
  email: "mario.rossi@example.com",
  phone: "+39 333 123 4567",
  linkedinUrl: "https://www.linkedin.com/in/mariorossi",
  city: "Milano",
};

describe("Redactor", () => {
  it("pseudonymizes identity fields and stray contact data, then restores them", () => {
    const r = new Redactor(identity);
    const text = "Mario Rossi (mario.rossi@example.com, +39 333 123 4567) linkedin.com/in/mariorossi. Rossi ha lavorato 2019 - 2021. Contatto: hr@acme.com";
    const redacted = r.redact(text);
    expect(redacted).not.toMatch(/Mario|Rossi|mario\.rossi|333|mariorossi|hr@acme/);
    expect(redacted).toContain("2019 - 2021");
    expect(redacted).toContain("[[FULL_NAME]]");
    expect(r.restore(redacted)).toBe(text.replace("linkedin.com/in/mariorossi", identity.linkedinUrl));
  });

  it("keeps allowed fields in clear", () => {
    const r = new Redactor(identity, { allowedFields: ["city"] });
    expect(r.redact("Based in Milano")).toBe("Based in Milano");
    expect(new Redactor(identity).redact("Based in Milano")).toBe("Based in [[CITY]]");
  });
});

describe("extractJson", () => {
  it("handles code fences and surrounding prose", () => {
    expect(extractJson('Here you go:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Sure! {"a": {"b": "}"}} trailing')).toEqual({ a: { b: "}" } });
  });
});

describe("AiGateway", () => {
  const valid = JSON.stringify({ language: "en", requirements: [{ text: "Go", category: "skill", importance: "must" }] });

  it("redacts outgoing payloads, validates output and logs the call", async () => {
    const calls: AiCallRecord[] = [];
    const provider = new MockProvider(() => valid);
    const gateway = new AiGateway({ provider, redactor: new Redactor(identity), record: (c) => calls.push(c) });
    const result = await gateway.run(extractRequirementsPrompt, { title: "Engineer", company: "Acme", description: "Contact Mario Rossi at mario.rossi@example.com" });
    expect(result.output.requirements[0]?.text).toBe("Go");
    expect(provider.requests[0]?.user).not.toContain("Mario");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.status).toBe("ok");
    expect(calls[0]?.redactedPayload).not.toContain("mario.rossi@example.com");
    expect(calls[0]?.sentFields).toContain("job.description");
  });

  it("retries once with validation feedback, then fails", async () => {
    const calls: AiCallRecord[] = [];
    let n = 0;
    const provider = new MockProvider(() => (++n === 1 ? '{"nope": true}' : valid));
    const gateway = new AiGateway({ provider, redactor: new Redactor({}), record: (c) => calls.push(c) });
    await gateway.run(extractRequirementsPrompt, { title: "x", company: "y", description: "z" });
    expect(calls.map((c) => c.status)).toEqual(["invalid_output", "ok"]);
    expect(provider.requests[1]?.user).toContain("non era valida");

    const broken = new AiGateway({ provider: new MockProvider(() => "not json"), redactor: new Redactor({}) });
    await expect(broken.run(extractRequirementsPrompt, { title: "x", company: "y", description: "z" })).rejects.toBeInstanceOf(AiOutputError);
  });

  it("throws AiUnavailableError without a provider", async () => {
    const gateway = new AiGateway({ provider: null, redactor: new Redactor({}) });
    await expect(gateway.run(extractRequirementsPrompt, { title: "x", company: "y", description: "z" })).rejects.toBeInstanceOf(AiUnavailableError);
  });
});

describe("ChatGPT provider", () => {
  it("collects text from a ChatGPT plan response stream", async () => {
    const body = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode('data: {"type":"response.output_text.delta","delta":"Ciao"}\n\n'));
        controller.enqueue(encoder.encode('data: {"type":"response.completed"}\n\n'));
        controller.close();
      },
    });
    const fetchImpl = (async () => new Response(body, { status: 200 })) as typeof fetch;
    const text = await new ChatGptProvider("gpt-4o", "account-token", fetchImpl).generate({ system: "sistema", user: "utente", json: false });
    expect(text).toBe("Ciao");
  });
});
