import { request } from "./request";
// Browser side of Web Push. Nothing is stored in the browser: the subscription lives in the browser's push manager
// and, encrypted, on the server. No passwords or financial data are involved.
export interface PushDevice { id: string; createdAt: string; lastSuccessAt: string | null }
export interface PushStatus { configured: boolean; publicKey?: string; devices?: PushDevice[] }
export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const isIos = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
export const getPushStatus = (owner: string) => request<PushStatus>(owner, "/api/push/status");
const keyBytes = (value: string) => {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/")), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};
export async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return null;
  try { return await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }); } catch { return null; }
}
export async function currentSubscription() {
  if (!pushSupported()) return null;
  const registration = (await registerServiceWorker()) && (await navigator.serviceWorker.ready);
  return registration ? registration.pushManager.getSubscription() : null;
}
/** Asks for permission (must follow a tap), subscribes this device and registers it with the server. */
export async function enableOnThisDevice(owner: string, publicKey: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!pushSupported()) return { ok: false, message: "This browser can't receive push notifications." };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { ok: false, message: "Notifications are blocked for Veloquid. Allow them in your device or browser settings, then try again." };
  try {
    await registerServiceWorker();
    const registration = await navigator.serviceWorker.ready;
    const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource }));
    await request(owner, "/api/push/subscribe", { method: "POST", body: subscription.toJSON() });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error && e.message ? e.message : "Couldn't turn on notifications on this device." };
  }
}
export async function disableOnThisDevice(owner: string) {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await request(owner, "/api/push/unsubscribe", { method: "POST", body: { endpoint: subscription.endpoint } }).catch(() => {});
  await subscription.unsubscribe().catch(() => {});
}
export async function removeDevice(owner: string, id: string) { await request(owner, "/api/push/unsubscribe", { method: "POST", body: { id } }); }
export async function sendTest(owner: string, endpoint: string) { await request(owner, "/api/push/test", { method: "POST", body: { endpoint } }); }
