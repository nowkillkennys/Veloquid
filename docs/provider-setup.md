# Plaid and Enable Banking preparation

Updated 2026-12-01. Target institutions: Monzo UK, Barclays UK, Revolut UK, Capital One UK and Aqua/NewDay. Barclays and Barclaycard are distinct; the user specified Barclays. No live connection, provider API request, paid activation or AI upload has been performed.

## Current state

The full chosen UI now has provider setup and connection management flows. Source includes bounded REST adapters, Hosted Link/redirect completion, encrypted one-use attempts and connection records, explicit account matching, transaction reconciliation, reviewed balance application, consent status, durable sync/revocation jobs and an optional internal dispatcher. This is **prepared integration code with offline verification; live behavior remains unverified**, not functioning live bank connectivity.

`BANKING_RELEASE_READY` in `lib/server/banking/configuration.ts` remains false. Credentials alone cannot activate it. `/api/banking/status` reports disabled; all command/management/worker paths reject before querying new tables or contacting providers. The public callback remains fail-closed while disabled. Migrations011 and012 are unapplied. Existing demo/manual/statement data is unchanged.

Adapters use documented HTTPS REST operations and Node's standard cryptography APIs, with no new npm dependencies or copied sample servers. SDK/examples informed the design; the Plaid SDK itself is not installed. See plaid-adapter-notes.md and enable-adapter-notes.md for primary references and normalization limits. No claim of runtime correctness, certification or bank-grade security follows from a successful build/source review.

## Coverage and access still require replies

The user has an Enable Banking login but no registered API application. The user reports a Plaid response on2026-12-02: production is available to registered businesses only, so this personal app was declined; Sandbox remains available with test data. This is a decision, not a pending Plaid approval. The separate Enable Banking enquiry remains unresolved; no terms or offers have been accepted here.

Historical coverage information only, not access eligibility: Plaid's official European CSV (generated 2026-11-13, checked 2026-12-01) lists GB personal data access for Monzo, Barclays, Revolut and Capital One. No GB Aqua/NewDay row was found. These are institution-level listings, not proof of specific account access, production entitlement, cost or reliability.

- https://plaid.com/docs/institutions/europe/
- https://plaid.com/documents/eu_institution_coverage.csv

Aqua's own FAQ confirms authorised TPPs can read recent transactions and outstanding balance. Capital One UK publishes an AISP interface. Neither establishes a specific aggregator's coverage.

- https://www.aquacard.co.uk/faqs/your-online-account
- https://developer.capitalone.co.uk/docs/index.html

Enable Banking's current official coverage lists 30 EEA countries and omits the UK, despite a third-party guide listing UK access. Keep UK use on hold until they clarify the discrepancy. The previously prepared `.local/enable-banking/public.crt` is unused; do not register an application based on a presumed UK entitlement. Private signing material must never be inspected, printed, pasted, committed or served.

- https://enablebanking.com/knowledge-base
- https://enablebanking.com/docs/api/quick-start/
- https://enablebanking.com/docs/api/reference/

Stripe Financial Connections covers US/Canadian accounts; UK business eligibility does not imply UK bank coverage. Pay by Bank is a payment product, not the requested transaction feed. TrueLayer remains a separate UK-supported candidate; its precise bank list/access/cost is unverified here and no third adapter is selected.

- https://docs.stripe.com/financial-connections
- https://docs.stripe.com/payments/pay-by-bank
- https://docs.truelayer.com/docs/enable-your-users-to-connect-their-bank-account

## Prepared behaviour and conservative boundaries

- Plaid uses Hosted Link. Completion is bound to the encrypted server Link token through `/link/token/get` before exchanging a public token. An absent or ambiguous result fails closed. Hosted Link availability, completion/OAuth redirects and sandbox/production entitlement require verification with the actual application.
- Enable Banking uses RS256 application signing and one-use bank code exchange. Redirect destinations require an explicit exact HTTPS host allowlist. One-hour consent is currently requested conservatively; confirm supported duration and configure a reviewed bank-specific policy before expecting unattended daily access. Application registration determines environment; credentials cannot be shared between registrations.
- Exchange phases are claimed before network calls. Uncertain exchange outcomes are not automatically retried. A returned secret is persisted before account discovery; if local completion fails, revocation is attempted. A crash between remote exchange and local persistence may still require provider-side consent review. Do not advertise exactly-once remote execution.
- Mapping uses opaque owner/connection-scoped choice IDs, never browser-submitted external account IDs. Only one active feed may map to a local account. New local accounts use the existing manual-account flow, then explicit matching. Unknown types/currencies are not assigned speculative balances. Reconnection currently means reviewing/disconnecting the old feed and starting a new authorisation; source reuse/duplicate history needs explicit review rather than automatic merging.
- Posted transactions import as history (`affectsBalance:false`). Pending entries stay out of posted reports. Corrections preserve user notes/tags/name overrides, deletions retain encrypted archived data, and conflicting identifiers/manual duplicates fail for review. Source IDs, cursors and records remain encrypted. No amounts are rounded or converted across currencies. Conflicting repeated Enable Banking entry references are rejected, never silently merged.
- Retrieved balances can be cached. The displayed observation time is when data was retrieved, not necessarily when the bank refreshed it. Applying a current balance is explicit, versioned and anchored; the same retrieved observation cannot be applied twice. Available credit/unknown account types never replace recorded balances. There is no automatic balance overwrite.
- Completed batches and cursors commit together under account→planning→bank locks. No network request holds these locks. Generation and lease checks fence stale workers. At most1,000 ledger/source records,100 accounts,50 connections and100 retained attempts are allowed; capacity produces a review error with no truncation or silent cleanup. Retention/storage expansion requires separate work before larger histories.
- Revocation first blocks local sync. Uncertain provider revocation stays visible for review; no false disconnected success. History is retained. Accounts with active feeds cannot be deleted while release mode is enabled.
- Queued jobs survive reload/restart. UI can process queued work. The optional internal dispatcher handles one due job per call with a fixed server owner allowlist and constant-time shared-key check; default polling is daily after success, with bounded transient backoff. The worker is not started. Ingress blocks its endpoint. Release/config gates still apply. A Plaid webhook verifier is prepared but no public webhook receiver, routing, registration or deduplication store is enabled; polling is the prepared delivery path.

