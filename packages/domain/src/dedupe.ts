import { createHash } from "node:crypto";
import { normalizeText } from "./text";

const TRACKING_PARAMS = /^(utm_|gh_src|gh_jid_src|ref|refid|trk|trackingid|src|source|lever-source|lever-origin|currentjobid|eboid|position|pagenum|origin)$/i;

export function canonicalizeUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return raw.trim();
  }
  url.hash = "";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key) || key.toLowerCase().startsWith("utm_")) url.searchParams.delete(key);
  }
  // LinkedIn: /jobs/view/<id>/ and ?currentJobId=<id> collapse to the same canonical URL.
  const linkedinId = /linkedin\.com\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec(url.href)?.[1];
  if (linkedinId) return `https://linkedin.com/jobs/view/${linkedinId}`;
  url.searchParams.sort();
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const query = url.searchParams.toString();
  return `${url.protocol}//${url.host}${path}${query ? `?${query}` : ""}`;
}

export function jobFingerprint(company: string, title: string, location: string): string {
  const normalize = (v: string) =>
    normalizeText(
      v
        .toLowerCase()
        .replace(/\(\s*[mfdwx]\s*[/|]\s*[mfdwx]\s*([/|]\s*[mfdwx]\s*)?\)/g, " ")
        .replace(/\./g, ""),
    )
      .replace(/\b(srl|spa|inc|ltd|llc|gmbh|bv|sa|ag)\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  return createHash("sha256")
    .update([normalize(company), normalize(title), normalize(location.split(/[,;]/)[0] ?? "")].join("|"))
    .digest("hex")
    .slice(0, 32);
}
