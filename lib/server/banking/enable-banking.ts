import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import type { BankAdapter, ConnectionSecret, ExternalAccount, ExternalTransaction } from "./contracts";
import { ProviderError, providerRequest, record, list, string, decimalMinor, isoDate } from "./transport";

type Config = {
  applicationId: string;
  privateKey: string;
  environment: "sandbox" | "production";
  aspsp: { name: string; country: string };
  authorizationHosts: string[];
};
const MAX_ACCOUNTS = 100;
const MAX_PAGES = 100;
function optional(value: unknown, max = 1024): string | undefined {
  return value == null || value === "" ? undefined : string(value, max);
}
function sessionId(secret: ConnectionSecret): string {
  if (secret.provider !== "enable-banking") throw new ProviderError("provider_mismatch");
  return string(secret.sessionId, 256);
}
function currency(value: unknown): string {
  const result = string(value, 3);
  if (!/^[A-Z]{3}$/.test(result)) throw new ProviderError("invalid_currency");
  return result;
}
function transaction(value: unknown, accountId: string): ExternalTransaction | null {
  const raw = record(value);
  // Cancelled/rejected/unknown/scheduled entries are not booked or pending money movements.
  if (!["BOOK", "PDNG", "HOLD"].includes(string(raw.status, 16))) return null;
  const amount = record(raw.transaction_amount);
  const unit = currency(amount.currency);
  if (unit !== "GBP") throw new ProviderError("unsupported_currency");
  const minor = BigInt(decimalMinor(string(amount.amount, 64)));
  if (minor < 0n || !["CRDT", "DBIT"].includes(string(raw.credit_debit_indicator, 4))) {
    throw new ProviderError("invalid_transaction_amount");
  }
  const description = raw.remittance_information == null ? "Bank transaction" :
    list(raw.remittance_information, 32).map((line) => string(line, 512)).join(" ").slice(0, 2048);
  return {
    providerAccountId: accountId,
    // transaction_id is a mutable details locator, never an identity fallback.
    providerTransactionId: optional(raw.entry_reference, 512) ?? null,
    currency: unit,
    signedMinor: (raw.credit_debit_indicator === "DBIT" ? -minor : minor).toString(),
    status: raw.status === "BOOK" ? "booked" : "pending",
    date: isoDate(raw.booking_date ?? raw.transaction_date ?? raw.value_date),
    description,
  };
}

