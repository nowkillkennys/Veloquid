# Monzo direct: personal read-only connection

Status: proposed for review. The user authorised building a Monzo connection to test real data, and is on Manage OAuth Clients without having created a client. This document defines the new subsystem before implementation. The existing direct setup screen is not yet a working connector.

## Outcome and boundaries

Keep the complete selected Veloquid UI. Add confidential server-side OAuth, app-approval handling, discovered current/joint accounts and associated pots, reviewed account mapping/balances, and reviewed transaction-history import. Existing demo records are retained. No transfer, pot deposit/withdrawal, annotation, payment or other bank mutation endpoint is exposed. Authentication and revocation are the only provider POST operations.

Use Monzo's documented personal Developer API, separately from Plaid/Enable Banking and their release latch. Plaid personal production remains blocked. Do not apply migrations011/012 or open BANKING_RELEASE_READY. Use an independent, explicitly enabled Monzo path and a new migration014 for its encrypted state; reuse existing encryption, owner transactions and pure reconciliation where appropriate. Do not introduce a new identity provider or replace Veloquid sign-in.

No real Monzo data is sent to Gemini automatically. Existing AI still needs its separate, displayed-summary consent. Synthetic fixtures and fake provider transport are used for automated tests. A real authorisation/read test happens only after private client configuration and the account owner's Monzo approval. Never print actual tokens, codes, client secrets, request bodies or bank records in tools/logs.

## Official contract checked

- https://docs.monzo.com/#introduction — own-account or a small explicitly allowed user set; not a public-application API.
- https://docs.monzo.com/#authentication — OAuth code exchange; Monzo app approval before data permissions. Confidential clients can receive refresh tokens; non-confidential clients cannot.
- https://docs.monzo.com/#refreshing-access — refresh rotates/invalidates previous access and is one use. An uncertain refresh is not safe to retry blindly.
- https://docs.monzo.com/#list-accounts and https://docs.monzo.com/#pots — account listing and pots scoped to their current account.
- https://docs.monzo.com/#read-balance — balance is the available main balance; total_balance also includes pots. Never add total_balance to the pots again.
- https://docs.monzo.com/#list-transactions and https://docs.monzo.com/#pagination — pages max100; after the first5minutes following authentication, history access is limited to the last90days. Start with an explicit recent30-day preview, with a user-selected range up to90days; do not promise full historical recovery.
- https://github.com/monzo/docs/ is documentation source, not the connector.

## Local client setup

Proposed exact callback: `http://127.0.0.1:13032/api/monzo/callback`, derived server-side from the configured app origin. Implement and verify the callback before instructing the user to register it. The developer portal must accept that loopback URI; if it refuses HTTP loopback, stop and resolve a user-approved HTTPS setup. Do not silently introduce a public tunnel, external hosting or another data recipient.

The client should be named Veloquid and confidential/server-side. A masked local helper collects client ID/secret into a private0600 file inside .local0700; never command arguments, chat, browser storage, tracked files or a NEXT_PUBLIC variable. Redirect URI is fixed configuration, not a browser parameter. The server alone reads the read-only secret mount. A separate Compose override supplies Monzo enablement and app-only egress; extractor/DB receive no secret or public egress. Preserve the existing AI override when deploying.

New source instructions must allow only the legitimate setup/server processes to read `.local/monzo-client.json` internally; agents must not inspect or print it. No Monzo developer client is created or credential changed during design.

## OAuth and strict cookies

Veloquid's existing session cookies are SameSite=Strict. A cross-site OAuth return cannot depend on those cookies being present, and weakening the main session is unnecessary.

1. An authenticated same-origin POST creates an owner/session-bound attempt with at least256bits of random state,10-minute expiry and a fixed callback. State is stored as a keyed digest in encrypted attempt state. At most one pending attempt is usable per owner; starting another explicitly supersedes the prior one.
2. Return only a fixed `https://auth.monzo.com/` authorisation URL with client ID, exact redirect, response_type=code and state. Do not log/store the URL in browser storage. Never accept a caller-selected destination or owner.
3. Public callback validates bounded/unique code/state/error query fields. It never exchanges a code, imports data or consumes an attempt. It places a short-lived authenticated-encrypted return envelope in a dedicated HttpOnly/SameSite=Strict cookie, clears the query by303 to a public return bridge, and supplies no raw code/state to JavaScript. The envelope is transport only; it does not establish ownership or authorise a connection.
4. The bridge is a minimal Veloquid return screen with a same-origin Continue link. That new navigation restores normal Strict session-cookie behaviour. Missing/expired Veloquid login sends the user to sign in, then resumes the same bounded return; a different login session invalidates the original attempt and requires a new authorisation.
5. Authenticated same-origin completion reads the return cookie, validates owner/session, exact state/attempt, expiry, single-use status and consent generation, and atomically claims exchange before any network call. Clear the return cookie in success/failure responses. Replayed, cancelled, duplicated or mismatched returns do not call Monzo.
6. Exchange the code through the fixed Monzo token endpoint. Validate token type, expiry and returned identifiers, save the token encrypted before discovery, then show app approval pending until a deliberate Check approval succeeds. Do not assume a token response means SCA data access is granted.

Callback and bridge use no-store, no-referrer and fixed safe errors; access logs remain off. No query/code leaks through analytics, HTML, JavaScript, exception text or outgoing links. Test actual browser Strict-cookie behaviour with a synthetic cross-site return.

## Durable state and lifecycle

Migration014 contains owner-scoped versioned encrypted Monzo attempts, connection/token state and runtime mappings/source records. FORCE RLS and minimal finance-role grants follow existing patterns. An unencrypted indexed attempt identifier is an opaque UUID, never a token or owner authority. Provider user/account/pot IDs, tokens, cursors and source records remain inside authenticated encryption.

