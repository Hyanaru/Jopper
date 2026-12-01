import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { extractText } from "@jopper/documents";
import { MockProvider, type AiGenerateRequest } from "@jopper/ai";
import type { FormField } from "@jopper/autofill";
import { openStore, type Store } from "@jopper/db";
import { profile as fixtureProfile } from "../../scoring/test/fixtures";
import {
  addCapturedJob,
  confirmAnswers,
  createContext,
  documentFile,
  evaluateAndStore,
  generateCoverLetter,
  generateCv,
  proposeAnswers,
  setDocumentStatus,
  type JopperContext,
} from "../src";

const DESCRIPTION = [
  "FinBank is scaling its payments platform.",
  "Requirements:",
  "- 5+ years of backend development with Go",
  "- Experience with Kubernetes in production",
  "- Kafka or similar event streaming",
  "Nice to have:",
  "- Rust",
].join("\n");

const field = (fieldId: string, label: string, type = "text", extra: Partial<FormField> = {}): FormField => ({
  fieldId,
  label,
  type,
  name: "",
  required: false,
  options: [],
  autocomplete: "",
  value: "",
  ...extra,
});

/** Plays the AI provider: answers by prompt and echoes placeholders so restoration can be verified. */
function mockAi(): MockProvider {
  return new MockProvider((req: AiGenerateRequest) => {
    const input = (() => {
      try {
        return JSON.parse(req.user);
      } catch {
        return null;
      }
    })();
    if (req.system.includes("Estrai i requisiti")) {
      return JSON.stringify({
        language: "en",
        requirements: [
          { text: "5+ years of backend development with Go", category: "skill", importance: "must", minYears: 5 },
          { text: "Kubernetes in production", category: "skill", importance: "must" },
          { text: "Kafka or similar event streaming", category: "skill", importance: "must" },
        ],
      });
    }
    if (req.system.includes("Valuti se un candidato")) {
      const [go, k8s, kafka] = input.requirements;
      return JSON.stringify({
        matches: [
          { requirementId: go.id, coverage: "covered", evidenceIds: ["ach_go"] },
          { requirementId: k8s.id, coverage: "covered", evidenceIds: ["ach_k8s"] },
          { requirementId: kafka.id, coverage: "gap", evidenceIds: [] },
        ],
        gaps: [{ requirementId: kafka.id, classification: "transferable", rationale: "RabbitMQ pipeline", transferFrom: ["ach_queue"], learningPlan: "" }],
        domainFit: 0.9,
        rationale: "Strong fit for [[FULL_NAME]]",
      });
    }
    if (req.system.includes("CV su misura")) {
      return JSON.stringify({
        language: "en",
        headline: "Senior Backend Engineer",
        summary: "Backend engineer focused on payments.",
        experiences: [
          {
            experienceId: "exp_fin",
            bullets: [
              { text: "Built Go payment APIs at 2k rps", evidenceIds: ["ach_go"] },
              { text: "Led a team of 40 engineers", evidenceIds: ["ach_invented"] },
            ],
          },
          { experienceId: "exp_old", bullets: [{ text: "Designed a RabbitMQ event pipeline", evidenceIds: ["ach_queue"] }] },
        ],
        skills: ["Go", "Kubernetes", "Haskell"],
        projectIds: [],
      });
    }
    if (req.system.includes("cover letter")) {
      return JSON.stringify({
        language: "en",
        greeting: "Dear FinBank team,",
        paragraphs: [
          { text: "Your payments platform matches what I built at PayCo: Go APIs at 2k rps.", evidenceIds: ["ach_go"] },
          { text: "I moved services to Kubernetes and cut infrastructure costs by 30%.", evidenceIds: ["ach_k8s"] },
        ],
        closing: "Best regards,\n[[FULL_NAME]]",
      });
    }
    if (req.system.includes("form di candidatura")) {
      return JSON.stringify({
        answers: input.questions.map((q: { fieldId: string; options: string[] }) =>
          q.fieldId === "why"
            ? { fieldId: q.fieldId, value: "I am [[FULL_NAME]] and I like payments.", confidence: 0.8, needsUser: false, reason: "" }
            : { fieldId: q.fieldId, value: q.options[0] ?? "", confidence: 0.4, needsUser: true, reason: "unclear" },
        ),
      });
    }
    throw new Error(`Unexpected prompt: ${req.system.slice(0, 60)}`);
  });
}

