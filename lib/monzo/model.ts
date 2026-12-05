// Pure model for the Monzo screen: view types, wording and exact request bodies. No network, no storage.
export interface MonzoSync { enabled: boolean; lastSuccessAt: string | null; error: string | null; nextAttemptAt?: string | null }
export interface MonzoConnection { id: string; version: number; generation?: number; phase: string; updatedAt: string; mappedAccounts?: number; accountIds?: string[]; sync?: MonzoSync }
export interface MonzoStatusFull { ready: boolean; configured?: boolean; connections: MonzoConnection[] }
export interface Choice { choiceId: string; parentChoiceId: string | null; accountId: string | null; name: string; kind: string; availableMinor: string; observedAt?: string; disabled?: boolean }
export interface LocalAccount { id: string; name: string; kind: string; version: number }
export interface Discovery { connection: MonzoConnection; choices: Choice[]; accounts: LocalAccount[] }
export interface BundleAccount { choiceId?: string; parentChoiceId: string | null; name: string; availableMinor: string; observedAt: string; newAccount?: boolean }
export interface BundleRow { rowId: string; date: string; description: string; amountMinor: string; status: string; excludeFromReports?: boolean; needsClassification?: boolean }
export interface Bundle { connection: MonzoConnection; previewId: string; digest: string; days: number; accounts: BundleAccount[]; rows: BundleRow[] }

