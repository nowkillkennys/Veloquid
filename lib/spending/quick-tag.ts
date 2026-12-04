import type { LedgerTx, TagLike } from "../home/types";

/** Legacy ui/quick-tag.js `normal`: case/punctuation-insensitive key for matching merchant text. */
export const normaliseMerchant = (v: string): string =>
  v.normalize("NFKC").toLocaleLowerCase("en-GB").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");

/** Drops trailing location/country/reference tokens so "TESCO STORES 3245 LEEDS GBR" groups as "TESCO STORES". */
export function merchantOf(name: string): string {
  const words = name.trim().split(/\s+/);
  while (words.length > 1 && /^(gbr|gb|uk|[\d#*/-]+)$/i.test(words[words.length - 1])) words.pop();
  return words.join(" ").slice(0, 80);
}
/** Bank-transfer reference lookalike (long alphanumeric containing 5+ digits). */
export const looksLikeReference = (v: string): boolean => /^[0-9A-Za-z]{8,}$/.test(v) && /\d{5,}/.test(v);

/** Same eligibility as the Home/Spending "to sort" count. */
export const eligible = (t: LedgerTx): boolean =>
  t.tagId === "uncategorised" && !t.manualTag && !t.transferId && !t.bankMovement && !t.excludeFromReports;

export interface QuickTagGroup { key: string; merchant: string; rows: { id: string; name: string; date: string; amountMinor: string }[]; totalMinor: bigint }

/** Eligible entries grouped by merchant, biggest groups first (then by total). */
export function quickTagGroups(transactions: LedgerTx[]): QuickTagGroup[] {
  const map = new Map<string, QuickTagGroup>();
  for (const t of transactions) {
    if (!eligible(t)) continue;
    const merchant = merchantOf(t.name), key = normaliseMerchant(merchant);
    if (!key) continue;
    const g = map.get(key) ?? { key, merchant, rows: [], totalMinor: 0n };
    const amount = BigInt(t.amountMinor);
    g.rows.push({ id: t.id, name: t.name, date: t.date, amountMinor: t.amountMinor });
    g.totalMinor += amount < 0n ? -amount : amount;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.rows.length - a.rows.length || (b.totalMinor > a.totalMinor ? 1 : b.totalMinor < a.totalMinor ? -1 : 0));
}
/** Tags a user may choose for a group (never Uncategorised). */
export const choosableTags = (tags: Map<string, TagLike>): TagLike[] => [...tags.values()].filter((t) => t.id !== "uncategorised");
