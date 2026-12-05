import type { PoolClient } from "pg";
import { open, seal } from "./encryption";
export interface Preferences {
  view: "auto" | "desktop" | "phone";
  hidden: boolean;
  launchQuickView: boolean;
  notifications: boolean;
  billReminders: boolean;
  productEmails: boolean;
  researchEmails: boolean;
  reportGrouping: string;
  viewMonth: string;
  dashboardTagIds: string[];
  includeCredits: boolean;
  institutions: { id: string; name: string; kind: string }[];
  feedback: string;
  /** Optional; absent means automatic (detected) payday. */
  /** Optional; absent means ON when the server's AI connection is enabled. Strictly boolean when present. */
  automaticAi?: boolean;
  /** Optional free-text "what the AI knows about you"; aiWritten marks text last written by the AI. */
  moneyProfile?: { notes: string; updatedAt: string; aiWritten?: boolean; /** Notes before the last AI update, for one undo. */ previousNotes?: string };
  /** Optional; true stops the AI from updating moneyProfile. */
  moneyProfileLocked?: boolean;
  /** Optional push-notification choices; absent types default to on. */
  pushTypes?: { transactions: boolean; bills: boolean; payday: boolean; budgets: boolean; bankConsent?: boolean };
  pushHideAmounts?: boolean;
  payday?: { mode: "auto" | "manual"; next: string; frequency: "weekly" | "fourweekly" | "monthly" | "lastworkingday" };
}
const context = (owner: string, version: number) =>
  `veloquid:preferences:v1:${owner}:${version}`;
export async function loadPreferences(c: PoolClient, owner: string) {
  const row = (
    await c.query(
      "SELECT payload,version FROM preference_sets WHERE user_id=$1",
      [owner],
    )
  ).rows[0];
  return row
    ? {
        version: row.version as number,
        data: open<Preferences>(row.payload, context(owner, row.version)),
      }
    : null;
}
export async function storePreferences(
  c: PoolClient,
  owner: string,
  version: number,
  data: Preferences,
) {
  const next = version + 1;
  await c.query(
    "INSERT INTO preference_sets(user_id,payload,version) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload,version=excluded.version",
    [owner, JSON.stringify(seal(data, context(owner, next))), next],
  );
  return next;
}
// Newly created tags start visible on the dashboard; tags the user later
// unticks stay unticked because only tags absent from the previous tag set
// are added here.
export async function attachPreferenceTags(
  c: PoolClient,
  owner: string,
  added: Set<string>,
) {
  if (!added.size) return;
  const current = await loadPreferences(c, owner);
  if (!current) return;
  const missing = [...added].filter(
    (id) => !current.data.dashboardTagIds.includes(id),
  );
  if (missing.length)
    await storePreferences(c, owner, current.version, {
      ...current.data,
      dashboardTagIds: [...current.data.dashboardTagIds, ...missing],
    });
}
export async function detachPreferenceTags(
  c: PoolClient,
  owner: string,
  removed: Set<string>,
) {
  if (!removed.size) return;
  const current = await loadPreferences(c, owner);
  if (current && current.data.dashboardTagIds.some((id) => removed.has(id)))
    await storePreferences(c, owner, current.version, {
      ...current.data,
      dashboardTagIds: current.data.dashboardTagIds.filter(
        (id) => !removed.has(id),
      ),
    });
}
