import { logout } from "@/lib/server/auth";
import {
  readWrite,
  onlyFields,
  json,
  failure,
  cookieName,
  cookieOptions,
} from "@/lib/server/http";
export async function POST(r: Request) {
  try {
    onlyFields(await readWrite(r), []);
    await logout();
    const response = json({ ok: true });
    response.cookies.set(cookieName(), "", { ...cookieOptions(), maxAge: 0 });
    return response;
  } catch (e) {
    return failure(e);
  }
}
