import mammoth from "mammoth";
import { describe, expect, it } from "vitest";
import { profile, job } from "../../scoring/test/fixtures";
import {
  buildCvTemplateData,
  coverLetterFromText,
  createCoverLetterDocx,
  createDefaultCvTemplate,
  createReferenceCvTemplate,
  cvToHtml,
  cvLanguage,
  detectLanguage,
  formatPeriod,
  heuristicTailoredCv,
  inspectTemplate,
  qualityReport,
  renderDocxTemplate,
  validateCoverLetter,
  validateTailoredCv,
} from "../src";

const docxText = async (buffer: Buffer) => (await mammoth.extractRawText({ buffer })).value;

describe("CV template", () => {
  it("default template satisfies the tag contract", async () => {
    const inspection = inspectTemplate(await createDefaultCvTemplate());
    expect(inspection.valid).toBe(true);
    expect(inspection.tags).toEqual(expect.arrayContaining(["fullName", "experiences", "bullets", "summary"]));
  });

  it("reference layout satisfies the same contract", async () => {
    const inspection = inspectTemplate(await createReferenceCvTemplate());
    expect(inspection.valid).toBe(true);
    expect(inspection.missingRequired).toEqual([]);
  });

  it("renders a tailored CV with only profile facts and no leftover tags (golden)", async () => {
    const cv = heuristicTailoredCv(profile, job(), null, "en");
    const data = buildCvTemplateData(profile, cv, job());
    const text = await docxText(renderDocxTemplate(await createDefaultCvTemplate(), data));
    expect(text).toContain("Mario Rossi");
    expect(text).toContain("Senior Backend Engineer — PayCo");
    expect(text).toContain("01/2020 – Present");
    expect(text).toContain("Built payment APIs in Go handling 2k rps");
    expect(text).toContain("Designed RabbitMQ event pipeline");
    expect(text).not.toMatch(/\{[#/]?\w+\}/);
    // Most relevant achievement first: the job asks for Go and Kubernetes.
    expect(text.indexOf("payment APIs")).toBeLessThan(text.indexOf("RabbitMQ event"));
  });

  it("renders the reference sections and escapes markup", () => {
    const data = buildCvTemplateData(profile, heuristicTailoredCv(profile, job(), null, "en"), job());
    data.summary = "Linea <script>alert(1)</script>";
    const html = cvToHtml(data);
    expect(html).toContain("Professional profile");
    expect(html).toContain("Core skills");
    expect(html).toContain("Professional experience");
    expect(html).not.toContain("Profilo professionale");
    expect(html).toContain("Mario Rossi");
    expect(html).not.toContain("<script>");
  });

  it("flags templates missing required tags", async () => {
    const letter = await createCoverLetterDocx({ fullName: "X", contactLine: "", date: "", company: "C", role: "R", greeting: "Hi", paragraphs: ["a"], closing: "b" });
    const inspection = inspectTemplate(letter);
    expect(inspection.valid).toBe(false);
    expect(inspection.missingRequired).toContain("experiences");
  });
});

describe("no-invention validation", () => {
  it("drops unknown experiences, bullets without evidence of that experience and non-profile skills", () => {
    const { value, issues } = validateTailoredCv(
      {
        language: "en",
        headline: "Backend",
        summary: "",
        experiences: [
          { experienceId: "exp_fin", bullets: [{ text: "Built Go APIs", evidenceIds: ["ach_go"] }, { text: "Led 50 engineers", evidenceIds: ["ach_queue"] }] },
          { experienceId: "exp_fake", bullets: [{ text: "Invented", evidenceIds: ["ach_go"] }] },
        ],
        skills: ["go", "Rust", "RabbitMQ"],
        projects: [],
        projectIds: ["prj_nope"],
      },
      profile,
    );
    expect(value.experiences.map((e) => e.experienceId)).toEqual(["exp_fin", "exp_old"]);
    expect(value.experiences[0]!.bullets.map((b) => b.text)).toEqual(["Built Go APIs"]);
    expect(value.skills).toEqual(["Go", "RabbitMQ"]);
    expect(value.projectIds).toEqual([]);
    expect(issues).toHaveLength(4);
  });

  it("keeps a rewritten project and drops one that is not in the profile", () => {
    const withProject = {
      ...profile,
      projects: [{ id: "prj_book", name: "BookEasy", description: "Piattaforma di ticketing", url: "", skills: [] }],
    };
    const { value, issues } = validateTailoredCv(
      {
        language: "en",
        headline: "Backend",
        summary: "",
        experiences: [],
        skills: [],
        projects: [{ projectId: "prj_book", name: "BookEasy", description: "Ticketing and booking platform." }, { projectId: "prj_nope", name: "Invented", description: "Nope" }],
        projectIds: [],
      },
      withProject,
    );
    expect(value.projects).toEqual([{ projectId: "prj_book", name: "BookEasy", description: "Ticketing and booking platform." }]);
    expect(issues).toEqual(["Progetto sconosciuto ignorato: prj_nope"]);
    const data = buildCvTemplateData(withProject, { ...value, language: "en" }, job());
    expect(data.projectsIntro).toBe("Selected projects");
    expect(data.projects[0]?.description).toBe("Ticketing and booking platform.");
  });

  it("strips invalid cover letter citations", () => {
    const { value, issues } = validateCoverLetter(
      { language: "en", greeting: "Dear team,", paragraphs: [{ text: "I built APIs", evidenceIds: ["ach_go", "bogus"] }, { text: "Thanks", evidenceIds: [] }], closing: "Best" },
      profile,
    );
    expect(value.paragraphs[0]!.evidenceIds).toEqual(["ach_go"]);
    expect(issues).toHaveLength(1);
  });
});

describe("quality and helpers", () => {
  it("reports placeholders, clichés and length vs examples", () => {
    const q = qualityReport({
      text: "Dear [[COMPANY]], I am a passionate team player. {summary}",
      report: null,
      exampleTexts: [Array.from({ length: 300 }, () => "word").join(" ")],
      validationIssues: ["x"],
    });
    expect(q.leftoverPlaceholders).toEqual(["[[COMPANY]]", "{summary}"]);
    expect(q.cliches).toEqual(expect.arrayContaining(["team player", "passionate"]));
    expect(q.lengthVsExamples).toBeLessThan(0.1);
    expect(q.warnings.length).toBeGreaterThanOrEqual(4);
  });

  it("flags personal Italian CV verbs that should be impersonal", () => {
    const q = qualityReport({
      text: "- Progetta e mantiene workflow AI\n- Guida la responsabilità architetturale su 3 microservizi",
      report: null,
      exampleTexts: [],
      validationIssues: [],
    });
    expect(q.warnings.some((w) => w.includes("Registro personale"))).toBe(true);
    expect(q.warnings.join(" ")).toMatch(/Progetta|Guida/);
  });

  it("splits manual cover letters and formats periods", () => {
    const c = coverLetterFromText("Gentile team,\n\nPrimo paragrafo.\n\nSecondo.\n\nCordiali saluti\nMario", "it");
    expect(c.greeting).toBe("Gentile team,");
    expect(c.paragraphs).toHaveLength(2);
    expect(c.closing).toBe("Cordiali saluti\nMario");
    expect(formatPeriod("2019-3", null, "it")).toBe("03/2019 – oggi");
    expect(detectLanguage("Cerchiamo uno sviluppatore con esperienza per il nostro team")).toBe("it");
    expect(cvLanguage("Cerchiamo uno sviluppatore con esperienza per il nostro team a Milano")).toBe("it");
    expect(cvLanguage("We are looking for an engineer to join our team and work with customers")).toBe("en");
    expect(cvLanguage("Wir suchen eine Person mit Erfahrung für unser Team")).toBe("en");
  });
});
