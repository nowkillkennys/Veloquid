import { requireUser } from "@/lib/server/auth";
import { appOrigin, json, failure, HttpError } from "@/lib/server/http";
import { readPdfInput, inspectPdfBytes } from "@/lib/server/statements";
import { readStatementWithAi, STATEMENT_REQUEST_BUDGET_MS } from "@/lib/server/ai/statement";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const started = Date.now();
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
    const local = await inspectPdfBytes(bytes, { password, forceOcr });
    // Suggestions only: a failure or the off switch leaves the local result exactly as before.
    let ai;
    try { ai = await readStatementWithAi(user.id, { bytes, password, text: local.text, remainingMs: STATEMENT_REQUEST_BUDGET_MS - (Date.now() - started) }); } catch { ai = { status: "failed" as const }; }
    return json(ai.status === "off" ? local : { ...local, ai });
  } catch (e) {
    return failure(e);
  }
}
