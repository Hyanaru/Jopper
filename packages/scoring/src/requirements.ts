import type { Job, Requirement } from "@jopper/domain";
import { requiredYearsFromText } from "./seniority";

const SECTION_START = /^(requirements?|requisiti|qualifications?|what (we're|we are) looking for|who you are|about you|you have|must[- ]have|your profile|il tuo profilo|competenze|skills|nice to have|bonus|preferred|plus|what you('ll)? bring)/i;
const SECTION_END = /^(benefits?|what we offer|cosa offriamo|perks|about us|chi siamo|how to apply|our values|compensation|salary)/i;
const NICE = /(nice to have|bonus|preferred|plus|a plus|is a plus|gradit|preferibil|ideally|desirable)/i;

/** Fallback requirement extraction when no AI provider is available: bullet lines inside requirement sections. */
export function heuristicRequirements(job: Pick<Job, "description">): Requirement[] {
  const lines = job.description.split("\n").map((l) => l.trim());
  const results: Requirement[] = [];
  let inSection = false;
  let sectionIsNice = false;
  for (const line of lines) {
    if (!line) continue;
    const header = line.replace(/[:*#]/g, "").trim();
    if (header.length < 60 && SECTION_START.test(header)) {
      inSection = true;
      sectionIsNice = NICE.test(header);
      continue;
    }
    if (header.length < 60 && SECTION_END.test(header)) {
      inSection = false;
      continue;
    }
    const isBullet = /^[-•*·▪●]\s*/.test(line);
    if (!inSection || !isBullet) continue;
    const text = line.replace(/^[-•*·▪●]\s*/, "").trim();
    if (text.length < 4 || text.length > 300) continue;
    results.push({
      id: `req_${results.length + 1}`,
      text,
      category: categorize(text),
      importance: sectionIsNice || NICE.test(text) ? "nice" : "must",
      minYears: requiredYearsFromText(text),
    });
    if (results.length >= 20) break;
  }
  if (results.length === 0) {
    // No recognisable section: fall back to all bullet points.
    for (const line of lines.filter((l) => /^[-•*·▪●]\s*/.test(l)).slice(0, 15)) {
      const text = line.replace(/^[-•*·▪●]\s*/, "").trim();
      results.push({ id: `req_${results.length + 1}`, text, category: categorize(text), importance: NICE.test(text) ? "nice" : "must", minYears: requiredYearsFromText(text) });
    }
  }
  return results;
}

function categorize(text: string): Requirement["category"] {
  const t = text.toLowerCase();
  if (/\b(english|inglese|italian|italiano|german|tedesco|french|francese|spanish|spagnolo|fluent|fluency|madrelingua)\b/.test(t)) return "language";
  if (/\b(degree|laurea|bachelor|master|phd|diploma)\b/.test(t)) return "education";
  if (/\b(certif)/.test(t)) return "certification";
  if (/\d+\s*\+?\s*(years?|anni)/.test(t)) return "experience";
  if (/\b(communication|team|ownership|problem[- ]solving|comunicazion|proattiv|autonom)/.test(t)) return "soft";
  return "skill";
}
