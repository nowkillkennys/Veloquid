import { forOwner } from "./db";
import { fingerprint } from "./encryption";
import { HttpError, onlyFields, uuid } from "./http";
import { parsePence } from "@/lib/domain/accounts";
import { loadTags, builtinTagIds } from "./tags";
import {
  loadBudgets,
  storeBudgets,
  type BudgetSet,
  type Budget,
} from "./budget-storage";
export async function readBudgets(owner: string) {
  return forOwner(owner, async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "planning:" + owner,
    ]);
    return {
      ...(await loadBudgets(c, owner)),
      tagSet: await loadTags(c, owner),
    };
  });
}
function checked(input: Record<string, unknown>): BudgetSet {
  if (!Array.isArray(input.budgets) || input.budgets.length > 20)
    throw new HttpError(400, "Use up to 20 budgets");
  if (
    typeof input.duration !== "string" ||
    !["Weekly", "Four-weekly", "Monthly"].includes(input.duration)
  )
    throw new HttpError(400, "Choose a budget duration");
  if (
    typeof input.start !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.start) ||
    Number(input.start.slice(0, 4)) < 1900 ||
    Number(input.start.slice(0, 4)) > 9998 ||
    !Number.isFinite(Date.parse(input.start + "T12:00:00Z")) ||
    new Date(input.start + "T12:00:00Z").toISOString().slice(0, 10) !==
      input.start
  )
    throw new HttpError(400, "Choose a valid budget start date");
  const ids = new Set<string>(),
    names = new Set<string>();
  const budgets: Budget[] = input.budgets.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new HttpError(400, "Invalid budget");
    const row = value as Record<string, unknown>;
    onlyFields(row, ["id", "name", "limit", "tagIds", "color"]);
    const id = uuid(row.id);
    if (ids.has(id)) throw new HttpError(400, "Duplicate budget");
    ids.add(id);
    if (
      typeof row.name !== "string" ||
      !row.name.trim() ||
      row.name.length > 40
    )
      throw new HttpError(400, "Budget names must contain 1–40 characters");
    const name = row.name.trim();
    if (names.has(name.toLowerCase()))
      throw new HttpError(400, "Choose a unique budget name");
    names.add(name.toLowerCase());
    let limitMinor: string;
    try {
      const pence = parsePence(row.limit);
      if (pence <= 0n || pence > 100000000n) throw new Error();
      limitMinor = pence.toString();
    } catch {
      throw new HttpError(
        400,
        "Enter a budget target from £0.01 to £1,000,000 with at most two decimal places",
      );
    }
    if (typeof row.color !== "string" || !/^#[a-f0-9]{6}$/i.test(row.color))
      throw new HttpError(400, "Invalid budget colour");
    if (
      !Array.isArray(row.tagIds) ||
      row.tagIds.length > 32 ||
      row.tagIds.some((id) => typeof id !== "string") ||
      new Set(row.tagIds).size !== row.tagIds.length
    )
      throw new HttpError(400, "Choose valid budget tags");
    return {
      id,
      name,
      limitMinor,
      color: row.color.toLowerCase(),
      tagIds: row.tagIds as string[],
    };
  });
  return { budgets, duration: input.duration, start: input.start };
}
export async function saveBudgets(
  owner: string,
  keyValue: unknown,
  input: Record<string, unknown>,
) {
  onlyFields(input, ["version", "budgets", "duration", "start"]);
  const key = uuid(keyValue);
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0)
    throw new HttpError(400, "A current budget version is required");
  const version = Number(input.version),
    data = checked(input),
    signature = fingerprint({ action: "budgets.save", owner, version, data });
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
          "The earlier budget save has different details. Reload before saving again.",
        );
      return prior.result;
    }
    const current = await loadBudgets(c, owner);
    if (current.version !== version)
      throw new HttpError(
        409,
        "Budgets changed in another tab or a tracked tag was removed. Reload before saving again.",
      );
    const tags = await loadTags(c, owner),
      allowed = new Set([
        ...builtinTagIds.filter((id) => id !== "tag-0"),
        ...tags.tags.map((t) => t.id),
      ]);
    if (data.budgets.some((b) => b.tagIds.some((id) => !allowed.has(id))))
      throw new HttpError(
        409,
        "A tracked tag changed or no longer exists. Reload before saving again.",
      );
    const next = await storeBudgets(c, owner, version, data),
      result = { action: "budgets.save", version: next };
    await c.query(
      "INSERT INTO command_receipts(user_id,key,fingerprint,result) VALUES($1,$2,$3,$4)",
      [owner, key, signature, JSON.stringify(result)],
    );
    return result;
  });
}
