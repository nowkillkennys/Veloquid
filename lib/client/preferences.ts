// Shared client for the preferences endpoint. Every write is a read-modify-write of the stored preferences so no
// other field (payday, institutions, feedback draft, switches…) is ever dropped by a partial change.
export type PrefsResult = { ok: true } | { ok: false; status: number; message: string };
export type Attempt = { current: { body: string; key: string } | null };
export interface PrefsData { [field: string]: unknown }
export interface Prefs { version: number; data: PrefsData }
export interface UpdateOptions {
  /** Messages for the screen that is saving; defaults are generic. */
  failed?: string; network?: string; conflict?: string;
  /** Show the server's explanation of a 400 instead of `failed`. */
  serverErrors?: boolean;
}
const H = (userId: string) => ({ "X-Veloquid-Owner": userId });
const CONFLICT = "Your settings changed elsewhere — reloaded, try again";

/** The request body for saving `patch` over `current`: every stored field is kept. */
export function prefsBody(current: Prefs, patch: PrefsData): string {
  return JSON.stringify({ version: current.version, data: { ...current.data, ...patch } });
}
/** One idempotency key per distinct body: an identical retry (after a network/5xx failure, when the first attempt may
 * have committed) reuses it; any changed body gets a fresh key because the server fingerprints the whole body. */
export function attemptKey(attempt: Attempt | undefined, body: string): string {
  if (!attempt) return crypto.randomUUID();
  const key = attempt.current?.body === body ? attempt.current.key : crypto.randomUUID();
  attempt.current = { body, key };
  return key;
}

export async function readPrefs(userId: string, background = false): Promise<({ ok: true } & Prefs) | { ok: false; status: number; message: string }> {
  try {
    const r = await fetch("/api/preferences", { cache: "no-store", headers: background ? { ...H(userId), "X-Veloquid-Background": "true" } : H(userId) });
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (!r.ok) return { ok: false, status: r.status, message: "Couldn't load your settings. Try again" };
    const j = await r.json();
    if (!Number.isSafeInteger(j.version) || !j.data || typeof j.data !== "object" || Array.isArray(j.data)) return { ok: false, status: r.status, message: "Couldn't load your settings. Try again" };
    return { ok: true, version: j.version, data: j.data };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}

export async function updatePrefs(userId: string, patchOrFn: PrefsData | ((current: PrefsData) => PrefsData), attempt?: Attempt, options: UpdateOptions = {}): Promise<PrefsResult> {
  const failed = options.failed ?? "Couldn't save your settings. Try again";
  try {
    const g = await fetch("/api/preferences", { cache: "no-store", headers: H(userId) });
    if (g.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (!g.ok) return { ok: false, status: g.status, message: failed };
    const cur = await g.json();
    // A function patch is built from the very read whose version the write carries, so a concurrent change conflicts (409) instead of being overwritten.
    const patch = typeof patchOrFn === "function" ? patchOrFn(cur.data) : patchOrFn;
    const body = prefsBody({ version: cur.version, data: cur.data }, patch);
    const key = attemptKey(attempt, body);
    const r = await fetch("/api/preferences", { method: "POST", headers: { "Content-Type": "application/json", ...H(userId), "Idempotency-Key": key }, body });
    if (r.ok) { if (attempt) attempt.current = null; return { ok: true }; }
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (attempt && (r.status === 400 || r.status === 409)) attempt.current = null;
    if (r.status === 409) return { ok: false, status: 409, message: options.conflict ?? CONFLICT };
    let message = failed;
    if (options.serverErrors && r.status === 400) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch { /* keep generic */ } }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: options.network ?? "Couldn't reach the server. Try again" };
  }
}
