import { z } from "zod";
// Browsers hand us a capability URL on their vendor's push service. Only well-known services are accepted, so a
// stored endpoint can never make the server call an arbitrary host.
const EXACT = new Set(["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com"]);
export function allowedEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return false;
  const host = url.hostname.toLowerCase();
  return EXACT.has(host) || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com$/.test(host);
}
const b64url = (min: number, max: number) => z.string().min(min).max(max).regex(/^[A-Za-z0-9_-]+$/);
export const subscriptionSchema = z
  .object({
    endpoint: z.string().max(1024).refine(allowedEndpoint, "Unsupported push service"),
    keys: z.object({ p256dh: b64url(80, 90), auth: b64url(20, 30) }).strict(),
    expirationTime: z.number().nullable().optional(),
  })
  .strict()
  .refine((s) => Buffer.from(s.keys.p256dh, "base64url").length === 65 && Buffer.from(s.keys.auth, "base64url").length === 16, "Invalid subscription keys");
export type PushSubscriptionInput = z.infer<typeof subscriptionSchema>;
