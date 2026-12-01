import { requireUser } from "@/lib/server/auth";
import { appOrigin, json, failure, HttpError } from "@/lib/server/http";
import { readPdfBody, inspectPdfBytes } from "@/lib/server/statements";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (request.headers.get("x-veloquid-owner") !== user.id)
      throw new HttpError(409, "Sign-in changed. Reload your workspace.");
    if (
      request.headers.get("origin") !== appOrigin().origin ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      throw new HttpError(403, "Untrusted request origin");
    return json(await inspectPdfBytes(await readPdfBody(request)));
  } catch (e) {
    return failure(e);
  }
}
