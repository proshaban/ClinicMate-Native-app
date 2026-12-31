import Native from '../native/NativeClinic';

/** Talks to the backend. The Android side holds its address and the login, because calls need them too. */

export const API_URL = Native.getApiUrl();

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// ── The login token ───────────────────────────────────────────────────────

let token = Native.getToken();
const listeners = new Set<() => void>();

export const getToken = () => token;
export function setToken(next: string | null): void {
  token = next;
  Native.setToken(next);
  listeners.forEach(l => l());
}
export function onTokenChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// ── Requests ──────────────────────────────────────────────────────────────

export type Page = { page: number; pageSize: number; total: number; pages: number };
export type Paged<T> = { data: T[]; pagination: Page };
export type Query = Record<string, string | number | boolean | null | undefined>;

export function withQuery(path: string, query: Query): string {
  const parts = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  return parts.length ? `${path}?${parts.join('&')}` : path;
}

async function send(method: string, path: string, body?: unknown): Promise<any> {
  const used = token;
  const headers: Record<string, string> = {};
  if (used) headers.Authorization = `Bearer ${used}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'The server can’t be reached. Check your connection and try again.');
  }
  const reply = await res.json().catch(() => null);
  if (res.ok) return reply;
  // Signed out meanwhile. A token that has changed since belongs to a newer login.
  if (res.status === 401 && used && token === used) setToken(null);
  throw new ApiError(res.status, reply?.error ?? `The server answered with an error (${res.status})`);
}

export const api = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T> => (await send(method, path, body)).data;
export const apiPage = <T>(path: string): Promise<Paged<T>> => send('GET', path);
