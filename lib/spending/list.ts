import type { LedgerTx, TagLike } from "../home/types";
import { categoryOf } from "../home/spending";
import { sumMinor } from "../home/money";

/** Shifts a "YYYY-MM" month by n months (negative goes back). */
export function shiftMonth(month: string, n: number): string {
  const [year, mon] = month.split("-").map(Number);
  const index = year * 12 + (mon - 1) + n;
  const y = Math.floor(index / 12), m = (index % 12) + 1;
  return `${y}-${String(m).padStart(2, "0")}`;
}

/** "2026-12" → "December 2026". */
export function monthLabel(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export interface ListFilter { search?: string; category?: string; accountId?: string; direction?: "all" | "in" | "out" }
export interface ListRow { id: string; name: string; date: string; amountMinor: string; category: string; accountName?: string; tags: ("Transfer" | "Not in reports" | "Pot")[] }
export interface DayGroup { date: string; label: string; rows: ListRow[]; netMinor: bigint }

function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function rowTags(t: LedgerTx): ListRow["tags"] {
  const tags: ListRow["tags"] = [];
  if (t.transferId) tags.push("Transfer");
  if (t.excludeFromReports) tags.push("Not in reports");
  if (t.bankMovement) tags.push("Pot");
  return tags;
}

/** Month transactions grouped by day (newest day first, newest entry first within a day). */
export function monthRows(input: {
  transactions: LedgerTx[];
  tags: Map<string, TagLike>;
  accounts: { id: string; name: string }[];
  month: string;
  filter?: ListFilter;
}): DayGroup[] {
  const { transactions, tags, accounts, month, filter = {} } = input;
  const search = filter.search?.trim().toLowerCase() ?? "";
  const direction = filter.direction ?? "all";
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));

  const kept: ListRow[] = [];
  for (const t of [...transactions].reverse()) {
    if (!t.date.startsWith(month)) continue;
    const category = categoryOf(t, tags);
    if (search && !`${t.name} ${category}`.toLowerCase().includes(search)) continue;
    if (filter.category !== undefined && category !== filter.category) continue;
    if (filter.accountId !== undefined && t.account !== filter.accountId) continue;
    const amount = BigInt(t.amountMinor);
    if (direction === "in" && !(amount > 0n)) continue;
    if (direction === "out" && !(amount < 0n)) continue;
    const accountName = t.account !== null ? accountNames.get(t.account) : undefined;
    kept.push({ id: t.id, name: t.name, date: t.date, amountMinor: t.amountMinor, category, ...(accountName !== undefined ? { accountName } : {}), tags: rowTags(t) });
  }

  const byDate = new Map<string, ListRow[]>();
  for (const row of kept) {
    const list = byDate.get(row.date);
    if (list) list.push(row);
    else byDate.set(row.date, [row]);
  }

  return [...byDate.keys()]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map((date) => {
      const rows = byDate.get(date)!;
      return { date, label: dayLabel(date), rows, netMinor: sumMinor(rows.map((r) => r.amountMinor)) };
    });
}

/** An account's transactions, newest first by date (later-stored entries first within a day). */
export function accountTransactions(transactions: LedgerTx[], accountId: string, limit?: number): LedgerTx[] {
  const rows = transactions.filter((t) => t.account === accountId).reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return limit === undefined ? rows : rows.slice(0, Math.max(0, limit));
}
