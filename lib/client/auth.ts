// Password change and sign-out use the existing endpoints only. Passwords are passed straight through from the
// form and are never stored, logged or kept in storage.
export type AuthResult = { ok: true } | { ok: false; message: string };
const SUFFIX = " If the connection failed after saving, try signing in with the new password.";

export async function changePassword(userId: string, current: string, next: string): Promise<AuthResult> {
  try {
    const r = await fetch("/api/auth/password", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId }, body: JSON.stringify({ current, next }) });
    let body: { error?: string } = {};
    try { body = await r.json(); } catch { /* non-JSON */ }
    if (r.ok) return { ok: true };
    if (r.status === 401 || (r.status === 409 && body.error?.startsWith("Sign-in changed"))) { location.replace("/login"); return { ok: false, message: "Sign in again to continue." }; }
    return { ok: false, message: (body.error || "Unable to complete this change.") + SUFFIX };
  } catch {
    return { ok: false, message: "Couldn't reach the server." + SUFFIX };
  }
}

export async function signOut(userId: string, all = false): Promise<AuthResult> {
  try {
    const r = await fetch("/api/auth/logout", { method: "POST", body: JSON.stringify(all ? { all: true } : {}), cache: "no-store", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId } });
    // Only leave the page once the server has ended the session (401 = already signed out);
    // otherwise the session could still be live behind a login screen.
    if (r.ok || r.status === 401) { location.replace("/login"); return { ok: true }; }
    return { ok: false, message: "Sign out failed. Try again." };
  } catch { return { ok: false, message: "Sign out failed. Check your connection and try again." }; }
}
