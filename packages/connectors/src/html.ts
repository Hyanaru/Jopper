import * as cheerio from "cheerio";
import type { RemotePolicy } from "@jopper/domain";

/** Converts job-description HTML to readable plain text, keeping list structure. */
export function htmlToText(html: string): string {
  if (!html) return "";
  const $ = cheerio.load(html);
  $("script, style, noscript, svg, iframe").remove();
  $("br").replaceWith("\n");
  $("li").each((_, el) => {
    $(el).prepend("- ");
    $(el).append("\n");
  });
  $("p, div, h1, h2, h3, h4, h5, h6, ul, ol, section, article, tr").each((_, el) => {
    $(el).append("\n");
  });
  return $.root()
    .text()
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Greenhouse returns HTML-escaped HTML in `content`. */
export function decodeEntities(value: string): string {
  return cheerio.load(`<textarea>${value}</textarea>`)("textarea").text();
}

export function detectRemote(...texts: (string | undefined)[]): RemotePolicy {
  const text = texts.filter(Boolean).join(" ").toLowerCase();
  if (/\b(hybrid|ibrid[oa]|hybride)\b/.test(text)) return "hybrid";
  if (/\b(fully remote|remote[- ]first|100% remote|full[- ]remote|remote|da remoto|smart working totale|telelavoro)\b/.test(text)) return "remote";
  if (/\b(on[- ]?site|in sede|in office|presenza)\b/.test(text)) return "onsite";
  return "unknown";
}
