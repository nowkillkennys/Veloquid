import type { LedgerTx } from "./types";
export interface RecurringItem { name: string; amountMinor: string; frequency: "Monthly" | "Fortnightly" | "Weekly"; gapDays: number; next: string; account: string | null; count: number; direction: "in" | "out" }
export const normalName = (v: string) => v.normalize("NFKC").toLocaleLowerCase("en-GB").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
export function merchantOf(name: string): string {
  const words = name.trim().split(/\s+/);
  while (words.length > 1 && /^(gbr|gb|uk|[\d#*\/-]+)$/i.test(words.at(-1)!)) words.pop();
  return words.join(" ").slice(0, 80);
}
const day = (d: string) => Date.parse(d + "T12:00:00Z") / 86400000;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function detectRecurring(transactions: LedgerTx[], plannedNames: string[]): RecurringItem[] {
  const groups = new Map<string, { merchant: string; rows: LedgerTx[] }>();
  for (const t of transactions) {
    const amount = Number(t.amountMinor);
    if (t.transferId || t.bankMovement || t.excludeFromReports || !amount) continue;
    const merchant = merchantOf(t.name);
    if (merchant.length < 2) continue;
    const key = normalName(merchant) + (amount < 0 ? "|out" : "|in");
    const g = groups.get(key) ?? { merchant, rows: [] };
    g.rows.push(t); groups.set(key, g);
  }
  const planned = new Set(plannedNames.map(normalName)), out: RecurringItem[] = [];
  for (const g of groups.values()) {
    const rows = g.rows.sort((a, b) => a.date.localeCompare(b.date)), dates = [...new Set(rows.map((r) => r.date))];
    if (dates.length < 2) continue;
    const gaps = dates.slice(1).map((d, i) => day(d) - day(dates[i])), gap = median(gaps);
    let frequency: RecurringItem["frequency"] | null = null;
    if (gap >= 26 && gap <= 35 && gaps.every((x) => x >= 20 && x <= 40)) frequency = "Monthly";
    else if (gap >= 13 && gap <= 15 && gaps.every((x) => x >= 12 && x <= 16)) frequency = "Fortnightly";
    else if (dates.length >= 3 && gap >= 6 && gap <= 8 && gaps.every((x) => x >= 5 && x <= 9)) frequency = "Weekly";
    if (!frequency) continue;
    const amounts = rows.map((r) => Math.abs(Number(r.amountMinor))), typical = median(amounts);
    if (Math.max(...amounts) > typical * 1.25 || Math.min(...amounts) < typical * 0.75) continue;
    if (planned.has(normalName(g.merchant))) continue;
    const last = rows.at(-1)!, next = new Date((day(last.date) + gap) * 86400000).toISOString().slice(0, 10);
    const outgoing = Number(last.amountMinor) < 0;
    out.push({ name: g.merchant.slice(0, 60), amountMinor: String(Math.round(outgoing ? -typical : typical)), frequency, gapDays: gap, next, account: last.account, count: dates.length, direction: outgoing ? "out" : "in" });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next));
}
