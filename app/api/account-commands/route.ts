import { requireUser } from "@/lib/server/auth";
import { readWrite, json, failure, HttpError } from "@/lib/server/http";
import { accountCommand } from "@/lib/server/account-commands";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (request.headers.get("x-veloquid-owner") !== user.id)
      throw new HttpError(409, "Sign-in changed. Reload your workspace.");
    return json(
      await accountCommand(
        user.id,
        request.headers.get("idempotency-key"),
        await readWrite(request),
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