/** Inert until explicitly constructed and invoked by a server-side registry. */
export function createEnableBankingAdapter(config: Config): BankAdapter {
  const applicationId = string(config.applicationId, 256);
  const environment = config.environment;
  if (!["sandbox", "production"].includes(environment)) throw new ProviderError("invalid_environment");
  const aspsp = { name: string(config.aspsp.name, 256), country: string(config.aspsp.country, 2) };
  if (!/^[A-Z]{2}$/.test(aspsp.country)) throw new ProviderError("invalid_country");
  const hosts = new Set(config.authorizationHosts.map((host) => {
    if (!/^[a-z0-9.-]+$/i.test(host)) throw new ProviderError("invalid_authorization_host");
    return host.toLowerCase();
  }));
  let key: ReturnType<typeof createPrivateKey>;
  try {
    key = createPrivateKey(config.privateKey);
    if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      throw new Error();
    }
  } catch { throw new ProviderError("invalid_signing_key"); }
  function checkEnvironment(value: string) {
    if (value !== environment) throw new ProviderError("environment_mismatch");
  }
  async function request(path: string, signal: AbortSignal, method = "GET", body?: unknown) {
    signal.throwIfAborted();
    const now = Math.floor(Date.now() / 1000);
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ typ: "JWT", alg: "RS256", kid: applicationId })}.${encode({
      iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 300,
    })}`;
    let signature: string;
    try { signature = sign("RSA-SHA256", Buffer.from(unsigned), key).toString("base64url"); }
    catch { throw new ProviderError("signing_failed"); }
    // Both environments use the same host; the registered application selects the environment.
    return providerRequest(new URL(`https://api.enablebanking.com${path}`), {
      method,
      headers: { Authorization: `Bearer ${unsigned}.${signature}`, Accept: "application/json", "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, signal);
  }
  async function accountIds(secret: ConnectionSecret, signal: AbortSignal): Promise<string[]> {
    const session = record(await request(`/sessions/${encodeURIComponent(sessionId(secret))}`, signal));
    return [...new Set(list(session.accounts, MAX_ACCOUNTS).map((id) => string(id, 256)))];
  }
  return {
    capabilities: { incremental: false, removals: false, stableTransactionIds: false },
    async start(input, signal) {
      checkEnvironment(input.environment);
      const response = record(await request("/auth", signal, "POST", {
        access: { valid_until: new Date(Date.now() + 60 * 60 * 1000).toISOString() },
        aspsp, state: string(input.state, 512), redirect_url: string(input.redirectUrl, 2048), psu_type: "personal",
      }));
      let url: URL;
      try { url = new URL(string(response.url, 8192)); }
      catch { throw new ProviderError("invalid_authorization_url"); }
      if (url.protocol !== "https:" || url.username || url.password || url.port || !hosts.has(url.hostname.toLowerCase())) {
        throw new ProviderError("invalid_authorization_url");
      }
      return { provider: "enable-banking", authorizationUrl: url.href };
    },
    async finish(input, attempt, signal) {
      checkEnvironment(attempt.environment);
      if (input.provider !== "enable-banking") throw new ProviderError("provider_mismatch");
      const result = record(await request("/sessions", signal, "POST", { code: string(input.code, 4096) }));
      return { provider: "enable-banking", sessionId: string(result.session_id, 256) };
    },
    async consent(input) {
      checkEnvironment(input.environment);
      const session = record(await request(`/sessions/${encodeURIComponent(sessionId(input.secret))}`, input.signal));
      const access = record(session.access);
      const validUntil = optional(access.valid_until, 64);
      let expiresAt: string | null = null;
      if (validUntil !== undefined) {
        // The API uses ISO timestamps, which may include an explicit UTC offset.
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(validUntil)) {
          throw new ProviderError("invalid_consent_expiry");
        }
        const parsed = new Date(validUntil);
        if (!Number.isFinite(parsed.getTime())) throw new ProviderError("invalid_consent_expiry");
        expiresAt = parsed.toISOString();
      }
      return { expiresAt, institutionLabel: string(record(session.aspsp).name, 80) };
    },
    async accounts(input) {
      checkEnvironment(input.environment);
      const result: ExternalAccount[] = [];
      for (const id of await accountIds(input.secret, input.signal)) {
        const raw = record(await request(`/accounts/${encodeURIComponent(id)}/details`, input.signal));
        const kind = raw.cash_account_type === "CACC" ? "current" : raw.cash_account_type === "SVGS" ? "savings" : "unknown";
        const account: ExternalAccount = { providerAccountId: id, currency: currency(raw.currency), kind,
          name: optional(raw.name, 256) ?? "Bank account" };
        // CARD does not establish credit/debt semantics; unknown accounts need review.
        if (kind !== "unknown" && account.currency === "GBP") {
          const balances = record(await request(`/accounts/${encodeURIComponent(id)}/balances`, input.signal));
          const values = list(balances.balances, 100).map(record);
          const balance = ["ITBD", "CLBD", "ITAV", "CLAV"].flatMap((type) => values.filter((v) => v.balance_type === type))
            .find((v) => record(v.balance_amount).currency === account.currency);
          if (balance) {
            account.balance = { signedMinor: decimalMinor(string(record(balance.balance_amount).amount, 64)),
              type: ["ITAV", "CLAV"].includes(String(balance.balance_type)) ? "available" : "current",
              observedAt: new Date().toISOString() };
          }
        }
        result.push(account);
      }
      return result;
    },
    async sync(input) {
      checkEnvironment(input.environment);
      if (input.cursor !== null) throw new ProviderError("unsupported_cursor");
      if (!Number.isSafeInteger(input.maxRecords) || input.maxRecords < 1 || input.maxRecords > 10000) {
        throw new ProviderError("invalid_record_limit");
      }
      const from = isoDate(input.from), to = isoDate(input.to);
      if (from > to) throw new ProviderError("invalid_date_range");
      const added: ExternalTransaction[] = [];
      let seenRecords = 0, pages = 0;
      for (const id of await accountIds(input.secret, input.signal)) {
        let continuation: string | undefined;
        const keys = new Set<string>();
        do {
          if (++pages > MAX_PAGES) return { added, modified: [], removed: [], nextCursor: null, complete: false };
          const query = new URLSearchParams({ date_from: from, date_to: to });
          if (continuation) query.set("continuation_key", continuation);
          const page = record(await request(`/accounts/${encodeURIComponent(id)}/transactions?${query}`, input.signal));
          const rows = list(page.transactions, 10000);
          for (const row of rows) {
            if (++seenRecords > input.maxRecords) return { added, modified: [], removed: [], nextCursor: null, complete: false };
            const mapped = transaction(row, id);
            if (mapped) added.push(mapped);
          }
          continuation = optional(page.continuation_key, 4096);
          if (continuation) {
            if (keys.has(continuation)) throw new ProviderError("repeated_continuation");
            keys.add(continuation);
          }
        } while (continuation);
      }
      return { added, modified: [], removed: [], nextCursor: null, complete: true };
    },
    async revoke(input) {
      checkEnvironment(input.environment);
      await request(`/sessions/${encodeURIComponent(sessionId(input.secret))}`, input.signal, "DELETE");
    },
  };
}
