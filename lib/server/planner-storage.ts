import type { PoolClient } from "pg";
import { open, seal } from "./encryption";
export interface Prediction {
  id: string;
  name: string;
  amountMinor: string;
  date: string;
  account: string | null;
  frequency: string;
  interval: number;
  seriesId: string | null;
  paid: boolean;
}
export interface PlannerSet {
  events: Prediction[];
  selectedAccounts: string[];
}
const context = (owner: string, version: number) =>
  `veloquid:planner:v1:${owner}:${version}`;
export async function loadPlanner(c: PoolClient, owner: string) {
  const row = (
    await c.query("SELECT payload,version FROM planner_sets WHERE user_id=$1", [
      owner,
    ])
  ).rows[0];
  return row
    ? {
        version: row.version as number,
        ...open<PlannerSet>(row.payload, context(owner, row.version)),
      }
    : {
        version: 0,
        events: [] as Prediction[],
        selectedAccounts: [] as string[],
      };
}
export async function storePlanner(
  c: PoolClient,
  owner: string,
  version: number,
  data: PlannerSet,
) {
  const next = version + 1,
    payload = seal(data, context(owner, next));
  await c.query(
    "INSERT INTO planner_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version",
    [owner, JSON.stringify(payload), next],
  );
  return next;
}
// Predictions are retained as unassigned when an owned account is removed.
export async function detachPlannerAccount(
  c: PoolClient,
  owner: string,
  id: string,
) {
  const data = await loadPlanner(c, owner);
  if (
    !data.selectedAccounts.includes(id) &&
    !data.events.some((e) => e.account === id)
  )
    return;
  await storePlanner(c, owner, data.version, {
    selectedAccounts: data.selectedAccounts.filter((account) => account !== id),
    events: data.events.map((event) =>
      event.account === id ? { ...event, account: null } : event,
    ),
  });
}
