import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, TabStopType, TextRun } from "docx";

const FONT = "Calibri";
const ACCENT = "3F3DBA";

function heading(text: string) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "D4D4D8", space: 2 } },
    children: [new TextRun({ text, bold: true, size: 22, color: ACCENT, font: FONT, allCaps: true })],
  });
}

function line(text: string, opts: { bold?: boolean; size?: number; color?: string; italics?: boolean; after?: number; bullet?: boolean } = {}) {
  return new Paragraph({
    spacing: { after: opts.after ?? 40 },
    bullet: opts.bullet ? { level: 0 } : undefined,
    children: [new TextRun({ text, bold: opts.bold, size: opts.size ?? 20, color: opts.color, italics: opts.italics, font: FONT })],
  });
}

/** A clean single-column ATS-friendly CV template using the documented tag contract. */
export async function createDefaultCvTemplate(): Promise<Buffer> {
  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 720, bottom: 720, left: 900, right: 900 } } },
        children: [
          new Paragraph({ children: [new TextRun({ text: "{fullName}", bold: true, size: 36, font: FONT })] }),
          line("{headline}", { size: 22, color: ACCENT, after: 60 }),
          line("{location} · {email} · {phone}", { size: 18, color: "52525B" }),
          line("{linkedin}  {github}  {website}", { size: 18, color: "52525B", after: 120 }),
          heading("Profilo"),
          line("{summary}", { after: 80 }),
          heading("Esperienza"),
          line("{#experiences}"),
          new Paragraph({
            spacing: { before: 120, after: 20 },
            tabStops: [{ type: TabStopType.RIGHT, position: 10100 }],
            children: [
              new TextRun({ text: "{title} — {company}", bold: true, size: 21, font: FONT }),
              new TextRun({ text: "\t{period}", size: 18, color: "52525B", font: FONT }),
            ],
          }),
          line("{location}", { size: 18, color: "71717A", italics: true }),
          line("{#bullets}"),
          line("{text}", { bullet: true }),
          line("{/bullets}"),
          line("{/experiences}"),
          heading("Competenze"),
          line("{skills}"),
          heading("Formazione"),
          line("{#education}"),
          line("{degree} {field} — {institution} ({period})"),
          line("{/education}"),
          heading("Lingue"),
          line("{languagesText}"),
          line("{#certifications}"),
          line("{name} · {issuer} {year}"),
          line("{/certifications}"),
        ],
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}

export interface CoverLetterDocData {
  fullName: string;
  contactLine: string;
  date: string;
  company: string;
  role: string;
  greeting: string;
  paragraphs: string[];
  closing: string;
}

export async function createCoverLetterDocx(data: CoverLetterDocData): Promise<Buffer> {
  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 1080, bottom: 1080, left: 1200, right: 1200 } } },
        children: [
          new Paragraph({ children: [new TextRun({ text: data.fullName, bold: true, size: 30, font: FONT })] }),
          line(data.contactLine, { size: 18, color: "52525B", after: 360 }),
          new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 240 }, children: [new TextRun({ text: data.date, size: 20, font: FONT })] }),
          line(`${data.company} — ${data.role}`, { bold: true, after: 240, size: 22 }),
          line(data.greeting, { after: 200, size: 22 }),
          ...data.paragraphs.map((p) => new Paragraph({ spacing: { after: 200, line: 300 }, children: [new TextRun({ text: p, size: 22, font: FONT })] })),
          ...data.closing.split("\n").map((l, i) => line(l, { size: 22, after: i === 0 ? 120 : 20 })),
        ],
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}
