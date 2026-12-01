import { randomUUID } from "node:crypto";
import type { Transaction } from "../ledger-storage";
import type { ExternalTransaction, SyncBatch } from "./contracts";

export interface SourceRecord {
  providerAccountId: string;
  providerTransactionId: string;
  ledgerId: string | null;
  status: "booked" | "pending" | "removed";
  last: ExternalTransaction;
  archived?: Transaction;
}
export interface Mapping { providerAccountId: string; accountId: string }

function review(): never { throw new Error("BANK_TRANSACTION_REVIEW_REQUIRED"); }
const key = (account: string, transaction: string) => JSON.stringify([account, transaction]);
const equivalent = (a: ExternalTransaction, b: ExternalTransaction) =>
  a.providerAccountId === b.providerAccountId && a.providerTransactionId === b.providerTransactionId &&
  a.currency === b.currency && a.signedMinor === b.signedMinor && a.status === b.status &&
  a.date === b.date && a.description === b.description &&
  (a.pendingTransactionId ?? null) === (b.pendingTransactionId ?? null);
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-GB");

/** Builds an atomic history-only update; callers persist only after complete success. */
export function reconcile(input: {
  transactions: Transaction[]; sources: SourceRecord[]; mappings: Mapping[];
  batch: SyncBatch; accountIds: string[]; maxRecords?: number;
}): { transactions: Transaction[]; sources: SourceRecord[]; pending: number } {
  const limit = input.maxRecords ?? 1000;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000 || !input.batch.complete ||
      input.transactions.length > limit || input.sources.length > limit ||
      input.batch.added.length + input.batch.modified.length + input.batch.removed.length > 10000) review();
  const accounts = new Set(input.accountIds);
  const mappings = new Map<string, string>();
  for (const mapping of input.mappings) {
    if (!mapping.providerAccountId || !accounts.has(mapping.accountId) || mappings.has(mapping.providerAccountId)) review();
    mappings.set(mapping.providerAccountId, mapping.accountId);
  }
  const ledger = new Map<string, Transaction>();
  for (const transaction of input.transactions) {
    if (ledger.has(transaction.id)) review();
    ledger.set(transaction.id, { ...transaction });
  }
  const sources = new Map<string, SourceRecord>();
  const owned = new Set<string>();
  for (const source of input.sources) {
    const id = key(source.providerAccountId, source.providerTransactionId);
    if (!source.providerTransactionId || sources.has(id) ||
        source.last.providerAccountId !== source.providerAccountId ||
        source.last.providerTransactionId !== source.providerTransactionId ||
        (source.ledgerId !== null && owned.has(source.ledgerId))) review();
    if (source.ledgerId !== null) owned.add(source.ledgerId);
    sources.set(id, { ...source, last: { ...source.last } });
  }
  function unchangedPosting(row: Transaction, source: SourceRecord, account: string) {
    if (row.amountMinor !== source.last.signedMinor || row.date !== source.last.date ||
        row.account !== account || row.affectsBalance !== false || row.transferId) review();
  }
  const unique = new Map<string, ExternalTransaction>();
  for (const incoming of [...input.batch.added, ...input.batch.modified]) {
    const id = key(incoming.providerAccountId, incoming.providerTransactionId || "");
    const prior = unique.get(id);
    if (prior && !equivalent(prior, incoming)) review();
    unique.set(id, incoming);
  }
  for (const removed of input.batch.removed) {
    if (unique.has(key(removed.providerAccountId, removed.providerTransactionId))) review();
  }
  for (const incoming of unique.values()) {
    const account = mappings.get(incoming.providerAccountId);
    if (!account) continue;
    if (!incoming.providerTransactionId || incoming.currency !== "GBP" ||
        !/^-?(?:0|[1-9]\d*)$/.test(incoming.signedMinor) || incoming.signedMinor.length > 20 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(incoming.date) ||
        !Number.isFinite(Date.parse(incoming.date + "T12:00:00Z")) ||
        new Date(incoming.date + "T12:00:00Z").toISOString().slice(0, 10) !== incoming.date ||
        typeof incoming.description !== "string" || incoming.description.length > 2048 ||
        !["booked", "pending"].includes(incoming.status)) review();
    const id = key(incoming.providerAccountId, incoming.providerTransactionId);
    let source = sources.get(id);
    // A missing owned ledger row means the user deleted it. Preserve its tombstone.
    if (source && (source.status === "removed" || (source.ledgerId !== null && !ledger.has(source.ledgerId)))) {
      if (!equivalent(source.last, incoming)) review();
      continue;
    }
    if (incoming.status === "pending") {
      if (source?.ledgerId) review();
      sources.set(id, { providerAccountId: incoming.providerAccountId,
        providerTransactionId: incoming.providerTransactionId, ledgerId: null, status: "pending", last: { ...incoming } });
      continue;
    }
    if (!source && incoming.pendingTransactionId) {
      const pendingKey = key(incoming.providerAccountId, incoming.pendingTransactionId);
      const prior = sources.get(pendingKey);
      if (prior && prior.status !== "removed") {
        // Retain any existing booked metadata if a provider explicitly replaces its ID.
        source = { ...prior, providerTransactionId: incoming.providerTransactionId };
        sources.set(pendingKey, { ...prior, status: "removed", ledgerId: null });
        if (source.ledgerId && !ledger.has(source.ledgerId)) review();
      }
    }
    const existing = source?.ledgerId ? ledger.get(source.ledgerId) : undefined;
    let ledgerId: string;
    if (existing && source) {
      unchangedPosting(existing, source, account);
      ledgerId = existing.id;
      ledger.set(ledgerId, { ...existing, name: existing.name === source.last.description.slice(0, 80) ? incoming.description.slice(0, 80) : existing.name,
        amountMinor: incoming.signedMinor, date: incoming.date, affectsBalance: false });
    } else {
      // Never silently merge a manual or previously imported record by fuzzy identity.
      if ([...ledger.values()].some((row) => row.account === account && row.date === incoming.date &&
          row.amountMinor === incoming.signedMinor && nameKey(row.name) === nameKey(incoming.description.slice(0,80)) && !owned.has(row.id))) review();
      ledgerId = randomUUID();
      if (ledger.has(ledgerId)) review();
      ledger.set(ledgerId, { id: ledgerId, name: incoming.description.slice(0, 80), date: incoming.date,
        amountMinor: incoming.signedMinor, account, tagId: "uncategorised", notes: "", affectsBalance: false });
      owned.add(ledgerId);
    }
    sources.set(id, { providerAccountId: incoming.providerAccountId, providerTransactionId: incoming.providerTransactionId,
      ledgerId, status: "booked", last: { ...incoming } });
  }
  for (const removed of input.batch.removed) {
    const account = mappings.get(removed.providerAccountId);
    if (!account) continue;
    if (!removed.providerTransactionId) review();
    const id = key(removed.providerAccountId, removed.providerTransactionId);
    const source = sources.get(id);
    if (!source) continue;
    const row = source.ledgerId ? ledger.get(source.ledgerId) : undefined;
    if (row) { unchangedPosting(row, source, account); ledger.delete(row.id); }
    sources.set(id, { ...source, status: "removed", ...(row ? { archived: { ...row } } : {}) });
  }
  if (ledger.size > limit || sources.size > limit) review();
  const resultSources = [...sources.values()];
  return { transactions: [...ledger.values()], sources: resultSources,
    pending: resultSources.filter((source) => source.status === "pending" && mappings.has(source.providerAccountId)).length };
}
