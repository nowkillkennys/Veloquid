import type { LedgerTx, TagLike } from "./types";
import { categoryOf } from "./spending";
import { shiftMonth } from "../spending/list";

const NOT_REFUND = new Set(["Income", "Uncategorised", "Pot transfer"]);
/** Quick View's "Average Spend": net outgoing (refunds into spending tags reduce it) for the six calendar months ending `month`,
 * transfers and excluded rows ignored, and the mean over those six months. Missing months are not estimated. */
export function sixMonthSpend(transactions: LedgerTx[], tags: Map<string, TagLike>, month: string) {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const totals = new Map(months.map((m) => [m, 0n]));
  for (const t of transactions) {
    const m = t.date.slice(0, 7);
    if (!totals.has(m) || t.transferId || t.excludeFromReports) continue;
    const amount = BigInt(t.amountMinor);
    if (amount < 0n || (amount > 0n && !NOT_REFUND.has(categoryOf(t, tags)))) totals.set(m, totals.get(m)! - amount);
  }
  const values = months.map((m) => ({ month: m, minor: totals.get(m)! }));
  return { months: values, meanMinor: values.reduce((s, v) => s + v.minor, 0n) / 6n };
}
