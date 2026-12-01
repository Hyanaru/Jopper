import path from "node:path";

export type ImportableFormat = "docx" | "pdf" | "md" | "txt";

export function detectFormat(filename: string): ImportableFormat | null {
  const ext = path.extname(filename).toLowerCase().replace(".", "");
  if (ext === "docx" || ext === "pdf" || ext === "md" || ext === "txt") return ext;
  if (ext === "markdown") return "md";
  return null;
}

/** Extracts plain text locally; nothing leaves the machine. */
export async function extractText(filename: string, data: Buffer): Promise<string> {
  const format = detectFormat(filename);
  switch (format) {
    case "docx": {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer: data });
      return cleanup(result.value);
    }
    case "pdf": {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(data));
      const { text } = await pdfText(pdf, { mergePages: true });
      return cleanup(text);
    }
    case "md":
    case "txt":
      return cleanup(data.toString("utf8"));
    default:
      throw new Error(`Formato non supportato: ${filename} (usa DOCX, PDF, MD o TXT)`);
  }
}

function cleanup(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface ContactGuess {
  email?: string;
  phone?: string;
  linkedinUrl?: string;
  githubUrl?: string;
}

/** Local, regex-based contact extraction so identity data never needs an AI round-trip. */
export function guessContacts(text: string): ContactGuess {
  const email = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.exec(text)?.[0];
  const phone = /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{3,4}/.exec(text)?.[0];
  const linkedin = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+\/?/i.exec(text)?.[0];
  const github = /(?:https?:\/\/)?github\.com\/[A-Za-z0-9_-]+/i.exec(text)?.[0];
  const withProtocol = (url?: string) => (url ? (url.startsWith("http") ? url : `https://${url}`) : undefined);
  return {
    email,
    phone: phone && phone.replace(/\D/g, "").length >= 9 ? phone.trim() : undefined,
    linkedinUrl: withProtocol(linkedin),
    githubUrl: withProtocol(github),
  };
}
