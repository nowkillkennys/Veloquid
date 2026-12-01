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

export async function readPdfInput(request: Request): Promise<{ bytes: Buffer; password: string; forceOcr: boolean }> {
  const type = request.headers.get("content-type")?.split(";")[0].trim();
  if (type === "application/pdf") return { bytes: await readPdfBody(request), password: "", forceOcr: false };
  if (type !== "multipart/form-data") throw new HttpError(415, "PDF or multipart/form-data required");
  const limit = MAX_BYTES + 16 * 1024;
  if (Number(request.headers.get("content-length")) > limit) throw new HttpError(413, "PDF upload exceeds limit");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "A PDF is required");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) { await reader.cancel(); throw new HttpError(413, "PDF upload exceeds limit"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  let form: FormData;
  try { form = await new Response(new Uint8Array(Buffer.concat(chunks)), { headers: { "Content-Type": request.headers.get("content-type")! } }).formData(); }
  catch { throw new HttpError(400, "Invalid PDF upload"); }
  const seen = new Set<string>();
  for (const [key] of form.entries()) {
    if (!["file", "password", "forceOcr"].includes(key) || seen.has(key)) throw new HttpError(400, "Invalid or duplicate upload field");
    seen.add(key);
  }
  const file = form.get("file"), password = form.get("password") ?? "", force = form.get("forceOcr") ?? "false";
  if (!(file instanceof Blob)) throw new HttpError(400, "Exactly one PDF is required");
  if (file.size > MAX_BYTES) throw new HttpError(413, "PDF must be at most 5 MiB");
  if (file.type && file.type !== "application/pdf") throw new HttpError(415, "application/pdf required");
  if (typeof password !== "string" || Buffer.byteLength(password, "utf8") > 256 || /[\r\n\0]/.test(password)) throw new HttpError(400, "Invalid PDF password");
  if (force !== "true" && force !== "false") throw new HttpError(400, "Invalid OCR option");
  return { bytes: Buffer.from(await file.arrayBuffer()), password, forceOcr: force === "true" };
}

type Extraction = { method: "text" | "ocr" | "mixed"; pages: number; ocrPages: number[]; warnings: string[] };
function extractionMetadata(value: unknown, text: string): Extraction {
  // Legacy text-only worker responses remain readable during a rolling upgrade.
  if (value === undefined) return { method: "text", pages: text.split("\f").length, ocrPages: [], warnings: [] };
  const data = value as Extraction;
  if (!data || typeof data !== "object" || Object.keys(data).some(key => !["method", "pages", "ocrPages", "warnings"].includes(key)) ||
      !["text", "ocr", "mixed"].includes(data.method) || !Number.isInteger(data.pages) || data.pages < 1 || data.pages > 50 ||
      !Array.isArray(data.ocrPages) || data.ocrPages.length > 10 || new Set(data.ocrPages).size !== data.ocrPages.length ||
      data.ocrPages.some(page => !Number.isInteger(page) || page < 1 || page > data.pages) ||
      !Array.isArray(data.warnings) || data.warnings.length > 50 || data.warnings.some(w => typeof w !== "string" || Buffer.byteLength(w) > 1024) ||
      (data.method === "text" ? data.ocrPages.length !== 0 : data.ocrPages.length === 0) ||
      (data.method === "ocr" && data.ocrPages.length !== data.pages) ||
      (data.method === "mixed" && data.ocrPages.length >= data.pages) || text.split("\f").length !== data.pages)
    throw new HttpError(422, "Invalid PDF extraction metadata");
  return data;
}

// Only local, fixed messages may cross the worker error boundary. Never echo diagnostics.
const workerErrors = new Map<string, string>([
  ["PDF needs its password, or the supplied password is incorrect.", "PDF needs its password, or the supplied password is incorrect."],
  ["PDF must contain at most 50 pages", "PDF must contain at most 50 pages"],
  ["OCR supports at most 10 pages per PDF", "OCR supports at most 10 pages per PDF"],
  ["PDF extraction busy; try again shortly", "PDF extraction busy; try again shortly"],
  ["PDF extraction timed out", "PDF extraction timed out. Try fewer pages or enter the statement manually."],
  ["No readable text found; enter the statement manually", "No readable text found; enter the statement manually"],
  ["PDF extraction output exceeds limit", "PDF extraction output exceeds limit"],
  ["Unlocked PDF exceeds limit", "Unlocked PDF exceeds limit"],
  ["Rendered PDF page exceeds limit", "Rendered PDF page exceeds limit"],
  ["PDF must be at most 5 MiB", "PDF must be at most 5 MiB"],
  ["PDF extraction unavailable", "Local PDF extraction unavailable. Try again shortly."],
  ["PDF extraction failed; document may be malformed", "PDF cannot be read. Check the PDF or enter the statement manually."],
]);

type ReviewedDto<T> = T extends (infer Item)[] ? ReviewedDto<Item>[] : T extends object ? {
  [Key in keyof T]: Key extends "confidence" ? T[Key] | "review" : ReviewedDto<T[Key]>;
} : T;
/** Apply review confidence throughout the response without changing parser candidates. */
function reviewOcrEvidence<T>(value: T, ocrPages: number[]): ReviewedDto<T> {
  if (Array.isArray(value)) return value.map(item => reviewOcrEvidence(item, ocrPages)) as ReviewedDto<T>;
  if (value === null || typeof value !== "object") return value as ReviewedDto<T>;
  const dto = Object.fromEntries(Object.entries(value).map(([key, child]) => [key, reviewOcrEvidence(child, ocrPages)]));
  if (dto.confidence === "high" && Array.isArray(dto.provenance) && dto.provenance.some(item =>
      item && typeof item === "object" && "page" in item && typeof item.page === "number" && ocrPages.includes(item.page)))
    dto.confidence = "review";
  return dto as ReviewedDto<T>;
}

export async function inspectPdfBytes(bytes: Buffer, options: { password?: string; forceOcr?: boolean } = {}) {
  if (
    !/^%PDF-(?:1\.[0-7]|2\.0)(?:\s|$)/.test(
      bytes.subarray(0, 9).toString("ascii"),
    )
  )
    throw new HttpError(422, "A valid PDF is required");
  const body = new FormData();
  body.append("file", new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), "statement.pdf");
  body.append("password", options.password ?? "");
  body.append("forceOcr", String(options.forceOcr ?? false));
  let response: Response;
  try {
    response = await fetch("http://extractor:4040/extract", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(70000),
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
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new HttpError(422, "PDF extraction failed"); }
  if (!data || typeof data !== "object") throw new HttpError(422, "PDF extraction failed");
  if (!response.ok)
    throw new HttpError(response.status, workerErrors.get(data.error) ?? "PDF extraction failed. Check the PDF and any supplied password.");
  if (typeof data.text !== "string" || Buffer.byteLength(data.text, "utf8") > 2 * 1024 * 1024)
    throw new HttpError(422, "PDF output exceeds limit");
  const extraction = extractionMetadata(data.extraction, data.text);
  let parsed;
  try { parsed = parseStatementText(data.text); }
  catch { throw new HttpError(422, "PDF output exceeds limit"); }
  return { text: data.text, ...reviewOcrEvidence(parsed, extraction.ocrPages), extraction };
}
