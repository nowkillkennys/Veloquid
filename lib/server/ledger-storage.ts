import type { PoolClient } from "pg";
import { open, seal } from "./encryption";
export interface BalanceSnapshot {
  date: string;
  totalMinor: string;
}
export interface Transaction {
  id: string;
  name: string;
  date: string;
  amountMinor: string;
  account: string | null;
  tagId: string;
  notes: string;
  affectsBalance: boolean;
  excludeFromReports?: boolean;
  transferId?: string;
  manualTag?: boolean;
  tagRuleId?: string;
  bankMovement?: {kind:"pot_transfer";potName:string;potAccountId?:string};
}
const context = (owner: string, version: number) =>
  `veloquid:ledger:v1:${owner}:${version}`;
export async function loadLedger(c: PoolClient, owner: string) {
  const row = (
    await c.query("SELECT payload,version FROM ledger_sets WHERE user_id=$1", [
      owner,
    ])
  ).rows[0];
  return row
    ? {
        version: row.version as number,
        ...open<{ transactions: Transaction[]; snapshots?: BalanceSnapshot[] }>(
          row.payload,
          context(owner, row.version),
        ),
      }
    : { version: 0, transactions: [] as Transaction[] };
}
export async function storeLedger(
  c: PoolClient,
  owner: string,
  version: number,
  transactions: Transaction[],
  snapshots?: BalanceSnapshot[],
) {
  snapshots ??= (await loadLedger(c, owner)).snapshots || [];
  const next = version + 1;
  await c.query(
    "INSERT INTO ledger_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version",
    [
      owner,
      JSON.stringify(seal({ transactions, snapshots }, context(owner, next))),
      next,
    ],
  );
  return next;
}
export async function detachLedgerTags(
  c: PoolClient,
  owner: string,
  removed: Set<string>,
) {
  if (!removed.size) return;
  const data = await loadLedger(c, owner);
  if (data.transactions.some((t) => removed.has(t.tagId)))
    await storeLedger(
      c,
      owner,
      data.version,
      data.transactions.map((t) =>
        removed.has(t.tagId) ? { ...t, tagId: "uncategorised",manualTag:true,tagRuleId:undefined } : t,
      ),
    );
}
export async function detachLedgerAccount(
  c: PoolClient,
  owner: string,
  id: string,
) {
  const data = await loadLedger(c, owner);
  if (data.transactions.some((t) => t.account === id))
    await storeLedger(
      c,
      owner,
      data.version,
      data.transactions.map((t) =>
        t.account === id ? { ...t, account: null } : t,
      ),
    );
}
