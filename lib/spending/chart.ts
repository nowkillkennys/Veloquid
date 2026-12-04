import type { LedgerTx, TagLike } from "../home/types";
import { spendingBetween } from "../home/spending";
import { formatMinor } from "../home/money";
import { shiftMonth } from "./list";

export interface ChartCategory { name: string; minor: bigint; color: string }
export interface ChartDay { day: number; date: string; dailyMinor: bigint; cumMinor: bigint | null }
export interface ChartCallout { id: "pace" | "category" | "quiet" | "biggest"; text: string; tone: "up" | "down" | "neutral" }
export interface SpendChart {
  month: string; daysInMonth: number;
  /** Day-of-month of "today" when the month is the current one, else null. */
  todayDay: number | null;
  days: ChartDay[];
  /** Cumulative spend per day for the previous month, same axis (carried flat past its last day). */
  last: bigint[];
  /** Average cumulative curve of the last 3 complete months with data (null when under 2 such months). */
  usual: bigint[] | null; usualMonths: number;
  /** Projected cumulative per day from todayDay onwards (index 0 = todayDay). Current month only. */
  projection: bigint[] | null; projectedTotalMinor: bigint | null;
  totalMinor: bigint; categories: ChartCategory[];
  callouts: ChartCallout[];
}

export const daysInMonth = (month: string): number => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const dateOf = (month: string, day: number) => `${month}-${String(day).padStart(2, "0")}`;
const pence = (n: bigint) => (n < 0n ? -n : n);
const POUND = 100n;

/** Per-day spend per category, using the exact Home/Spending/Budgets rules (spendingBetween for a single day). */
export function dailyCategorySpend(input: { transactions: LedgerTx[]; tags: Map<string, TagLike>; dashboardTagIds: string[]; months: string[] }): { byDate: Map<string, Map<string, bigint>>; colours: Map<string, string> } {
  const wanted = new Set(input.months);
  const groups = new Map<string, LedgerTx[]>();
  for (const t of input.transactions) {
    if (!wanted.has(t.date.slice(0, 7))) continue;
    const list = groups.get(t.date.slice(0, 10)); if (list) list.push(t); else groups.set(t.date.slice(0, 10), [t]);
  }
  const byDate = new Map<string, Map<string, bigint>>(), colours = new Map<string, string>();
  for (const [date, transactions] of groups) {
    const { categories } = spendingBetween({ transactions, tags: input.tags, dashboardTagIds: input.dashboardTagIds, startDate: date, endDate: date });
    if (categories.length === 0) continue;
    const m = new Map<string, bigint>();
    for (const c of categories) { m.set(c.name, c.minor); colours.set(c.name, c.color); }
    byDate.set(date, m);
  }
  return { byDate, colours };
}

const dayTotal = (byDate: Map<string, Map<string, bigint>>, date: string): bigint => { let s = 0n; for (const v of byDate.get(date)?.values() ?? []) s += v; return s; };
/** Cumulative curve for a month over `axis` days, optionally stopping at `upTo` (later days null-free: carried flat). */
function cumulative(byDate: Map<string, Map<string, bigint>>, month: string, axis: number): bigint[] {
  const dim = daysInMonth(month), out: bigint[] = []; let run = 0n;
  for (let d = 1; d <= axis; d++) { if (d <= dim) run += dayTotal(byDate, dateOf(month, d)); out.push(run); }
  return out;
}
const categoryUpTo = (byDate: Map<string, Map<string, bigint>>, month: string, upTo: number): Map<string, bigint> => {
  const out = new Map<string, bigint>(), dim = daysInMonth(month);
  for (let d = 1; d <= Math.min(upTo, dim); d++) for (const [n, v] of byDate.get(dateOf(month, d)) ?? []) out.set(n, (out.get(n) ?? 0n) + v);
  return out;
};
const dayLabel = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export { dayLabel as chartDayLabel };

