import type { LedgerTx, TagLike } from "../home/types";
import { BUILTIN_TAGS } from "../home/spending";
import { normaliseMerchant } from "../spending/quick-tag";

export interface Tag { id: string; name: string; color: string; icon: string; parent: string }
export interface AutoRule { id: string; merchant: string; tagId: string; enabled: boolean; displayName?: string; excludeFromReports?: boolean }
export interface TagSet { version: number; tags: Tag[]; detailed: boolean; rules: AutoRule[] }
export interface TagsBody { version: number; tags: Tag[]; detailed: boolean }

export const MAX_TAGS = 25;
export const MAX_RULES = 150;
export const DEFAULT_COLOUR = "#2196f3";
export const BUILTIN_NAMES: readonly string[] = BUILTIN_TAGS.map((t) => t.name);
export const BUILTIN_IDS: readonly string[] = BUILTIN_TAGS.map((t) => t.id);
export const TAG_ICONS: readonly (readonly [string, string])[] = [
  ["Home", "home.svg"], ["Shopping", "shopping.svg"], ["Eating out", "dining.svg"], ["Travel", "luggage.svg"], ["Gifts", "gifts.svg"],
  ["Food", "food.svg"], ["Car", "car.svg"], ["Groceries", "groceries.svg"], ["Money", "money.svg"],
];
export const PALETTE: readonly string[] = ["#fdc05c", "#f47d3d", "#ceda4a", "#c764a5", "#4bb3dc", "#f14f90", "#fa9fc3", "#38c4a1", "#1fb174", "#2d6fb3"];
export const NEW_TAG = "__new";

/** Mirrors the server's tag checks (lib/server/tags.ts `checked`) so mistakes are caught before a save. */
export function checkTags(tags: Tag[]): string | null {
  if (tags.length > MAX_TAGS) return "Use up to 25 custom tags";
  const names = new Set(BUILTIN_NAMES.map((n) => n.toLowerCase()));
  for (const t of tags) {
    const name = t.name.trim();
    if (!name || t.name.length > 40) return "Tag names must contain 1–40 characters";
    if (names.has(name.toLowerCase())) return "Choose a unique tag name";
    names.add(name.toLowerCase());
    if (!/^#[a-f0-9]{6}$/i.test(t.color)) return "Choose a valid tag colour";
    if (!TAG_ICONS.some(([, f]) => f === t.icon)) return "Choose an available tag icon";
    if (t.parent.length > 40) return "Choose an available parent tag";
  }
  const byName = new Map(tags.map((t) => [t.name, t]));
  for (const tag of tags) {
    const seen = new Set([tag.name]);
    let parent = tag.parent;
    while (parent) {
      if (seen.has(parent)) return "Parent tags cannot form a cycle";
      seen.add(parent);
      if (BUILTIN_NAMES.includes(parent)) break;
      const node = byName.get(parent);
      if (!node) return "Choose an available parent tag";
      parent = node.parent;
    }
  }
  return null;
}

/** Names of every tag below `name` in the parent tree (used to keep parent choices acyclic). */
export function descendantNames(tags: Tag[], name: string): Set<string> {
  const out = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of tags) if (!out.has(t.name) && t.name !== name && (t.parent === name || out.has(t.parent))) { out.add(t.name); grew = true; }
  }
  return out;
}
/** Parent choices for a tag: every other tag except its own descendants. */
export function parentOptions(set: TagSet, id: string | null): string[] {
  const self = set.tags.find((t) => t.id === id);
  const below = self ? descendantNames(set.tags, self.name) : new Set<string>();
  return [...BUILTIN_NAMES, ...set.tags.filter((t) => t.id !== id && !below.has(t.name)).map((t) => t.name)];
}

/** Adds or replaces one tag. Children of a renamed tag follow it (never orphaned); every other field is kept as saved. */
export function buildTagUpsert(set: TagSet, input: Tag): TagsBody {
  const existing = set.tags.find((t) => t.id === input.id);
  const row: Tag = { ...input, name: input.name.trim() };
  const tags = set.tags.map((t) => ({ ...t, parent: existing && t.parent === existing.name ? row.name : t.parent }));
  const i = tags.findIndex((t) => t.id === row.id);
  if (i < 0) tags.push(row); else tags[i] = row;
  return { version: set.version, tags, detailed: set.detailed };
}
export function validateTag(set: TagSet, input: Tag): string | null {
  if (input.parent && input.parent === input.name.trim()) return "Choose a different parent tag.";
  return checkTags(buildTagUpsert(set, input).tags);
}
/** Removing a tag clears it as a parent. The server removes it from budgets, entries and rules. */
export function buildTagDelete(set: TagSet, id: string): TagsBody {
  const row = set.tags.find((t) => t.id === id);
  return { version: set.version, tags: set.tags.filter((t) => t.id !== id).map((t) => ({ ...t, parent: row && t.parent === row.name ? "" : t.parent })), detailed: set.detailed };
}
export const buildDetailed = (set: TagSet, detailed: boolean): TagsBody => ({ version: set.version, tags: set.tags.map((t) => ({ ...t })), detailed });

