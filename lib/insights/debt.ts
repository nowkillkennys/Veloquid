// Deterministic debt payoff estimates from saved account rates. Pure, exact pennies (bigint), no network.
// Monthly interest mirrors the server's simple model (lib/insights/calculations.ts): balance x APR/12, rounded
// half-up to pennies, then an end-of-month payment, stopping after 600 months. A saved promotional rate applies to
// each month that ends on or before its end date; the month containing the end date and later months use the
// standard rate (cautious). Fees, new spending, missed payments and lender-specific allocation are not modelled.
import type { AccountRate } from "../domain/account-rates";

export const HORIZON_MONTHS = 600;
export type PayoffStatus = "paid" | "non_amortising" | "horizon_exceeded";
export interface PayoffRate { annualRateBps: number; promoRateBps?: number; promoEndsOn?: string }
export interface PayoffInput extends PayoffRate { balanceMinor: string; paymentMinor: string; startMonth: string }
export interface PayoffResult { status: PayoffStatus; months: number | null; endMonth: string | null; interestMinor: string; paidMinor: string }

export const monthlyInterest = (balance: bigint, annualRateBps: number): bigint => (balance * BigInt(annualRateBps) + 60000n) / 120000n;

export function monthKey(start: string, offset: number): string {
  const [y, m] = start.split("-").map(Number), n = y * 12 + m - 1 + offset;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
}
function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
export function promoActive(rate: PayoffRate, month: string): boolean {
  return rate.promoRateBps !== undefined && rate.promoEndsOn !== undefined && rate.promoEndsOn >= lastDay(month);
}
export function rateForMonth(rate: PayoffRate, month: string): number {
  return promoActive(rate, month) ? (rate.promoRateBps as number) : rate.annualRateBps;
}

export function payoff(input: PayoffInput): PayoffResult {
  let balance = BigInt(input.balanceMinor), total = 0n, paid = 0n;
  const payment = BigInt(input.paymentMinor);
  const make = (status: PayoffStatus, months: number | null): PayoffResult => ({
    status, months, endMonth: months === null ? null : monthKey(input.startMonth, Math.max(0, months - 1)),
    interestMinor: total.toString(), paidMinor: paid.toString(),
  });
  if (balance <= 0n) return make("paid", 0);
  for (let m = 1; m <= HORIZON_MONTHS; m++) {
    const month = monthKey(input.startMonth, m - 1);
    if (Number(month.slice(0, 4)) > 9999) return make("horizon_exceeded", null);
    const charge = monthlyInterest(balance, rateForMonth(input, month));
    total += charge;
    // Only a payment that cannot beat the standard-rate interest is permanent; a promotion may still end.
    if (payment <= charge && !promoActive(input, month)) return make("non_amortising", null);
    const due = balance + charge, p = payment < due ? payment : due;
    paid += p; balance = due - p;
    if (balance === 0n) return make("paid", m);
  }
  return make("horizon_exceeded", null);
}

const PAYMENT = /^(0|[1-9]\d{0,7})(\.\d{1,2})?$/;
/** Exact pounds text -> pence string, or null when not a nonnegative amount with at most two decimals. */
export function poundsToMinor(text: string): string | null {
  const t = text.trim();
  if (!PAYMENT.test(t)) return null;
  const [whole, fraction = ""] = t.split(".");
  return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}

export const DEBT_KINDS = ["credit_card", "catalogue", "loan", "mortgage"] as const;
export interface DebtAccountLike { id: string; name: string; kind: string; balanceMinor: string; paymentMinor?: string | null; rates?: AccountRate[]; ratesSource?: string }
export function debtAccounts<T extends DebtAccountLike>(accounts: T[]): T[] {
  return accounts.filter((a) => (DEBT_KINDS as readonly string[]).includes(a.kind) && BigInt(a.balanceMinor) > 0n);
}

export interface PlannerRate extends PayoffRate { label: string }
/** The saved rate used for payoff: purchases first, then any other rate that has an interest rate. */
export function plannerRate(account: Pick<DebtAccountLike, "rates">): PlannerRate | null {
  const rates = (account.rates ?? []).filter((r) => r.annualRateBps !== undefined);
  const r = rates.find((x) => x.kind === "purchase") ?? rates.find((x) => x.kind !== "other") ?? rates[0];
  if (!r || r.annualRateBps === undefined) return null;
  const label = r.kind === "other" && r.label ? r.label : ({ purchase: "Purchases", cash: "Cash withdrawals", balance_transfer: "Balance transfers", money_transfer: "Money transfers", other: "Other" })[r.kind];
  return { annualRateBps: r.annualRateBps, label, ...(r.promoRateBps !== undefined && r.promoEndsOn !== undefined ? { promoRateBps: r.promoRateBps, promoEndsOn: r.promoEndsOn } : {}) };
}

export interface DebtEstimate {
  id: string; rate: PlannerRate | null; result: PayoffResult | null; interestNowMinor: string | null;
}
/** Estimate for one account at a fixed monthly payment (pennies). No saved rate -> no estimate; the rate is never assumed. */
export function estimateDebt(account: DebtAccountLike, paymentMinor: string, startMonth: string): DebtEstimate {
  const rate = plannerRate(account);
  if (!rate) return { id: account.id, rate: null, result: null, interestNowMinor: null };
  return {
    id: account.id, rate,
    interestNowMinor: monthlyInterest(BigInt(account.balanceMinor), rateForMonth(rate, startMonth)).toString(),
    result: payoff({ balanceMinor: account.balanceMinor, annualRateBps: rate.annualRateBps, ...(rate.promoRateBps !== undefined ? { promoRateBps: rate.promoRateBps, promoEndsOn: rate.promoEndsOn } : {}), paymentMinor, startMonth }),
  };
}

/** Lowest estimated total interest among payable results; ties go to fewer months, then to the first listed. */
export function cheapestId(items: { id: string; result: PayoffResult | null }[]): string | null {
  let best: { id: string; interest: bigint; months: number } | null = null;
  for (const it of items) {
    if (!it.result || it.result.status !== "paid" || it.result.months === null) continue;
    const interest = BigInt(it.result.interestMinor);
    if (!best || interest < best.interest || (interest === best.interest && it.result.months < best.months)) best = { id: it.id, interest, months: it.result.months };
  }
  return best?.id ?? null;
}

export function monthLabel(month: string): string {
  return new Date(month + "-01T12:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}
export const STATUS_TEXT: Record<PayoffStatus, string> = {
  paid: "Clears",
  non_amortising: "This payment does not cover the monthly interest, so the balance would not clear",
  horizon_exceeded: "Would take more than 50 years",
};
