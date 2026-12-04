// Client-side form model for the server-backed Money insights flow (mirrors the legacy bridge's validation and wording).
// The server stays authoritative: it re-validates every term and confirmation.
export type Mode = "debt" | "portfolio" | "savings";
export const SPLIT_KINDS: readonly { value: string; label: string }[] = [
  { value: "purchase", label: "Purchases" }, { value: "cash", label: "Cash" }, { value: "balance_transfer", label: "Balance transfer" },
  { value: "money_transfer", label: "Money transfer" }, { value: "other", label: "Other balance" },
];
export const MAX_SPLITS = 6;
export const SCENARIO_LABELS: Record<string, string> = {
  baseline: "Entered payment", extra25: "Extra £25 / month", extra50: "Extra £50 / month",
  avalanche: "Highest rate first", snowball: "Smallest balance first", savings: "Savings target",
};

export interface SplitDraft { kind: string; amount: string; rate: string; priority: string; promo: boolean; promoRate: string; ends: string }
export interface CardDraft {
  advanced: boolean; apr: string; source: string; date: string; page: string; payment: string | null; checked: boolean; select: boolean; splits: SplitDraft[];
}
export const blankSplit = (index: number): SplitDraft => ({ kind: index ? "balance_transfer" : "purchase", amount: "", rate: "", priority: String(index + 1), promo: false, promoRate: "", ends: "" });
export const blankDraft = (): CardDraft => ({ advanced: false, apr: "", source: "", date: "", page: "", payment: null, checked: false, select: false, splits: [blankSplit(0), blankSplit(1)] });

export function poundsToPennies(value: string): string {
  if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(value)) throw new Error("Enter nonnegative GBP amounts with at most two decimal places.");
  const [whole, fraction = ""] = value.split(".");
  return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}
export function minorToDecimal(minor: string | null | undefined): string {
  const n = BigInt(minor ?? "0");
  return `${n / 100n}.${String(n % 100n).padStart(2, "0")}`;
}
export function rateToBps(raw: string): number {
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(raw)) throw new Error("Enter a confirmed rate; blank is unknown, not 0%.");
  const [whole, fraction = ""] = raw.split(".");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (value > 100000) throw new Error("Rate exceeds the supported range.");
  return value;
}

export interface TermBody {
  accountId: string; version: number; rateType: "purchase" | "mixed"; source: string; simpleBalance: boolean;
  sourceDate?: string; page?: number; annualRateBps?: number; allocationConfirmed?: boolean;
  components?: { id: string; kind: string; balanceMinor: string; annualRateBps: number; priority: number; promoRateBps?: number; promoEndsOn?: string }[];
}
export interface Confirmation { term: TermBody; confirmation: string; confirmedAt: string }
export interface DebtAccount { id: string; name: string; kind: string; version: number; balanceMinor: string; paymentMinor: string | null; limitMinor: string | null; due: string | null }

export function buildTerm(account: DebtAccount, d: CardDraft): TermBody {
  if (!d.checked) throw new Error("Confirm the checked balance details and payment assumptions.");
  const term: TermBody = { accountId: account.id, version: account.version, rateType: d.advanced ? "mixed" : "purchase", source: d.source.trim(), simpleBalance: !d.advanced };
  if (d.date) term.sourceDate = d.date;
  if (d.page) term.page = Number(d.page);
  if (!term.source) throw new Error("Enter the source you checked, such as your latest statement.");
  if (!d.advanced) term.annualRateBps = rateToBps(d.apr);
  else {
    term.allocationConfirmed = true;
    term.components = d.splits.map((s, index) => {
      const c: NonNullable<TermBody["components"]>[number] = { id: "split-" + (index + 1), kind: s.kind, balanceMinor: poundsToPennies(s.amount), annualRateBps: rateToBps(s.rate), priority: Number(s.priority) };
      if (s.promo) { c.promoRateBps = rateToBps(s.promoRate); c.promoEndsOn = s.ends; if (!c.promoEndsOn) throw new Error("Enter the promotion expiry date."); }
      return c;
    });
  }
  return term;
}
const normalise = (v: unknown): unknown => Array.isArray(v) ? v.map(normalise)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, normalise(x)])) : v;
/** Key-order independent form, so a server round-trip of the confirmed term compares equal. */
export const canonical = (v: unknown): string => JSON.stringify(normalise(v));

/** The term to send with a scenario: it must match, exactly, what the user confirmed this session. */
export function checkedTerm(account: DebtAccount, d: CardDraft, saved: Confirmation | undefined): TermBody & { confirmation: string } {
  const term = buildTerm(account, d);
  if (!saved || canonical(term) !== canonical(saved.term)) throw new Error("Confirm this APR and source before calculating.");
  return { ...term, confirmation: saved.confirmation };
}

export const isDebtCandidate = (a: DebtAccount) => ["credit_card", "catalogue"].includes(a.kind) && BigInt(a.balanceMinor) > 0n;
export const currentMonth = () => new Date().toISOString().slice(0, 7);

export interface Common { startMonth: string; budget: string; account: string; savingsAccount: string; target: string; contribution: string }
export function scenarioBody(args: {
  mode: Mode; snapshotId: string; period: string; common: Common; chosen: DebtAccount[]; savingsFallback: string;
  draftOf: (id: string) => CardDraft; confirmations: Record<string, Confirmation>;
}) {
  const { mode, snapshotId, period, common, chosen, draftOf, confirmations } = args;
  const base = { snapshotId, period, startMonth: common.startMonth };
  if (mode === "savings") return { ...base, action: "savings" as const, accountId: common.savingsAccount || args.savingsFallback, targetMinor: poundsToPennies(common.target), contributionMinor: poundsToPennies(common.contribution) };
  if (!chosen.length) throw new Error("Select at least one debt.");
  const pay = (a: DebtAccount) => poundsToPennies(draftOf(a.id).payment ?? (a.paymentMinor ? minorToDecimal(a.paymentMinor) : ""));
  const terms = chosen.map((a) => { const t = checkedTerm(a, draftOf(a.id), confirmations[a.id]); return mode === "portfolio" ? { ...t, paymentMinor: pay(a) } : t; });
  return mode === "portfolio"
    ? { ...base, action: "portfolio" as const, terms, totalPaymentMinor: poundsToPennies(common.budget) }
    : { ...base, action: "debt" as const, terms, paymentMinor: pay(chosen[0]) };
}

export interface ScenarioOut { status: "paid" | "non_amortising" | "horizon_exceeded" | "unreachable"; months: number | null; endMonth: string | null; interestMinor: string; paidMinor: string; assumptions: string[]; promotions?: { balanceRef: string; endsOn: string; measuredMonth: string; remainingAtMonthEndMinor: string; revertsToBps: number }[] }
