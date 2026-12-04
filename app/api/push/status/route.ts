import { forOwner } from "@/lib/server/db";
import { json, failure } from "@/lib/server/http";
import { pushConfigured, vapidPublicKey } from "@/lib/server/push/config";
import { pushOwner, pushReadTouches } from "@/lib/server/push/http";
import { listDevices, pushSchemaReady } from "@/lib/server/push/storage";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const owner = await pushOwner(request, pushReadTouches(request));
    if (!pushConfigured()) return json({ configured: false });
    const devices = await forOwner(owner, async (c) => ((await pushSchemaReady(c)) ? listDevices(c, owner) : null));
    if (!devices) return json({ configured: false });
    return json({ configured: true, publicKey: vapidPublicKey(), devices });
  } catch (e) {
    return failure(e);
  }
}
