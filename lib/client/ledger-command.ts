import { poundsFromMinor } from "./account-update";
import { signInChanged } from "./request";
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
export interface NewTransactionInput {
  name: string; amount: string; incoming: boolean; date: string; account: string; tagId: string; notes: string;
  affectsBalance: boolean; excludeFromReports: boolean;
}
export interface NewTransferInput { name: string; from: string; to: string; amount: string; date: string }
const AMOUNT = /^\d{1,7}(\.\d{1,2})?$/;
const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= "1900-01-01" && Number.isFinite(Date.parse(d + "T12:00:00Z")) && new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d;
const pence = (a: string) => { const [p, f = ""] = a.split("."); return BigInt(p) * 100n + BigInt((f + "00").slice(0, 2)); };
const zero = (a: string) => /^0+(\.0+)?$/.test(a);
/** A user message when the new-transaction input would be refused by the server, otherwise null. */
export function validateNewTransaction(i: NewTransactionInput): string | null {
  const n = i.name.trim();
  if (!n || i.name.length > 80) return "Enter a description of 1–80 characters";
  if (!AMOUNT.test(i.amount.trim()) || zero(i.amount.trim())) return "Enter a nonzero GBP amount up to £1,000,000 with at most two decimal places";
  if (pence(i.amount.trim()) > 100000000n) return "Enter a nonzero GBP amount up to £1,000,000 with at most two decimal places";
  if (!validDate(i.date)) return "Choose a valid date";
  if (!i.account) return "Choose an account";
  if (!i.tagId) return "Choose a tag";
  if (i.notes.length > 200) return "Notes must be at most 200 characters";
  return null;
}
export function validateNewTransfer(i: NewTransferInput): string | null {
  const n = i.name.trim();
  if (!n || i.name.length > 80) return "Enter a description of 1–80 characters";
  if (!i.from || !i.to) return "Choose both accounts";
  if (i.from === i.to) return "Choose two different accounts";
  if (!AMOUNT.test(i.amount.trim()) || zero(i.amount.trim())) return "Enter a positive transfer amount up to £1,000,000 with at most two decimal places";
  if (pence(i.amount.trim()) > 100000000n) return "Enter a positive transfer amount up to £1,000,000 with at most two decimal places";
  if (!validDate(i.date)) return "Choose a valid date";
  return null;
}
/** Legacy transaction.create payload (ui/ledger-bridge.js): signed amount string, balance and report flags as chosen. */
export function buildTransactionCreate(i: NewTransactionInput, ledgerVersion: number) {
  return {
    action: "transaction.create" as const, version: ledgerVersion,
    transaction: { name: i.name.trim(), amount: (i.incoming ? "" : "-") + i.amount.trim(), date: i.date, account: i.account || null, tagId: i.tagId, notes: i.notes, affectsBalance: i.affectsBalance, excludeFromReports: i.excludeFromReports },
  };
}
/** Legacy transfer.create payload: both sides, balance effects and uncategorised tagging are applied server-side. */
export function buildTransferCreate(i: NewTransferInput, ledgerVersion: number) {
  return { action: "transfer.create" as const, version: ledgerVersion, from: i.from, to: i.to, amount: i.amount.trim(), date: i.date, name: i.name.trim() };
}
export const BULK_TAG_LIMIT = 1000;
/** Bulk "assign tags" targets (legacy classic view): every visible row is selectable, including transfers and pot
 * movements (the server applies the tag to them as it did before). Selections that are no longer visible are dropped,
 * in visible order; more than the server limit cannot be sent in one command. */
export function bulkTagTargets(selected: ReadonlySet<string>, visible: readonly string[]): { ids: string[]; tooMany: boolean } {
  const ids = [...new Set(visible)].filter((id) => selected.has(id));
  return { ids, tooMany: ids.length > BULK_TAG_LIMIT };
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

export type LedgerCommandBody = ReturnType<typeof buildTransactionUpdate> | ReturnType<typeof buildTransactionTags> | ReturnType<typeof buildTransactionRemove> | ReturnType<typeof buildTransactionCreate> | ReturnType<typeof buildTransferCreate>;
export async function postLedgerCommand(userId: string, body: LedgerCommandBody, idempotencyKey: string = crypto.randomUUID()): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  try {
    const r = await fetch("/api/ledger", { method: "POST", headers: { "Content-Type": "application/json", "X-Veloquid-Owner": userId, "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) });
    if (r.ok) return { ok: true };
    if (await signInChanged(r)) { return { ok: false, status: 401, message: "Please sign in again" }; }
    if (r.status === 409) return { ok: false, status: 409, message: "Transactions changed elsewhere — reloaded the latest details" };
    let message = "Couldn't save changes";
    if (r.status === 400) { try { const j = await r.json(); if (typeof j.error === "string") message = j.error; } catch {} }
    return { ok: false, status: r.status, message };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Try again" };
  }
}
