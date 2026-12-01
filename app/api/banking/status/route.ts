import { requireUser } from "@/lib/server/auth";
import { bankingStatus } from "@/lib/server/banking/providers";
import { HttpError, json, failure } from "@/lib/server/http";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (request.headers.get("x-veloquid-owner") !== user.id)
      throw new HttpError(409, "Sign-in changed. Reload your workspace.");
    return json(bankingStatus());
  } catch (error) {
    return failure(error);
  }
}
