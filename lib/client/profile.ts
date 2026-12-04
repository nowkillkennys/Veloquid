import { profileBody, profileFromServer, type ProfileForm } from "../settings/model";

// Mirrors the legacy profile bridge: session check, one idempotency key per attempt (only that UUID is kept in
// sessionStorage), and resolving an uncertain earlier save before another change is allowed.
export type ProfileAttempt = { current: { body: string; key: string } | null };
export type ProfileRead = { ok: true; version: number; form: ProfileForm } | { ok: false; message: string };
export type ProfileSave = { ok: true } | { ok: false; kind: "failed" | "completed" | "conflict"; message: string };
const H = (userId: string) => ({ "X-Veloquid-Owner": userId });
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const storageKey = (userId: string) => `veloquid-pending-profile:${userId}`;

function remember(userId: string, key: string) { try { sessionStorage.setItem(storageKey(userId), key); } catch { /* retry key only */ } }
function forget(userId: string) { try { sessionStorage.removeItem(storageKey(userId)); } catch { /* retry key only */ } }
export function pendingProfileKey(userId: string): string {
  try {
    const key = sessionStorage.getItem(storageKey(userId)) ?? "";
    if (key && !UUID.test(key)) { forget(userId); return ""; }
    return key;
  } catch { return ""; }
}

class SignedOut extends Error {}
async function call(userId: string, path: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await fetch(path, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...H(userId), ...(init?.headers as Record<string, string> | undefined) } });
  let body: Record<string, unknown> = {};
  try { body = await r.json(); } catch { /* non-JSON error */ }
  if (r.status === 401 || (r.status === 409 && String(body.error ?? "").startsWith("Sign-in changed"))) { location.replace("/login"); throw new SignedOut(); }
  return { status: r.status, body };
}

export async function readProfile(userId: string): Promise<ProfileRead> {
  try {
    const { status, body } = await call(userId, "/api/profile");
    if (status < 200 || status >= 300 || !Number.isSafeInteger(body.version)) return { ok: false, message: "Couldn't load your profile. Try again" };
    return { ok: true, version: body.version as number, form: profileFromServer(body.profile as never) };
  } catch (e) { return { ok: false, message: e instanceof SignedOut ? "Please sign in again" : "Couldn't reach the server. Try again" }; }
}

/** True when a stored attempt turned out to have committed (its receipt exists); the stored key is then cleared. */
export async function resolvePending(userId: string, attempt: ProfileAttempt, key: string): Promise<boolean> {
  const { body } = await call(userId, "/api/accounts?command=" + encodeURIComponent(key));
  if (!body.receipt) return false;
  attempt.current = null; forget(userId);
  return true;
}

export async function saveProfile(userId: string, version: number, form: ProfileForm, attempt: ProfileAttempt): Promise<ProfileSave> {
  try {
    const session = await call(userId, "/api/auth/session");
    if ((session.body.user as { id?: string } | null)?.id !== userId) { location.replace("/login"); return { ok: false, kind: "failed", message: "Please sign in again" }; }
    const stored = attempt.current?.key || pendingProfileKey(userId);
    if (stored && (await resolvePending(userId, attempt, stored)))
      return { ok: false, kind: "completed", message: "The earlier profile save completed. Review the saved answers before making another change." };
    const body = JSON.stringify({ version, profile: profileBody(form) });
    if (attempt.current && attempt.current.body !== body) return { ok: false, kind: "failed", message: "Retry the original profile save or reload before changing its details." };
    const key = attempt.current?.key || stored || crypto.randomUUID();
    attempt.current = { body, key }; remember(userId, key);
    const res = await call(userId, "/api/profile", { method: "POST", headers: { "Idempotency-Key": key }, body });
    if (res.status >= 200 && res.status < 300) { attempt.current = null; forget(userId); return { ok: true }; }
    const message = typeof res.body.error === "string" ? res.body.error : "Unable to save. Retry the same profile details.";
    if (res.status === 400) { attempt.current = null; forget(userId); return { ok: false, kind: "failed", message }; }
    if (res.status === 409) {
      if (await resolvePending(userId, attempt, key)) return { ok: false, kind: "completed", message: "The earlier save completed. Review your saved profile." };
      attempt.current = null; forget(userId);
      return { ok: false, kind: "conflict", message };
    }
    return { ok: false, kind: "failed", message }; // keep the key and body so the same details can be retried
  } catch (e) {
    return { ok: false, kind: "failed", message: e instanceof SignedOut ? "Please sign in again" : "Unable to save. Retry the same profile details." };
  }
}