export function buildSpendChart(input: { transactions: LedgerTx[]; tags: Map<string, TagLike>; dashboardTagIds: string[]; month: string; today: string }): SpendChart {
  const { month, today } = input, dim = daysInMonth(month);
  const previous = [1, 2, 3].map((n) => shiftMonth(month, -n));
  const { byDate, colours } = dailyCategorySpend({ ...input, months: [month, shiftMonth(month, -1), ...previous] });
  const currentMonth = today.slice(0, 7);
  const todayDay = month === currentMonth ? Number(today.slice(8, 10)) : null;
  const upTo = month > currentMonth ? 0 : (todayDay ?? dim);

  let run = 0n;
  const days: ChartDay[] = [];
  for (let d = 1; d <= dim; d++) {
    const date = dateOf(month, d), dailyMinor = d <= upTo ? dayTotal(byDate, date) : 0n;
    if (d <= upTo) run += dailyMinor;
    days.push({ day: d, date, dailyMinor, cumMinor: d <= upTo ? run : null });
  }
  const totalMinor = run;
  const categories = [...categoryUpTo(byDate, month, upTo)].filter(([, v]) => v > 0n)
    .map(([name, minor]) => ({ name, minor, color: colours.get(name) ?? "#999999" })).sort((a, b) => (b.minor > a.minor ? 1 : b.minor < a.minor ? -1 : 0));

  const last = cumulative(byDate, shiftMonth(month, -1), dim);
  // Usual = average cumulative curve of up to 3 complete earlier months that have any spending.
  const withData = previous.map((m) => cumulative(byDate, m, dim)).filter((c) => c[c.length - 1] > 0n);
  const usual = withData.length >= 2 ? Array.from({ length: dim }, (_, i) => withData.reduce((s, c) => s + c[i], 0n) / BigInt(withData.length)) : null;

  let projection: bigint[] | null = null, projectedTotalMinor: bigint | null = null;
  if (todayDay !== null && totalMinor > 0n) {
    if (usual) {
      // Follow the shape of a usual month: remaining usual spend is added to what has actually been spent.
      const base = usual[todayDay - 1];
      projection = [];
      for (let d = todayDay; d <= dim; d++) { const add = usual[d - 1] - base; projection.push(totalMinor + (add > 0n ? add : 0n)); }
      projectedTotalMinor = projection[projection.length - 1];
    } else if (todayDay >= 7) {
      // Linear pace, but a single dominant one-off (e.g. rent) is counted once, not multiplied.
      let big = 0n;
      for (const t of input.transactions) {
        const day = t.date.slice(0, 10);
        if (day < dateOf(month, 1) || day > dateOf(month, todayDay)) continue;
        const one = spendingBetween({ transactions: [t], tags: input.tags, dashboardTagIds: input.dashboardTagIds, startDate: day, endDate: day }).totalMinor;
        if (one > big) big = one;
      }
      if (big * 10n < totalMinor * 4n) big = 0n;
      const rest = totalMinor - big;
      const proj = big + (rest * BigInt(dim) + BigInt(todayDay) / 2n) / BigInt(todayDay);
      projectedTotalMinor = proj;
      projection = [];
      for (let d = todayDay; d <= dim; d++) projection.push(totalMinor + ((proj - totalMinor) * BigInt(d - todayDay)) / BigInt(dim - todayDay || 1));
    }
  }

  // ---- callouts (deterministic, local) ----
  const callouts: ChartCallout[] = [];
  const usualTotal = usual ? usual[dim - 1] : null;
  if (usual && usualTotal !== null && usualTotal > 0n) {
    const basis = projectedTotalMinor ?? (todayDay === null && upTo > 0 ? totalMinor : null);
    if (basis !== null) {
      const diff = basis - usualTotal;
      const meaningful = pence(diff) >= 10n * POUND && pence(diff) * 10n >= usualTotal;
      const lead = projectedTotalMinor !== null ? `On track to spend ${formatMinor(basis)} this month` : `You spent ${formatMinor(basis)} in total`;
      if (meaningful) callouts.push({ id: "pace", text: `${lead} (${formatMinor(pence(diff))} ${diff > 0n ? "more" : "less"} than usual)`, tone: diff > 0n ? "up" : "down" });
    }
  } else if (projectedTotalMinor !== null && todayDay !== null && todayDay >= 7) {
    callouts.push({ id: "pace", text: `On track to spend ${formatMinor(projectedTotalMinor)} this month`, tone: "neutral" });
  }

  if (withData.length >= 2 && upTo > 0) {
    const months = previous.filter((m) => [...categoryUpTo(byDate, m, dim).values()].some((v) => v > 0n));
    const avgs = new Map<string, bigint>();
    for (const m of months) for (const [n, v] of categoryUpTo(byDate, m, Math.min(upTo, dim))) avgs.set(n, (avgs.get(n) ?? 0n) + v);
    const cur = categoryUpTo(byDate, month, upTo);
    let best: { name: string; pct: number; up: boolean } | null = null;
    for (const [name, sum] of avgs) {
      const avg = sum / BigInt(months.length), now = cur.get(name) ?? 0n;
      if (avg < 20n * POUND || now === 0n) continue; // zero-spend categories are reported by the "quiet" callout instead
      const diff = now - avg;
      if (pence(diff) < 15n * POUND) continue;
      const pct = Number((pence(diff) * 100n) / avg);
      if (pct < 25) continue;
      if (!best || pct > best.pct) best = { name, pct, up: diff > 0n };
    }
    if (best) callouts.push({ id: "category", text: `${best.name} is ${best.pct}% ${best.up ? "above" : "below"} your ${months.length}-month average${todayDay !== null ? " so far" : ""}`, tone: best.up ? "up" : "down" });
    if (todayDay !== null && todayDay >= 5) {
      let quiet: { name: string; avg: bigint } | null = null;
      for (const [name, sum] of avgs) { const avg = sum / BigInt(months.length); if (avg >= 20n * POUND && (cur.get(name) ?? 0n) === 0n && (!quiet || avg > quiet.avg)) quiet = { name, avg }; }
      if (quiet) callouts.push({ id: "quiet", text: `No spending in ${quiet.name} yet`, tone: "neutral" });
    }
  }

  const big = days.reduce<ChartDay | null>((a, d) => (d.dailyMinor > (a?.dailyMinor ?? 0n) ? d : a), null);
  if (big && big.dailyMinor >= 20n * POUND && totalMinor > 0n && big.dailyMinor * 5n >= totalMinor) callouts.push({ id: "biggest", text: `Biggest day: ${dayLabel(big.date)} ${formatMinor(big.dailyMinor)}`, tone: "neutral" });

  return { month, daysInMonth: dim, todayDay, days, last, usual, usualMonths: withData.length, projection, projectedTotalMinor, totalMinor, categories, callouts: callouts.slice(0, 3) };
}

/** Plain-language summary used for aria-labels. */
export function chartSummary(c: SpendChart): string {
  const bits = [`Spent ${formatMinor(c.totalMinor)} so far across ${c.todayDay ?? c.daysInMonth} days`];
  if (c.projectedTotalMinor !== null) bits.push(`projected ${formatMinor(c.projectedTotalMinor)} by month end`);
  if (c.usual) bits.push(`usual month ${formatMinor(c.usual[c.daysInMonth - 1])}`);
  return bits.join(", ") + ".";
}
