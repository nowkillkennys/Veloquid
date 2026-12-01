import type { PoolClient } from "pg";
import { open, seal } from "./encryption";
export interface Budget {
  id: string;
  name: string;
  limitMinor: string;
  tagIds: string[];
  color: string;
}
export interface BudgetSet {
  budgets: Budget[];
  duration: string;
  start: string;
}
const context = (owner: string, version: number) =>
  `veloquid:budgets:v1:${owner}:${version}`;
export async function loadBudgets(c: PoolClient, owner: string) {
  const row = (
    await c.query("SELECT payload,version FROM budget_sets WHERE user_id=$1", [
      owner,
    ])
  ).rows[0];
  return row
    ? {
        version: row.version as number,
        ...open<BudgetSet>(row.payload, context(owner, row.version)),
      }
    : {
        version: 0,
        budgets: [] as Budget[],
        duration: "Monthly",
        start: new Date().toISOString().slice(0, 7) + "-01",
      };
}
export async function storeBudgets(
  c: PoolClient,
  owner: string,
  version: number,
  data: BudgetSet,
) {
  const next = version + 1,
    payload = seal(data, context(owner, next));
  await c.query(
    "INSERT INTO budget_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version",
    [owner, JSON.stringify(payload), next],
  );
  return next;
}
// Called while holding the same owner planning lock as tag/budget saves.
export async function detachBudgetTags(
  c: PoolClient,
  owner: string,
  removed: Set<string>,
) {
  if (!removed.size) return;
  const current = await loadBudgets(c, owner);
  if (!current.budgets.some((b) => b.tagIds.some((id) => removed.has(id))))
    return;
  await storeBudgets(c, owner, current.version, {
    duration: current.duration,
    start: current.start,
    budgets: current.budgets.map((b) => ({
      ...b,
      tagIds: b.tagIds.filter((id) => !removed.has(id)),
    })),
  });
}
