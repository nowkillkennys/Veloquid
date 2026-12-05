// Pure helpers for the tidy Home screen. Money stays in BigInt pence throughout.
import type { HomeAccount, LedgerTx, PlannerEvent } from "./types";
import type { RecurringItem } from "./recurring";
import { merchantOf, normalName } from "./recurring";
import { addDays, daysBetween, nextPayday } from "./bills";
import { formatMinor } from "./money";
import { isDebtKind } from "../accounts/groups";
import { effectivePayday, type Payday } from "../bills/payday";

/** "£1,486.20" → { whole: "£1,486", pence: ".20" } so the pence can be dimmed. */
export function splitMoney(minor: bigint | string): { whole: string; pence: string } {
  const text = formatMinor(minor), dot = text.lastIndexOf(".");
  return { whole: text.slice(0, dot), pence: text.slice(dot) };
}

/** Whole pounds, rounded to the nearest pound, for compact labels: "£1,729", "−£5". */
export function wholePounds(minor: bigint): string {
  const abs = minor < 0n ? -minor : minor;
  return `${minor < 0n ? "−" : ""}£${((abs + 50n) / 100n).toLocaleString("en-GB")}`;
}

/** Whole pounds rounded DOWN, for money you can spend: never shows more than is there ("£1,740" for £1,740.55). */
export function floorPounds(minor: bigint): string {
  if (minor < 0n) return wholePounds(minor);
  return `£${(minor / 100n).toLocaleString("en-GB")}`;
}

/** Whole pounds (in pence) safe to spend per day until payday, or null when there is no payday ahead. */
export function perDayAllowance(afterMinor: bigint, today: string, payday: string | null | undefined): bigint | null {
  if (!payday) return null;
  const days = daysBetween(today, payday);
  if (days <= 0) return null;
  if (afterMinor <= 0n) return 0n;
  return (afterMinor / BigInt(days) / 100n) * 100n;
}

/** The line under the gauge: "£70 a day is safe to spend", "Less than £1 a day until payday", or null when nothing is left or there is no payday ahead (the covered/short headline says the rest). */
export function perDayText(afterMinor: bigint, today: string, payday: string | null | undefined): string | null {
  if (afterMinor <= 0n) return null;
  const perDay = perDayAllowance(afterMinor, today, payday);
  if (perDay === null) return null;
  if (perDay < 100n) return "Less than £1 a day until payday";
  return `${wholePounds(perDay)} a day is safe to spend`;
}

/** Most recent payday on or before today: the last income matching a detected recurring income, else a month before the next payday, else the 1st of this month. */
export function lastPayday(input: { today: string; transactions: LedgerTx[]; recurring: RecurringItem[]; nextPayday?: string | null }): string {
  const incomes = new Set(input.recurring.filter((r) => r.direction === "in").map((r) => normalName(r.name)));
  let best = "";
  for (const t of input.transactions) {
    const day = t.date.slice(0, 10); // Monzo rows carry a time; compare the date part only.
    if (day > input.today || BigInt(t.amountMinor) <= 0n || t.transferId || t.excludeFromReports) continue;
    if (incomes.has(normalName(merchantOf(t.name))) && day > best) best = day;
  }
  if (best) return best;
  if (input.nextPayday) {
    const [y, m, d] = input.nextPayday.split("-").map(Number), prev = new Date(Date.UTC(y, m - 2, 1, 12));
    const last = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 0, 12)).getUTCDate();
    const guess = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
    if (guess <= input.today) return guess;
  }
  return input.today.slice(0, 8) + "01";
}

export type GaugeTone = "ok" | "low" | "negative";
/** Safe-to-spend gauge: fraction left = after ÷ (after + spent since last payday), clamped 0..1. */
export function gaugeState(afterMinor: bigint, spentSinceMinor: bigint): { fraction: number; tone: GaugeTone } {
  if (afterMinor < 0n) return { fraction: 0, tone: "negative" };
  const spent = spentSinceMinor > 0n ? spentSinceMinor : 0n, whole = afterMinor + spent;
  const fraction = whole === 0n ? 0 : Number((afterMinor * 10000n) / whole) / 10000;
  return { fraction, tone: fraction <= 0.25 ? "low" : "ok" };
}
/** Number of lit segments out of `count`; any money left lights at least one. */
export function litSegments(fraction: number, count: number): number {
  if (!(fraction > 0)) return 0;
  return Math.max(1, Math.min(count, Math.round(fraction * count)));
}

