import { poundsFromMinor } from "./account-update";
import type { LedgerTx } from "../home/types";

export interface TransactionChanges {
  name?: string; date?: string; amount?: string; account?: string | null; tagId?: string;
  notes?: string; affectsBalance?: boolean; excludeFromReports?: boolean;
}

/** Sends the full field set the server validates, from the stored row with only `changes` applied.
 * The server merges onto the stored row, so transferId/bankMovement/manualTag/tagRuleId are preserved. */
export function buildTransactionUpdate(tx: LedgerTx, ledgerVersion: number, changes: TransactionChanges = {}) {
  const transaction: Record<string, unknown> = {
    name: tx.name, date: tx.date, amount: poundsFromMinor(tx.amountMinor), account: tx.account,
    tagId: tx.tagId, notes: tx.notes ?? "", affectsBalance: tx.affectsBalance === true && tx.account !== null,
    excludeFromReports: tx.excludeFromReports === true,
  };
  for (const [k, v] of Object.entries(changes)) if (v !== undefined) transaction[k] = v;
  return { action: "transaction.update" as const, id: tx.id, version: ledgerVersion, transaction };
}
export function buildTransactionTags(ids: string[], tagId: string, ledgerVersion: number) {
  return { action: "transaction.tags" as const, version: ledgerVersion, ids, tagId };
}
export function buildTransactionRemove(id: string, ledgerVersion: number) {
  return { action: "transaction.remove" as const, id, version: ledgerVersion };
}

const negate = (minor: string) => (-BigInt(minor)).toString();
/** Legacy potFor: the pot a purchase was paid from (a pot movement of the opposite amount, same day and account). */
export function potFor(tx: LedgerTx, all: LedgerTx[]): string | null {
  if (BigInt(tx.amountMinor) >= 0n || tx.bankMovement || tx.transferId) return null;
  return all.find((p) => p.bankMovement && p.amountMinor === negate(tx.amountMinor) && p.date === tx.date && p.account === tx.account)?.bankMovement?.potName ?? null;
}
/** Legacy paidFrom: for a pot movement into the current account, the purchase it funded. */
export function paidFrom(pot: LedgerTx, all: LedgerTx[]): LedgerTx | null {
  if (!pot.bankMovement || BigInt(pot.amountMinor) <= 0n) return null;
  return all.find((t) => !t.bankMovement && !t.transferId && t.amountMinor === negate(pot.amountMinor) && t.date === pot.date && t.account === pot.account) ?? null;
}

export type LedgerCommandBody = ReturnType<typeof buildTransactionUpdate> | ReturnType<typeof buildTransactionTags> | ReturnType<typeof buildTransactionRemove>;
export async function postLedgerCommand(userId: string, body: LedgerCommandBody, idempotencyKey: string = crypto.randomUUID()): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  try {
    const r = await fetch("/api/ledger", { method: "POST", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId, "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) });
    if (r.ok) return { ok: true };
    if (r.status === 401) { location.replace("/login"); return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 409) return { ok: false, status: 409, message: "Transactions changed elsewhere — reloaded the latest details" };
    let message = "Couldn't save changes";
    if (r.status === 400) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
