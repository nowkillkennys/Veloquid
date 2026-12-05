// Pure model for the Endute UI: view types, wording and matching. No network, no storage.
export const ENDUTE_PORTAL = "https://connect.endute.com";
export interface EnduteIncomplete { reason: string; count: number; at: string }
export interface EnduteAccountView { id: string; institution: string; name: string; maskedIdentifier: string | null; type: string; status: string | null; sandbox: boolean; lastSyncedAt: string | null; consentRenewalDue: string | null; linkedAccountId: string | null; sync: { lastSuccessAt: string | null; incomplete: EnduteIncomplete | null; balance: { asOf: string | null; rounded: boolean } | null } | null }
export interface QuarantineItem { key: string; endAccountId: string; reason: string; date: string | null; description: string | null; amount: string | null }
export interface FlagItem { ledgerId: string; reason: string; date: string | null; description: string | null; amountMinor: string | null }
export const quarantineReason = (r: string) => r === "conflict" ? "Conflicts with your saved version" : r === "currency" ? "Not in GBP" : r === "bad_amount" ? "Unreadable amount" : "Unreadable row";
export const flagReason = (r: string) => r === "one_sided" ? "Looks like a transfer but no matching leg was found" : "Several possible matches; not paired";
export interface EnduteStatus {
  configured: boolean; ready: boolean; phase?: "active" | "disconnected"; pause?: string | null;
  settings?: { autoRefresh: boolean; useCategories: boolean; allowSandbox: boolean };
  snapshotAt?: string | null; hasReview?: boolean; lastRun?: { at: string; trigger: string; imported: number; transfers: number; ok: boolean; error: string | null } | null;
  connections?: { id: string; institution: string; status: string; expiresAt: string | null; sandbox: boolean }[];
  accounts?: EnduteAccountView[]; quarantineCount?: number; flagCount?: number;
  quarantine?: QuarantineItem[]; flags?: FlagItem[];
  webhook?: { secretConfigured: boolean; verifyCode: { code: string; expiresAt: string } | null; lastEventAt: string | null; lastEventType: string | null; jobs: { queued: number; failed: number } };
}
export interface DiscoveryAccount { id: string; institution: string; name: string; maskedIdentifier: string | null; type: string; sandbox: boolean; eligible: boolean; reason: string | null; defaultAction: "create" | "skip"; duplicateOfDirect: boolean; linkedAccountId: string | null; estimatedRows?: Record<string, number | null> }
export interface Discovery { version: number; accounts: DiscoveryAccount[]; localAccounts: { id: string; name: string; kind: string; version: number }[]; connections: { institution: string; status: string }[] }
export interface ReviewAccount { endAccountId: string; action: "create" | "match"; name: string; type: string; newAccount: boolean; balance: { minor: string; asOf: string | null; rounded: boolean } | null; invalid: number; complete: boolean; rows: number }
export interface Review { version: number; historyDays: number; windows: { days: number; rows: number }[]; previewId: string; digest: string; useCategories: boolean; autoRefresh: boolean; accounts: ReviewAccount[]; rows: { rowId: string; endAccountId: string; date: string; description: string; amountMinor: string; category: string | null; transfer?: boolean }[] }

const norm = (v: string) => v.normalize("NFKC").toLocaleLowerCase("en-GB").replace(/[^a-z0-9]+/g, " ").trim();
/** "Live via Endute" only for institutions actually present in /v1/connections (never from marketing coverage). */
export function isLiveViaEndute(status: EnduteStatus | null | undefined, institution: string): boolean {
  if (!status?.configured || !status.ready || status.phase === "disconnected") return false;
  const want = norm(institution);
  if (want.length < 3) return false;
  return (status.connections ?? []).some((c) => c.status === "linked" && (norm(c.institution) === want));
}
export function statusLabel(s: string | null | undefined) {
  switch (s) { case "enabled": return "Active"; case "disabled": return "Turned off in Endute"; case "linked": return "Linked"; case "suspended": return "Suspended"; case "expired": return "Expired"; case "awaiting_auth": return "Waiting for you in Endute"; case "initiated": return "Starting"; case "rejected": return "Rejected"; case "error": return "Error"; default: { const t = s ? s.replaceAll("_", " ") : ""; return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Unknown"; } }
}
export const renewalText = (due: string | null | undefined) => {
  if (!due) return null; const t = Date.parse(due); if (Number.isNaN(t)) return null;
  return `Renew access in Endute by ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
};
export function pauseText(pause: string | null | undefined) {
  if (pause === "subscription_lapsed") return "Endute subscription lapsed. Your data is kept and syncing is paused.";
  if (pause === "invalid_key") return "Endute rejected the API key. Create a new key in Endute and update the private key file; syncing is paused.";
  if (pause === "not_available") return "Endute Connect is not available for this key; syncing is paused.";
  return null;
}
export function incompleteText(i: EnduteIncomplete | null | undefined) {
  if (!i) return null;
  const why: Record<string, string> = { invalid_rows: `${i.count} row(s) from Endute could not be read and were set aside`, page_cap: "Endute returned more history than one run reads", conflict: "Some Endute rows conflict with saved records", capacity: "The 1,000-transaction limit was reached", unavailable: "Endute was unavailable" };
  return `Incomplete run: ${why[i.reason] ?? "needs attention"}. Balances and checkpoints were not advanced.`;
}
export const SYNC_NOW_NOTE = "Sync now fetches the latest data Endute has. Endute refreshes from your bank on its own schedule (about every 2 hours at best), so it may not be newer than the last Endute sync.";
export const DISCONNECT_NOTE = "Disconnecting stops Veloquid reading from Endute. Saved history is kept. To revoke access fully, delete the API key in Endute and the private key file on the server.";
export function enduteSecurityRow(s: EnduteStatus | null): string {
  if (!s) return "Status unavailable";
  if (!s.configured) return "Not configured on this server";
  if (!s.ready) return "Configured; database setup pending";
  if (s.phase === "disconnected") return "Disconnected (history kept)";
  if (s.pause) return "Paused: " + (pauseText(s.pause) ?? s.pause);
  return `Read-only; ${(s.accounts ?? []).filter((a) => a.linkedAccountId).length} linked account(s)`;
}
