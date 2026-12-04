import type { HomeAccount } from "@/lib/home/types";
import { sumMinor } from "@/lib/home/money";
const DEBT = new Set(["credit_card", "catalogue", "loan", "mortgage"]);
export const isDebtKind = (kind: string) => DEBT.has(kind);
export interface CurrentGroup { account: HomeAccount; pots: HomeAccount[]; potsMinor: bigint }
export function groupAccounts(accounts: HomeAccount[]) {
  const ids = new Set(accounts.map((a) => a.id));
  const isPot = (a: HomeAccount) => !!a.parentAccountId && ids.has(a.parentAccountId);
  const current: CurrentGroup[] = [], savings: HomeAccount[] = [], debts: HomeAccount[] = [], other: HomeAccount[] = [];
  for (const a of accounts) {
    if (isPot(a)) continue;
    if (a.kind === "current") {
      const pots = accounts.filter((p) => p.parentAccountId === a.id);
      current.push({ account: a, pots, potsMinor: sumMinor(pots.map((p) => p.signedMinor)) });
    } else if (a.kind === "savings" || a.parentAccountId) savings.push(a);
    else if (isDebtKind(a.kind)) debts.push(a);
    else other.push(a);
  }
  // Pots whose parent is not a current account still need a home.
  for (const a of accounts) if (isPot(a) && !current.some((c) => c.account.id === a.parentAccountId)) savings.push(a);
  return { current, savings, debts, other };
}
export function accountTotals(accounts: HomeAccount[]) {
  const included = accounts.filter((a) => a.included !== false);
  const positiveMinor = sumMinor(included.filter((a) => BigInt(a.signedMinor) > 0n).map((a) => a.signedMinor));
  const negativeMinor = sumMinor(included.filter((a) => BigInt(a.signedMinor) < 0n).map((a) => a.signedMinor));
  return { positiveMinor, negativeMinor, netMinor: positiveMinor + negativeMinor };
}
