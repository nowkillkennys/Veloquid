import { requireUser, changePassword } from "@/lib/server/auth";
import {
  readWrite,
  onlyFields,
  json,
  failure,
  HttpError,
  cookieName,
  cookieOptions,
} from "@/lib/server/http";
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (request.headers.get("x-veloquid-owner") !== user.id)
      throw new HttpError(409, "Sign-in changed. Reload your workspace.");
    const body = await readWrite(request);
    onlyFields(body, ["current", "next"]);
    await changePassword(user.id, body.current, body.next);
    const response = json({ ok: true });
    response.cookies.set(cookieName(), "", { ...cookieOptions(), maxAge: 0 });
    return response;
  } catch (e) {
    return failure(e);
  }
}