export interface RingSlice { start: number; end: number; mid: number; fraction: number; icon: boolean }
/** Proportional ring slices in degrees (0 = top, clockwise). Sweeps sum to exactly 360; slices under 4 % get no icon. */
export function ringSlices(values: bigint[]): RingSlice[] {
  const positive = values.map((v) => (v > 0n ? v : 0n)), total = positive.reduce((a, b) => a + b, 0n);
  if (total === 0n) return values.map(() => ({ start: 0, end: 0, mid: 0, fraction: 0, icon: false }));
  let acc = 0n;
  return positive.map((v, i) => {
    const start = Number((acc * 3600000n) / total) / 10000;
    acc += v;
    const end = i === positive.length - 1 ? 360 : Number((acc * 3600000n) / total) / 10000;
    const fraction = Number((v * 10000n) / total) / 10000;
    return { start, end, mid: (start + end) / 2, fraction, icon: fraction >= 0.04 };
  });
}

export interface CalendarDay { date: string; day: number; spentMinor: bigint; billMinor: bigint; today: boolean; future: boolean; level: number }
/** A Monday-first month grid: leading blanks (null) then one entry per day. `level` 0..1 scales with spend. */
export function calendarMonth(input: { month: string; today: string; spend: Map<string, bigint>; events: PlannerEvent[] }): (CalendarDay | null)[] {
  const [y, m] = input.month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0, 12)).getUTCDate(), first = (new Date(Date.UTC(y, m - 1, 1, 12)).getUTCDay() + 6) % 7;
  const bills = new Map<string, bigint>();
  for (const e of input.events) {
    const amount = BigInt(e.amountMinor);
    if (e.paid || amount >= 0n || !e.date.startsWith(input.month) || e.date < input.today) continue;
    bills.set(e.date, (bills.get(e.date) ?? 0n) - amount);
  }
  let top = 0n;
  for (const [d, v] of input.spend) if (d.startsWith(input.month) && v > top) top = v;
  const out: (CalendarDay | null)[] = Array.from({ length: first }, () => null);
  for (let d = 1; d <= days; d++) {
    const date = `${input.month}-${String(d).padStart(2, "0")}`, raw = input.spend.get(date) ?? 0n, spentMinor = raw > 0n ? raw : 0n;
    out.push({ date, day: d, spentMinor, billMinor: bills.get(date) ?? 0n, today: date === input.today, future: date > input.today, level: top > 0n ? Number((spentMinor * 1000n) / top) / 1000 : 0 });
  }
  return out;
}

export interface CoverageGroup { payer: string | null; dueMinor: bigint; availableMinor: bigint; shortMinor: bigint }
export interface Coverage { dueMinor: bigint; count: number; payer: string | null; availableMinor: bigint; covered: boolean; shortMinor: bigint; shortOn: string[]; groups: CoverageGroup[] }
/** Bills due before payday, each checked against the account it is paid from; bills with no paying account count against the current accounts together. */
export function billsCoverage(input: { accounts: HomeAccount[]; events: PlannerEvent[]; today: string; until: string }): Coverage {
  const current = input.accounts.filter((a) => a.kind === "current" && a.included !== false && !a.parentAccountId);
  const ids = new Set(current.map((a) => a.id));
  const due = input.events.filter((e) => !e.paid && BigInt(e.amountMinor) < 0n && e.date < input.until && (e.account === null || ids.has(e.account)));
  const dueMinor = due.reduce((s, e) => s - BigInt(e.amountMinor), 0n);
  const totalMinor = current.reduce((s, a) => s + BigInt(a.signedMinor), 0n);
  const byPayer = new Map<string | null, bigint>();
  for (const e of due) byPayer.set(e.account, (byPayer.get(e.account) ?? 0n) - BigInt(e.amountMinor));
  const groups: CoverageGroup[] = [...byPayer].map(([id, minor]) => {
    const account = id === null ? null : current.find((a) => a.id === id) ?? null;
    const availableMinor = account ? BigInt(account.signedMinor) : totalMinor;
    return { payer: account?.name ?? null, dueMinor: minor, availableMinor, shortMinor: availableMinor >= minor ? 0n : minor - availableMinor };
  });
  const shortGroups = groups.filter((g) => g.shortMinor > 0n);
  const single = groups.length === 1 && groups[0].payer !== null ? groups[0] : null;
  return {
    dueMinor, count: due.length, payer: single?.payer ?? null, availableMinor: single ? single.availableMinor : totalMinor,
    covered: shortGroups.length === 0, shortMinor: shortGroups.reduce((s, g) => s + g.shortMinor, 0n),
    shortOn: shortGroups.map((g) => g.payer ?? "your current accounts"), groups,
  };
}

/** The window Home and Bills use for "before payday": the next payday after today (manual setting first), else 30 days. */
export function billsWindow(input: { today: string; events: PlannerEvent[]; recurring: RecurringItem[]; payday: Payday | null }) {
  const payday = effectivePayday(nextPayday({ today: input.today, events: input.events, recurring: input.recurring, after: "tomorrow" }), input.payday, input.today, "tomorrow");
  return { payday, until: payday?.date ?? addDays(input.today, 30) };
}

