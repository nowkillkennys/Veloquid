import type { LedgerTx, TagLike } from "./types";
export const BUILTIN_TAGS: readonly TagLike[] = [
  { id: "tag-0", name: "Income", color: "#fdc05c" },
  { id: "tag-1", name: "Home", color: "#f47d3d" },
  { id: "tag-2", name: "Groceries", color: "#ceda4a" },
  { id: "tag-3", name: "Transport", color: "#c764a5" },
  { id: "tag-4", name: "Bills", color: "#4bb3dc" },
  { id: "tag-5", name: "Eating out", color: "#f14f90" },
  { id: "tag-6", name: "Shopping", color: "#fa9fc3" },
  { id: "uncategorised", name: "Uncategorised", color: "#999999" },
];
const FALLBACK = ["#fdc05c","#f47d3d","#ceda4a","#c764a5","#4bb3dc","#f14f90","#fa9fc3","#38c4a1","#1fb174","#2d6fb3"];
const safe = (c: string | undefined, i: number) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : FALLBACK[i % FALLBACK.length]);
export function tagMap(custom: TagLike[]): Map<string, TagLike> {
  const map = new Map<string, TagLike>();
  [...BUILTIN_TAGS, ...custom].forEach((t, i) => map.set(t.id, { id: t.id, name: t.name, color: safe(t.color, i) }));
  return map;
}
const isPot = (t: LedgerTx) => t.bankMovement?.kind === "pot_transfer" && t.tagId === "uncategorised";
export function categoryOf(t: LedgerTx, tags: Map<string, TagLike>): string {
  return isPot(t) ? "Pot transfer" : tags.get(t.tagId)?.name ?? "Uncategorised";
}
const NOT_REFUND = new Set(["Income", "Uncategorised", "Pot transfer"]);
export function spendingForMonth(input: { transactions: LedgerTx[]; tags: Map<string, TagLike>; dashboardTagIds: string[]; month: string }) {
  const names = new Set(input.dashboardTagIds.map((id) => input.tags.get(id)?.name).filter(Boolean) as string[]);
  const colour = new Map([...input.tags.values()].map((t) => [t.name, t.color ?? "#999999"]));
  const groups = new Map<string, bigint>();
  for (const t of input.transactions) {
    if (!t.date.startsWith(input.month) || t.transferId || t.excludeFromReports) continue;
    const category = categoryOf(t, input.tags), amount = BigInt(t.amountMinor);
    if (!names.has(category)) continue;
    const refund = amount > 0n && !NOT_REFUND.has(category);
    if (!(amount < 0n || refund)) continue;
    groups.set(category, (groups.get(category) ?? 0n) - amount);
  }
  const categories = [...groups].filter(([, m]) => m > 0n)
    .map(([name, minor]) => ({ name, minor, color: colour.get(name) ?? "#999999" }))
    .sort((a, b) => (b.minor > a.minor ? 1 : b.minor < a.minor ? -1 : 0));
  const totalMinor = categories.reduce((s, c) => s + c.minor, 0n);
  return { totalMinor, categories };
}
export function uncategorisedCount(transactions: LedgerTx[]): number {
  return transactions.filter((t) => t.tagId === "uncategorised" && !t.manualTag && !t.transferId && !t.bankMovement && !t.excludeFromReports).length;
}
