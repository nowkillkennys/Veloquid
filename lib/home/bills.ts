import type { HomeAccount, PlannerEvent } from "./types";
import type { RecurringItem } from "./recurring";
import { sumMinor } from "./money";
const DAY = 86400000, at = (d: string) => Date.parse(d + "T12:00:00Z");
export const addDays = (date: string, n: number) => new Date(at(date) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY);
export function nextPayday(input: { today: string; events: PlannerEvent[]; recurring: RecurringItem[]; after?: "today" | "tomorrow" }) {
  const min = input.after === "tomorrow" ? addDays(input.today, 1) : input.today;
  const options: { date: string; name: string; source: "planner" | "detected" }[] = [];
  for (const e of input.events) if (!e.paid && BigInt(e.amountMinor) > 0n && e.date >= min) options.push({ date: e.date, name: e.name, source: "planner" });
  for (const r of input.recurring) {
    if (r.direction !== "in") continue;
    let date = r.next, guard = 0;
    while (date < min && guard++ < 60) date = addDays(date, Math.max(1, Math.round(r.gapDays)));
    if (date < min) continue;
    options.push({ date, name: r.name, source: "detected" });
  }
  options.sort((a, b) => a.date.localeCompare(b.date) || (a.source === "planner" ? -1 : 1));
  return options[0] ?? null;
}
export function upcomingBills(events: PlannerEvent[], today: string, limit: number): PlannerEvent[] {
  return events.filter((e) => !e.paid && BigInt(e.amountMinor) < 0n)
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}
export function balanceAfterBills(input: { accounts: HomeAccount[]; events: PlannerEvent[]; today: string; until: string }) {
  const current = input.accounts.filter((a) => a.kind === "current" && a.included !== false && !a.parentAccountId);
  const ids = new Set(current.map((a) => a.id));
  const bills = input.events.filter((e) => !e.paid && BigInt(e.amountMinor) < 0n && e.date < input.until && (e.account === null || ids.has(e.account)));
  const availableMinor = sumMinor(current.map((a) => a.signedMinor)), billsMinor = sumMinor(bills.map((e) => e.amountMinor));
  return { availableMinor, billsMinor, afterMinor: availableMinor + billsMinor, billsCount: bills.length, overdueCount: bills.filter((e) => e.date < input.today).length };
}
