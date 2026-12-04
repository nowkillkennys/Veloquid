import { EXTRACT_TIMEOUT_MS, MAX_FILE_BYTES, type Extracted } from "../statements/review";

// Browser side of the Statements screen. The PDF password is a plain argument used for one multipart body and never kept.
export interface SavedStatement { id: string; account: string | null; accountName: string; asOf: string; balanceMinor: string; kind: string; source: string; applied: boolean }
const H = (userId: string) => ({ "X-Veloquid-Owner": userId });
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
class SignedOut extends Error {}
async function call(userId: string, path: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await fetch(path, { cache: "no-store", ...init, headers: { ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...H(userId), ...(init?.headers as Record<string, string> | undefined) } });
  let body: Record<string, unknown> = {};
  try { body = await r.json(); } catch { /* non-JSON error */ }
  if (r.status === 401 || (r.status === 409 && String(body.error ?? "").startsWith("Sign-in changed"))) { location.replace("/login"); throw new SignedOut(); }
  return { status: r.status, body };
}
async function sessionOk(userId: string): Promise<boolean> {
  const s = await call(userId, "/api/auth/session");
  if ((s.body.user as { id?: string } | null)?.id !== userId) { location.replace("/login"); return false; }
  return true;
}

export type HistoryRead = { ok: true; version: number; statements: SavedStatement[] } | { ok: false; message: string };
export async function readStatementHistory(userId: string): Promise<HistoryRead> {
  try {
    const { status, body } = await call(userId, "/api/statements");
    if (status < 200 || status >= 300 || !Number.isSafeInteger(body.version) || !Array.isArray(body.statements)) return { ok: false, message: "Couldn't load reviewed statements. Try again" };
    return { ok: true, version: body.version as number, statements: body.statements as SavedStatement[] };
  } catch (e) { return { ok: false, message: e instanceof SignedOut ? "Please sign in again" : "Couldn't reach the server. Try again" }; }
}

export type ExtractResult = { ok: true; data: Extracted } | { ok: false; message: string };
/** Uploads a PDF for local extraction with the 5 MiB cap and 80 s timeout. `password` is sent in the multipart body only. */
export async function extractStatement(userId: string, file: File, password: string, forceOcr: boolean, timeoutSignal: AbortSignal = AbortSignal.timeout(EXTRACT_TIMEOUT_MS)): Promise<ExtractResult> {
  try {
    if (file.size > MAX_FILE_BYTES) return { ok: false, message: "Use a file up to 5 MiB." };
    if (!(await sessionOk(userId))) return { ok: false, message: "Please sign in again" };
    const upload = new FormData();
    upload.append("file", file);
    upload.append("password", password);
    upload.append("forceOcr", String(forceOcr));
    const res = await call(userId, "/api/statements/extract", { method: "POST", body: upload, signal: timeoutSignal });
    if (res.status < 200 || res.status >= 300) return { ok: false, message: typeof res.body.error === "string" ? res.body.error : "Unable to read this file. Choose it again to retry." };
    return { ok: true, data: res.body as unknown as Extracted };
  } catch (e) {
    if (e instanceof SignedOut) return { ok: false, message: "Please sign in again" };
    const name = e instanceof Error ? e.name : "";
    return { ok: false, message: name === "TimeoutError" || name === "AbortError" ? "Reading this file took too long. Choose it again to retry." : e instanceof Error && e.message ? e.message : "Unable to read this file. Choose it again to retry." };
  }
}

// ---- Saved commands: one idempotency key per attempt (only the UUID is stored), uncertain earlier saves resolved first ----
export type Attempt = { current: { body: string; key: string } | null };
export type Scope = "statement-review" | "statement-import";
const storageKey = (scope: Scope, userId: string) => `veloquid-pending-${scope}:${userId}`;
const remember = (scope: Scope, userId: string, key: string) => { try { sessionStorage.setItem(storageKey(scope, userId), key); } catch { /* retry key only */ } };
const forget = (scope: Scope, userId: string) => { try { sessionStorage.removeItem(storageKey(scope, userId)); } catch { /* retry key only */ } };
export function pendingKey(scope: Scope, userId: string): string {
  try {
    const key = sessionStorage.getItem(storageKey(scope, userId)) ?? "";
    if (key && !UUID.test(key)) { forget(scope, userId); return ""; }
    return key;
  } catch { return ""; }
}
/** True when a stored attempt turned out to have committed; the stored key is cleared. */
export async function resolvePending(userId: string, scope: Scope, attempt: Attempt, key: string): Promise<boolean> {
  const { body } = await call(userId, "/api/accounts?command=" + encodeURIComponent(key));
  if (!body.receipt) return false;
  attempt.current = null; forget(scope, userId);
  return true;
}
export type SaveResult = { ok: true } | { ok: false; kind: "failed" | "completed" | "conflict"; message: string };
export async function postStatementCommand(userId: string, scope: Scope, path: "/api/statements" | "/api/ledger", input: unknown, attempt: Attempt): Promise<SaveResult> {
  const failedMsg = "Unable to save. Retry the same details.";
  try {
    if (!(await sessionOk(userId))) return { ok: false, kind: "failed", message: "Please sign in again" };
    const stored = attempt.current?.key || pendingKey(scope, userId);
    if (stored && (await resolvePending(userId, scope, attempt, stored)))
      return { ok: false, kind: "completed", message: "The earlier change was saved. Review it before saving another change." };
    const body = JSON.stringify(input);
    if (attempt.current && attempt.current.body !== body) return { ok: false, kind: "failed", message: "Retry the original change or reload before changing its details." };
    const key = attempt.current?.key || stored || crypto.randomUUID();
    attempt.current = { body, key }; remember(scope, userId, key);
    const res = await call(userId, path, { method: "POST", headers: { "Idempotency-Key": key }, body });
    if (res.status >= 200 && res.status < 300) { attempt.current = null; forget(scope, userId); return { ok: true }; }
    const message = typeof res.body.error === "string" ? res.body.error : failedMsg;
    if ([400, 404, 413].includes(res.status)) { attempt.current = null; forget(scope, userId); return { ok: false, kind: "failed", message }; }
    if (res.status === 409) {
      if (await resolvePending(userId, scope, attempt, key)) return { ok: false, kind: "completed", message: "The earlier change was saved. Review your workspace." };
      attempt.current = null; forget(scope, userId);
      return { ok: false, kind: "conflict", message };
    }
    return { ok: false, kind: "failed", message }; // keep key and body so the same details can be retried
  } catch (e) {
    return { ok: false, kind: "failed", message: e instanceof SignedOut ? "Please sign in again" : failedMsg };
  }
}
