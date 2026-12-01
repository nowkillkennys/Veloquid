import { login } from "@/lib/server/auth";
import {
  readWrite,
  onlyFields,
  json,
  failure,
  cookieName,
  cookieOptions,
} from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(r: Request) {
  try {
    const body = await readWrite(r);
    onlyFields(body, ["username", "password"]);
    const token = await login(body.username, body.password);
    const response = json({ ok: true });
    response.cookies.set(cookieName(), token, cookieOptions());
    return response;
  } catch (e) {
    return failure(e);
  }
}
