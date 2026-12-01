import type { PoolClient } from "pg";
import { readAccountsWithin } from "./accounts";
import {
  loadLedger,
  storeLedger,
  type BalanceSnapshot,
} from "./ledger-storage";
export async function nextBalanceSnapshots(
  c: PoolClient,
  owner: string,
  previous: BalanceSnapshot[] = [],
) {
  const accounts = await readAccountsWithin(c, owner),
    date = new Date().toISOString().slice(0, 10),
    totalMinor = accounts
      .filter((a) => a.included !== false)
      .reduce((total, a) => total + BigInt(a.signedMinor), 0n)
      .toString();
  return [...previous.filter((row) => row.date !== date), { date, totalMinor }]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-1000);
}
export async function captureBalanceSnapshot(c: PoolClient, owner: string) {
  const current = await loadLedger(c, owner);
  await storeLedger(
    c,
    owner,
    current.version,
    current.transactions,
    await nextBalanceSnapshots(c, owner, current.snapshots),
  );
}
