import { touchesSession } from "@/lib/server/session-policy";
import { requireUser } from "@/lib/server/auth";
import { readLedger, ledgerCommand } from "@/lib/server/ledger";
import { readWrite, json, failure, HttpError } from "@/lib/server/http";
export const runtime = "nodejs";
async function owner(request: Request) {
  const user = await requireUser(touchesSession(request));
  if (request.headers.get("x-veloquid-owner") !== user.id)
    throw new HttpError(409, "Sign-in changed. Reload your workspace.");
  return user.id;
}
export async function GET(request: Request) {
  try {
    return json(await readLedger(await owner(request)));
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const user = await owner(request);
    return json(
      await ledgerCommand(
        user,
        request.headers.get("idempotency-key"),
        await readWrite(request, 65536),
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
