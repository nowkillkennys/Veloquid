# Verification queued while tests are paused

These checks have not been run. Resume only when the user asks.

- Ledger: exact pennies; create/edit/delete; account moves; negative liabilities and positive credit balances; history-only entries; account-version and ledger-version races; idempotent retry after unknown outcomes.
- Transfers: equal opposite sides; same-account rejection; exclusion from reports; pair deletion; removed accounts; anchors on either side.
- Balance anchors: pre/post-closing date entries; edits/deletion/date changes around closing; manual balance corrections; metadata-only edits retaining anchors; rebasing with later posted entries; older anchor rejection; applying an existing history-only statement.
- Tags/budgets/preferences: rename and delete a tag referenced by transactions/budgets/dashboard; stale simultaneous saves; duplicate names/parent cycles; monthly clamp and weekly/four-weekly budget boundaries; refunds and excluded movements.
- Planner: month-end/leap-year recurrence, weekdays/intervals/end dates, single/following/all edits/deletion, paid markers, orphaned accounts, overdue inclusion and 30-day projection boundaries.
- Session/credential boundaries: sign-out/expiry/idle expiry, cross-user tabs, password verification/rate limits, disabled users, all-session revocation, CSRF/body limits and financial/key data absent from logs/storage.
- Statements: bounded PDF worker, malformed/encrypted/scanned PDFs, temporary-file removal, no worker credentials/DB access, confidence/provenance, reviewed CSV quotations/dates/duplicates, history-only imports and explicit closing-date rebases.
- UI: every chosen desktop/phone route, modal sequencing, keyboard/accessibility, saved preferences, empty states, import errors, stale forms and saved-vs-preview wording.
- Backup recovery: independently verify GCM authentication and restore using both backup and data keys; corruption/wrong-key failure; production TLS, host-volume encryption, rotation/recovery and security review.

## Bank-provider foundation — deferred, not executed

- Missing session rejects banking status; mismatched owner returns 409 and stale-owner UI responses are ignored.
- Configured-looking environment values cannot enable either provider.
- Legacy outcome/confirmation buttons, direct non-manual save-hook calls and discovery/matching forms cannot create bank-feed sample accounts.
- Manual account save and reviewed PDF/CSV routes remain usable when banking status fails.
- All five target institutions display unconfirmed coverage; no supported badge appears.
- Callback remains fail-closed; no codes or credentials are stored.

Only compilation, syntax and source checks were performed for this slice. Runtime financial, owner-race and security journeys remain paused.

## Bank connection lifecycle storage — all runtime cases deferred

- Swap ciphertext across owners, IDs, purposes or versions; authenticate failure and no writes. Finance RLS rejects another owner; auth role has no access. Missing owner transaction scope fails closed.
- Reject malformed/noncanonical UUIDs/timestamps, unknown fields/states, mismatched secret/provider, disconnected secrets, invalid 64KiB plaintext or oversized envelopes; do not echo payloads in errors.
- Explicit connection views contain only local ID/provider/environment/status/institution label and consent/sync timestamps, with no state/token/session/external IDs.
- Expired, cancelled, consumed, future-dated or wrong-state attempts cannot complete. Concurrent completion produces one connection; insertion/update failure rolls back both records under `forOwner`.
- Reject wrong provider/environment/owner on completion; only generation1 awaiting-mapping records with no successful sync can be inserted.
- Reject stale versions/generations, generation regression, backward update timestamps, immutable identity changes, unsupported transitions and zero-row updates. Same-state writes are true no-ops; cannot replace credentials or metadata.
- Verify disconnect-pending invalidates earlier worker generation; disconnected clears secret only after future service confirms remote revocation. No implicit reconnect of a terminal record.
- Concurrent capacity checks enforce 100 retained attempts/50 retained connections; consumed rows still count; no silent deletion or truncation.
- Verify exact trusted redirect configuration and ten-minute attempt lifetime; only a digest is persisted, fresh state is returned transiently.
- Before applying migration011: encrypted backup, schema/least-privilege review, rollback rehearsal and resumed verification. Migration remains unapplied.

Docker Node22 compilation/build and source review are allowed evidence; these do not establish the unexecuted concurrency/security properties above.

## Full prepared banking integration — all runtime checks unexecuted

