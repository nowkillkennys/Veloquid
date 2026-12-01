import { requireUser } from "@/lib/server/auth";
import { appOrigin, json, failure, HttpError } from "@/lib/server/http";
import { readPdfInput, inspectPdfBytes } from "@/lib/server/statements";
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
    const { bytes, password, forceOcr } = await readPdfInput(request);
    return json(await inspectPdfBytes(bytes, { password, forceOcr }));
  } catch (e) {
    return failure(e);
  }
}
