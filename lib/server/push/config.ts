import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { appOrigin } from "../http";
// Web Push is opt-in: configured only when compose.push.yml is applied. The VAPID private key is read from a
// private secret file on demand, never held in the environment, never logged and never returned.
const PUBLIC = /^[A-Za-z0-9_-]{87}$/;
// VAPID requires a contact subject that is an https:// URL or a mailto: address. Anything else (including the
// loopback http demo origin) means push reports "not configured" rather than sending requests push services reject.
const SUBJECT = /^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s/@?#]+(\/[^\s?#]*)?)$/;
export function vapidSubject(): string | null {
  const configured = process.env.VELOQUID_VAPID_SUBJECT;
  if (configured) return SUBJECT.test(configured) ? configured : null;
  try {
    const origin = appOrigin().origin;
    return SUBJECT.test(origin) ? origin : null;
  } catch {
    return null;
  }
}
export const pushConfigured = () => process.env.VELOQUID_PUSH_ENABLED === "true" && PUBLIC.test(process.env.VELOQUID_VAPID_PUBLIC_KEY ?? "") && vapidSubject() !== null;
export const vapidPublicKey = () => (pushConfigured() ? (process.env.VELOQUID_VAPID_PUBLIC_KEY as string) : null);
export async function readVapidPrivateKey(): Promise<string> {
  const file = await open("/run/secrets/vapid_private_key", constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.uid !== process.getuid?.() || info.nlink !== 1 || info.mode & 0o077 || info.size < 40 || info.size > 200) throw new Error("Invalid credential file");
    const bytes = Buffer.alloc(201), read = await file.read(bytes, 0, bytes.length, 0);
    const key = bytes.subarray(0, read.bytesRead).toString("utf8").trim();
    bytes.fill(0);
    if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error("Invalid credential");
    return key;
  } finally {
    await file.close();
  }
}