describe("supervised application flow", () => {
  let dir: string;
  let store: Store;

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "jopper-flow-"));
    store = await openStore({ dataDir: dir, masterKey: randomBytes(32) });
    store.profile.save({ ...fixtureProfile, identity: { ...fixtureProfile.identity, phone: "+39 333 123 4567" } });
  });
  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  async function prepare(ctx: JopperContext) {
    const { job } = addCapturedJob(ctx, {
      source: "url",
      url: "https://job-boards.greenhouse.io/finbank/jobs/1",
      company: "FinBank",
      title: "Senior Backend Engineer",
      location: "Milano",
      remote: "hybrid",
      description: DESCRIPTION,
    });
    const report = await evaluateAndStore(ctx, job.id);
    const app = ctx.store.applications.create(job.id);
    return { job, report, app };
  }

  it("works end to end without AI and never auto-advances past human gates", async () => {
    const ctx = createContext(store, { provider: null });
    const { report, app } = await prepare(ctx);
    expect(report.decision).not.toBe("apply"); // capped without AI assessment

    const cv = await generateCv(ctx, app.id);
    expect(cv.files.map((f) => f.format)).toEqual(expect.arrayContaining(["docx", "md"]));
    const text = await extractText("cv.docx", readFileSync(cv.files.find((f) => f.format === "docx")!.path));
    expect(text).toContain("Mario Rossi");
    expect(text).toContain("Built payment APIs in Go");
    await expect(generateCoverLetter(ctx, app.id)).rejects.toThrow(/provider AI/);

    await expect(proposeAnswers(ctx, app.id, [])).rejects.toThrow(/approvata/);
    setDocumentStatus(ctx, cv.id, "approved");
    expect(store.applications.get(app.id)!.status).toBe("documents_ready");
    expect(store.applications.get(app.id)!.checklist.find((c) => c.id === "cv_approved")!.done).toBe(true);
    store.applications.transition(app.id, "approved_for_fill");

    const { answers, files } = await proposeAnswers(ctx, app.id, [
      field("fn", "First Name", "text", { required: true }),
      field("em", "Email", "email"),
      field("cv", "Resume/CV", "file"),
      field("gender", "Gender", "radio", { options: ["Male", "Female", "Decline to self-identify"] }),
      field("salary", "Desired salary"),
      field("why", "Why do you want to work here?", "textarea"),
    ]);
    const byId = Object.fromEntries(answers.map((a) => [a.fieldId, a]));
    expect(byId.fn).toMatchObject({ value: "Mario", source: "profile", needsUser: false });
    expect(byId.em!.value).toBe("mario@example.com");
    expect(byId.gender).toMatchObject({ value: "", needsUser: true });
    expect(byId.salary!.needsUser).toBe(true);
    expect(byId.why).toMatchObject({ needsUser: true, value: "" });
    expect(files).toHaveLength(1);
    expect(files[0]!.path && existsSync(files[0]!.path)).toBe(true);
    expect(store.applications.get(app.id)!.status).toBe("filling");

    confirmAnswers(ctx, app.id, [{ label: "First Name", value: "Mario", source: "profile" }]);
    const after = store.applications.get(app.id)!;
    expect(after.status).toBe("awaiting_submit");
    expect(after.checklist.find((c) => c.id === "answers_checked")!.done).toBe(true);
    // Submitting is a human action: the system never moves to "submitted" by itself.
    expect(after.submittedAt).toBeNull();

    expect(documentFile(ctx, cv.id, "docx")?.data.length).toBeGreaterThan(1000);
    expect(store.aiCalls.list()).toHaveLength(0);
  });

  it("uses AI with pseudonymized payloads, strips invented content and restores placeholders locally", async () => {
    const provider = mockAi();
    const ctx = createContext(store, { provider });
    const { report, app } = await prepare(ctx);
    expect(report.gaps.find((g) => g.classification === "transferable")?.transferFrom).toEqual(["ach_queue"]);
    expect(report.rationale).toContain("Mario Rossi");

    const cv = await generateCv(ctx, app.id);
    const content = cv.content as { experiences: { bullets: { text: string }[] }[]; skills: string[] };
    expect(content.experiences[0]!.bullets.map((b) => b.text)).toEqual(["Built Go payment APIs at 2k rps"]);
    expect(content.skills).toEqual(["Go", "Kubernetes"]);
    expect(cv.quality!.unsupportedClaims).toHaveLength(2);

    const cover = await generateCoverLetter(ctx, app.id, "I use their app daily");
    expect((cover.content as { closing: string }).closing).toContain("Mario Rossi");
    setDocumentStatus(ctx, cv.id, "approved");
    setDocumentStatus(ctx, cover.id, "approved");
    store.applications.transition(app.id, "approved_for_fill");

    const { answers, files } = await proposeAnswers(
      ctx,
      app.id,
      [field("why", "Why do you want to work here?", "textarea"), field("cl", "Cover letter", "file"), field("src", "How did you hear about us?", "select", { options: ["LinkedIn", "Other"] })],
      { inlineFiles: true },
    );
    expect(answers.find((a) => a.fieldId === "why")).toMatchObject({ value: "I am Mario Rossi and I like payments.", source: "ai", needsUser: false });
    expect(answers.find((a) => a.fieldId === "src")!.needsUser).toBe(true);
    expect(files[0]!.base64?.length).toBeGreaterThan(100);

    // Privacy: nothing identifying ever left the machine.
    const sent = provider.requests.map((r) => r.system + r.user).join("\n");
    expect(sent).not.toMatch(/Mario|Rossi|mario@example\.com|333 123 4567/);
    expect(sent).toContain("[[FULL_NAME]]");
    const calls = store.aiCalls.list();
    expect(calls.length).toBe(provider.requests.length);
    expect(calls.every((c) => !/Mario|mario@/.test(c.redactedPayload))).toBe(true);
  });
});
