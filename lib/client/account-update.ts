import type { AccountRate } from "../domain/account-rates";
import { signInChanged } from "./request";
import type { HomeAccount } from "../home/types";

export function poundsFromMinor(minor: string | null | undefined): string | null {
  if (minor == null) return null;
  const v = BigInt(minor), abs = v < 0n ? -v : v;
  return `${v < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

/** Parses a percentage string to integer basis points using string maths only.
 * Accepts up to 2 decimals (a third decimal only when it is 0). Throws an Error with a user message otherwise. */
export function percentToBps(text: string): number {
  const t = text.trim();
  const m = /^(\d{1,4})(?:\.(\d{0,6}))?$/.exec(t);
  if (!m) throw new Error("Enter a percentage like 29.9");
  const frac = m[2] ?? "";
  if (frac.length > 2 && !/^0+$/.test(frac.slice(2))) throw new Error("Rates are saved to 2 decimal places");
  return Number(m[1]) * 100 + Number((frac + "00").slice(0, 2));
}

export interface AccountChanges {
  name?: string; provider?: string; kind?: string; balance?: string | null; included?: boolean;
  limit?: string | null; payment?: string | null; due?: string | null; displayType?: string | null;
  rates?: AccountRate[]; ratesSource?: string;
}

/** Starts from the account's stored values and applies `changes`. `rates`/`ratesSource` are sent only when present in `changes`. */
export function buildAccountUpdate(a: HomeAccount, changes: AccountChanges = {}) {
  const account: Record<string, unknown> = { name: a.name, provider: a.provider, kind: a.kind, balance: poundsFromMinor(a.balanceMinor), included: a.included !== false };
  const limit = poundsFromMinor(a.limitMinor), payment = poundsFromMinor(a.paymentMinor);
  if (limit != null) account.limit = limit;
  if (payment != null) account.payment = payment;
  if (a.due) account.due = a.due;
  if (a.displayType) account.displayType = a.displayType;
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    if (v === null) delete account[k];
    else account[k] = v;
  }
  return { action: "account.update" as const, id: a.id, version: a.version, account };
}

export function buildAccountRemove(a: Pick<HomeAccount, "id" | "version">) {
  return { action: "account.remove" as const, id: a.id, version: a.version };
}

export interface NewAccountDetails { name: string; provider: string; displayType: string; kind: string; balance: string; included?: boolean; limit?: string; payment?: string; due?: string }

/** Matches the legacy accounts.create payload (ui/session-bridge.js details()): the balance is as typed;
 * for debt types that is the amount owed, which the server stores as a debt. */
export function buildAccountsCreate(d: NewAccountDetails) {
  return { action: "accounts.create" as const, accounts: [{ name: d.name, provider: d.provider || "Manual", displayType: d.displayType, kind: d.kind, balance: d.balance, included: d.included !== false, limit: d.limit?.trim() ? d.limit.trim() : null, payment: d.payment?.trim() ? d.payment.trim() : null, due: d.due ?? "" }] };
}

type AccountCommandBody = ReturnType<typeof buildAccountUpdate> | ReturnType<typeof buildAccountRemove> | ReturnType<typeof buildAccountsCreate>;
export async function postAccountCommand(userId: string, body: AccountCommandBody, idempotencyKey: string = crypto.randomUUID()): Promise<{ ok: true; ids: string[] } | { ok: false; status: number; message: string }> {
  try {
    const r = await fetch("/api/account-commands", { method: "POST", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId, "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) });
    if (r.ok) {
      let ids: string[] = [];
      try { const j = await r.json(); if (Array.isArray(j?.ids)) ids = j.ids.filter((x: unknown): x is string => typeof x === "string"); } catch {}
      return { ok: true, ids };
    }
    if (await signInChanged(r)) { return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 409) return { ok: false, status: 409, message: "This changed elsewhere or conflicted with another request — reloaded the latest details" };
    let message = "Couldn't save changes";
    if (r.status === 400) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
