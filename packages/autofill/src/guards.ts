export class BrowserGuardError extends Error {}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isLinkedIn(url: string): boolean {
  const host = hostOf(url);
  return host === "linkedin.com" || host.endsWith(".linkedin.com") || host === "lnkd.in";
}

export function isHostAllowed(url: string, allowlist: string[]): boolean {
  const host = hostOf(url);
  if (!host || isLinkedIn(url)) return false;
  return allowlist.some((h) => {
    const allowed = h.toLowerCase().replace(/^\*\./, "");
    return host === allowed || host.endsWith(`.${allowed}`);
  });
}

/** Throws unless the runner may automate this URL (LinkedIn is never automated: use the extension). */
export function assertAutomatable(url: string, allowlist: string[]) {
  if (isLinkedIn(url)) throw new BrowserGuardError("LinkedIn non viene automatizzato: usa l'estensione Jopper nel tuo browser");
  if (!/^https:\/\//.test(url)) throw new BrowserGuardError("Solo pagine https");
  if (!isHostAllowed(url, allowlist)) throw new BrowserGuardError(`Host non in allowlist Playwright: ${hostOf(url)} (Impostazioni > Browser)`);
}

/** Where the application form lives for each supported ATS. */
export function applyUrlFor(job: { url: string; applyUrl: string }): string {
  const base = job.applyUrl || job.url;
  if (hostOf(base) === "jobs.lever.co" || hostOf(base) === "jobs.eu.lever.co") {
    return /\/apply\/?$/.test(base) ? base : `${base.replace(/\/$/, "")}/apply`;
  }
  return base;
}

export interface ClickCandidate {
  tag: string;
  type: string;
  text: string;
  insideForm: boolean;
}

const SUBMIT_TEXT = /submit|send|invia|inoltra|conferma|confirm|finish|complete|absenden|envoyer|enviar|bewerbung senden|apply now|candidati ora|review and submit/i;
const REVEAL_TEXT = /^(apply|apply for this (job|position|role)|apply here|candidati|candidatura|start application|i'm interested)$/i;

/** The only clicks the runner may make: revealing an application form. Anything that looks like submit is refused. */
export function isSafeRevealClick(c: ClickCandidate): boolean {
  const text = c.text.replace(/\s+/g, " ").trim();
  if (c.type.toLowerCase() === "submit" || SUBMIT_TEXT.test(text)) return false;
  if (c.insideForm && c.tag.toLowerCase() === "button" && c.type.toLowerCase() !== "button") return false;
  return REVEAL_TEXT.test(text);
}
