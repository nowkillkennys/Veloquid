// Small typed same-origin request helper for client code that is not a screen command.
// Owner header (the server still decides ownership), JSON, optional background header (the server then skips the
// idle-session touch), and 401 / "Sign-in changed" -> /login.
export class RequestError extends Error { constructor(message: string, public status: number) { super(message); } }
export class SignedOutError extends Error { constructor() { super("Sign in again to continue."); } }
export const isSignedOutError = (e: unknown) => e instanceof SignedOutError;

export interface RequestOptions { method?: string; body?: unknown; background?: boolean; headers?: Record<string, string> }
export type Requester = <T = Record<string, unknown>>(path: string, options?: RequestOptions) => Promise<T>;

export const isSignInChanged = (status: number, body: { error?: unknown } | null) =>
  status === 401 || (status === 409 && String(body?.error ?? "").startsWith("Sign-in changed"));

export async function request<T = Record<string, unknown>>(owner: string, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json", "X-Veloquid-Owner": owner, ...options.headers };
  if (options.background) headers["X-Veloquid-Background"] = "true";
  const response = await fetch(path, { method: options.method, cache: "no-store", credentials: "same-origin", headers, body: options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body) });
  let data: Record<string, unknown> = {};
  try { data = await response.json(); } catch { /* non-JSON body */ }
  if (isSignInChanged(response.status, data)) { location.replace("/login"); throw new SignedOutError(); }
  if (!response.ok) throw new RequestError(typeof data.error === "string" ? data.error : "Unable to complete this change.", response.status);
  return data as T;
}

/** Confirms the cookie's user is still the page's owner. Anything else leaves for /login. */
export async function confirmSession(owner: string): Promise<void> {
  const data = await request<{ user?: { id?: string } | null }>(owner, "/api/auth/session");
  if (data.user?.id !== owner) { location.replace("/login"); throw new SignedOutError(); }
}

/** For command modules that keep their own fetch and result shapes: true (after leaving for /login) when the response is a 401 or a
 * "Sign-in changed" 409. Other 409s (version conflicts) are left for the caller. Reads a clone, so the body stays readable. */
export async function signInChanged(response: Response): Promise<boolean> {
  let body: { error?: unknown } | null = null;
  if (response.status === 409) { try { body = await response.clone().json(); } catch { /* non-JSON */ } }
  if (!isSignInChanged(response.status, body)) return false;
  location.replace("/login");
  return true;
}
