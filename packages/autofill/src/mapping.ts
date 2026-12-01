import type { FormField } from "./types";

export type ProfileFieldKey =
  | "first_name"
  | "last_name"
  | "full_name"
  | "email"
  | "phone"
  | "linkedin"
  | "github"
  | "website"
  | "city"
  | "country"
  | "address"
  | "current_company"
  | "current_title";

export type FieldClass =
  | { kind: "profile"; key: ProfileFieldKey }
  | { kind: "file"; doc: "cv" | "cover_letter" }
  | { kind: "cover_letter_text" }
  | { kind: "sensitive"; reason: string }
  | { kind: "salary" }
  | { kind: "open" };

const AUTOCOMPLETE: Record<string, ProfileFieldKey> = {
  "given-name": "first_name",
  "family-name": "last_name",
  name: "full_name",
  email: "email",
  tel: "phone",
  "tel-national": "phone",
  "address-level2": "city",
  country: "country",
  "country-name": "country",
  "street-address": "address",
  "address-line1": "address",
  organization: "current_company",
  "organization-title": "current_title",
  url: "website",
};

const LABEL_RULES: [RegExp, ProfileFieldKey][] = [
  [/linkedin/, "linkedin"],
  [/github/, "github"],
  [/\b(first|given)\s*name\b|^nome$|^nome\s*\*?$|\bvorname\b|\bprénom\b/, "first_name"],
  [/\b(last|family)\s*name\b|\bsurname\b|\bcognome\b|\bnachname\b/, "last_name"],
  [/\bfull\s*name\b|^name$|^your name|nome e cognome|nome completo|^legal name/, "full_name"],
  [/e-?mail/, "email"],
  [/phone|telefono|cellulare|mobile|\btel\b/, "phone"],
  [/website|portfolio|personal (site|url)|sito( web)?|blog/, "website"],
  [/current (company|employer)|azienda attuale|datore di lavoro attuale/, "current_company"],
  [/current (title|role|position)|ruolo attuale|posizione attuale/, "current_title"],
  [/\bcity\b|città|citta|current location|^location$|località|wohnort/, "city"],
  [/country|paese|nazione/, "country"],
  [/\baddress\b|indirizzo/, "address"],
];

const SENSITIVE: [RegExp, string][] = [
  [/gender|\bsex\b|genere|sesso|pronoun/, "Domanda su genere/pronomi: rispondi tu"],
  [/race|ethnic|etnia|hispanic|latino/, "Domanda su etnia: rispondi tu"],
  [/disabilit|handicap|invalidit/, "Domanda su disabilità: rispondi tu"],
  [/veteran|military status/, "Domanda su stato militare: rispondi tu"],
  [/sexual orientation|orientamento sessuale|religion|religione/, "Domanda sensibile: rispondi tu"],
  [/criminal|conviction|condann|casellario/, "Domanda legale: rispondi tu"],
  [/health|salute|medical/, "Domanda sulla salute: rispondi tu"],
  [/i (agree|consent|acknowledge|certify)|accetto|acconsento|privacy policy|terms|gdpr|trattamento dei dati/, "Consenso legale: leggilo e decidi tu"],
];

export function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[*:?()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyField(field: FormField): FieldClass {
  const label = normalizeLabel(`${field.label} ${field.type === "file" || !field.label ? field.name : ""}`);
  if (field.type === "file") {
    if (/cover|lettera|motivation|motivazion/.test(label)) return { kind: "file", doc: "cover_letter" };
    return { kind: "file", doc: "cv" };
  }
  for (const [re, reason] of SENSITIVE) if (re.test(label)) return { kind: "sensitive", reason };
  if (/salary|compensation|retribuzion|\bral\b|stipendio|pay (expectation|range)|desired pay|gehalt/.test(label)) return { kind: "salary" };
  if (field.type === "textarea" && /cover letter|lettera di presentazione|motivation|motivazion|anschreiben/.test(label)) return { kind: "cover_letter_text" };
  const auto = AUTOCOMPLETE[field.autocomplete.toLowerCase().split(/\s+/).pop() ?? ""];
  if (auto) return { kind: "profile", key: auto };
  if (field.type === "email") return { kind: "profile", key: "email" };
  if (field.type === "tel") return { kind: "profile", key: "phone" };
  if (["text", "url", "combobox", "select"].includes(field.type) && label.length < 60) {
    for (const [re, key] of LABEL_RULES) if (re.test(label)) return { kind: "profile", key };
  }
  return { kind: "open" };
}

/** Case/accents-insensitive match of a value against select/radio options. */
export function matchOption(value: string, options: string[]): string | null {
  if (!options.length) return value;
  const v = normalizeLabel(value);
  if (!v) return null;
  return (
    options.find((o) => normalizeLabel(o) === v) ??
    options.find((o) => normalizeLabel(o).startsWith(v) || v.startsWith(normalizeLabel(o))) ??
    null
  );
}

/** Token Jaccard similarity used to reuse stored answers for similar questions. */
export function labelSimilarity(a: string, b: string): number {
  const ta = new Set(normalizeLabel(a).split(" ").filter((t) => t.length > 2));
  const tb = new Set(normalizeLabel(b).split(" ").filter((t) => t.length > 2));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}
