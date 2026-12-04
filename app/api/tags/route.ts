import { touchesSession } from "@/lib/server/session-policy";
import { requireUser } from "@/lib/server/auth";
import { readTags, saveTags } from "@/lib/server/tags";
import { readWrite, json, failure, HttpError } from "@/lib/server/http";
export const runtime = "nodejs";
async function owner(request: Request, touch = true) {
  const user = await requireUser(touch);
  if (request.headers.get("x-veloquid-owner") !== user.id)
    throw new HttpError(409, "Sign-in changed. Reload your workspace.");
  return user.id;
}
export async function GET(request: Request) {
  try {
    return json(await readTags(await owner(request, touchesSession(request))));
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const user = await owner(request);
    return json(
      await saveTags(
        user,
        request.headers.get("idempotency-key"),
        await readWrite(request, 16384),
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
