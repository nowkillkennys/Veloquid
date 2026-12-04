import { touchesSession } from "@/lib/server/session-policy";
import { requireUser } from "@/lib/server/auth";
import { createAccount, readAccounts, receipt } from "@/lib/server/accounts";
import {
  readWrite,
  onlyFields,
  json,
  failure,
  HttpError,
} from "@/lib/server/http";
export const runtime = "nodejs";
export async function GET(r: Request) {
  try {
    const user = await requireUser(touchesSession(r));
    if (r.headers.get("x-veloquid-owner") !== user.id)
      throw new HttpError(409, "Sign-in changed. Reload your workspace.");
    const url = new URL(r.url);
    if (url.searchParams.has("command")) {
      if (
        [...url.searchParams.keys()].some((k) => k !== "command") ||
        url.searchParams.getAll("command").length !== 1
      )
        throw new HttpError(400, "Invalid query");
      return json({
        receipt: await receipt(user.id, url.searchParams.get("command")),
      });
    }
    if (url.search) throw new HttpError(400, "Invalid query");
    return json({ accounts: await readAccounts(user.id) });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(r: Request) {
  try {
    const user = await requireUser();
    if (r.headers.get("x-veloquid-owner") !== user.id)
      throw new HttpError(409, "Sign-in changed. Reload your workspace.");
    const body = await readWrite(r);
    onlyFields(body, ["name", "provider", "kind", "balance"]);
    return json(
      await createAccount(user.id, r.headers.get("idempotency-key"), body),
    );
  } catch (e) {
    return failure(e);
  }
}