export interface Usage { entries: number; rules: number; budgets: number; children: number }
export function tagUsage(set: TagSet, id: string, transactions: LedgerTx[], budgetTagIds: string[][]): Usage {
  const tag = set.tags.find((t) => t.id === id);
  return {
    entries: transactions.filter((t) => t.tagId === id).length,
    rules: set.rules.filter((r) => r.tagId === id).length,
    budgets: budgetTagIds.filter((ids) => ids.includes(id)).length,
    children: tag ? set.tags.filter((t) => t.parent === tag.name).length : 0,
  };
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export function usageText(u: Usage): string {
  const parts = [plural(u.entries, "entry", "entries")];
  if (u.rules) parts.push(plural(u.rules, "rule", "rules"));
  if (u.budgets) parts.push(plural(u.budgets, "budget", "budgets"));
  return parts.join(" · ");
}
/** Legacy delete wording, plus what the server will do to this tag's rules and budgets. */
export function deleteWarning(u: Usage): string {
  let text = "Permanently delete this custom tag? It will be removed from saved budget selections. Saved transactions using it move to Uncategorised, and child tags lose this parent.";
  if (u.rules) text += ` ${plural(u.rules, "automatic tagging rule that targets", "automatic tagging rules that target")} it will also be removed.`;
  return text;
}

// ---- Automatic tagging rules ----
export interface RuleDraft { merchant: string; tag: string; tagName: string; displayName: string; excludeFromReports: boolean; applyExisting: boolean }
export interface RuleSnapshot { version: number; ledgerVersion: number; merchant: string }
export const blankDraft = (): RuleDraft => ({ merchant: "", tag: NEW_TAG, tagName: "", displayName: "", excludeFromReports: false, applyExisting: false });
/** Legacy "Always tag this merchant" prefill: the entry's tag (or a new tag) with an explicit backfill choice left visible. */
export function draftFromShortcut(input: { merchant: string; tagId?: string }): RuleDraft {
  const merchant = input.merchant.slice(0, 80);
  const known = input.tagId && input.tagId !== "uncategorised";
  return { merchant, tag: known ? input.tagId! : NEW_TAG, tagName: /national[\s-]*lottery/i.test(merchant) ? "Gambling" : "", displayName: "", excludeFromReports: false, applyExisting: true };
}
export const draftFromRule = (rule: AutoRule): RuleDraft => ({ merchant: rule.merchant, tag: rule.tagId, tagName: "", displayName: rule.displayName ?? "", excludeFromReports: rule.excludeFromReports === true, applyExisting: false });
export function validateRuleDraft(d: RuleDraft, previewed: string | null): string | null {
  const merchant = d.merchant.trim();
  if (merchant.length < 2 || !normaliseMerchant(merchant)) return "Enter a merchant description";
  if (merchant.length > 80) return "Merchant description is too long";
  if (d.tag === NEW_TAG && !d.tagName.trim()) return "Enter a tag name or choose a tag";
  if (d.tag === NEW_TAG && d.tagName.trim().length > 40) return "Tag names must contain 1–40 characters";
  if (d.displayName.trim().length > 80) return "The display name is too long";
  if (previewed !== merchant) return "Preview matches for this merchant before saving.";
  return null;
}
/** Editing keeps the rule's stored enabled flag; the server merges everything into the stored rule list. */
export function buildRuleSave(snap: RuleSnapshot, d: RuleDraft, editing: AutoRule | null) {
  return {
    action: "save" as const, id: editing?.id ?? null, version: snap.version, ledgerVersion: snap.ledgerVersion, merchant: d.merchant.trim(),
    ...(d.tag === NEW_TAG ? { tagName: d.tagName.trim() } : { tagId: d.tag }),
    enabled: editing?.enabled ?? true, displayName: d.displayName.trim(), excludeFromReports: d.excludeFromReports, applyExisting: d.applyExisting,
  };
}
export const buildRuleRemove = (snap: RuleSnapshot, id: string) => ({ action: "remove" as const, id, version: snap.version, ledgerVersion: snap.ledgerVersion, applyExisting: false });
export const buildStarter = (snap: RuleSnapshot, applyExisting: boolean) => ({ action: "starter" as const, id: null, version: snap.version, ledgerVersion: snap.ledgerVersion, applyExisting });
export function ruleTarget(rule: AutoRule, tags: Map<string, TagLike>): string {
  return rule.tagId === "uncategorised" ? "(rename only)" : tags.get(rule.tagId)?.name ?? "Unavailable tag";
}
export const starterTarget = (tag: string, tags: Map<string, TagLike>): string => tags.get(tag)?.name ?? tag;

// ---- Merchants ----
export interface MerchantGroup { name: string; count: number; totalMinor: bigint }
/** Legacy merchant browser: group entries by their name, filter by search text, alphabetical. */
export function merchantGroups(transactions: LedgerTx[], query: string): MerchantGroup[] {
  const q = query.trim().toLowerCase(), map = new Map<string, MerchantGroup>();
  for (const t of transactions) {
    if (q && !t.name.toLowerCase().includes(q)) continue;
    const g = map.get(t.name) ?? { name: t.name, count: 0, totalMinor: 0n };
    g.count++; g.totalMinor += BigInt(t.amountMinor);
    map.set(t.name, g);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}
