import { requireUser } from "../auth";
import { HttpError, readWrite } from "../http";
import { touchesSession } from "../session-policy";
import { pushConfigured } from "./config";
// Same guards as other signed-in writes: session, owner header, exact origin, JSON, bounded body.
export async function pushOwner(request: Request, touch = true) {
  const user = await requireUser(touch);
  if (request.headers.get("x-veloquid-owner") !== user.id) throw new HttpError(409, "Sign-in changed. Reload your workspace.");
  return user.id;
}
export async function pushWrite(request: Request) {
  const owner = await pushOwner(request);
  if (!pushConfigured()) throw new HttpError(409, "Push notifications are not set up on this server.");
  return { owner, body: await readWrite(request, 8192) };
}
export const pushReadTouches = touchesSession;