type CoverageInput = Pick<Coverage, "count" | "covered" | "payer" | "availableMinor" | "shortMinor"> & { shortOn?: string[] };
const listNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** One source for Home's headline, Home's "Coming up" line and the top of Bills, so they never disagree. */
export function coverageSummary(c: CoverageInput, hasPayday: boolean): { tone: "ok" | "short"; headline: string; line: string } {
  const before = hasPayday ? "before payday" : "in the next 30 days";
  if (c.count === 0) return { tone: "ok", headline: `Nothing due ${before}.`, line: `Nothing due ${before}` };
  if (c.covered) return { tone: "ok", headline: `Your bills ${before} are covered.`, line: `All covered by ${c.payer ?? "your current accounts"}, ${floorPounds(c.availableMinor)} available` };
  const on = c.shortOn?.length ? ` on ${listNames(c.shortOn)}` : "";
  const text = `Short by ${formatMinor(c.shortMinor)} ${before}${on}`;
  return { tone: "short", headline: `${text}.`, line: text };
}
/** The covered/short sentence under "Coming up" (Home) and at the top of Bills. */
export function coverageLine(c: CoverageInput, hasPayday: boolean): { tone: "ok" | "short"; text: string } {
  const s = coverageSummary(c, hasPayday);
  return { tone: s.tone, text: s.line };
}

const ordinal = (n: number) => { const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"); return `${n}${s}`; };
const dayMonth = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
/** "Every month, 15th", "Every 2 weeks, Friday", or the date for a one-off. */
export function cadenceText(e: Pick<PlannerEvent, "date" | "frequency" | "interval">): string {
  const n = e.interval && e.interval > 1 ? e.interval : 1, every = (unit: string) => (n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`);
  const date = new Date(e.date + "T12:00:00Z");
  switch (e.frequency) {
    case "Monthly": return `${every("month")}, ${ordinal(date.getUTCDate())}`;
    case "Weekly": return `${every("week")}, ${date.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })}`;
    case "Yearly": return `${every("year")}, ${dayMonth(e.date)}`;
    case "Daily": return every("day");
    default: return `Once, ${dayMonth(e.date)}`;
  }
}

const TILE = ["#c2410c", "#0f6fbf", "#2e7d57", "#7c3aed", "#b4235a", "#0e7490", "#a16207", "#4d5bd1", "#9d4edd", "#2a6f97"];
/** Initials and a stable colour for a merchant tile. */
export function merchantTile(name: string): { initials: string; color: string } {
  const words = merchantOf(name).replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 1)).toUpperCase();
  let h = 0;
  for (const ch of normalName(merchantOf(name))) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return { initials, color: TILE[h % TILE.length] };
}

/** Accounts shown as wallet cards: included, top-level (pots excluded), current → savings → other → debts. */
export function walletAccounts(accounts: HomeAccount[]): HomeAccount[] {
  const ids = new Set(accounts.map((a) => a.id));
  const rank = (a: HomeAccount) => (a.kind === "current" ? 0 : a.kind === "savings" ? 1 : isDebtKind(a.kind) ? 3 : 2);
  return accounts.filter((a) => a.included !== false && !(a.parentAccountId && ids.has(a.parentAccountId)))
    .map((a, i) => ({ a, i })).sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i).map((x) => x.a);
}
/** Kind line and displayed balance: money owed shows as a negative balance; only a card with money on it says "in credit". */
export function walletLine(a: HomeAccount, kindLabel: string): { line: string; minor: bigint } {
  const signed = BigInt(a.signedMinor);
  if (isDebtKind(a.kind) && signed > 0n) return { line: `${kindLabel}, in credit`, minor: signed };
  return { line: kindLabel, minor: signed };
}

/** Day heading for grouped recent rows. */
export function dayHeading(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}

/** Second line under an account name: only the parts the name doesn't already say, joined with commas.
 *  "Barclays current account" + Barclays + Current account -> "" ; "Bills" + Monzo + Savings pot -> "Monzo, savings pot". */
export function accountSubtitle(name: string, provider: string | null | undefined, kind: string, parentName?: string | null): string {
  const flat = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const n = ` ${flat(name)} `;
  const says = (v: string) => { const f = flat(v); return f.length > 0 && n.includes(` ${f} `); };
  const parts: string[] = [];
  if (provider && !says(provider)) parts.push(provider);
  if (kind && !says(kind)) parts.push(parts.length ? kind.charAt(0).toLowerCase() + kind.slice(1) : kind);
  if (parentName) parts.push(`pot of ${parentName}`);
  return parts.join(", ");
}
