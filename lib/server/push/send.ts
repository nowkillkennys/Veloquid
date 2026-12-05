import webpush from "web-push";
import { forOwner } from "../db";
import { loadPreferences } from "../preference-storage";
import { pushConfigured, readVapidPrivateKey, vapidPublicKey, vapidSubject } from "./config";
import { loadSubscriptions, pushSchemaReady, recordResult } from "./storage";
export type PushType = "transactions" | "bills" | "payday" | "budgets" | "bankConsent";
export const PUSH_ROUTES = ["#dashboard", "#transactions", "#budgets", "#planner", "#accounts", "#bankconnections"] as const;
export interface PushMessage { title: string; body: string; route: (typeof PUSH_ROUTES)[number]; tag?: string }
export interface PushPrefs { notifications?: boolean; billReminders?: boolean; pushTypes?: Partial<Record<PushType, boolean>>; pushHideAmounts?: boolean }
/** Master switch, per-type switch and (for bills/payday) the bill-reminders switch. Types default to on. */
export function typeAllowed(prefs: PushPrefs | undefined, type: PushType) {
  if (!prefs || prefs.notifications !== true) return false;
  if ((type === "bills" || type === "payday") && prefs.billReminders !== true) return false;
  return prefs.pushTypes?.[type] !== false;
}
export async function ownerPushPrefs(owner: string): Promise<PushPrefs | undefined> {
  return forOwner(owner, async (c) => (await loadPreferences(c, owner))?.data);
}
interface Outcome { sent: number; gone: number; failed: number }
/** Encrypts per Web Push (RFC 8291) and posts to each of the owner's devices. Dead subscriptions (404/410) are deleted.
 * Payload is only title/body/route/tag; endpoints and keys are never logged. */
export async function deliver(owner: string, message: PushMessage, only?: string): Promise<Outcome> {
  const result: Outcome = { sent: 0, gone: 0, failed: 0 };
  if (!pushConfigured()) return result;
  const subs = await forOwner(owner, async (c) => ((await pushSchemaReady(c)) ? loadSubscriptions(c, owner, only) : []));
  if (!subs.length) return result;
  const options = { vapidDetails: { subject: vapidSubject() as string, publicKey: vapidPublicKey() as string, privateKey: await readVapidPrivateKey() }, TTL: 3600, urgency: "normal" as const, timeout: 10000 };
  const payload = JSON.stringify(message);
  const outcomes: { id: string; outcome: "ok" | "gone" | "failed" }[] = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, options);
      outcomes.push({ id: s.id, outcome: "ok" }); result.sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) { outcomes.push({ id: s.id, outcome: "gone" }); result.gone++; } else { outcomes.push({ id: s.id, outcome: "failed" }); result.failed++; }
    }
  }));
  await forOwner(owner, async (c) => { for (const o of outcomes) await recordResult(c, owner, o.id, o.outcome); });
  return result;
}
/** Sends only if the owner's preferences allow this type; returns whether any device was reached. */
export async function notify(owner: string, type: PushType, message: PushMessage, prefs?: PushPrefs) {
  const p = prefs ?? (await ownerPushPrefs(owner));
  if (!typeAllowed(p, type)) return false;
  return (await deliver(owner, message)).sent > 0;
}
