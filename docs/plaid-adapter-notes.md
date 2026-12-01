# Plaid adapter

The adapter uses bounded JSON REST requests through the shared server transport. The official Plaid SDK is not installed in this project; no dependency was added. Construction does not make requests or read environment variables. Hosts are fixed to Plaid Sandbox or Production, and API version 2020-09-14 is explicit.

Link requests GB Transactions consent with the owner's client_user_id and the caller's redirect URI. The caller must bind attempts to the authenticated owner and validate its own allowed redirect origin and state before invoking the adapter. The public token exchange is provider-discriminated; tokens remain server-side connection secrets.

Only GBP is accepted. Unsupported currency fails the whole operation for review. Recognized depository checking/savings and credit-card types receive signed current balances; positive Plaid credit debt becomes negative. Unknown kinds retain account identity but omit balance. Available credit is never used as an account balance. /accounts/get balances can be cached; observedAt records response observation time, not a guarantee of bank refresh time. Null current balances remain absent.

Transactions reverse Plaid's outflow-positive amount convention and retain pending_transaction_id for reconciliation. Amount parsing rejects unsupported precision instead of rounding. Sync consumes all pages as one batch and returns a cursor only after complete success. Mutation-during-pagination restarts from the original input cursor, at most twice after the initial attempt. Record/page limits fail without publishing partial results. The shared transport must preserve that one allowlisted mutation error code on non-2xx responses.

Sync deliberately does not filter by input from/to: an incremental cursor covers its complete update, including older modifications and removals. Filtering while advancing the cursor would permanently omit those changes. Callers decide their display/import window after durable reconciliation. A record limit failure requires a larger approved limit (maximum 10,000) or a different ingestion strategy; it never silently skips history.

Offline adapter and regression tests now run with synthetic responses/keys and no provider network access. No real provider API calls were made. Production coverage and application approval remain unverified; see verification-results.md for current evidence.

Primary references:

- [Link token creation](https://plaid.com/docs/api/link/)
- [Item token exchange and removal](https://plaid.com/docs/api/items/)
- [Account balances and account types](https://plaid.com/docs/api/accounts/)
- [Transaction sign, pending replacement, and sync pagination](https://plaid.com/docs/api/products/transactions/)
