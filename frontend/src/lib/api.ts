import { API_BASE } from "./env";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}

/** The session token lives in memory (+ sessionStorage so a reload keeps the session). Never a private key. */
let token: string | null = null;
const KEY = "vs.session";

export const session = {
  get(): string | null {
    if (token) return token;
    if (typeof window !== "undefined") { try { token = window.sessionStorage.getItem(KEY); } catch { /* storage blocked */ } }
    return token;
  },
  set(t: string | null) {
    token = t;
    if (typeof window === "undefined") return;
    try { t ? window.sessionStorage.setItem(KEY, t) : window.sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
  },
};

type Opts = { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined | null>; idempotencyKey?: string; auth?: boolean };

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const qs = opts.query ? "?" + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)])).toString() : "";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const t = opts.auth === false ? null : session.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}${qs === "?" ? "" : qs}`, { method: opts.method ?? "GET", headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError(0, "network_error", "Cannot reach the VeriStream API. Check your connection and try again.");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    if (res.status === 401 && t) { session.set(null); if (typeof window !== "undefined") window.dispatchEvent(new Event("vs:unauthorized")); }
    throw new ApiError(res.status, e?.code ?? `http_${res.status}`, e?.message ?? res.statusText, e?.details);
  }
  return data as T;
}

export const idem = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random());
