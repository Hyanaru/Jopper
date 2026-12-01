export interface Connection {
  server: string;
  token: string;
}

export const DEFAULT_SERVER = "http://127.0.0.1:3000";

export async function getConnection(): Promise<Connection | null> {
  const { server, token } = (await chrome.storage.local.get(["server", "token"])) as Partial<Connection>;
  return token ? { server: server || DEFAULT_SERVER, token } : null;
}

export async function saveConnection(c: Connection) {
  await chrome.storage.local.set(c);
}

export async function api<T>(conn: Connection, pathname: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const url = new URL(pathname, conn.server);
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("Jopper accetta solo un server locale");
  const res = await fetch(url, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: { "content-type": "application/json", "x-jopper-token": conn.token },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}
