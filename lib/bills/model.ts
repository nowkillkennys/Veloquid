import type { HomeAccount, LedgerTx, PlannerEvent, TagLike } from "../home/types";
import { addDays } from "../home/bills";
import { categoryOf } from "../home/spending";
import { merchantOf, normalName, type RecurringItem } from "../home/recurring";

export type Frequency = "One-off" | "Daily" | "Weekly" | "Monthly" | "Yearly";
export const FREQUENCIES: readonly Frequency[] = ["One-off", "Daily", "Weekly", "Monthly", "Yearly"];
export type Scope = "one" | "following" | "all";
export const SCOPES: readonly { value: Scope; label: string }[] = [
  { value: "one", label: "Only this prediction" },
  { value: "following", label: "This and all that follow" },
  { value: "all", label: "All predictions in series" },
];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const PROJECTION_DAYS = 30;

export interface PlannerSet { version: number; selectedAccounts: string[] }
/** Form state for a prediction; amount is a positive pounds text and direction carries the sign (as legacy). */
export interface PredictionInput {
  name: string; amount: string; direction: "out" | "in"; date: string; account: string;
  frequency: Frequency; interval: number; count: number; weekdays: number[]; end: string;
}
export type PlannerBody =
  | { action: "prediction.create"; version: number; details: { name: string; amount: string; date: string; account: string; frequency: string; interval: number; count: number; weekdays: number[]; end: string } }
  | { action: "prediction.update"; version: number; id: string; scope: Scope; details: { name: string; amount: string; date: string; account: string } }
  | { action: "prediction.remove"; version: number; id: string; scope: Scope }
  | { action: "prediction.paid"; version: number; id: string; paid: boolean }
  | { action: "planner.selection"; version: number; accounts: string[] };

