import { formatMinor } from "../home/money";

export const RATE_KINDS = ["purchase", "cash", "balance_transfer", "money_transfer", "other"] as const;
export type RateKind = (typeof RATE_KINDS)[number];
export const RATE_LABELS: Record<RateKind, string> = {
  purchase: "Purchases",
  cash: "Cash withdrawals",
  balance_transfer: "Balance transfers",
  money_transfer: "Money transfers",
  other: "Other",
};

export interface AccountRate {
  kind: RateKind;
  annualRateBps?: number; // 0..100000 (0%..1000%); omitted only for a fee-only "other" line (requires feeBps and label)
  promoRateBps?: number; // 0..100000, requires promoEndsOn
  promoEndsOn?: string; // YYYY-MM-DD real date, requires promoRateBps
  feeBps?: number; // 0..10000 (0%..100%)
  feeMinMinor?: string; // integer pence string 0..100000, requires feeBps
  label?: string; // 1..40 chars, trimmed, no control chars
}

export class RateInputError extends Error {}

const MAX_RATES = 6;
const MAX_OTHER = 3;
const MAX_RATE_BPS = 100000;
const MAX_FEE_BPS = 10000;
const MAX_FEE_MIN_MINOR = 100000;
const MAX_LABEL = 40;
const MAX_SOURCE = 80;
const ALLOWED_FIELDS = new Set(["kind", "annualRateBps", "promoRateBps", "promoEndsOn", "feeBps", "feeMinMinor", "label"]);
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isRealDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !value.startsWith("0000") &&
    Number.isFinite(Date.parse(value + "T12:00:00Z")) &&
    new Date(value + "T12:00:00Z").toISOString().slice(0, 10) === value
  );
}

function fail(message: string): never {
  throw new RateInputError(message);
}

function checkRate(value: unknown): AccountRate {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail("Each rate must be an object");
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) if (!ALLOWED_FIELDS.has(key)) fail(`Unknown rate field ${key}`);

  if (typeof input.kind !== "string" || !(RATE_KINDS as readonly string[]).includes(input.kind)) fail("Choose a valid rate type");
  const kind = input.kind as RateKind;
  // A fee-only line (for example a non-sterling transaction fee with no interest rate) is an "other" line with a fee and a label.
  const feeOnly = kind === "other" && input.annualRateBps === undefined && input.feeBps !== undefined;
  if (feeOnly) {
    if (input.promoRateBps !== undefined || input.promoEndsOn !== undefined) fail("A fee-only line cannot have a promotional rate");
    if (typeof input.label !== "string") fail("A fee-only line needs a label");
  } else {
    if (!isInt(input.annualRateBps, 0, MAX_RATE_BPS)) fail("Enter a valid annual rate");
  }
  const rate: AccountRate = { kind };
  if (!feeOnly) rate.annualRateBps = input.annualRateBps as number;

  const hasPromoRate = input.promoRateBps !== undefined;
  const hasPromoEnd = input.promoEndsOn !== undefined;
  if (hasPromoRate !== hasPromoEnd) fail("A promotional rate needs both a rate and an end date");
  if (hasPromoRate) {
    if (!isInt(input.promoRateBps, 0, MAX_RATE_BPS)) fail("Enter a valid promotional rate");
    if (!isRealDate(input.promoEndsOn)) fail("Enter a valid promotional end date");
    rate.promoRateBps = input.promoRateBps;
    rate.promoEndsOn = input.promoEndsOn;
  }

  if (input.feeBps !== undefined) {
    if (!isInt(input.feeBps, 0, MAX_FEE_BPS)) fail("Enter a valid fee percentage");
    rate.feeBps = input.feeBps;
  }
  if (input.feeMinMinor !== undefined) {
    if (rate.feeBps === undefined) fail("A minimum fee needs a fee percentage");
    if (typeof input.feeMinMinor !== "string" || !/^\d{1,6}$/.test(input.feeMinMinor) || Number(input.feeMinMinor) > MAX_FEE_MIN_MINOR) {
      fail("Enter a valid minimum fee");
    }
    rate.feeMinMinor = input.feeMinMinor;
  }

  if (input.label !== undefined) {
    if (typeof input.label !== "string") fail("Enter a valid label");
    const label = input.label.trim();
    if (label.length < 1 || label.length > MAX_LABEL || CONTROL_CHARS.test(label)) fail("Enter a valid label");
    rate.label = label;
  }
  return rate;
}

export function checkRates(value: unknown): AccountRate[] {
  if (!Array.isArray(value)) fail("Rates must be a list");
  if (value.length > MAX_RATES) fail("Too many rates");
  const rates = value.map(checkRate);
  const counts = new Map<RateKind, number>();
  for (const rate of rates) counts.set(rate.kind, (counts.get(rate.kind) ?? 0) + 1);
  for (const [kind, count] of counts) {
    if (kind === "other" ? count > MAX_OTHER : count > 1) fail(`Too many ${RATE_LABELS[kind].toLowerCase()} rates`);
  }
  return rates;
}

export function checkRatesSource(value: unknown): string | undefined {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string") fail("Enter a valid source");
  const source = value.trim();
  if (source === "") return undefined;
  if (source.length < 1 || source.length > MAX_SOURCE || CONTROL_CHARS.test(source)) fail("Enter a valid source");
  return source;
}

/** Formats basis points as a percentage without trailing zeros: 2990 → "29.9%". */
export function percent(bps: number): string {
  const whole = Math.floor(bps / 100);
  const fraction = bps % 100;
  if (fraction === 0) return `${whole}%`;
  return `${whole}.${String(fraction).padStart(2, "0").replace(/0$/, "")}%`;
}

function formatDate(iso: string): string {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function describeRate(rate: AccountRate): string {
  const name = rate.kind === "other" && rate.label ? rate.label : RATE_LABELS[rate.kind];
  let text = name; // fee-only lines have no interest rate, so the label stands alone
  if (rate.annualRateBps !== undefined) {
    text =
      rate.promoRateBps !== undefined && rate.promoEndsOn !== undefined
        ? `${name} ${percent(rate.promoRateBps)} until ${formatDate(rate.promoEndsOn)}, then ${percent(rate.annualRateBps)}`
        : `${name} ${percent(rate.annualRateBps)}`;
  }
  if (rate.feeBps !== undefined) {
    text += ` · ${percent(rate.feeBps)} fee`;
    if (rate.feeMinMinor !== undefined) text += ` (min ${formatMinor(rate.feeMinMinor)})`;
  }
  return text;
}
