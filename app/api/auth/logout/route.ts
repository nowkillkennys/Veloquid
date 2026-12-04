import { logout } from "@/lib/server/auth";
import {
  readWrite,
  onlyFields,
  json,
  failure,
  HttpError,
  cookieName,
  cookieOptions,
} from "@/lib/server/http";
export async function POST(r: Request) {
  try {
    const body = await readWrite(r);
    onlyFields(body, ["all"]);
    if (body.all !== undefined && typeof body.all !== "boolean")
      throw new HttpError(400, "Invalid sign-out request");
    await logout(body.all === true);
    const response = json({ ok: true });
    response.cookies.set(cookieName(), "", { ...cookieOptions(), maxAge: 0 });
    return response;
  } catch (e) {
    return failure(e);
  }
}
