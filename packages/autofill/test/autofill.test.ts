import { describe, expect, it } from "vitest";
import { applyUrlFor, assertAutomatable, classifyField, isHostAllowed, isSafeRevealClick, labelSimilarity, matchOption, type FormField } from "../src";

const f = (label: string, type = "text", extra: Partial<FormField> = {}): FormField => ({
  fieldId: "x",
  label,
  type,
  name: "",
  required: false,
  options: [],
  autocomplete: "",
  value: "",
  ...extra,
});

const ALLOW = ["boards.greenhouse.io", "job-boards.greenhouse.io", "jobs.lever.co"];

describe("field classification", () => {
  it("maps identity fields in English and Italian", () => {
    expect(classifyField(f("First Name *"))).toEqual({ kind: "profile", key: "first_name" });
    expect(classifyField(f("Cognome"))).toEqual({ kind: "profile", key: "last_name" });
    expect(classifyField(f("Indirizzo e-mail", "email"))).toEqual({ kind: "profile", key: "email" });
    expect(classifyField(f("anything", "text", { autocomplete: "section-x given-name" }))).toEqual({ kind: "profile", key: "first_name" });
    expect(classifyField(f("LinkedIn Profile"))).toEqual({ kind: "profile", key: "linkedin" });
  });

  it("routes files, sensitive, legal and salary questions away from automatic answers", () => {
    expect(classifyField(f("Resume/CV", "file"))).toEqual({ kind: "file", doc: "cv" });
    expect(classifyField(f("Cover Letter", "file"))).toEqual({ kind: "file", doc: "cover_letter" });
    expect(classifyField(f("Gender", "radio")).kind).toBe("sensitive");
    expect(classifyField(f("Are you a protected veteran?", "select")).kind).toBe("sensitive");
    expect(classifyField(f("I agree to the privacy policy", "checkbox")).kind).toBe("sensitive");
    expect(classifyField(f("Retribuzione annua desiderata (RAL)")).kind).toBe("salary");
    expect(classifyField(f("Why do you want to join us?", "textarea")).kind).toBe("open");
  });

  it("matches options and similar questions", () => {
    expect(matchOption("italy", ["Germany", "Italy"])).toBe("Italy");
    expect(matchOption("Sì", ["Si", "No"])).toBe("Si");
    expect(matchOption("Maybe", ["Yes", "No"])).toBeNull();
    expect(labelSimilarity("What is your notice period?", "Notice period")).toBeGreaterThanOrEqual(0.5);
    expect(labelSimilarity("Notice period", "Favourite colour")).toBe(0);
  });
});

describe("browser guards", () => {
  it("never automates LinkedIn and enforces the allowlist", () => {
    expect(() => assertAutomatable("https://www.linkedin.com/jobs/view/1", [...ALLOW, "linkedin.com"])).toThrow(/LinkedIn/);
    expect(() => assertAutomatable("https://evil.example/apply", ALLOW)).toThrow(/allowlist/);
    expect(() => assertAutomatable("http://jobs.lever.co/x/1", ALLOW)).toThrow(/https/);
    expect(isHostAllowed("https://jobs.lever.co/acme/123/apply", ALLOW)).toBe(true);
    expect(isHostAllowed("https://jobs.lever.co.evil.com/x", ALLOW)).toBe(false);
  });

  it("resolves the Lever apply page", () => {
    expect(applyUrlFor({ url: "https://jobs.lever.co/acme/123", applyUrl: "" })).toBe("https://jobs.lever.co/acme/123/apply");
    expect(applyUrlFor({ url: "https://boards.greenhouse.io/acme/jobs/1", applyUrl: "" })).toBe("https://boards.greenhouse.io/acme/jobs/1");
  });

  it("only allows clicks that reveal a form, never submit-like ones", () => {
    expect(isSafeRevealClick({ tag: "A", type: "", text: "Apply for this job", insideForm: false })).toBe(true);
    expect(isSafeRevealClick({ tag: "BUTTON", type: "submit", text: "Apply", insideForm: true })).toBe(false);
    expect(isSafeRevealClick({ tag: "BUTTON", type: "button", text: "Submit application", insideForm: true })).toBe(false);
    expect(isSafeRevealClick({ tag: "BUTTON", type: "", text: "Apply", insideForm: true })).toBe(false);
    expect(isSafeRevealClick({ tag: "BUTTON", type: "button", text: "Invia candidatura", insideForm: false })).toBe(false);
  });
});
