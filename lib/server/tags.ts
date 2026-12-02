import {autoTagRuleSchema,type AutoTagRule} from "@/lib/domain/auto-tags";
import { forOwner } from "./db";
import type { PoolClient } from "pg";
import { attachPreferenceTags, detachPreferenceTags } from "./preference-storage";
import { detachLedgerTags } from "./ledger-storage";
import { detachBudgetTags } from "./budget-storage";
import { open, seal, fingerprint } from "./encryption";
import { HttpError, onlyFields, uuid } from "./http";
export interface Tag {
  id: string;
  name: string;
  color: string;
  icon: string;
  parent: string;
}
export interface TagSet {
  rules?: AutoTagRule[];
  tags: Tag[];
  detailed: boolean;
}
const builtins = [
  "Income",
  "Home",
  "Groceries",
  "Transport",
  "Bills",
  "Eating out",
  "Shopping",
  "Uncategorised",
];
const icons = [
  "home.svg",
  "shopping.svg",
  "dining.svg",
  "luggage.svg",
  "gifts.svg",
  "food.svg",
  "car.svg",
  "groceries.svg",
  "money.svg",
];
const context = (owner: string, version: number) =>
  `veloquid:tags:v1:${owner}:${version}`;
export const builtinTagIds = [
  "tag-0",
  "tag-1",
  "tag-2",
  "tag-3",
  "tag-4",
  "tag-5",
  "tag-6",
  "uncategorised",
];
export async function loadTags(c: PoolClient, owner: string) {
  const row = (
    await c.query("SELECT payload,version FROM tag_sets WHERE user_id=$1", [
      owner,
    ])
  ).rows[0];
  if(!row)return {version:0,tags:[] as Tag[],detailed:false,rules:[] as AutoTagRule[]};
  const data=open<TagSet>(row.payload,context(owner,row.version));
  const rules=autoTagRuleSchema.array().max(150).parse(data.rules??[]);
  return {version:row.version,...data,rules};
}
export async function readTags(owner: string) {
  return forOwner(owner, (c) => loadTags(c, owner));
}
function checked(input: Record<string, unknown>): TagSet {
  if (
    typeof input.detailed !== "boolean" ||
    !Array.isArray(input.tags) ||
    input.tags.length > 25
  )
    throw new HttpError(400, "Use up to 25 custom tags");
  const names = new Set(builtins.map((n) => n.toLowerCase())),
    ids = new Set<string>();
  const tags: Tag[] = input.tags.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new HttpError(400, "Invalid tag");
    const t = value as Record<string, unknown>;
    onlyFields(t, ["id", "name", "color", "icon", "parent"]);
    const id = uuid(t.id);
    if (ids.has(id)) throw new HttpError(400, "Duplicate tag");
    ids.add(id);
    if (typeof t.name !== "string" || !t.name.trim() || t.name.length > 40)
      throw new HttpError(400, "Tag names must contain 1–40 characters");
    const name = t.name.trim();
    if (names.has(name.toLowerCase()))
      throw new HttpError(400, "Choose a unique tag name");
    names.add(name.toLowerCase());
    if (typeof t.color !== "string" || !/^#[a-f0-9]{6}$/i.test(t.color))
      throw new HttpError(400, "Choose a valid tag colour");
    if (typeof t.icon !== "string" || !icons.includes(t.icon))
      throw new HttpError(400, "Choose an available tag icon");
    if (typeof t.parent !== "string" || t.parent.length > 40)
      throw new HttpError(400, "Choose an available parent tag");
    return {
      id,
      name,
      color: t.color.toLowerCase(),
      icon: t.icon,
      parent: t.parent,
    };
  });
  const byName = new Map(tags.map((t) => [t.name, t]));
  for (const tag of tags) {
    const seen = new Set([tag.name]);
    let parent = tag.parent;
    while (parent) {
      if (seen.has(parent))
        throw new HttpError(400, "Parent tags cannot form a cycle");
      seen.add(parent);
      if (builtins.includes(parent)) break;
      const node = byName.get(parent);
      if (!node) throw new HttpError(400, "Choose an available parent tag");
      parent = node.parent;
    }
  }
  return { tags, detailed: input.detailed };
}
export async function saveTags(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  onlyFields(input, ["version", "tags", "detailed"]);
  const key = uuid(keyValue);
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0)
    throw new HttpError(400, "A current tag version is required");
  const version = Number(input.version),
    data = checked(input),
    signature = fingerprint({ action: "tags.save", owner, version, data });
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "planning:" + owner,
    ]);
    const prior = (
      await c.query(
        "SELECT fingerprint,result FROM command_receipts WHERE user_id=$1 AND key=$2",
        [owner, key],
      )
    ).rows[0];
    if (prior) {
      if (prior.fingerprint !== signature)
        throw new HttpError(
          409,
          "The earlier tag save has different details. Reload before saving again.",
        );
      return prior.result;
    }
    const row = (
      await c.query(
        "SELECT version FROM tag_sets WHERE user_id=$1 FOR UPDATE",
        [owner],
      )
    ).rows[0];
    if ((row?.version ?? 0) !== version)
      throw new HttpError(
        409,
        "Tags changed in another tab. Reload before saving again.",
      );
    const previous = await loadTags(c, owner);
    const remaining = new Set(data.tags.map((t) => t.id));
    await detachBudgetTags(
      c,
      owner,
      new Set(
        previous.tags.filter((t) => !remaining.has(t.id)).map((t) => t.id),
      ),
    );
    await detachLedgerTags(
      c,
      owner,
      new Set(
        previous.tags.filter((t) => !remaining.has(t.id)).map((t) => t.id),
      ),
    );
    await detachPreferenceTags(
      c,
      owner,
      new Set(
        previous.tags.filter((t) => !remaining.has(t.id)).map((t) => t.id),
      ),
    );
    const known = new Set(previous.tags.map((t) => t.id));
    await attachPreferenceTags(
      c,
      owner,
      new Set(data.tags.filter((t) => !known.has(t.id)).map((t) => t.id)),
    );
    const next = version + 1,
      payload = seal({...data,rules:previous.rules.filter(r=>builtinTagIds.includes(r.tagId)||remaining.has(r.tagId))}, context(owner, next));
    await c.query(
      "INSERT INTO tag_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version",
      [owner, JSON.stringify(payload), next],
    );
    const result = { action: "tags.save", version: next };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
