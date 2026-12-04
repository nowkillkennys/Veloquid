import type { LedgerTx, TagLike } from "../home/types";
import { categoryOf } from "../home/spending";
import { shiftMonth } from "./list";

export const GROUPINGS = ["Monthly", "Quarterly", "Half-yearly", "Yearly"] as const;
export type Grouping = (typeof GROUPINGS)[number];
export const SPAN: Record<Grouping, number> = { Monthly: 1, Quarterly: 3, "Half-yearly": 6, Yearly: 12 };
export const isGrouping = (v: unknown): v is Grouping => typeof v === "string" && (GROUPINGS as readonly string[]).includes(v);

// Same classification as lib/home/spending.ts: money back into a spending category reduces it.
const NOT_REFUND = new Set(["Income", "Uncategorised", "Pot transfer"]);
const POT = "Pot transfer";

export interface CategoryRow { name: string; minor: bigint; color: string; count: number; permille: number }
export interface MerchantRow { name: string; minor: bigint; count: number }
export interface Report {
  startMonth: string; endMonth: string; rowCount: number;
  inMinor: bigint; outMinor: bigint; netMinor: bigint; refundsMinor: bigint;
  categories: CategoryRow[]; merchants: MerchantRow[]; frequency: MerchantRow[];
}
const desc = (a: bigint, b: bigint) => (b > a ? 1 : b < a ? -1 : 0);

/**
 * Report for the `span` months ending at `month`. Transfers and report-excluded entries are left out, as are
 * pot movements (own money moving between pots). Out = outgoing minus refunds into spending categories (the
 * Home rule); In = other money received. Merchants are gross outgoing by exact description (legacy).
 */
export function buildReport(input: { transactions: LedgerTx[]; tags: Map<string, TagLike>; month: string; span: number }): Report {
  const startMonth = shiftMonth(input.month, 1 - input.span), endMonth = input.month;
  const colour = new Map([...input.tags.values()].map((t) => [t.name, t.color ?? "#999999"]));
  const cats = new Map<string, { minor: bigint; count: number }>();
  const merchants = new Map<string, { minor: bigint; count: number }>();
  let inMinor = 0n, refundsMinor = 0n, rowCount = 0;
  for (const t of input.transactions) {
    const m = t.date.slice(0, 7);
    if (m < startMonth || m > endMonth || t.transferId || t.excludeFromReports) continue;
    const category = categoryOf(t, input.tags);
    if (category === POT) continue;
    rowCount++;
    const amount = BigInt(t.amountMinor);
    if (amount < 0n) {
      const c = cats.get(category) ?? { minor: 0n, count: 0 };
      c.minor -= amount; c.count++; cats.set(category, c);
      const g = merchants.get(t.name) ?? { minor: 0n, count: 0 };
      g.minor -= amount; g.count++; merchants.set(t.name, g);
    } else if (amount > 0n) {
      if (NOT_REFUND.has(category)) inMinor += amount;
      else {
        refundsMinor += amount;
        const c = cats.get(category) ?? { minor: 0n, count: 0 };
        c.minor -= amount; cats.set(category, c);
      }
    }
  }
  const kept = [...cats].filter(([, v]) => v.minor > 0n);
  const outMinor = kept.reduce((s, [, v]) => s + v.minor, 0n);
  const categories = kept
    .map(([name, v]) => ({ name, minor: v.minor, count: v.count, color: colour.get(name) ?? "#999999", permille: outMinor > 0n ? Number((v.minor * 1000n) / outMinor) : 0 }))
    .sort((a, b) => desc(a.minor, b.minor) || a.name.localeCompare(b.name));
  const rows = [...merchants].map(([name, v]) => ({ name, ...v }));
  const merchantRows = [...rows].sort((a, b) => desc(a.minor, b.minor) || a.name.localeCompare(b.name)).slice(0, 10);
  const frequency = [...rows].sort((a, b) => b.count - a.count || desc(a.minor, b.minor) || a.name.localeCompare(b.name)).slice(0, 10);
  return { startMonth, endMonth, rowCount, inMinor, outMinor, netMinor: inMinor - outMinor, refundsMinor, categories, merchants: merchantRows, frequency };
}