States: disabled/unconfigured, awaiting_return, exchange_claimed, awaiting_app_approval, awaiting_review, connected, reconnect_required, disconnect_pending, disconnected. Keep the tokens, lifecycle and runtime together in atomic versioned updates. Expose only safe status, local/opaque choice IDs and owner-authorised review data to the browser.

No network call holds an account/planning/connection transaction lock. Preserve account→planning→Monzo lock order. Claim operations with a generation and expiring lease, fence late results, and serialize token refresh. A refresh/code exchange with an uncertain outcome becomes review/reconnect-required; no automatic retry of a one-use credential. On lost COMMIT acknowledgement, resolve durable state before revocation or declaring failure; never revoke credentials which may already be stored successfully.

Disconnect immediately prevents further local reads/imports and queues/attempts provider logout. Retain encrypted history/mappings, remove usable tokens after confirmed revocation, and clearly distinguish local disconnection from unconfirmed provider revocation. If provider revocation cannot be confirmed, show a Monzo-side revocation instruction rather than claiming success.

## Account and pot discovery

The server fetches only documented account/balance/pot endpoints from api.monzo.com. Unknown type/currency or unsafe integer amounts require review; no rounding, currency conversion or type inferred merely from the institution name. Support documented personal/current and joint accounts, GBP only, plus the pots returned for a selected main account. Unsupported savings/Flex/products are not invented.

Use main available balance plus each live pot balance exactly once, never total_balance plus pots. Surface balance type and retrieval time. Pending transactions can already affect available funds; history import does not post another balance effect.

Preserve parent account/pot association in encrypted mappings and render associated pots under their main account in account review/listing. Do not label a regular pot as an interest-bearing savings product without evidence. Deleted pots are not new selectable live balances. Provider disappearance of an already linked pot/account is a visible review state; do not silently delete financial history or zero its balance.

Default to creating separate real Monzo records, with explicit matching to an existing compatible owned account as an alternative. Show existing demo-data context before import; recommend a separate locally provisioned real-data test workspace to keep synthetic and real reports distinct. Do not reset demo data or silently reclassify it. If the user deliberately imports into the existing workspace, state that its reports can combine both. No read/preview creates accounts.

Mapping uses opaque server-issued choices, local account versions and unique active-feed ownership. Creating chosen new records/mappings is one idempotent owner command. Applying a retrieved available balance is a separate explicit checked action, versioned, dated and labelled as available; preserve/rebase existing ledger anchors rather than posting imported history twice. Any persisted balance-type metadata must be encrypted and safe to expose as a label.

Account deletion checks active Monzo mappings even though aggregator banking remains disabled. Disabling Monzo configuration must not bypass this integrity check. A disconnected/deleted parent must not silently delete children; surviving pot records remain visible with a clear former-parent/unlinked status. Plan the schema-readiness path so a missing optional table does not break existing manual account deletion.

## Transaction review and sync

Initial preview defaults to the last30days; the user may choose up to90days. Pagination is bounded to10pages/account and1000 combined source/ledger records per workspace, within the existing capacity. Repeated/non-progressing cursors, conflicting IDs, oversized bodies or incomplete pages fail for review, never silently truncate or mark incomplete history complete. A narrower selected date range is the recovery when capacity is exceeded.

Treat exact signed minor-unit amounts as integers. Validate dates, currency and stable transaction IDs. Pending, declined and ambiguous settlement states are not posted spending. Do not infer payee identity or income classification merely from positive amounts. Import selected booked records as affectsBalance=false history, with source IDs, duplicate checks, preserved tags/notes/report exclusions and atomic commit of source/cursor state.

Monzo docs do not establish a complete stable pot-transfer classification contract. Show possible internal movements for review; do not guess from merchant names and automatically count them as spending. Users explicitly review inclusion/report exclusions. Pot balance discovery does not imply a separate pot transaction endpoint or a fully reconstructed transfer ledger.

Subsequent sync is user-triggered in the first release, re-reading an overlapping bounded window to reconcile updates without duplicates. Only explicit trustworthy removed/reversal evidence may alter recorded source history; absence from a window is not a deletion. No webhook/public receiver or background bank polling is needed for this first connection. Local manual edits still preserve source tombstones and conflict review.

## Transport and testing

Fixed hosts/paths, TLS verification, redirect rejection, body/page limits and abort timeouts apply to every request. Automatic retries are disabled for token exchange/refresh/logout. Rate limiting leaves a bounded retry-later state without an uncontrolled request loop. Provider errors are fixed safe codes, never raw diagnostics. The allowlist exposes no Monzo money-moving or account mutation operation.

Acceptance tests cover OAuth owner/session/state/expiry/replay and Strict-cookie return; encrypted storage/RLS; pending app approval; refresh rotation/concurrency/uncertain acknowledgement; no code/token logs; integer signs/unsupported products; main-plus-pots conservation; parent linkage/deleted pots; explicit mapping/balance effects; pending/booked transitions; page boundaries/duplicates/limits; tombstones and manual exclusions; disconnect races; disabled-mode behaviour and missing-schema account deletion. Fake transport only for automated tests.

Exercise the chosen desktop/phone UI and existing account/import/navigation flows in the disposable project. Rehearse encrypted backup/restore with the new tables. Before enabling real access, build/typecheck/tests/review must pass, the callback must be deployed and the user's confidential client must be privately configured. Then the user approves Monzo on their device, previews real data, and explicitly chooses any saved import. Report real-data verification using counts/status, without printing actual bank contents or modifying unrelated saved records.
