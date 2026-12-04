import { NextResponse } from "next/server";
import { cookieMaxAgeSeconds } from "./session-policy";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function appOrigin() {
  const value = process.env.VELOQUID_ORIGIN;
  if (!value) throw new Error("Application origin is not configured");
  const url = new URL(value);
  if (url.origin !== value) throw new Error("An exact origin is required");
  if (
    url.protocol !== "https:" &&
    !(
      process.env.VELOQUID_LOCAL_DEMO === "true" &&
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost"].includes(url.hostname)
    )
  )
    throw new Error("HTTPS is required outside the loopback demo");
  return url;
}
export async function readWrite(
  request: Request,
  maxBytes: 8192 | 16384 | 65536 = 8192,
): Promise<Record<string, unknown>> {
  if (
    request.headers.get("origin") !== appOrigin().origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new HttpError(403, "Untrusted request origin");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new HttpError(415, "JSON required");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body required");
  let count = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      count += r.value.byteLength;
      if (count > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, "Request too large");
      }
      chunks.push(r.value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return value;
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}
export function json(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function failure(e: unknown) {
  return json(
    {
      error:
        e instanceof HttpError ? e.message : "Request could not be completed",
    },
    e instanceof HttpError ? e.status : 500,
  );
}
export function onlyFields(body: Record<string, unknown>, fields: string[]) {
  if (Object.keys(body).some((k) => !fields.includes(k)))
    throw new HttpError(400, "Unknown request field");
}
export function uuid(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      value,
    )
  )
    throw new HttpError(400, "Invalid identifier");
  return value.toLowerCase();
}
export const cookieName = () =>
  appOrigin().protocol === "https:"
    ? "__Host-veloquid_session"
    : "veloquid_local_session";
export const cookieOptions = (remember = false) => ({
  httpOnly: true,
  secure: appOrigin().protocol === "https:",
  sameSite: "strict" as const,
  path: "/",
  maxAge: cookieMaxAgeSeconds(remember),
});
