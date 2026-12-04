// Browser side of the Bank connections hub. The commands route refuses everything while the banking release latch is
// closed, so nothing here can start a provider call by itself.
const H = (userId: string) => ({ "Content-Type": "application/json", "X-Veloquid-Owner": userId });
export class BankingError extends Error { constructor(message: string, public status: number) { super(message); } }
async function call<T>(userId: string, path: string, init?: RequestInit, ms = 8000): Promise<T> {
  const r = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(ms), ...init, headers: { ...H(userId), ...(init?.headers as Record<string, string> | undefined) } });
  let body: Record<string, unknown> = {};
  try { body = await r.json(); } catch { /* non-JSON error */ }
  if (r.status === 401 || (r.status === 409 && String(body.error ?? "").startsWith("Sign-in changed"))) { location.replace("/login"); return new Promise(() => {}); }
  if (!r.ok) throw new BankingError(typeof body.error === "string" ? body.error : "Bank connection needs review.", r.status);
  return body as T;
}
export const checkBankSession = async (userId: string) => {
  const s = await call<{ user?: { id?: string } | null }>(userId, "/api/auth/session");
  if (s.user?.id !== userId) { location.replace("/login"); await new Promise(() => {}); }
};
export const readBankingStatus = <T,>(userId: string) => call<T>(userId, "/api/banking/status");
export const readBankConnections = <T,>(userId: string) => call<T>(userId, "/api/banking/connections");
export const readBankConnection = <T,>(userId: string, id: string) => call<T>(userId, "/api/banking/connections?id=" + encodeURIComponent(id));
export const bankCommand = <T = Record<string, unknown>>(userId: string, body: unknown) => call<T>(userId, "/api/banking/commands", { method: "POST", body: JSON.stringify(body) }, 60000);