## Before enabling anything

1. Do not enable Plaid production for this personal app. For another provider, obtain confirmation on personal-use eligibility, UK coverage for each account/card, product access, limits and cost. Do not assume free sandbox means free production.
2. Complete the remaining verification. Exercise owner isolation, callback replay/logout, uncertain exchange cleanup, pagination, entry-reference ambiguity, pending replacement, manual duplicates, capacity, signs, mapping, generation races, lease expiry, consent and revocation. Rehearse encrypted backup recovery and complete deployment/security review.
3. Take an encrypted backup, inspect/apply migrations011 and012 to the isolated Veloquid database through the normal admin workflow and verify RLS/role grants. None has been applied yet; do not reset the volume.
4. Register separate provider sandbox/production applications, approved HTTPS callback URLs and the exact bank/provider redirect hosts. Supply credentials privately via deployment configuration, never chat or tracked files. `createAttempt` uses exact server redirect configuration only. The standard app has no external network access; banking needs the reviewed opt-in network override.
5. Review `compose.banking.example.yml` rather than applying it automatically. Copy/configure privately, with matching environment flags on app/worker, a separately generated32-byte worker key and an explicit allowlist of authenticated owner UUIDs. Do not use the worker key as an encryption/signing/API key. The prepared Enable Banking key is passed server-side only; a production secret manager or restricted mount is preferable to ad hoc copying.
6. After those checks, review opening the source release latch and per-provider `ACCESS_CONFIRMED`, `BANKING_VERIFIED`, `BANKING_ENABLED` configuration. Do not change the latch just to demonstrate the UI. No activation command was run here.

## Optional Gemini connection

The user supplied an AI Studio key privately and authorised synthetic live testing; the connection and consent-gated in-app path passed. Billing was not activated or changed by this work. Base Compose keeps Gemini disabled; an explicit AI override enables the server-only adapter. Current Google terms require Paid Services for UK-facing API clients. Provider logging/retention and project billing remain separate settings. Raw statements are never sent; local PDF/CSV processing needs no AI service. See financial-assistant.md for the optional deployment, exact limits and supported scenario model.

- https://aistudio.google.com/docs/terms
- https://aistudio.google.com/docs/billing

## Follow-up audit

Completion-error recovery first reloads durable attempt/connection state under the owner lock. A saved completion is returned without remote revocation; an unresolved database outcome is review-only. Only a known uncommitted outcome is fenced uncertain before best-effort remote cleanup. The management screen includes owner-scoped authorisation history with redacted phases and provider-side review guidance; it never reuses an interrupted code automatically. These paths now have isolated regression checks, including injected transaction outcomes. Real provider/network-fault behavior remains unverified; see verification-results.md.


## Monzo direct next step

The supplied [Monzo API documentation](https://docs.monzo.com/#introduction) allows own-account/small explicitly allowed user-set use and documents OAuth, balances, transactions and pots. The supplied [GitHub repository](https://github.com/monzo/docs/) is the Slate documentation source, not an importable connector implementation. Monzo requires a developer client; a confidential server-side client can receive refresh tokens, while non-confidential clients do not. Account-owner approval in the Monzo app is required before tokens have data permissions.

The current Veloquid direct route is still unconfigured setup UI. A server-only OAuth connector, callback/state verification, private client configuration and user-reviewed mapping must be implemented/verified before claiming a connection. Use read endpoints only; do not infer provider token scope restrictions from local read-only behaviour. Preserve parent/pot association and avoid counting total_balance plus separate pots twice. No Monzo client was created, credential supplied or authorisation started during this update.
