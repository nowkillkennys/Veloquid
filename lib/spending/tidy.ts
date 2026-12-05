// Pure helpers for the tidy Spending area. Money stays in BigInt pence throughout.
import { formatMinor } from "../home/money";
import { wholePounds } from "../home/tidy";

const monthName = (m: string) => new Date(m + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const prev = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };
const abs = (v: bigint) => (v < 0n ? -v : v);

/** "Spent £406.74 in December, £1,729 less than November." The difference is in whole pounds unless it is under £1. */
export function monthSummary(month: string, spentMinor: bigint, previousMinor: bigint): string {
  const diff = spentMinor - previousMinor, last = monthName(prev(month));
  const head = `Spent ${formatMinor(spentMinor)} in ${monthName(month)}`;
  if (diff === 0n) return `${head}, the same as ${last}.`;
  const size = abs(diff) < 100n ? formatMinor(abs(diff)) : wholePounds(abs(diff));
  return `${head}, ${size} ${diff < 0n ? "less" : "more"} than ${last}.`;
}

export type BarTone = "ok" | "near" | "over";
/** Budget bar colour: under 80 % used is fine, 80–100 % is close, over the target is over. */
export function budgetTone(spentMinor: bigint, limitMinor: bigint): BarTone {
  if (spentMinor > limitMinor) return "over";
  if (limitMinor > 0n && spentMinor * 100n >= limitMinor * 80n) return "near";
  return "ok";
}
export const toneColour: Record<BarTone, string> = { ok: "var(--money-in)", near: "var(--accent)", over: "var(--danger)" };

/** "£183.20 remaining" or "£12.40 over". */
export function remainingText(remainingMinor: bigint): string {
  return remainingMinor < 0n ? `${formatMinor(-remainingMinor)} over` : `${formatMinor(remainingMinor)} remaining`;
}

/** "£2,071.60 a month on average over six months". */
export function sixMonthAverageText(meanMinor: bigint): string {
  return `${formatMinor(meanMinor)} a month on average over six months`;
}

/** Budget period [start, end) as the last included day: "1–31 December", "29 November – 28 December", "29 December 2026 – 25 January 2027". */
export function periodText(start: string, endExclusive: string): string {
  const d = new Date(endExclusive + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1);
  const end = d.toISOString().slice(0, 10);
  const part = (v: string, o: Intl.DateTimeFormatOptions) => new Date(v + "T12:00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  if (start.slice(0, 4) !== end.slice(0, 4)) return `${part(start, { day: "numeric", month: "long", year: "numeric" })} – ${part(end, { day: "numeric", month: "long", year: "numeric" })}`;
  if (start.slice(0, 7) !== end.slice(0, 7)) return `${part(start, { day: "numeric", month: "long" })} – ${part(end, { day: "numeric", month: "long" })}`;
  if (start === end) return part(start, { day: "numeric", month: "long" });
  return `${Number(start.slice(8))}–${part(end, { day: "numeric", month: "long" })}`;
}

/** "+£12.00" for money in, "−£4.50" for money out. */
export function signedText(minor: bigint | string): string {
  const v = BigInt(minor);
  return v > 0n ? `+${formatMinor(v)}` : formatMinor(v);
}

/** Groups rows (already newest first) under day headings, keeping order. */
export function groupByDay<T extends { date: string }>(rows: T[], heading: (date: string) => string): { heading: string; date: string; rows: T[] }[] {
  const out: { heading: string; date: string; rows: T[] }[] = [];
  for (const r of rows) {
    const date = r.date.slice(0, 10), g = out.at(-1);
    if (g && g.date === date) g.rows.push(r); else out.push({ heading: heading(date), date, rows: [r] });
  }
  return out;
}
