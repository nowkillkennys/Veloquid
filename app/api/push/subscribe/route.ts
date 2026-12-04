import { forOwner } from "@/lib/server/db";
import { HttpError, json, failure } from "@/lib/server/http";
import { pushWrite } from "@/lib/server/push/http";
import { subscriptionSchema } from "@/lib/server/push/endpoint";
import { pushSchemaReady, saveSubscription } from "@/lib/server/push/storage";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const { owner, body } = await pushWrite(request);
    const parsed = subscriptionSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, "This browser's push subscription is not supported.");
    const { endpoint, keys } = parsed.data;
    const id = await forOwner(owner, async (c) => {
      if (!(await pushSchemaReady(c))) throw new HttpError(409, "Push notifications are not set up on this server.");
      return saveSubscription(c, owner, { endpoint, p256dh: keys.p256dh, auth: keys.auth });
    });
    return json({ id });
  } catch (e) {
    return failure(e);
  }
}
