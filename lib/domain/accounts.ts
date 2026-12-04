import type { AccountRate } from "./account-rates";
export const accountKinds = [
  "current",
  "savings",
  "cash",
  "credit_card",
  "catalogue",
  "loan",
  "mortgage",
] as const;
export type AccountKind = (typeof accountKinds)[number];
export const kindLabels: Record<AccountKind, string> = {
  current: "Current account",
  savings: "Savings account",
  cash: "Cash wallet",
  credit_card: "Credit card",
  catalogue: "Catalogue / retail credit",
  loan: "Loan",
  mortgage: "Mortgage",
};
export const isDebt = (kind: AccountKind) =>
  ["credit_card", "catalogue", "loan", "mortgage"].includes(kind);
export interface AccountDetails {
  name: string;
  provider: string;
  balanceMinor: string;
  currency: "GBP";
  included?: boolean;
  limitMinor?: string | null;
  paymentMinor?: string | null;
  due?: string;
  displayType?: string;
  statementAsOf?: string;
  ledgerAnchorIds?: string[];
  parentAccountId?: string;
  balanceType?: "available";
  balanceObservedAt?: string;
  rates?: AccountRate[];
  ratesSource?: string;
  ratesConfirmedAt?: string;
}
export interface AccountView extends AccountDetails {
  id: string;
  kind: AccountKind;
  version: number;
  signedMinor: string;
}
export function parsePence(value: unknown, allowNegative = false): bigint {
  if (
    typeof value !== "string" ||
    !(
      allowNegative
        ? /^-?(0|[1-9]\d{0,7})(\.\d{1,2})?$/
        : /^(0|[1-9]\d{0,7})(\.\d{1,2})?$/
    ).test(value)
  )
    throw new Error("Enter a GBP amount with at most two decimal places.");
  const negative = value.startsWith("-"),
    [whole, fraction = ""] = value.replace("-", "").split(".");
  return BigInt(whole + fraction.padEnd(2, "0")) * (negative ? -1n : 1n);
}
export function formatPence(value: string | bigint): string {
  const n = BigInt(value),
    a = n < 0n ? -n : n;
  return `${n < 0n ? "-" : ""}£${(a / 100n).toLocaleString("en-GB")}.${(a % 100n).toString().padStart(2, "0")}`;
}
