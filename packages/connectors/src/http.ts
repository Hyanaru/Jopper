export const USER_AGENT = "Jopper/0.1 (personal, supervised job search; low volume)";

export interface HttpClient {
  getJson<T>(url: string, init?: RequestInit): Promise<T>;
  getText(url: string, init?: RequestInit): Promise<{ status: number; text: string; finalUrl: string; contentType: string }>;
}

export interface HttpClientOptions {
  fetchImpl?: typeof fetch;
  /** Minimum delay between two requests to the same host. */
  perHostIntervalMs?: number;
  timeoutMs?: number;
  retries?: number;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    body: string,
  ) {
    super(`HTTP ${status} for ${url}: ${body.slice(0, 200)}`);
    this.name = "HttpError";
  }
}

/** Polite HTTP client: identifies itself, rate-limits per host and honours Retry-After on 429/503. */
export function createHttpClient(options: HttpClientOptions = {}): HttpClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const interval = options.perHostIntervalMs ?? 1_000;
  const lastHit = new Map<string, number>();
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function request(url: string, init: RequestInit = {}): Promise<Response> {
    const host = new URL(url).host;
    const retries = options.retries ?? 2;
    for (let attempt = 0; ; attempt++) {
      const wait = (lastHit.get(host) ?? 0) + interval - Date.now();
      if (wait > 0) await sleep(wait);
      lastHit.set(host, Date.now());
      const response = await fetchImpl(url, {
        ...init,
        headers: { "user-agent": USER_AGENT, "accept-language": "it,en;q=0.8", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
        redirect: "follow",
      });
      if ((response.status === 429 || response.status === 503) && attempt < retries) {
        const retryAfter = Number(response.headers.get("retry-after"));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 60) * 1000 : 2 ** attempt * 2000);
        continue;
      }
      return response;
    }
  }

  return {
    async getJson<T>(url: string, init?: RequestInit) {
      const response = await request(url, { ...init, headers: { accept: "application/json", ...(init?.headers ?? {}) } });
      if (!response.ok) throw new HttpError(response.status, url, await response.text());
      return (await response.json()) as T;
    },
    async getText(url: string, init?: RequestInit) {
      const response = await request(url, init);
      return { status: response.status, text: await response.text(), finalUrl: response.url || url, contentType: response.headers.get("content-type") ?? "" };
    },
  };
}
