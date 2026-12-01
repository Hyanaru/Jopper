import type { HttpClient } from "./http";

interface Rule {
  allow: boolean;
  path: string;
}

/** Minimal robots.txt evaluation (longest-match wins, Allow beats Disallow on ties). */
export function parseRobots(text: string, agent = "jopper"): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const sep = line.indexOf(":");
    if (sep === -1) continue;
    const key = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      if (key === "disallow" && value === "") continue;
      current.rules.push({ allow: key === "allow", path: value });
    }
  }
  const specific = groups.find((g) => g.agents.some((a) => a !== "*" && agent.toLowerCase().includes(a)));
  return (specific ?? groups.find((g) => g.agents.includes("*")))?.rules ?? [];
}

export function isAllowed(rules: Rule[], pathWithQuery: string): boolean {
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!matches(rule.path, pathWithQuery)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`).test(path);
}

const cache = new Map<string, { rules: Rule[]; at: number }>();

export async function robotsAllows(http: HttpClient, url: string): Promise<boolean> {
  const target = new URL(url);
  const key = target.origin;
  let entry = cache.get(key);
  if (!entry || Date.now() - entry.at > 6 * 3600_000) {
    try {
      const res = await http.getText(`${key}/robots.txt`);
      // 4xx: no restrictions; 5xx: be conservative and treat as disallowed.
      const rules = res.status >= 500 ? [{ allow: false, path: "/" }] : res.status >= 400 ? [] : parseRobots(res.text);
      entry = { rules, at: Date.now() };
    } catch {
      entry = { rules: [], at: Date.now() };
    }
    cache.set(key, entry);
  }
  return isAllowed(entry.rules, target.pathname + target.search);
}
