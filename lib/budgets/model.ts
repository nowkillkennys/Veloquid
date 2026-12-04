import type { LedgerTx, TagLike } from "../home/types";
import { categoryOf } from "../home/spending";

export type Duration = "Weekly" | "Four-weekly" | "Monthly";
export const DURATIONS: readonly Duration[] = ["Weekly", "Four-weekly", "Monthly"];
export interface Budget { id: string; name: string; limitMinor: string; tagIds: string[]; color: string }
export interface BudgetSet { version: number; budgets: Budget[]; duration: Duration; start: string }
export const MAX_BUDGETS = 20;
export const DEFAULT_COLOUR = "#ffc800";

const DAY = 86400000;
const offset = (date: string, n: number) => new Date(Date.parse(date + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const shift = (date: string, n: number) => {
  const d = new Date(date.slice(0, 7) + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
function monthly(anchor: string, n: number): string {
  const day = Number(anchor.slice(8)), base = shift(anchor, n), last = Number(offset(shift(base, 1), -1).slice(8));
  return base.slice(0, 8) + String(Math.min(day, last)).padStart(2, "0");
}
/** The budget period [start, end) containing `reference` (YYYY-MM-DD), anchored on the saved start date (legacy budgetWindow). */
export function budgetWindow(duration: string, anchor: string, reference: string): { start: string; end: string } {
  if (reference < anchor) return { start: anchor, end: duration === "Monthly" ? monthly(anchor, 1) : offset(anchor, duration === "Weekly" ? 7 : 28) };
  if (duration !== "Monthly") {
    const days = duration === "Weekly" ? 7 : 28;
    const n = Math.floor((Date.parse(reference + "T12:00:00Z") - Date.parse(anchor + "T12:00:00Z")) / (DAY * days));
    return { start: offset(anchor, n * days), end: offset(anchor, (n + 1) * days) };
  }
  let n = (Number(reference.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12 + Number(reference.slice(5, 7)) - Number(anchor.slice(5, 7));
  if (monthly(anchor, n) > reference) n--;
  return { start: monthly(anchor, n), end: monthly(anchor, n + 1) };
}

const NOT_REFUND = new Set(["Income", "Uncategorised", "Pot transfer"]);
export interface Progress { spentMinor: bigint; remainingMinor: bigint; percent: number; barPercent: number; over: boolean; count: number }
/** Same spend rules as Home/Spending: transfers and excluded rows ignored, outgoing counts, refunds into spending tags reduce spend. */
export function budgetProgress(budget: Budget, transactions: LedgerTx[], tags: Map<string, TagLike>, window: { start: string; end: string }): Progress {
  const names = new Set(budget.tagIds.map((id) => tags.get(id)?.name).filter((n): n is string => !!n));
  let spent = 0n, count = 0;
  for (const t of transactions) {
    if (t.date < window.start || t.date >= window.end || t.transferId || t.excludeFromReports) continue;
    const category = categoryOf(t, tags), amount = BigInt(t.amountMinor);
    if (!names.has(category)) continue;
    if (!(amount < 0n || (amount > 0n && !NOT_REFUND.has(category)))) continue;
    spent -= amount; count++;
  }
  const limit = BigInt(budget.limitMinor);
  const percent = limit > 0n ? Number((spent * 100n) / limit) : 0; // floor, uncapped (can be negative after refunds)
  return { spentMinor: spent, remainingMinor: limit - spent, percent, barPercent: Math.max(0, Math.min(100, percent)), over: spent > limit, count };
}
export function budgetTotals(budgets: Budget[], progress: Progress[]) {
  const limitMinor = budgets.reduce((s, b) => s + BigInt(b.limitMinor), 0n), spentMinor = progress.reduce((s, p) => s + p.spentMinor, 0n);
  const percent = limitMinor > 0n ? Number((spentMinor * 100n) / limitMinor) : 0;
  return { limitMinor, spentMinor, remainingMinor: limitMinor - spentMinor, percent, barPercent: Math.max(0, Math.min(100, percent)), over: spentMinor > limitMinor };
}

const LIMIT = /^\d{1,7}(\.\d{1,2})?$/;
/** Pounds text → pence, or null when outside £0.01–£1,000,000 / more than two decimals. */
export function parseLimit(text: string): bigint | null {
  const t = text.trim();
  if (!LIMIT.test(t)) return null;
  const [p, f = ""] = t.split(".");
  const pence = BigInt(p) * 100n + BigInt((f + "00").slice(0, 2));
  return pence >= 1n && pence <= 100000000n ? pence : null;
}
export const LIMIT_ERROR = "Enter a budget target from £0.01 to £1,000,000 with at most two decimal places";
export function poundsText(minor: string): string {
  const v = BigInt(minor);
  return `${v / 100n}.${String(v % 100n).padStart(2, "0")}`;
}

export interface BudgetInput { id: string; name: string; limit: string; tagIds: string[] }
/** Returns a user message, or null when the input is valid against the saved set (limits/uniqueness mirror the server). */
export function validateBudget(set: BudgetSet, input: BudgetInput, available: Set<string>): string | null {
  const name = input.name.trim();
  if (!name || input.name.length > 40) return "Budget names must contain 1–40 characters";
  if (set.budgets.some((b) => b.id !== input.id && b.name.toLowerCase() === name.toLowerCase())) return "Choose a unique budget name";
  if (parseLimit(input.limit) === null) return LIMIT_ERROR;
  if (input.tagIds.length === 0 || input.tagIds.some((id) => !available.has(id))) return "Choose at least one available tag.";
  if (!set.budgets.some((b) => b.id === input.id) && set.budgets.length >= MAX_BUDGETS) return "Use up to 20 budgets";
  return null;
}

const row = (b: Budget) => ({ id: b.id, name: b.name, limit: poundsText(b.limitMinor), color: b.color, tagIds: [...b.tagIds] });
function body(set: BudgetSet, rows: ReturnType<typeof row>[], duration = set.duration, start = set.start) {
  return { version: set.version, budgets: rows, duration, start };
}
export function buildBudgetCreate(set: BudgetSet, input: BudgetInput) {
  return body(set, [...set.budgets.map(row), { id: input.id, name: input.name.trim(), limit: input.limit.trim(), color: DEFAULT_COLOUR, tagIds: input.tagIds }]);
}
export function buildBudgetUpdate(set: BudgetSet, input: BudgetInput) {
  return body(set, set.budgets.map((b) => (b.id === input.id ? { id: b.id, name: input.name.trim(), limit: input.limit.trim(), color: b.color, tagIds: input.tagIds } : row(b))));
}
export function buildBudgetRemove(set: BudgetSet, id: string) {
  return body(set, set.budgets.filter((b) => b.id !== id).map(row));
}
export function buildBudgetPeriod(set: BudgetSet, duration: string, start: string) {
  return body(set, set.budgets.map(row), duration as Duration, start);
}
export type BudgetBody = ReturnType<typeof body>;

/** The transactions that count toward `budget` in `window`, newest first (same rules as budgetProgress), and the
 * largest single outgoing amount in pence (0 when none; legacy "Largest transaction"). */
export function budgetTransactions(budget: Budget, transactions: LedgerTx[], tags: Map<string, TagLike>, window: { start: string; end: string }): { rows: LedgerTx[]; largestMinor: bigint } {
  const names = new Set(budget.tagIds.map((id) => tags.get(id)?.name).filter((n): n is string => !!n));
  const rows: LedgerTx[] = [];
  let largest = 0n;
  for (const t of transactions) {
    if (t.date < window.start || t.date >= window.end || t.transferId || t.excludeFromReports) continue;
    const category = categoryOf(t, tags), amount = BigInt(t.amountMinor);
    if (!names.has(category)) continue;
    if (!(amount < 0n || (amount > 0n && !NOT_REFUND.has(category)))) continue;
    rows.push(t);
    if (-amount > largest) largest = -amount;
  }
  rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { rows, largestMinor: largest };
}

/** Legacy example presets (reference-ui/extras.js localPresets): illustrative names, tracked tags and monthly targets in pounds. */
export const BUDGET_PRESETS: readonly { name: string; tags: readonly string[]; limit: number }[] = [
  { name: "Food & groceries", tags: ["Groceries"], limit: 300 },
  { name: "Home & bills", tags: ["Home", "Bills"], limit: 1400 },
  { name: "Getting around", tags: ["Transport"], limit: 120 },
  { name: "Leisure & shopping", tags: ["Shopping", "Eating out"], limit: 250 },
];
/** Prefill for the budget sheet: tags resolved by name against the available tags (unknown names are skipped), and
 * a name already used by a saved budget gets a numeric suffix so the user can save without a clash. */
export function presetDraft(preset: (typeof BUDGET_PRESETS)[number], available: TagLike[], existingNames: string[]): { name: string; limit: string; tagIds: string[] } {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  let name = preset.name;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${preset.name} ${n}`.slice(0, 40);
  const byName = new Map(available.map((t) => [t.name.toLowerCase(), t.id]));
  return { name, limit: `${preset.limit}.00`, tagIds: preset.tags.map((t) => byName.get(t.toLowerCase())).filter((id): id is string => !!id) };
}
