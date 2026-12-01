import type { BankAdapter, ConnectionSecret, ExternalAccount, ExternalTransaction, SyncBatch } from "./contracts";
import { ProviderError, providerRequest, record, list, string, decimalMinor, isoDate } from "./transport";

export interface PlaidConfig {
  clientId: string;
  secret: string;
  environment: "sandbox" | "production";
}

function fail(code = "invalid_provider_response"): never {
  throw new ProviderError(code, 502);
}
function negate(value: string): string {
  return value === "0" ? "0" : value.startsWith("-") ? value.slice(1) : `-${value}`;
}
function gbp(value: unknown): "GBP" {
  if (value !== "GBP") fail("currency_review_required");
  return "GBP";
}
function transaction(value: unknown): ExternalTransaction {
  const row = record(value);
  if (typeof row.pending !== "boolean") fail();
  return {
    providerAccountId: string(row.account_id, 256),
    providerTransactionId: string(row.transaction_id, 256),
    pendingTransactionId: row.pending_transaction_id == null ? null : string(row.pending_transaction_id, 256),
    currency: gbp(row.iso_currency_code),
    signedMinor: negate(decimalMinor(row.amount)),
    status: row.pending ? "pending" : "booked",
    date: isoDate(row.date),
    description: string(row.name, 2048),
  };
}

