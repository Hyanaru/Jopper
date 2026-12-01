import { z } from "zod";

export const SkillLevel = z.enum(["basic", "intermediate", "advanced", "expert"]);
export type SkillLevel = z.infer<typeof SkillLevel>;

export const RemotePolicy = z.enum(["remote", "hybrid", "onsite", "unknown"]);
export type RemotePolicy = z.infer<typeof RemotePolicy>;

export const Seniority = z.enum(["intern", "junior", "mid", "senior", "lead", "principal", "executive"]);
export type Seniority = z.infer<typeof Seniority>;
export const SENIORITY_ORDER: Seniority[] = Seniority.options;

export const Identity = z.object({
  fullName: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  address: z.string().default(""),
  city: z.string().default(""),
  country: z.string().default(""),
  linkedinUrl: z.string().default(""),
  githubUrl: z.string().default(""),
  websiteUrl: z.string().default(""),
  dateOfBirth: z.string().default(""),
});
export type Identity = z.infer<typeof Identity>;

/** Identity fields are PII: they never leave the machine unless explicitly allowed in privacy settings. */
export const PII_FIELDS = Object.keys(Identity.shape) as (keyof Identity)[];

export const Achievement = z.object({
  id: z.string(),
  text: z.string(),
  metrics: z.string().default(""),
  skills: z.array(z.string()).default([]),
});
export type Achievement = z.infer<typeof Achievement>;

export const Experience = z.object({
  id: z.string(),
  company: z.string(),
  title: z.string(),
  location: z.string().default(""),
  start: z.string().describe("YYYY-MM"),
  end: z.string().nullable().default(null).describe("YYYY-MM or null when current"),
  industry: z.string().default(""),
  description: z.string().default(""),
  achievements: z.array(Achievement).default([]),
  skills: z.array(z.string()).default([]),
});
export type Experience = z.infer<typeof Experience>;

export const Project = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(""),
  url: z.string().default(""),
  skills: z.array(z.string()).default([]),
});
export type Project = z.infer<typeof Project>;

export const Education = z.object({
  id: z.string(),
  institution: z.string(),
  degree: z.string().default(""),
  field: z.string().default(""),
  start: z.string().default(""),
  end: z.string().default(""),
  notes: z.string().default(""),
});
export type Education = z.infer<typeof Education>;

export const Skill = z.object({
  name: z.string(),
  level: SkillLevel.default("intermediate"),
  years: z.number().nonnegative().optional(),
  aliases: z.array(z.string()).default([]),
});
export type Skill = z.infer<typeof Skill>;

export const Language = z.object({
  name: z.string(),
  level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2", "native"]),
});
export type Language = z.infer<typeof Language>;

export const Certification = z.object({
  id: z.string(),
  name: z.string(),
  issuer: z.string().default(""),
  year: z.string().default(""),
});
export type Certification = z.infer<typeof Certification>;

/** Reusable answers for recurring application questions (notice period, relocation, salary...). */
export const StoredAnswer = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  tags: z.array(z.string()).default([]),
  sensitive: z.boolean().default(false),
});
export type StoredAnswer = z.infer<typeof StoredAnswer>;

export const HardConstraints = z.object({
  acceptedRemotePolicies: z.array(RemotePolicy).default(["remote", "hybrid", "onsite", "unknown"]),
  allowedLocations: z.array(z.string()).default([]),
  workAuthorizationCountries: z.array(z.string()).default([]),
  requiredLanguagesSpoken: z.array(z.string()).default([]),
  minSeniority: Seniority.optional(),
  maxSeniority: Seniority.optional(),
  minSalary: z
    .object({ amount: z.number().positive(), currency: z.string().default("EUR") })
    .optional(),
  excludedCompanies: z.array(z.string()).default([]),
});
export type HardConstraints = z.infer<typeof HardConstraints>;

export const Preferences = z.object({
  targetRoles: z.array(z.string()).default([]),
  preferredIndustries: z.array(z.string()).default([]),
  avoidIndustries: z.array(z.string()).default([]),
  preferredRemotePolicy: RemotePolicy.optional(),
  noticePeriod: z.string().default(""),
  relocation: z.boolean().default(false),
  constraints: HardConstraints.default(HardConstraints.parse({})),
});
export type Preferences = z.infer<typeof Preferences>;

export const CandidateProfile = z.object({
  identity: Identity.default(Identity.parse({})),
  headline: z.string().default(""),
  summary: z.string().default(""),
  currentSeniority: Seniority.optional(),
  experiences: z.array(Experience).default([]),
  projects: z.array(Project).default([]),
  education: z.array(Education).default([]),
  skills: z.array(Skill).default([]),
  languages: z.array(Language).default([]),
  certifications: z.array(Certification).default([]),
  answers: z.array(StoredAnswer).default([]),
  preferences: Preferences.default(Preferences.parse({})),
});
export type CandidateProfile = z.infer<typeof CandidateProfile>;

export function emptyProfile(): CandidateProfile {
  return CandidateProfile.parse({});
}

export function totalYearsOfExperience(profile: CandidateProfile, now = new Date()): number {
  const months = profile.experiences.reduce((sum, exp) => {
    const start = parseYearMonth(exp.start);
    const end = exp.end ? parseYearMonth(exp.end) : now;
    if (!start || !end) return sum;
    return sum + Math.max(0, monthsBetween(start, end));
  }, 0);
  return Math.round((months / 12) * 10) / 10;
}

export function parseYearMonth(value: string): Date | null {
  const match = /^(\d{4})(?:-(\d{1,2}))?/.exec(value.trim());
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2] ?? "1") - 1, 1));
}

function monthsBetween(a: Date, b: Date): number {
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
}
