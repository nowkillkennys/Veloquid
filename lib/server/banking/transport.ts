// Provider REST boundaries. No configuration, clients or requests at import time.
export class ProviderError extends Error {
  constructor(public code: string, public status = 502) {
    super("Bank provider request could not be completed");
  }
}
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ProviderError("INVALID_RESPONSE");
  return value as Record<string, unknown>;
}
export function list(value: unknown, max = 1000): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new ProviderError("RESPONSE_LIMIT");
  return value;
}
export function string(value: unknown, max = 16384): string {
  if (typeof value !== "string" || !value.length || value.length > max || /[\u0000-\u001f\u007f]/.test(value))
    throw new ProviderError("INVALID_RESPONSE");
  return value;
}
export function decimalMinor(value: unknown): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > 1000000) throw new ProviderError("AMOUNT_REVIEW_REQUIRED");
    value = String(value);
  }
  if (typeof value !== "string" || !/^-?(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(value))
    throw new ProviderError("AMOUNT_REVIEW_REQUIRED");
  const negative = value.startsWith("-"), [whole, fraction = ""] = value.replace(/^-/, "").split(".");
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amount > 100000000n) throw new ProviderError("AMOUNT_REVIEW_REQUIRED");
  return ((negative ? -1n : 1n) * amount).toString();
}
export function isoDate(value: unknown): string {
  const v = string(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < "1900-01-01" ||
      !Number.isFinite(Date.parse(v + "T12:00:00Z")) || new Date(v + "T12:00:00Z").toISOString().slice(0, 10) !== v)
    throw new ProviderError("DATE_REVIEW_REQUIRED");
  return v;
}
export async function providerRequest(url: URL, init: RequestInit, signal: AbortSignal): Promise<unknown> {
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !["sandbox.plaid.com", "production.plaid.com", "api.enablebanking.com"].includes(url.hostname))
    throw new ProviderError("INVALID_PROVIDER_DESTINATION");
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: bounded, redirect: "error", cache: "no-store" });
  } catch { throw new ProviderError(bounded.aborted ? "REQUEST_INTERRUPTED" : "NETWORK_ERROR"); }
  if (response.status === 204) return {};
  const reader = response.body?.getReader();
  if (!reader) throw new ProviderError("INVALID_RESPONSE");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new ProviderError("RESPONSE_LIMIT"); }
      chunks.push(next.value);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    if (!response.ok) {
      const safe = record(value);
      if (url.hostname.endsWith(".plaid.com") && safe.error_code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION")
        throw new ProviderError("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION", response.status);
      throw new ProviderError(response.status === 429 ? "RATE_LIMITED" : "PROVIDER_REJECTED", response.status);
    }
    return value;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError(bounded.aborted ? "REQUEST_INTERRUPTED" : "INVALID_RESPONSE");
  } finally { reader.releaseLock(); }
}