- Confirm closed release latch rejects commands, callback processing, management and worker before schema/provider access, even with configured-looking credentials. Disabled status must keep manual/statement routes usable.
- Provider fixed-host/no-redirect limits, malformed/oversized JSON, timeout/body limits and safe error-code allowlist; no raw tokens, URLs or PII in logs/errors.
- Plaid Hosted Link owner/handshake binding, exact registered OAuth redirect plus generated completion state, absent/ambiguous token-get results and wrong public tokens; callback URL values cleared before any other request, logged-out return never exchanges.
- Enable registration/environment separation, RSA/JWT signing, exact auth host allowlist, consent validity and bank code denial/expiry.
- Concurrent start/finish, exchange claim, remote success/local failure, cleanup uncertainty and process crash; no automatic one-use exchange retry or duplicate mapped feed.
- Stable opaque account choices, same-owner account versions, one feed per local account, explicit unknown kinds, no speculative current-card balance; active feed blocks account deletion.
- Amount signs/precision/GBP-only mapping, cached observation wording, versioned reviewed balance, single observation reapply prevention, anchor/no-double-counting and metadata preservation.
- Plaid mutation-pagination full restart; added/modified/removed/pending replacement across pages; conflicting same ID repeated or both upsert/removed; long-description manual duplicates; user edits/deletion tombstones and archived notes; snapshot absence never inferred as removal; missing/duplicate Enable references trigger review.
- Jobs cursor+ledger atomic rollback, account→planning→bank lock order, stale generation/leases, rate-limit backoff, consent expiry→reconnect, revocation uncertainty, paused/failed worker and retained history. No transaction batch may truncate at capacity.
- Internal worker endpoint denied by ingress, missing/wrong shared key, no request-supplied owner, exact configured owner allowlist, concurrent dispatch lease fencing, one bounded job per tick, process stop and no secrets in logs. Optional compose overlay must not start automatically.
- Webhook verification helper: malformed JWT/header/algorithm/key/expiry/timestamp, exact unmodified body hash, valid/wrong signature. No public webhook routing or subscription is configured; do not claim delivery based on helper code.

Before any live data: provider entitlement/coverage/cost confirmation, private credentials, registered HTTPS redirects, encrypted backup/recovery, migrations011/012 and RLS grants, network/deployment review and resumed verification are required. Build/source review only have been performed.

## Follow-up source audit — runtime checks still paused

- Remote exchange followed by a server-committed transaction with a lost COMMIT acknowledgement: reload the durable finished attempt and matching connection; return saved local ID without provider revocation.
- When database outcome cannot be established, no automatic remote cleanup occurs; visible authorisation history tells the owner to review saved/provider-side access. Known uncommitted outcomes are fenced uncertain before cleanup.
- Authorisation-history DTO contains only local IDs, provider/environment, timestamps, phase and finished local connection ID; no state, codes, Link token, signing/access/session secret or external bank identifiers. Stale-owner history responses are ignored and status refresh works with an empty history.
- Manual credit card/loan/mortgage entry preserves signed balance: negative owed and positive issuer/lender credit remain distinct. Retail/catalogue form still accepts balance owed and keeps its existing negative draft representation. Verify edited accounts and statement balances remain unchanged.

## Statement preview isolation — runtime checks deferred

- Load a valid PDF/CSV, then choose an invalid, unreadable or timed-out new file: old extracted candidates/rows and filename must be cleared, with no stale statement association.
- Attempt CSV preview, statement save or history import while a new file is loading: reject until loading finishes; publish the new preview only after full successful parsing/extraction.
- Change sign-in/logout during file read or extraction: owner-aware request handling rejects changed sessions and the old preview is not rendered. No financial/document content enters browser storage.
- After a valid manual CSV preview, edit the CSV or submit invalid CSV: old import rows/form must disappear until the current text is successfully previewed again. Preserve the edited text/caret while typing; failed parsing must not resurrect prior rows.

## Statement-history upgrades — runtime checks deferred

- Save history with reviewed limit/minimum payment/due date, then apply its matching closing balance with blank optional fields: preserve existing reviewed-history metadata and keep current account metadata unchanged unless explicitly supplied.
- Explicit zero limit/payment replaces a previous value; nonblank supplied metadata updates history as reviewed.
- Change the account kind after saving history, then request application of that old statement: reject rather than reinterpret its closing balance using a different asset/debt sign convention. No account/history/receipt mutation on rejection.

## Budget default date — runtime checks deferred

- A new owner without saved budgets receives the first day of the current UTC month as the default anchor, including after a month/year rollover; no December2026 demo date leaks into the connected app.
- Existing saved budget anchors remain unchanged when refreshing, viewing historical reports or reopening settings. The static reference snapshot remains untouched.
