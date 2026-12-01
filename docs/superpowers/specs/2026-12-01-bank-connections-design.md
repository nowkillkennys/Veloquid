# Veloquid bank connection preparation

Status: proposed design for user review. No provider activation or live-data access.

## Outcome and scope

Keep the complete chosen Veloquid UI. Prepare read-only connections for Monzo UK, Barclays UK, Revolut UK, Capital One UK and Aqua/NewDay using interchangeable Plaid and Enable Banking adapters. Published listings are evidence, not a guarantee of access. Both providers remain disabled until credentials, coverage, terms and costs are confirmed. No payment initiation, AI integration, external account registration or credential migration from the old app.

## Approach

Reuse Plaid's official Node SDK and React Link integration patterns, and Enable Banking's official JavaScript API samples. Review licensing and current package compatibility before adding pinned dependencies. Do not copy sample servers or replace Veloquid's UI/authentication. A common connection service owns account mapping, sync staging and persistence; adapters own provider authentication, requests, pagination and response translation. Avoid a separate aggregation service and its operational cost.

## Connection lifecycle

Track provider and environment explicitly; never infer production from credentials. Model disabled, authorising, awaiting mapping, connected, reconnect required, disconnect pending and disconnected states. Store consent expiry and last successful sync independently of status. Connect starts only from an authenticated owner-bound same-origin command. Callback state is random, expiring, single-use and tied to owner, provider, environment and attempt; consume it atomically. Denial, expired state and provider errors never create a connected account. A callback after logout requires reauthentication without exposing codes or linking to a different user.

Plaid flow: server creates Link token; client opens official Link; server exchanges returned public token and stores access token. Enable Banking flow: server starts authorisation with registered redirect and state; callback exchanges code for session. Private signing keys and API secrets remain server-only. Reconnect replaces credentials only after confirming account mappings. Distinct adapters must not share callback token semantics.

## Storage and ownership

Add owner-scoped, forced-RLS connection and authorisation-attempt storage. Use existing AES-256-GCM helpers with purpose/owner/resource/version contexts for tokens, sessions, external account identifiers, sync cursors and staged financial records. Never return secrets in browser APIs or logs. Provider keys use private server configuration, not browser storage. Browser responses expose opaque local IDs, safe institution labels, status and masked account choices only. Store bounded error codes rather than raw provider responses. Retain normal session/origin checks, command receipts and optimistic versions.

## Mapping and money

Offer explicit mapping to an existing manual account or creation of a new one. Match suggestions never silently merge accounts. Permit only one active feed per local account; prevent repeated same-provider account links. Across providers, ask the user to confirm identity rather than assuming IDs or masked digits are globally unique. Keep imported source data separate from user tags/notes and statement history.

Normalise currency, booked/pending status, dates and exact decimal amounts to integer minor units. Initially commit GBP only; unsupported currencies and ambiguous signs enter a review state. Adapter-specific balance rules must preserve credit-card debt as a negative displayed balance. Preserve balance type and observation time: available credit is not a current balance. No exchange-rate conversion or automatic interest estimates.

Imported bank history does not post a second balance effect. Stage balance changes separately with an explicit anchor/reconciliation policy compatible with the existing ledger's dated and manual anchors. Do not overwrite a newer manual or statement adjustment without review. Pending records stay separate from posted budget/report activity. User tags and notes survive provider corrections.

## Synchronisation

Network calls occur outside database locks. Stage bounded pages under a sync attempt; acquire existing account-then-planning locks only for a short atomic commit that checks connection generation, account/ledger versions and owner. Concurrent disconnect/reconnect invalidates stale attempts. Commit records and cursor together; failures leave the previous successful state intact. Never silently truncate history at the current 1,000-transaction collection limit: stop with a clear capacity error until a separately approved storage expansion exists.

Plaid uses transactions/sync added/modified/removed sets. Handle pending replacement across pages and retry the entire pagination cycle from its original cursor on mutation-during-pagination. Authenticate webhook signatures, validate timestamp/body hash, deduplicate deliveries, acknowledge promptly and schedule bounded sync work. Webhooks signal work, not direct ledger commands. Use durable jobs with retry/backoff and one active sync per connection, not an unbounded in-process background promise.

Enable Banking uses its transaction continuation keys, credit/debit indicators and booked/pending statuses. Treat continuation keys as pagination state, not Plaid-style durable incremental cursors. Select fetch ranges and stable identifiers according to bank capabilities; missing or unstable identifiers require conservative review. An absent record in a date window is not automatically a deletion. Poll at provider-permitted intervals with bounded retries and rate-limit handling; do not assume Plaid-style webhooks exist.

## Disconnect and UI

Use the existing add-bank flow, institution selection and account pages. Show provider, selected accounts, last sync, consent/reconnect status and actionable errors. Disabled providers explain pending setup honestly; no fake successful consent or credential collection. Keep manual/PDF/CSV paths available. Plaid's mandatory Link window is the provider handoff within the existing flow.

Disconnect immediately blocks local sync, then attempts provider revocation (Plaid item/remove or Enable Banking session deletion). Failed revocation stays visible and retryable; do not report confirmed revocation prematurely. Retain imported history unless the user separately deletes it. Account deletion must first resolve attached connections rather than silently orphaning active access.

## Delivery and verification boundary

First prepare adapter contracts, disabled configuration/status UI and documented setup without external calls. Then add provider transports, encrypted lifecycle persistence and mapping. Finally add staged synchronisation/reconciliation and durable jobs. No live enablement until provider replies and user configuration. Automated tests and runtime mutation journeys remain paused by user instruction; builds/source checks may run. Before any live financial import, resume owner-isolation, callback replay, amount/sign, pagination, duplicate, pending replacement, correction/removal, consent, webhook, race and disconnect verification. A starter integration or successful build does not establish financial correctness.

## Official references

- https://github.com/plaid/plaid-node
- https://github.com/plaid/tiny-quickstart
- https://plaid.com/docs/link/
- https://plaid.com/docs/api/products/transactions/
- https://plaid.com/docs/transactions/transactions-data/
- https://plaid.com/docs/errors/transactions/
- https://plaid.com/docs/api/webhooks/webhook-verification/
- https://plaid.com/docs/api/items/
- https://github.com/enablebanking/enablebanking-api-samples
- https://enablebanking.com/docs/api/reference/
- https://enablebanking.com/docs/faq/
- docs/provider-setup.md contains dated institution-coverage findings and unresolved access/cost questions.
