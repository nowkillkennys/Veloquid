import { addDays } from "../home/bills";

export type PaydayFrequency = "weekly" | "fourweekly" | "monthly" | "lastworkingday";
export const PAYDAY_FREQUENCIES: readonly { value: PaydayFrequency; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "fourweekly", label: "Every four weeks" },
  { value: "monthly", label: "Monthly, on the same day" },
  { value: "lastworkingday", label: "Last working day of the month" },
];
export interface Payday { mode: "auto" | "manual"; next: string; frequency: PaydayFrequency }
export const AUTO_PAYDAY: Payday = { mode: "auto", next: "", frequency: "monthly" };

const dow = (d: string) => new Date(d + "T12:00:00Z").getUTCDay();
const pad = (n: number) => String(n).padStart(2, "0");
const monthLast = (y: number, m: number) => new Date(Date.UTC(y, m, 0, 12)).getUTCDate(); // m is 1-based
/** Last Monday–Friday of the month (weekends only; no bank-holiday list). */
export function lastWorkingDay(y: number, m: number): string {
  let d = `${y}-${pad(m)}-${pad(monthLast(y, m))}`;
  while (dow(d) === 0 || dow(d) === 6) d = addDays(d, -1);
  return d;
}
/** Same day-of-month `n` months on, clamped to the last valid day. */
function monthsOn(anchor: string, n: number): string {
  const [y, m, d] = anchor.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  const ty = t.getUTCFullYear(), tm = t.getUTCMonth() + 1;
  return `${ty}-${pad(tm)}-${pad(Math.min(d, monthLast(ty, tm)))}`;
}
/** First payday on or after `today` from a manual setting; a past `next` rolls forward by the frequency. */
export function manualPayday(setting: Payday, today: string, after: "today" | "tomorrow" = "today"): string | null {
  if (setting.mode !== "manual" || !/^\d{4}-\d{2}-\d{2}$/.test(setting.next)) return null;
  const min = after === "tomorrow" ? addDays(today, 1) : today;
  if (setting.frequency === "weekly" || setting.frequency === "fourweekly") {
    const step = setting.frequency === "weekly" ? 7 : 28;
    if (setting.next >= min) return setting.next;
    const days = Math.round((Date.parse(min + "T12:00:00Z") - Date.parse(setting.next + "T12:00:00Z")) / 86400000);
    return addDays(setting.next, Math.ceil(days / step) * step);
  }
  if (setting.frequency === "monthly") {
    let n = 0, date = setting.next;
    while (date < min && n < 1200) date = monthsOn(setting.next, ++n);
    return date;
  }
  let y = Number(min.slice(0, 4)), m = Number(min.slice(5, 7));
  for (let i = 0; i < 3; i++) {
    const d = lastWorkingDay(y, m);
    if (d >= min) return d;
    if (++m > 12) { m = 1; y++; }
  }
  return null;
}
/** Payday used by Bills and Home: the manual setting when set, otherwise the detected one. */
export function effectivePayday<T extends { date: string; name: string; source: string }>(detected: T | null, setting: Payday | null, today: string, after: "today" | "tomorrow" = "today"): { date: string; name: string; source: string } | null {
  const manual = setting ? manualPayday(setting, today, after) : null;
  return manual ? { date: manual, name: "Your payday", source: "manual" } : detected;
}
