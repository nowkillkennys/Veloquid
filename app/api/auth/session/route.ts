import { currentUser } from "@/lib/server/auth";
import { touchesSession } from "@/lib/server/session-policy";
import { json, failure } from "@/lib/server/http";
export async function GET(request: Request) {
  try {
    return json({ user: await currentUser(touchesSession(request)) });
  } catch (e) {
    return failure(e);
  }
}
