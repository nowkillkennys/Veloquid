import type { HomeData } from "@/lib/home/types";
import { formatMinor } from "@/lib/home/money";
import { spendingForMonth, tagMap, uncategorisedCount } from "@/lib/home/spending";
import { detectRecurring } from "@/lib/home/recurring";
import { daysBetween, nextPayday, upcomingBills } from "@/lib/home/bills";
import { effectivePayday } from "@/lib/bills/payday";
import { groupAccounts } from "@/lib/accounts/groups";

export interface Highlight { label: string; value: string; tone?: "danger" }
export type PeekHighlights = Record<"accounts" | "spending" | "bills", Highlight[]>;
const shortDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function peekHighlights(data: HomeData, today: string): PeekHighlights {
  const accounts: Highlight[] = [], spending: Highlight[] = [], bills: Highlight[] = [];
  const groups = groupAccounts(data.accounts);
  const top = groups.current.reduce<(typeof groups.current)[number] | null>((best, g) => (!best || BigInt(g.account.signedMinor) > BigInt(best.account.signedMinor) ? g : best), null);
  if (top) accounts.push({ label: `${top.account.name}${top.pots.length ? ` · +${top.pots.length} pot${top.pots.length === 1 ? "" : "s"}` : ""}`, value: formatMinor(top.account.signedMinor) });
  const debt = groups.debts.filter((d) => BigInt(d.signedMinor) < 0n).reduce<(typeof groups.debts)[number] | null>((best, d) => (!best || BigInt(d.signedMinor) < BigInt(best.signedMinor) ? d : best), null);
  if (debt) accounts.push({ label: `${debt.name} owed${debt.paymentMinor ? ` · min ${formatMinor(debt.paymentMinor)}` : ""}`, value: formatMinor(debt.signedMinor) });

  const toSort = uncategorisedCount(data.transactions);
  if (toSort > 0) spending.push({ label: "To sort", value: String(toSort) });
  const month = spendingForMonth({ transactions: data.transactions, tags: tagMap(data.customTags), dashboardTagIds: data.dashboardTagIds, month: today.slice(0, 7) });
  spending.push({ label: "Spent this month", value: formatMinor(month.totalMinor) });

  const next = upcomingBills(data.events, today, 1)[0];
  if (next) bills.push({ label: `Next: ${next.name} · ${shortDate(next.date)}`, value: formatMinor(next.amountMinor), ...(next.date < today ? { tone: "danger" as const } : {}) });
  const recurring = detectRecurring(data.transactions, data.events.map((e) => e.name));
  const pay = effectivePayday(nextPayday({ today, events: data.events, recurring }), data.payday ?? null, today);
  if (pay) { const n = daysBetween(today, pay.date); bills.push({ label: `Payday · ${pay.name}`, value: n === 0 ? "today" : `in ${n} day${n === 1 ? "" : "s"}` }); }
  return { accounts: accounts.slice(0, 2), spending: spending.slice(0, 2), bills: bills.slice(0, 2) };
}
