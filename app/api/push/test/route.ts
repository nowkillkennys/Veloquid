import { z } from "zod";
import { HttpError, json, failure } from "@/lib/server/http";
import { pushWrite } from "@/lib/server/push/http";
import { allowedEndpoint } from "@/lib/server/push/endpoint";
import { deliver } from "@/lib/server/push/send";
export const runtime = "nodejs";
const schema = z.object({ endpoint: z.string().max(1024).refine(allowedEndpoint) }).strict();
const last = new Map<string, number>();
export async function POST(request: Request) {
  try {
    const { owner, body } = await pushWrite(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, "Invalid request");
    const now = Date.now();
    if (now - (last.get(owner) ?? 0) < 10_000) throw new HttpError(429, "Wait a few seconds before sending another test.");
    last.set(owner, now);
    const result = await deliver(owner, { title: "Veloquid", body: "Test notification. Push is working on this device.", route: "#dashboard", tag: "test" }, parsed.data.endpoint);
    if (result.sent === 0) throw new HttpError(result.gone ? 410 : 502, result.gone ? "This device is no longer registered. Turn notifications on again." : "The push service could not deliver the test. Try again later.");
    return json({ sent: result.sent });
  } catch (e) {
    return failure(e);
  }
}