/** Exact pennies from a minor-unit string; never goes through floating point. */
export function cash(value: string): string {
  const n = BigInt(value), a = n < 0n ? -n : n;
  return `${n < 0n ? "-" : ""}£${(a / 100n).toLocaleString("en-GB")}.${String(a % 100n).padStart(2, "0")}`;
}
export function ago(iso: string | null | undefined, now = Date.now()): string {
  const t = Date.parse(iso ?? "");
  if (!iso || Number.isNaN(t)) return "not yet";
  const s = Math.round((now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
export const phaseLabel = (phase: string) => phase.replaceAll("_", " ");
/** The connection shown: the selected one, else connected, else awaiting approval, else the latest. */
export function pickConnection(status: MonzoStatusFull | null, selectedId: string): MonzoConnection | undefined {
  const rows = status?.connections ?? [];
  return rows.find((c) => c.id === selectedId) ?? rows.find((c) => c.phase === "connected") ?? rows.find((c) => c.phase === "awaiting_approval") ?? rows.at(-1);
}
export function syncErrorText(error: string): string {
  if (error === "permission") return "Monzo needs you to re-approve access (this happens roughly every 90 days). Use Authorise with Monzo, then approve in the Monzo app.";
  if (error === "rate_limit") return "Monzo asked us to slow down; sync will retry later.";
  if (error === "review_required") return "Some changes need your review. Open More options, then Review accounts & import.";
  return error.replaceAll("_", " ");
}
/** Replaces (or adds) one connection in a status snapshot. */
export function withConnection(status: MonzoStatusFull | null, value: MonzoConnection): MonzoStatusFull {
  const base = status ?? { ready: true, configured: true, connections: [] };
  return { ...base, connections: base.connections.filter((c) => c.id !== value.id).concat(value) };
}
export const reauthorise = (c: MonzoConnection | undefined) => !c || ["disconnected", "reconnect", "revocation_uncertain"].includes(c.phase);

/** Existing unlinked accounts of the right kind that a choice may be matched to. */
export function matchOptions(d: Discovery, choice: Choice): LocalAccount[] {
  const kind = choice.kind === "current" ? "current" : "savings";
  return d.accounts.filter((a) => a.kind === kind && !d.choices.some((c) => c.accountId === a.id));
}
export function choiceState(d: Discovery, choice: Choice) {
  const linked = d.accounts.find((a) => a.id === choice.accountId) ?? null;
  const parent = d.choices.find((r) => r.choiceId === choice.parentChoiceId) ?? null;
  return { linked, parent, disabled: Boolean(choice.disabled) || Boolean(choice.accountId && !linked) };
}
export interface SelectForm { days: number; picked: string[]; name: Record<string, string>; target: Record<string, string> }
/** Body for POST /api/monzo/combined, built exactly as the legacy screen did. */
export function buildCombinedBody(c: MonzoConnection, d: Discovery, f: SelectForm) {
  return {
    id: c.id, version: c.version, days: f.days,
    selections: f.picked.map((choiceId) => {
      const accountId = f.target[choiceId] ?? "", account = d.accounts.find((a) => a.id === accountId);
      return { choiceId, accountId: accountId || null, accountVersion: account?.version ?? null, name: f.name[choiceId] ?? "" };
    }),
  };
}
export interface ConfirmForm { rows: string[]; exclude: Record<string, boolean>; automatic: boolean; categorise: boolean; reviewed: boolean }
/** Body for POST /api/monzo/confirm; null until the one combined acknowledgement is ticked. */
export function buildConfirmBody(b: Bundle, f: ConfirmForm) {
  if (!f.reviewed) return null;
  return {
    id: b.connection.id, version: b.connection.version, previewId: b.previewId, digest: b.digest, autoRefresh: f.automatic,
    ...(f.categorise ? { applyCategoriesToExisting: true } : {}), acknowledgeCombined: true,
    rows: f.rows.map((rowId) => ({ rowId, excludeFromReports: Boolean(f.exclude[rowId]) })),
  };
}
export const initialExclusions = (b: Bundle): Record<string, boolean> => Object.fromEntries(b.rows.map((r) => [r.rowId, Boolean(r.excludeFromReports)]));
/** Automatic refresh is on by default for a new import (user-approved); an existing connection keeps its own setting. */
export const automaticDefault = (c: MonzoConnection) => c.sync?.enabled !== false;

export const SYNC_RESULT = (r: { needsReview?: boolean; skipped?: boolean }) =>
  r.needsReview ? "Some updates need review. Choose accounts / review import to continue." : r.skipped ? "Refresh is not due yet. Please wait before trying again." : "Accounts, balances and transactions refreshed.";
export const CATEGORISE_RESULT = (r: { needsReview?: boolean; skipped?: boolean; categorised?: number; named?: number }) =>
  r.needsReview ? "Some updates need review first. Choose accounts / review import, and tick the categorise option before confirming."
    : r.skipped ? "Refresh is not due yet. Please wait before trying again."
    : `Categorised ${Number(r.categorised || 0)} existing entries and named ${Number(r.named || 0)} payees from Monzo.`;
export const INSTANT_RESULT = (r: { accounts: number; added: number }) =>
  `Instant updates are on for ${Number(r.accounts)} Monzo account${Number(r.accounts) === 1 ? "" : "s"} (${Number(r.added)} newly registered).`;

export const CATEGORISE_CONFIRM = "Refresh from Monzo, use Monzo’s categories for saved entries that are still Uncategorised, and show payee names for bank transfers that still show only a reference? Only entries in the linked history window change. Manual tags, merchant-rule tags, transfers and pot movements are kept. Take a backup first if you have not recently.";
export const INSTANT_CONFIRM = "Ask Monzo to notify Veloquid when a transaction happens on your linked Monzo accounts? This registers a webhook with Monzo. A notification only triggers a normal sync; nothing in it is saved.";
export const DISCONNECT_CONFIRM = "Disconnect Monzo? Local reads and imports stop immediately. If Monzo’s own logout cannot be confirmed it stays visible here. Saved accounts and history remain in Veloquid.";

/** Only Monzo's own authorisation origin may be navigated to. */
export function monzoAuthorisationUrl(raw: string): string {
  const url = new URL(raw);
  if (url.origin !== "https://auth.monzo.com") throw new Error("Unexpected Monzo destination");
  return url.href;
}

export type Guide = "approval" | "discover" | "stage" | null;
/** Guided connect: what the screen should do next on its own (read-only checks; saving still needs the one confirmation). */
export function guideStep(i: { c: MonzoConnection | undefined; tries: number; discovered: boolean; bundled: boolean; autoStaged: boolean }): Guide {
  const { c } = i;
  if (!c) return null;
  if (c.phase === "awaiting_approval" && i.tries < 36) return "approval";
  if (c.phase === "connected" && !c.sync && !i.discovered && !i.bundled && i.tries < 40) return "discover";
  if (c.phase === "connected" && !c.sync && i.discovered && !i.bundled && !i.autoStaged) return "stage";
  return null;
}

/** Reads and removes the bounded Monzo return marker so a reload can never replay the completion. */
export function consumeReturnMarker(search: string): { isReturn: boolean; search: string } {
  const params = new URLSearchParams(search), isReturn = params.has("monzo_return");
  if (!isReturn) return { isReturn: false, search };
  params.delete("monzo_return");
  const q = params.toString();
  return { isReturn: true, search: q ? "?" + q : "" };
}

export const REVOCATION_CONFIRM = "Retry asking Monzo to revoke Veloquid’s access? Local reads and imports stay stopped. If Monzo still cannot confirm it, remove Veloquid’s access in Monzo. Saved accounts and history remain in Veloquid.";