/** Explicitly configured adapter; constructing it never contacts Plaid. */
export function createPlaidAdapter(config: PlaidConfig): BankAdapter {
  if (config.environment !== "sandbox" && config.environment !== "production") fail("invalid_configuration");
  const clientId = string(config.clientId, 256);
  const secret = string(config.secret, 512);
  const environment = config.environment;
  const origin = environment === "sandbox" ? "https://sandbox.plaid.com" : "https://production.plaid.com";
  function checkEnvironment(actual: string) {
    if (actual !== environment) fail("provider_environment_mismatch");
  }
  function accessToken(value: ConnectionSecret): string {
    if (value.provider !== "plaid") fail("provider_mismatch");
    return string(value.accessToken, 2048);
  }
  async function request(path: string, body: Record<string, unknown>, signal: AbortSignal) {
    const result = record(await providerRequest(new URL(path, origin), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Plaid-Version": "2020-09-14" },
      body: JSON.stringify({ ...body, client_id: clientId, secret }),
    }, signal));
    if (result.error_code != null) {
      // Expose only the recognized retry condition; never provider messages or tokens.
      if (result.error_code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION") fail("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION");
      fail("provider_request_failed");
    }
    return result;
  }
  return {
    capabilities: { incremental: true, removals: true, stableTransactionIds: true },
    async start(input, signal) {
      checkEnvironment(input.environment);
      const redirect = new URL(input.redirectUrl);
      if (redirect.username || redirect.password || !["https:", "http:"].includes(redirect.protocol)) fail("invalid_redirect");
      const completionRedirect = new URL(redirect.href);
      completionRedirect.searchParams.set("attempt", string(input.attemptId, 256));
      completionRedirect.searchParams.set("state", string(input.state, 512));
      const result = await request("/link/token/create", {
        client_name: "Veloquid", user: { client_user_id: string(input.ownerId, 256) },
        country_codes: ["GB"], language: "en", products: ["transactions"], redirect_uri: redirect.href,
        hosted_link: { completion_redirect_uri: completionRedirect.href },
      }, signal);
      const hostedLinkUrl = string(result.hosted_link_url, 4096);
      const hosted = new URL(hostedLinkUrl);
      // Hosted Link documentation specifies https://secure.plaid.com/hl/... .
      if (hosted.protocol !== "https:" || hosted.hostname !== "secure.plaid.com" ||
          hosted.username || hosted.password || hosted.port || !hosted.pathname.startsWith("/hl/")) fail("invalid_hosted_link");
      return { provider: "plaid", linkToken: string(result.link_token, 2048), hostedLinkUrl };
    },
    async finish(input, attempt, signal) {
      checkEnvironment(attempt.environment);
      if (input.provider !== "plaid") fail("provider_mismatch");
      if (attempt.handshake?.provider !== "plaid") fail("missing_link_handshake");
      const linkToken = string(attempt.handshake.linkToken, 2048);
      const session = await request("/link/token/get", { link_token: linkToken }, signal);
      if (session.link_token !== linkToken) fail("link_handshake_mismatch");
      const tokens = new Set<string>();
      for (const value of list(session.link_sessions, 100)) {
        const linkSession = record(value);
        if (linkSession.results == null) continue;
        for (const item of list(record(linkSession.results).item_add_results, 100)) {
          tokens.add(string(record(item).public_token, 2048));
          if (tokens.size > 1) fail("ambiguous_link_result");
        }
      }
      if (tokens.size !== 1) fail("incomplete_link_result");
      const publicToken = [...tokens][0];
      if (input.publicToken !== "" && string(input.publicToken, 2048) !== publicToken) fail("link_handshake_mismatch");
      const result = await request("/item/public_token/exchange", { public_token: publicToken }, signal);
      return { provider: "plaid", accessToken: string(result.access_token, 2048), itemId: string(result.item_id, 256) };
    },
    async accounts(input) {
      checkEnvironment(input.environment);
      const result = await request("/accounts/get", { access_token: accessToken(input.secret) }, input.signal);
      return list(result.accounts, 1000).map((value): ExternalAccount => {
        const row = record(value);
        const balances = record(row.balances);
        const currency = gbp(balances.iso_currency_code);
        const kind = row.type === "credit" && row.subtype === "credit card" ? "credit_card"
          : row.type === "depository" && row.subtype === "checking" ? "current"
          : row.type === "depository" && row.subtype === "savings" ? "savings" : "unknown";
        const account: ExternalAccount = {
          providerAccountId: string(row.account_id, 256), currency, kind, name: string(row.name, 512),
        };
        if (row.mask != null) account.maskedIdentification = string(row.mask, 32);
        // Available credit is borrowing capacity, never a signed account balance.
        if (kind !== "unknown" && balances.current != null) {
          const minor = decimalMinor(balances.current);
          account.balance = { signedMinor: kind === "credit_card" ? negate(minor) : minor,
            type: "current", observedAt: new Date().toISOString() };
        }
        return account;
      });
    },
    async sync(input) {
      checkEnvironment(input.environment);
      const token = accessToken(input.secret);
      if (!Number.isSafeInteger(input.maxRecords) || input.maxRecords < 1 || input.maxRecords > 10000) fail("invalid_record_limit");
      const originalCursor = input.cursor == null ? null : string(input.cursor, 2048);
      // Return one complete update only. No page cursor escapes if a later page fails.
      for (let restart = 0; restart < 3; restart++) {
        let cursor = originalCursor;
        const batch: SyncBatch = { added: [], modified: [], removed: [], nextCursor: originalCursor, complete: false };
        let count = 0;
        const seen = new Set<string>();
        try {
          for (let page = 0; page < 100; page++) {
            const result = await request("/transactions/sync", {
              access_token: token, ...(cursor === null ? {} : { cursor }), count: Math.min(500, input.maxRecords),
            }, input.signal);
            const added = list(result.added, 500);
            const modified = list(result.modified, 500);
            const removed = list(result.removed, 500);
            count += added.length + modified.length + removed.length;
            if (count > input.maxRecords) fail("sync_record_limit_exceeded");
            batch.added.push(...added.map(transaction));
            batch.modified.push(...modified.map(transaction));
            batch.removed.push(...removed.map((value) => {
              const row = record(value);
              return { providerAccountId: string(row.account_id, 256), providerTransactionId: string(row.transaction_id, 256) };
            }));
            if (typeof result.has_more !== "boolean") fail();
            const next = string(result.next_cursor, 2048);
            if (!result.has_more) return { ...batch, nextCursor: next, complete: true };
            if (next === cursor || seen.has(next)) fail("invalid_pagination");
            seen.add(next);
            cursor = next;
          }
          fail("sync_page_limit_exceeded");
        } catch (error) {
          if (!(error instanceof ProviderError) || error.code !== "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION" || restart === 2) throw error;
        }
      }
      return fail("sync_retry_exhausted");
    },
    async consent(input) {
      checkEnvironment(input.environment);
      const result = await request("/item/get", { access_token: accessToken(input.secret) }, input.signal);
      const item = record(result.item), raw = item.consent_expiration_time;
      const date = raw == null ? null : new Date(string(raw, 64));
      if (date && !Number.isFinite(date.getTime())) fail("invalid_consent_expiration");
      return { expiresAt: date ? date.toISOString() : null, institutionLabel: "Plaid accounts" };
    },
    async revoke(input) {
      checkEnvironment(input.environment);
      await request("/item/remove", { access_token: accessToken(input.secret) }, input.signal);
    },
  };
}
