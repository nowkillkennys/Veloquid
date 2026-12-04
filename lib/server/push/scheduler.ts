import { authDb } from "../db";
import { pushConfigured } from "./config";
import { dailyChecks, notifyAfterRefresh } from "./events";
// In-process hourly check (no external cron). Idempotency lives in push_sent, so a restart or a second instance can
// never send a reminder twice. Does nothing unless push is configured; never touches sessions.
const HOUR = 3600_000;
const state = globalThis as unknown as { __veloquidPush?: ReturnType<typeof setInterval> };
export async function runPushChecks() {
  if (!pushConfigured()) return;
  const users = (await authDb().query("SELECT id FROM app_users WHERE NOT disabled")).rows as { id: string }[];
  for (const u of users) {
    try { await dailyChecks(String(u.id)); await notifyAfterRefresh(String(u.id)); } catch { /* one owner's failure must not stop the others; nothing sensitive is logged */ }
  }
}
export function startPushScheduler() {
  if (!pushConfigured() || state.__veloquidPush) return;
  const tick = () => { void runPushChecks().catch(() => {}); };
  setTimeout(tick, 120_000).unref();
  state.__veloquidPush = setInterval(tick, HOUR);
  state.__veloquidPush.unref();
}
