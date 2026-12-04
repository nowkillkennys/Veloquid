import { z } from "zod";
import { forOwner } from "@/lib/server/db";
import { HttpError, json, failure } from "@/lib/server/http";
import { pushWrite } from "@/lib/server/push/http";
import { allowedEndpoint } from "@/lib/server/push/endpoint";
import { pushSchemaReady, removeByEndpoint, removeById } from "@/lib/server/push/storage";
export const runtime = "nodejs";
const schema = z.union([
  z.object({ endpoint: z.string().max(1024).refine(allowedEndpoint) }).strict(),
  z.object({ id: z.string().uuid() }).strict(),
]);
export async function POST(request: Request) {
  try {
    const { owner, body } = await pushWrite(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, "Invalid request");
    const removed = await forOwner(owner, async (c) => {
      if (!(await pushSchemaReady(c))) return 0;
      return "endpoint" in parsed.data ? removeByEndpoint(c, owner, parsed.data.endpoint) : removeById(c, owner, parsed.data.id.toLowerCase());
    });
    return json({ removed });
  } catch (e) {
    return failure(e);
  }
}
