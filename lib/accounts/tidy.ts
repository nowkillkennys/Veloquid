// Pure helpers for the tidy Accounts screens. Money stays in BigInt pence.
import type { HomeAccount } from "@/lib/home/types";
import { formatMinor, relativeTime } from "@/lib/home/money";
import { isDebtKind } from "./groups";

/** One or two initials for a bank tile when there is no logo: "Starling Bank" -> "SB", "cash" -> "C". */
export function bankInitials(...names: (string | null | undefined)[]): string {
  for (const name of names) {
    const words = String(name ?? "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
    if (words.length) return (words.length > 1 ? words[0][0] + words[1][0] : words[0][0]).toUpperCase();
  }
  return "?";
}

const shortDate = (d: string) => {
  const x = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + "T12:00:00Z" : d);
  return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** Card and loan facts in one comma-separated line: "Limit £1,000.00, minimum £25.00, due 3 Dec". Empty when none are saved. */
export function debtFacts(a: Pick<HomeAccount, "kind" | "limitMinor" | "paymentMinor" | "due">): string {
  if (!isDebtKind(a.kind)) return "";
  const parts = [
    a.limitMinor != null ? `limit ${formatMinor(a.limitMinor)}` : null,
    a.paymentMinor != null ? `minimum ${formatMinor(a.paymentMinor)}` : null,
    a.due ? `due ${shortDate(a.due)}` : null,
  ].filter((p): p is string => !!p);
  const text = parts.join(", ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/** Second muted line under an account row: "Updated 5 h ago", plus "in credit" / "not in totals" when they apply. */
export function accountStatusLine(a: Pick<HomeAccount, "kind" | "signedMinor" | "included" | "balanceObservedAt">, now: Date): string {
  const parts: string[] = [];
  if (a.balanceObservedAt) { const t = relativeTime(a.balanceObservedAt, now); if (t) parts.push(`Updated ${t}`); }
  if (isDebtKind(a.kind) && BigInt(a.signedMinor) > 0n) parts.push("in credit");
  if (a.included === false) parts.push("not in totals");
  const text = parts.join(", ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/** How the balance reads on an account's detail: what is owed, in credit, or plainly the balance. */
export function balanceWording(a: Pick<HomeAccount, "kind" | "signedMinor">): string {
  if (!isDebtKind(a.kind)) return "Balance";
  const v = BigInt(a.signedMinor);
  return v > 0n ? "In credit" : v === 0n ? "Nothing owed" : "Amount owed";
}
