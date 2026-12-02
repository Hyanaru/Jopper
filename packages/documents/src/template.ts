import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";

/** Data contract every CV template can use. Tags in the DOCX use docxtemplater syntax: {tag}, {#list}...{/list}. */
export interface CvTemplateData {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  website: string;
  summary: string;
  targetRole: string;
  targetCompany: string;
  experiences: { title: string; company: string; location: string; period: string; bullets: { text: string }[] }[];
  skills: string;
  skillList: { name: string }[];
  education: { degree: string; field: string; institution: string; period: string }[];
  languages: { name: string; level: string }[];
  languagesText: string;
  certifications: { name: string; issuer: string; year: string }[];
  projects: { name: string; description: string }[];
  projectsIntro: string;
  formationIntro: string;
  languagesIntro: string;
  language: "it" | "en";
  profileHeading: string;
  skillsHeading: string;
  experienceHeading: string;
}

export const TEMPLATE_TAGS = {
  scalars: ["fullName", "headline", "email", "phone", "location", "linkedin", "github", "website", "summary", "targetRole", "targetCompany", "skills", "languagesText", "projectsIntro", "formationIntro", "languagesIntro", "profileHeading", "skillsHeading", "experienceHeading"],
  loops: {
    experiences: ["title", "company", "location", "period", "bullets"],
    bullets: ["text"],
    skillList: ["name"],
    education: ["degree", "field", "institution", "period"],
    languages: ["name", "level"],
    certifications: ["name", "issuer", "year"],
    projects: ["name", "description"],
  } as Record<string, string[]>,
  required: ["fullName", "experiences"],
};

export interface TemplateInspection {
  tags: string[];
  unknownTags: string[];
  missingRequired: string[];
  valid: boolean;
}

/** Lists the tags used by a DOCX template (Word may split a tag across runs, so XML is stripped first). */
export function inspectTemplate(docx: Buffer): TemplateInspection {
  const zip = new PizZip(docx);
  const xml = ["word/document.xml", ...Object.keys(zip.files).filter((f) => /^word\/(header|footer)\d*\.xml$/.test(f))]
    .map((name) => zip.file(name)?.asText() ?? "")
    .join(" ");
  const text = xml.replace(/<[^>]+>/g, "");
  const tags = [...new Set([...text.matchAll(/\{([#/^]?)([A-Za-z_][\w.]*)\}/g)].map((m) => m[2]!))];
  const known = new Set([...TEMPLATE_TAGS.scalars, ...Object.keys(TEMPLATE_TAGS.loops), ...Object.values(TEMPLATE_TAGS.loops).flat()]);
  const unknownTags = tags.filter((t) => !known.has(t));
  const missingRequired = TEMPLATE_TAGS.required.filter((t) => !tags.includes(t));
  return { tags, unknownTags, missingRequired, valid: unknownTags.length === 0 && missingRequired.length === 0 };
}

export function renderDocxTemplate(template: Buffer, data: object): Buffer {
  const doc = new Docxtemplater(new PizZip(template), {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  return doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
}
