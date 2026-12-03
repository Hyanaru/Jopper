import { z } from "zod";

export const InterviewPriority = z.enum(["alta", "media", "bassa"]);
export type InterviewPriority = z.infer<typeof InterviewPriority>;

/** A bridge from a topic on the job to something already in the profile. */
export const InterviewLink = z.object({
  label: z.string(),
  bridge: z.string(),
});
export type InterviewLink = z.infer<typeof InterviewLink>;

export const InterviewTopic = z.object({
  id: z.string(),
  title: z.string(),
  why: z.string().default(""),
  review: z.array(z.string()).default([]),
  links: z.array(InterviewLink).default([]),
  priority: InterviewPriority.default("media"),
});
export type InterviewTopic = z.infer<typeof InterviewTopic>;

/** role = how much the job asks for it, you = strength already in the profile. Both 0–1. */
export const SkillGauge = z.object({
  name: z.string(),
  role: z.number().min(0).max(1),
  you: z.number().min(0).max(1),
});
export type SkillGauge = z.infer<typeof SkillGauge>;

export const PositionAxis = z.object({
  name: z.string(),
  role: z.number().min(0).max(1),
  you: z.number().min(0).max(1),
});
export type PositionAxis = z.infer<typeof PositionAxis>;

export const InterviewBrief = z.object({
  id: z.string(),
  applicationId: z.string(),
  summary: z.string().default(""),
  focus: z.string().default(""),
  topics: z.array(InterviewTopic).default([]),
  skills: z.array(SkillGauge).default([]),
  position: z.array(PositionAxis).default([]),
  source: z.enum(["local", "ai"]),
  aiProvider: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type InterviewBrief = z.infer<typeof InterviewBrief>;
