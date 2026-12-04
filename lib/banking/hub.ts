// Pure model for the Bank connections hub (aggregator section). Providers stay latched unless the authenticated
// status endpoint enables one; no wording here may imply a live or production bank feed.
export interface ProviderStatusView { id: string; name: string; enabled: boolean }
export interface BankingStatusView { environment: string | null; providers: ProviderStatusView[]; institutions: { id: string; name: string }[] }
export interface BankConnectionRow { id: string; state: string; institutionLabel: string; environment?: string }
export interface BankAttempt { provider: string; environment: string; createdAt: string; phase: string; expired?: boolean; connectionId?: string | null }
export interface BankDetail {
  connection: { id: string; state: string; institutionLabel: string; environment: string; lastSuccessfulSyncAt?: string | null; consentExpiresAt?: string | null };
  runtimeVersion: number;
  accounts: { choiceId: string; name: string; currency: string; kind: string; maskedIdentification?: string; balance?: { type: string; signedMinor: string; observedAt: string } | null; accountId: string | null }[];
  job: { state: string; kind: string; error?: string } | null;
}

/** Same validity rule the legacy hub applied: the hub is only active when a provider says it is enabled. */
export const providersEnabled = (s: BankingStatusView | null) => s?.providers.some((p) => p.enabled) === true;
/** Fail closed: an unexpected status shape is treated as "unavailable", never as enabled. */
export function validStatus(v: unknown): BankingStatusView | null {
  const s = v as BankingStatusView | null;
  if (!s || !Array.isArray(s.providers) || s.providers.length !== 2 || s.providers.some((p) => typeof p.enabled !== "boolean") || !Array.isArray(s.institutions)) return null;
  return s;
}
export const statusText = (s: string) => ({ awaiting_mapping: "Choose and match accounts", connected: "Connected", reconnect_required: "Reconnect required", disconnect_pending: "Disconnect pending", disconnected: "Disconnected" } as Record<string, string>)[s] || "Needs review";
export const providerHandoff = (id: string) => (id === "plaid" ? "Personal production access declined — Sandbox test data only" : "Awaiting personal-use and UK access confirmation — not connected");
export const attemptText = (a: BankAttempt) =>
  a.phase === "finished" ? "Authorisation was saved. Review the connection below."
    : a.phase === "uncertain" || a.phase === "exchanging" ? "Authorisation was interrupted or its outcome is uncertain. Review saved connections and the provider’s access/consent settings before starting again. Veloquid will not reuse the code automatically."
    : a.expired ? "This attempt expired without confirmed completion. Check provider-side access if you approved consent."
    : "Authorisation has not completed. Finish the original bank page or let this attempt expire before starting another.";
/** Only HTTPS destinations are navigated to; Plaid uses its hosted link, Enable Banking its authorisation URL. */
export function startDestination(r: { provider?: string; hostedLinkUrl?: string; authorizationUrl?: string }): string {
  const url = new URL(r.provider === "plaid" ? String(r.hostedLinkUrl) : String(r.authorizationUrl));
  if (url.protocol !== "https:") throw new Error("Invalid authorisation destination.");
  return url.href;
}
/** Body for the "map" command: every selected bank account must match an existing, current Veloquid account. */
export function buildMapChoices(selected: Record<string, string>, accounts: { id: string; version: number }[]) {
  return Object.entries(selected).filter(([, id]) => id).map(([choiceId, accountId]) => {
    const account = accounts.find((a) => a.id === accountId);
    if (!account) throw new Error("Reload your accounts before matching.");
    return { choiceId, accountId, accountVersion: account.version };
  });
}
export const BALANCE_CONFIRM = (amount: string, name: string) =>
  `Apply the retrieved balance ${amount} to ${name}? Provider data may be cached. This replaces your recorded balance and anchors existing posted entries; imported history is not counted twice.`;
export const DISCONNECT_BANK_CONFIRM = "Disconnect this feed and request provider revocation? Saved history will be kept.";
