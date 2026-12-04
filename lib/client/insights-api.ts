import { isSignInChanged } from "./request";
// Fetch wrapper for the existing /api/insights routes (no server change). Owner header + session cookie authenticate.
export class InsightsApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export async function insightsRequest<T>(userId: string, path: string, init: { method?: "GET" | "POST"; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const hasBody = init.body !== undefined;
  const r = await fetch(path, {
    method: init.method ?? "GET", cache: "no-store", signal: init.signal,
    headers: { ...(hasBody ? { "Content-Type": "application/json" } : {}), "X-Veloquid-Owner": userId },
    ...(hasBody ? { body: JSON.stringify(init.body) } : {}),
  });
  let data: unknown = null;
  try { data = await r.json(); } catch { /* non-JSON error body */ }
  const message = typeof (data as { error?: unknown } | null)?.error === "string" ? (data as { error: string }).error : "";
  if (isSignInChanged(r.status, { error: message })) { location.replace("/login"); return new Promise<T>(() => {}); }
  if (!r.ok) throw new InsightsApiError(message || "Unable to complete insights.", r.status);
  return data as T;
}
