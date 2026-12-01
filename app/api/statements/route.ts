import { requireUser } from "@/lib/server/auth";
import { readStatements, saveStatement } from "@/lib/server/statement-history";
import { readWrite, json, failure, HttpError } from "@/lib/server/http";
export const runtime = "nodejs";
async function owner(request: Request) {
  const user = await requireUser();
  if (request.headers.get("x-veloquid-owner") !== user.id)
    throw new HttpError(409, "Sign-in changed. Reload your workspace.");
  return user.id;
}
export async function GET(request: Request) {
  try {
    return json(await readStatements(await owner(request)));
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const user = await owner(request);
    return json(
      await saveStatement(
        user,
        request.headers.get("idempotency-key"),
        await readWrite(request),
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
