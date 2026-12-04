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
    onlyFields(body, ["username", "password", "remember"]);
    const { token, remember } = await login(body.username, body.password, body.remember === undefined ? false : body.remember);
    const response = json({ ok: true });
    response.cookies.set(cookieName(), token, cookieOptions(remember));
    return response;
  } catch (e) {
    return failure(e);
  }
}
