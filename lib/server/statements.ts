import { parseStatementText } from "@/lib/statements/pdfStatement";
import { HttpError } from "./http";
const MAX_BYTES = 5 * 1024 * 1024;
export async function readPdfBody(request: Request): Promise<Buffer> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/pdf"
  )
    throw new HttpError(415, "application/pdf required");
  if (Number(request.headers.get("content-length")) > MAX_BYTES)
    throw new HttpError(413, "PDF must be at most 5 MiB");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "A PDF is required");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new HttpError(413, "PDF must be at most 5 MiB");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

export async function inspectPdfBytes(bytes: Buffer) {
  if (
    !/^%PDF-(?:1\.[0-7]|2\.0)(?:\s|$)/.test(
      bytes.subarray(0, 9).toString("ascii"),
    )
  )
    throw new HttpError(422, "A valid PDF is required");
  let response: Response;
  try {
    response = await fetch("http://extractor:4040/extract", {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new HttpError(
      422,
      "Local PDF extraction unavailable. Try again shortly.",
    );
  }
  if (Number(response.headers.get("content-length")) > 3 * 1024 * 1024)
    throw new HttpError(422, "PDF output exceeds limit");
  const reader = response.body?.getReader();
  if (!reader) throw new HttpError(422, "PDF extraction failed");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 3 * 1024 * 1024) {
        await reader.cancel();
        throw new HttpError(422, "PDF output exceeds limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!response.ok)
    throw new HttpError(response.status, data.error || "PDF extraction failed");
  if (typeof data.text !== "string" || data.text.length > 2 * 1024 * 1024)
    throw new HttpError(422, "PDF output exceeds limit");
  return { text: data.text, ...parseStatementText(data.text) };
}
