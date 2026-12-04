// Session lifetime policy. The server-stored `remember` flag alone decides the limits; the browser never does.
export const IDLE_MINUTES = 30;
export const REMEMBER_IDLE_DAYS = 30;
export const ABSOLUTE_HOURS = 8;
export const REMEMBER_ABSOLUTE_DAYS = 90;
export const idleLimitMs = (remember: boolean) =>
  remember ? REMEMBER_IDLE_DAYS * 86_400_000 : IDLE_MINUTES * 60_000;
export const absoluteLimitMs = (remember: boolean) =>
  remember ? REMEMBER_ABSOLUTE_DAYS * 86_400_000 : ABSOLUTE_HOURS * 3_600_000;
export const cookieMaxAgeSeconds = (remember: boolean) => absoluteLimitMs(remember) / 1000;
/** Pure mirror of the SQL conditions in currentUser, used by tests. */
export function sessionLive(s: { remember: boolean; createdAtMs: number; lastSeenMs: number }, nowMs: number) {
  return nowMs < s.createdAtMs + absoluteLimitMs(s.remember) && nowMs - s.lastSeenMs < idleLimitMs(s.remember);
}
// Background polling (GET with X-Veloquid-Background: true) must never extend a session.
export const touchesSession = (request: Request) =>
  !(request.method === "GET" && request.headers.get("x-veloquid-background") === "true");
