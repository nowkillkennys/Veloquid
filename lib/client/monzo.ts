import type { MonzoStatusFull } from "../monzo/model";

// Browser side of the Monzo screen. Same endpoints, bodies and idempotency as the legacy screen; nothing here stores
// anything but the pending command's UUID.
export class MonzoHttpError extends Error { constructor(message: string, public status: number) { super(message); } }
class SignedOut extends Error {}
const headers = (userId: string, extra?: Record<string, string>) => ({ "Content-Type": "application/json", "X-Veloquid-Owner": userId, ...extra });

async function call<T>(userId: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { cache: "no-store", ...init, headers: { ...headers(userId), ...(init?.headers as Record<string, string> | undefined) } });
  let body: Record<string, unknown> = {};
  try { body = await r.json(); } catch { /* non-JSON error */ }
  if (r.status === 401 || (r.status === 409 && String(body.error ?? "").startsWith("Sign-in changed"))) { location.replace("/login"); throw new SignedOut(); }
  if (!r.ok) throw new MonzoHttpError(typeof body.error === "string" ? body.error : "Monzo request failed. Reload and try again.", r.status);
  return body as T;
}
/** The signed-in user must still be the owner of this page before any Monzo command. */
export async function checkSession(userId: string): Promise<void> {
  const s = await call<{ user?: { id?: string } | null }>(userId, "/api/auth/session");
  if (s.user?.id !== userId) { location.replace("/login"); throw new SignedOut(); }
}
export const isSignedOut = (e: unknown) => e instanceof SignedOut;
export const readStatus = (userId: string, background = false) =>
  call<MonzoStatusFull>(userId, "/api/monzo/status", background ? { headers: { "X-Veloquid-Background": "true" } } : undefined);
export const postMonzo = <T = Record<string, unknown>>(userId: string, action: string, body: unknown) =>
  call<T>(userId, "/api/monzo/" + action, { method: "POST", body: JSON.stringify(body) });

// ---- Saved commands (confirm, balance, import): one idempotency key per reviewed draft ----
export interface Pending { key: string; action: string; body: unknown }
export const pendingStoreKey = (userId: string) => `veloquid-monzo-command:${userId}`;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const storedPendingKey = (userId: string): string => {
  try { const k = localStorage.getItem(pendingStoreKey(userId)) ?? ""; if (k && !UUID.test(k)) { localStorage.removeItem(pendingStoreKey(userId)); return ""; } return k; } catch { return ""; }
};
const remember = (userId: string, key: string) => { try { localStorage.setItem(pendingStoreKey(userId), key); } catch { /* retry key only */ } };
const forget = (userId: string) => { try { localStorage.removeItem(pendingStoreKey(userId)); } catch { /* retry key only */ } };
export const DEFINITIVE = [400, 403, 409, 413, 415, 422];

/** Saves with a stable idempotency key; the draft is released only on a definitive rejection or success. */
export async function saveMonzo<T>(userId: string, attempt: { current: Pending | null }, action: string, body: unknown): Promise<T> {
  if (attempt.current && JSON.stringify(attempt.current.body) !== JSON.stringify(body)) throw new Error("Retry the pending save before making another change.");
  attempt.current ??= { key: crypto.randomUUID(), action, body };
  remember(userId, attempt.current.key);
  let result: T;
  try {
    result = await call<T>(userId, "/api/monzo/" + attempt.current.action, { method: "POST", headers: { "Idempotency-Key": attempt.current.key }, body: JSON.stringify(attempt.current.body) });
  } catch (e) {
    if (e instanceof MonzoHttpError && DEFINITIVE.includes(e.status)) { attempt.current = null; forget(userId); }
    throw e;
  }
  attempt.current = null; forget(userId);
  return result;
}
/** After a reload: was the interrupted save committed? The stored key is cleared either way. */
export async function resolveStored(userId: string, key: string): Promise<boolean> {
  const r = await call<{ receipt?: unknown }>(userId, "/api/accounts?command=" + encodeURIComponent(key));
  forget(userId);
  return Boolean(r.receipt);
}
