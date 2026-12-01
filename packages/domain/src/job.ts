import { z } from "zod";
import { RemotePolicy } from "./profile";

export const JobSourceType = z.enum(["greenhouse", "lever", "smartrecruiters", "adzuna", "url", "linkedin", "manual"]);
export type JobSourceType = z.infer<typeof JobSourceType>;

export const JobStatus = z.enum(["new", "evaluated", "shortlisted", "applying", "applied", "skipped", "archived"]);
export type JobStatus = z.infer<typeof JobStatus>;

export const Salary = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  currency: z.string().default("EUR"),
  period: z.enum(["year", "month", "day", "hour"]).default("year"),
});
export type Salary = z.infer<typeof Salary>;

export const JobInput = z.object({
  source: JobSourceType,
  sourceId: z.string().default(""),
  url: z.string(),
  applyUrl: z.string().default(""),
  company: z.string(),
  title: z.string(),
  location: z.string().default(""),
  remote: RemotePolicy.default("unknown"),
  description: z.string().default(""),
  descriptionIsPartial: z.boolean().default(false),
  salary: Salary.optional(),
  language: z.string().default(""),
  postedAt: z.string().optional(),
  tags: z.array(z.string()).default([]),
});
export type JobInput = z.input<typeof JobInput>;
export type JobInputParsed = z.infer<typeof JobInput>;

export const Job = JobInput.extend({
  id: z.string(),
  canonicalUrl: z.string(),
  fingerprint: z.string(),
  status: JobStatus,
  fetchedAt: z.string(),
  updatedAt: z.string(),
  searchId: z.string().nullable().default(null),
});
export type Job = z.infer<typeof Job>;

export const AtsSource = z.discriminatedUnion("type", [
  z.object({ type: z.literal("greenhouse"), boardToken: z.string().min(1) }),
  z.object({ type: z.literal("lever"), site: z.string().min(1), region: z.enum(["global", "eu"]).default("global") }),
  z.object({ type: z.literal("smartrecruiters"), companyId: z.string().min(1) }),
  z.object({ type: z.literal("adzuna"), country: z.string().length(2).default("it") }),
]);
export type AtsSource = z.infer<typeof AtsSource>;

export const SavedSearch = z.object({
  id: z.string(),
  name: z.string().min(1),
  enabled: z.boolean().default(true),
  keywords: z.array(z.string()).default([]),
  excludeKeywords: z.array(z.string()).default([]),
  locations: z.array(z.string()).default([]),
  remotePolicies: z.array(RemotePolicy).default([]),
  sources: z.array(AtsSource).default([]),
  intervalMinutes: z.number().int().min(60).default(720),
  maxDaysOld: z.number().int().min(1).default(30),
  lastRunAt: z.string().nullable().default(null),
});
export type SavedSearch = z.infer<typeof SavedSearch>;
