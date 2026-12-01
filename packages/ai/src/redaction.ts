import type { Identity } from "@jopper/domain";

const TOKEN_FOR_FIELD: Record<keyof Identity, string> = {
  fullName: "[[FULL_NAME]]",
  email: "[[EMAIL]]",
  phone: "[[PHONE]]",
  address: "[[ADDRESS]]",
  city: "[[CITY]]",
  country: "[[COUNTRY]]",
  linkedinUrl: "[[LINKEDIN_URL]]",
  githubUrl: "[[GITHUB_URL]]",
  websiteUrl: "[[WEBSITE_URL]]",
  dateOfBirth: "[[DATE_OF_BIRTH]]",
};

export const PLACEHOLDER_PATTERN = /\[\[[A-Z_0-9]+\]\]/g;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_CANDIDATE_RE = /\+?\d[\d\s().-]{7,}\d/g;
const YEAR_RANGE_RE = /^\d{4}\s*[-–/]\s*\d{4}$/;

export interface RedactorOptions {
  /** Identity fields that may be sent in clear. */
  allowedFields?: string[];
  scrubEmailsAndPhones?: boolean;
}

/**
 * Replaces the candidate's personal data with stable placeholders before text leaves the machine,
 * and restores it locally afterwards. City/country are kept when allowed because they matter for fit.
 */
export class Redactor {
  private readonly pairs: { value: string; token: string }[] = [];
  private readonly restoreMap = new Map<string, string>();
  private extraCounter = 0;

  constructor(identity: Partial<Identity>, private readonly options: RedactorOptions = {}) {
    const allowed = new Set(options.allowedFields ?? []);
    for (const [field, token] of Object.entries(TOKEN_FOR_FIELD) as [keyof Identity, string][]) {
      const value = identity[field]?.trim();
      if (!value) continue;
      this.restoreMap.set(token, value);
      if (allowed.has(field)) continue;
      this.pairs.push({ value, token });
      if (field === "fullName") {
        const parts = value.split(/\s+/).filter((p) => p.length >= 3);
        parts.forEach((part, index) => {
          const partToken = index === 0 ? "[[FIRST_NAME]]" : `[[LAST_NAME${index > 1 ? `_${index}` : ""}]]`;
          this.pairs.push({ value: part, token: partToken });
          this.restoreMap.set(partToken, part);
        });
      }
      if (field.endsWith("Url")) {
        const bare = value.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
        if (bare !== value) this.pairs.push({ value: bare, token });
      }
    }
    // Longest values first so "Mario Rossi" is replaced before "Mario".
    this.pairs.sort((a, b) => b.value.length - a.value.length);
  }

  redact(text: string): string {
    let out = text;
    for (const { value, token } of this.pairs) {
      out = out.replace(new RegExp(escapeRegExp(value), "gi"), token);
    }
    if (this.options.scrubEmailsAndPhones !== false) {
      out = out.replace(EMAIL_RE, (match) => this.extraToken("EMAIL", match));
      out = out.replace(PHONE_CANDIDATE_RE, (match) => {
        const digits = match.replace(/\D/g, "");
        if (digits.length < 9 || YEAR_RANGE_RE.test(match.trim())) return match;
        return this.extraToken("PHONE", match);
      });
    }
    return out;
  }

  restore(text: string): string {
    return text.replace(PLACEHOLDER_PATTERN, (token) => this.restoreMap.get(token) ?? token);
  }

  restoreDeep<T>(value: T): T {
    if (typeof value === "string") return this.restore(value) as T;
    if (Array.isArray(value)) return value.map((v) => this.restoreDeep(v)) as T;
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.restoreDeep(v)])) as T;
    }
    return value;
  }

  /** Tokens that would be resolved by restore(); used to detect leftovers in final documents. */
  knownTokens(): string[] {
    return [...this.restoreMap.keys()];
  }

  private extraToken(kind: string, original: string): string {
    if (this.pairs.some((p) => p.value.toLowerCase() === original.toLowerCase())) {
      return this.pairs.find((p) => p.value.toLowerCase() === original.toLowerCase())!.token;
    }
    const token = `[[OTHER_${kind}_${++this.extraCounter}]]`;
    this.restoreMap.set(token, original);
    return token;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
