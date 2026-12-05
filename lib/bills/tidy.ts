// Pure helpers for the tidy Bills screens. Money stays in BigInt pence throughout.
import type { PlannerEvent } from "../home/types";
import { cadenceText } from "../home/tidy";
import { formatMinor } from "../home/money";

const dayMonth = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const monthOf = (d: string, today: string) => new Date(d.slice(0, 7) + "-01T12:00:00Z").toLocaleDateString("en-GB", d.slice(0, 4) === today.slice(0, 4) ? { month: "long", timeZone: "UTC" } : { month: "long", year: "numeric", timeZone: "UTC" });

/** "£55.38 of bills before payday on 26 December", or "in the next 30 days" without a payday. */
export function billsTotalText(dueMinor: bigint, count: number, payday: string | null): string {
  const when = payday ? `before payday on ${dayMonth(payday)}` : "in the next 30 days";
  return count === 0 ? `No bills due ${when}` : `${formatMinor(dueMinor)} of bills ${when}`;
}

/** "Payday 26 December, from ACME PAYROLL" (detected or planned) or "…, set by you". */
export function paydayText(p: { date: string; name: string; source: string }): string {
  return `Payday ${dayMonth(p.date)}, ${p.source === "manual" ? "set by you" : `from ${p.name}`}`;
}

/** Second line of a bill row: state first (paid, overdue), then cadence, then account. */
export function billDetail(e: PlannerEvent, today: string, accountName: string | undefined): { text: string; tone: "muted" | "danger" } {
  const overdue = !e.paid && e.date < today, cadence = cadenceText(e);
  // Every row starts with its own date, so repeated weekly/monthly rows can be told apart ("Fri 12 Dec, every week").
  const when = new Date(e.date.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const lc = (v: string) => v.charAt(0).toLowerCase() + v.slice(1);
  const repeats = !/^Once\b/.test(cadence);
  const how = lc(cadence.split(",")[0]); // "every week", "every 2 weeks", "every month", "every year"
  const dated = repeats ? `${when}, ${how}` : cadence;
  const lead = overdue ? `Overdue since ${dayMonth(e.date)}${repeats ? `, ${how}` : ""}` : e.paid ? `Paid, ${repeats ? dated : lc(dated)}` : dated;
  return { text: `${lead}, ${accountName ?? "account removed, edit to choose another"}`, tone: overdue ? "danger" : "muted" };
}

export interface BillGroup { key: string; heading: string; rows: PlannerEvent[]; outMinor: bigint }
/** "Before payday" (everything earlier than payday, including overdue), then one group per month.
 *  Without a payday every row is grouped by month. `outMinor` is the unpaid outgoing total, positive. */
export function billGroups(events: PlannerEvent[], today: string, payday: string | null): BillGroup[] {
  const groups: BillGroup[] = [];
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))) {
    const before = payday !== null && e.date < payday;
    const key = before ? "before" : e.date.slice(0, 7);
    let g = groups.find((x) => x.key === key);
    if (!g) { g = { key, heading: before ? "Before payday" : monthOf(e.date, today), rows: [], outMinor: 0n }; groups.push(g); }
    g.rows.push(e);
    const v = BigInt(e.amountMinor);
    if (!e.paid && v < 0n) g.outMinor -= v;
  }
  return groups;
}

/** Cadence for a detected repeating payment: fortnightly reads "Every 2 weeks, Friday". */
export function suggestionCadence(item: { frequency: "Monthly" | "Fortnightly" | "Weekly"; next: string }): string {
  return item.frequency === "Fortnightly" ? cadenceText({ date: item.next, frequency: "Weekly", interval: 2 }) : cadenceText({ date: item.next, frequency: item.frequency });
}