const AMOUNT = /^\d{1,7}(\.\d{1,2})?$/;
export const AMOUNT_ERROR = "Enter a positive GBP amount up to £1,000,000 with at most two decimal places";
/** Pounds text → pence (>0, ≤ £1,000,000) or null. */
export function parseAmount(text: string): bigint | null {
  const t = text.trim();
  if (!AMOUNT.test(t)) return null;
  const [p, f = ""] = t.split(".");
  const pence = BigInt(p) * 100n + BigInt((f + "00").slice(0, 2));
  return pence >= 1n && pence <= 100000000n ? pence : null;
}
export const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "1900-01-01" && v <= "9999-12-31" && Number.isFinite(Date.parse(v + "T12:00:00Z")) && new Date(v + "T12:00:00Z").toISOString().slice(0, 10) === v;
export function poundsText(minor: string): string {
  const v = BigInt(minor), abs = v < 0n ? -v : v;
  return `${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

/** Returns a user message, or null when valid (limits mirror the server's create/update checks). */
export function validatePrediction(input: PredictionInput, create: boolean, accountIds: Set<string>): string | null {
  if (!input.name.trim() || input.name.length > 60) return "Enter a prediction name with 1–60 characters";
  if (parseAmount(input.amount) === null) return AMOUNT_ERROR;
  if (!validDate(input.date)) return "Enter a valid date from 1900 to 9999";
  if (!input.account || !accountIds.has(input.account)) return "Choose an account";
  if (!create) return null;
  if (!FREQUENCIES.includes(input.frequency)) return "Choose a prediction frequency";
  if (!Number.isInteger(input.interval) || input.interval < 1 || input.interval > 12 || !Number.isInteger(input.count) || input.count < 1 || input.count > 24) return "Use an interval of 1–12 and 1–24 occurrences";
  if (input.end && !validDate(input.end)) return "Enter a valid date from 1900 to 9999";
  if (input.end && input.end < input.date) return "Series end must be on or after its start";
  return null;
}
const details = (input: PredictionInput) => ({ name: input.name.trim(), amount: (input.direction === "out" ? "-" : "") + input.amount.trim(), date: input.date, account: input.account });
export const buildCreate = (set: PlannerSet, input: PredictionInput): PlannerBody => ({
  action: "prediction.create", version: set.version,
  details: { ...details(input), frequency: input.frequency, interval: input.interval, count: input.frequency === "One-off" ? 1 : input.count, weekdays: input.frequency === "Weekly" ? [...new Set(input.weekdays)].sort((a, b) => a - b) : [], end: input.end },
});
export const buildUpdate = (set: PlannerSet, id: string, scope: Scope, input: PredictionInput): PlannerBody => ({ action: "prediction.update", version: set.version, id, scope, details: details(input) });
export const buildRemove = (set: PlannerSet, id: string, scope: Scope): PlannerBody => ({ action: "prediction.remove", version: set.version, id, scope });
export const buildPaid = (set: PlannerSet, event: PlannerEvent): PlannerBody => ({ action: "prediction.paid", version: set.version, id: event.id, paid: !event.paid });
export const buildSelection = (set: PlannerSet, accounts: string[]): PlannerBody => ({ action: "planner.selection", version: set.version, accounts });

/** A blank new-prediction draft. */
export const blankInput = (today: string, account: string): PredictionInput => ({ name: "", amount: "", direction: "out", date: today, account, frequency: "One-off", interval: 1, count: 3, weekdays: [], end: "" });
/** Edit draft from a saved prediction: every unchanged field round-trips exactly. */
export const inputFromEvent = (e: PlannerEvent): PredictionInput => ({ name: e.name, amount: poundsText(e.amountMinor), direction: BigInt(e.amountMinor) < 0n ? "out" : "in", date: e.date, account: e.account ?? "", frequency: "One-off", interval: 1, count: 1, weekdays: [], end: "" });

/** Suggestion → draft: the first date is rolled forward to today or later; fortnightly becomes weekly every 2 (as legacy). */
export function suggestionDraft(item: RecurringItem, today: string, accountIds: string[]): PredictionInput {
  let date = item.next, guard = 0;
  const gap = Math.max(1, Math.round(item.gapDays));
  while (date < today && guard++ < 400) date = addDays(date, gap);
  return {
    name: item.name, amount: poundsText(item.amountMinor), direction: item.direction, date,
    account: item.account && accountIds.includes(item.account) ? item.account : accountIds[0] ?? "",
    frequency: item.frequency === "Fortnightly" ? "Weekly" : item.frequency, interval: item.frequency === "Fortnightly" ? 2 : 1, count: 3, weekdays: [], end: "",
  };
}
/** AI-found outgoing → prefilled draft (the user still reviews and saves it in the prediction editor). Dates before today roll to today. */
export function foundOutgoingDraft(item: { name: string; amountPounds: string; direction: "out" | "in"; frequency: string; interval: number; nextDate: string }, today: string, accountIds: string[]): PredictionInput {
  const frequency = (FREQUENCIES as readonly string[]).includes(item.frequency) ? (item.frequency as Frequency) : "One-off";
  return { name: item.name.slice(0, 60), amount: item.amountPounds, direction: item.direction, date: validDate(item.nextDate) && item.nextDate >= today ? item.nextDate : today, account: accountIds[0] ?? "", frequency, interval: Math.min(12, Math.max(1, Math.trunc(item.interval) || 1)), count: 3, weekdays: [], end: "" };
}
/** "Add an existing transaction": copy description and amount; it never posts the transaction again. */
export const transactionDraft = (t: LedgerTx, today: string, accountIds: string[]): PredictionInput => ({
  ...blankInput(today, t.account && accountIds.includes(t.account) ? t.account : accountIds[0] ?? ""),
  name: t.name.slice(0, 60), amount: poundsText(t.amountMinor), direction: BigInt(t.amountMinor) < 0n ? "out" : "in",
});
/** Recent real transactions offered as a starting point (newest first, no transfers or pot movements). */
export const draftableTransactions = (txs: LedgerTx[], limit = 40): LedgerTx[] =>
  txs.filter((t) => !t.transferId && !t.bankMovement && BigInt(t.amountMinor) !== 0n).sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);

export interface Suggestion { item: RecurringItem; category: string; canTagIncome: boolean }
/** Detected items with the category of their latest matching transaction; incoming ones not yet Income offer a one-tap rule. */
export function describeSuggestions(items: RecurringItem[], txs: LedgerTx[], tags: Map<string, TagLike>): Suggestion[] {
  return items.map((item) => {
    const key = normalName(item.name), outgoing = item.direction === "out";
    const latest = txs.filter((t) => !t.transferId && !t.bankMovement && !t.excludeFromReports && (BigInt(t.amountMinor) < 0n) === outgoing && normalName(merchantOf(t.name)) === key)
      .sort((a, b) => a.date.localeCompare(b.date)).at(-1);
    const category = latest ? categoryOf(latest, tags) : "Uncategorised";
    return { item, category, canTagIncome: !outgoing && category !== "Income" };
  });
}

/** Rows shown in the list: predictions on selected accounts (unassigned ones only when showing all). */
export function visibleEvents(events: PlannerEvent[], selected: string[] | null, all: boolean): PlannerEvent[] {
  const set = new Set(selected ?? []);
  return events.filter((e) => all || (e.account !== null && (selected === null || set.has(e.account)))).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
export interface DayGroup { date: string; rows: PlannerEvent[]; inMinor: bigint; outMinor: bigint; overdue: boolean }
/** Groups by date with unpaid in/out totals; a day is overdue when it is before today and has unpaid rows. */
export function groupByDate(events: PlannerEvent[], today: string): DayGroup[] {
  const map = new Map<string, DayGroup>();
  for (const e of events) {
    const g = map.get(e.date) ?? { date: e.date, rows: [], inMinor: 0n, outMinor: 0n, overdue: false };
    g.rows.push(e);
    if (!e.paid) { const v = BigInt(e.amountMinor); if (v > 0n) g.inMinor += v; else g.outMinor += v; g.overdue = e.date < today; }
    map.set(e.date, g);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface Projection { base: string; end: string; openingMinor: bigint; closingMinor: bigint; changeMinor: bigint; inMinor: bigint; outMinor: bigint; points: bigint[] }
/** 30-day projection from recorded balances of selected accounts and unpaid selected predictions; overdue ones fall on day one (legacy). */
export function projection(accounts: HomeAccount[], events: PlannerEvent[], selected: string[], today: string, days = PROJECTION_DAYS): Projection {
  const set = new Set(selected), end = addDays(today, days);
  const openingMinor = accounts.filter((a) => set.has(a.id)).reduce((s, a) => s + BigInt(a.signedMinor), 0n);
  const rows = events.filter((e) => !e.paid && e.account !== null && set.has(e.account) && e.date < end);
  let value = openingMinor, inMinor = 0n, outMinor = 0n;
  const points = [value];
  for (let d = 0; d < days; d++) {
    const date = addDays(today, d);
    for (const e of rows) if (d === 0 ? e.date <= date : e.date === date) { const v = BigInt(e.amountMinor); value += v; if (v > 0n) inMinor += v; else outMinor += v; }
    points.push(value);
  }
  return { base: today, end, openingMinor, closingMinor: value, changeMinor: value - openingMinor, inMinor, outMinor, points };
}
