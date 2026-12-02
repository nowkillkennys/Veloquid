# Verification results — 2026-12-01

The user resumed tests and runtime verification. Work used generated synthetic users, balances, statements and cryptographic keys in isolated Node 22 containers and disposable PostgreSQL volumes. The normal Veloquid workspace/database and its private configuration were not used for mutation tests. Live providers and AI remained disabled.

## Completed checks

The final combined clean-environment run passed **205 automated checks**, with **0 failures and 0 skipped tests**, on Node 22.23.5. Its generated containers, volume and configuration were removed successfully.

- 15 logic/regression checks: AES-GCM nonce/context/tamper behavior, lifecycle validation/transitions/redaction, exact money, conservative reconciliation and uncertain-COMMIT recovery. The compensation regression uses injected transaction outcomes; it is not physical network-fault injection against a live provider.
- 35 real PostgreSQL checks: forced RLS and role grants, encrypted round trips, owner/resource/version AAD replay, optimistic writes, concurrent one-use completion, rollback and strict runtime schema validation.
- 17 HTTP journeys: login cookies/CSRF/owner checks, account liability/credit signs, idempotency, ledger create/edit/move/delete, anchors, paired transfers, stale concurrent writes, duplicate imports, statement rebasing/history preservation/type-change rejection, tag detachment, planner leap-year monthly recurrence/scoped removal, account deletion/history retention, cross-owner boundaries, closed bank gates, synthetic text-PDF extraction/malformed rejection and all-session password revocation.

Browser checks used disposable accounts only. All 56 registered routes rendered in desktop and phone modes (112 route checks), with nonempty content, no horizontal document overflow and no JavaScript page errors. Functional journeys cover all seven manual account types (including signed credit-card/loan/mortgage balances), catalogue/retail credit with payment metadata, custom tags, transactions, budgets, recurring predictions, profile edits, institution entries, local feedback drafts and reviewed CSV/statement history. Saves were checked after reload. Account, transaction and budget details were checked through reload, new tabs and Back navigation. Expected HTTP failures were deliberately triggered for stale edits, rejected PDF files and an aborted response; these are distinct from JavaScript page errors. This is functional checking in local Chromium, not an exhaustive accessibility/device/browser audit.

- 8 offline adapter/webhook checks: Hosted Link result binding, signed balances and transaction amounts, full pagination/restart/limit behavior, generated RSA application JWT verification, Enable Banking continuation and identifier semantics, conservative account kinds and generated EC webhook signatures/body hashes/timestamps. Provider responses/key retrieval were synthetic; no provider was contacted.

Additional suites cover 14 planner/tag/calendar database boundaries, 11 analytics and budget boundaries, 8 HTTP session/rate-limit/request-size boundaries, 5 authenticated backup-format checks, 16 command-recovery checks, 10 statement UI checks, 19 detail-navigation checks, 3 PDF boundary/concurrency journeys, 29 PDF API checks, 7 worker multipart checks and 8 actual OCR/unlock HTTP journeys. Transfers and excluded transactions are omitted from the spending graph regardless of the route opened first.

An encrypted `pg_dump` backup was authenticated, decrypted and restored into a separate disposable database. Fixture row counts and recovery outcomes for every encrypted resource matched the source; forced row-level security remained enabled. Deliberately invalid ciphertext fixtures failed authentication in both databases. The rehearsal used synthetic keys, not the saved workspace keys.

The PDF boundary suite exercises both the authenticated application and isolated worker: blank/unreadable images, missing/incorrect passwords, malformed PDFs, invalid signatures, wrong media type, declared/chunked uploads above 5 MiB, 50/51 text-page limits, 10/11 OCR-page limits, concurrent busy rejection and recovery after failures. Extraction and rejection leave accounts, ledger, statement history and command receipts unchanged. Worker isolation is checked against a live database address: positive control connects, extraction container TCP is denied; no credential/key environment or leftover extraction directories remain.

UI script suites cover uncertain-save receipts, same-key retries, stale conflicts, duplicate clicks, session changes, failed refresh recovery, timed-out imports, CSV edits and account changes during pending reads. Browser request interception additionally commits a real local save and drops its response, then verifies reload recovers exactly one saved result. A second tab verifies stale account edits cannot overwrite a newer save.

Local OCR/unlock checks cover readable/password-protected text, image-only scans, protected scans, mixed-page ordering, explicit OCR-all-pages, missing/wrong passwords, strict multipart options and recovery. OCR-derived candidate confidence is downgraded throughout the response, including informational observations. A real browser check verified masked/cleared passwords, blank OCR balance/date fields, the additional verification gate and history-only saving without balance changes. No external AI was contacted; correction suggestions remain unconfigured.

## Issues found and corrected

1. Bank runtime storage accepted an invalid authorisation phase. A failing database test demonstrated acceptance, then passed after adding strict validation on writes and decrypted reads, including handshakes, jobs, amounts/dates, mappings and source identity.
2. Manual account creation could save successfully while leaving the browser on review. Avoiding redundant history replacement in the preference renderer resolved the observed navigation failure; the repeat browser journey reached Accounts saved and showed the saved negative balance. Account-flow copy was corrected to describe saved behaviour.

3. The spending graph could count transfers and excluded transactions when entered through transaction routes. A regression test reproduced the inflated total; the graph now applies its own report exclusions.

4. Detail pages kept selection only in JavaScript globals: account/transaction reloads lost their record, and budget reloads could choose an unrelated first budget. UUID-only URL parameters now retain selections through reload, new tabs and history navigation. Query parameters are removed on leaving the matching detail route; authorization remains server-enforced.

5. A budget selection with unchanged index zero could be cleared by synchronous navigation before the later document click handler recorded intent. Moving intent capture to Window capture fixes that ordering; realistic event-dispatch regression tests reproduce the old failure.

The full queue is retained in docs/verification-queue.md. A successful build or this set of checks does not establish certification or production security readiness.

## Re-running

Run `node scripts/verify.mjs` (or the package test command) with Docker available. The runner builds app/extractor images, generates a fresh `veloquid-check-*` project on loopback port 13033, runs the automated suites, PDF worker isolation check and encrypted database restore rehearsal, then removes only that project's containers, volume and generated configuration. No normal `.local/compose.env`, access credentials, backup key or saved workspace is read or reset by the runner. Logs from this session are private under `.local/verification/`.

If a previous verification state file exists, the runner stops without changing containers. Resolve that specific disposable run before starting another. Do not use broad Docker cleanup commands. The manual browser fixture helper is only for the disposable verification environment. `tests/browser-journeys.mjs` exports repeatable Playwright journeys (`core`, `details`, `recovery`, `imports`, `accountTypes`, `ocr`, `routes`) for an authenticated port13033 page. It is a separate browser check, not included in the Node test count.

## Still unverified

Actual Plaid/Enable Banking entitlement, UK institution/account coverage, provider requests/consent/OAuth and external bank data have not been exercised. Real-data migration, bank-schema application to the saved workspace, restore rehearsal with actual operational keys, production TLS/host storage encryption, key rotation/recovery, MFA, full accessibility/device testing and independent security review remain separate work. Bank migrations 011/012 were applied only in disposable verification databases; the saved workspace remains on 001–010.


## 2026-12-02 — Money insights and optional Gemini

- Final isolated runner: 232 tests,232 passed,0failed,0skipped; encrypted restore and extractor isolation passed.
- Exact calculation coverage includes0%,34.5%, unknown rates, monthly penny rounding, final partial payments, non-amortising single debts, bounded horizons, portfolio allocation/conservation and a portfolio which recovers after initial growth.
- APR confirmation binds account/version, exact rate/type/source, snapshot, login session and time. Dated/page-derived confirmation, edits, stale snapshots and owner changes are exercised.
- Durable RLS counters:10 attempts/day, one active lease, concurrent reservation exclusion, expiry/reclaim and stale-release fencing. Disabled/missing-consent/invalid-output paths cannot return fabricated AI success.
- Desktop and phone: statement suggestion→confirm/edit,0%, debt comparisons, savings target, reload and unchanged balances pass. Existing core, detail navigation and import recovery pass.57 routes ×2 views =114 checks; no browser page errors.
- Synthetic live in-app check: no call before consent, exactly one call after consent, HTTP200 and one checked suggestion. No normal saved records, PDFs or real statement text were sent.
- Final layout inspected in both selected views. Scoped form styling preserves the reference UI.
- Local deployment: encrypted backup created; only013 applied; app and ingress recreated; login and insights script return HTTP200. AI enabled only via opt-in override; banking gates unchanged.

Limits: this is an evidence-backed suggestion selector, not unrestricted financial chat. Rates are transient user-confirmed assumptions, not lender-verified product metadata. Mixed/promotional/fee-bearing debt and savings-interest models remain unsupported. Operational TLS/key rotation/public-release checks remain separate; these test results are not certification.

## 2026-12-02 — Mixed/promotional balances and institution flow

- Full disposable runner:245tests,245passed,0failed,0skipped; encrypted restore and worker isolation passed. A later expired-promotion wording regression passed in the focused AI suite(5/5); the final production image also rebuilt/typechecked successfully.
- Mixed model: mid-month inclusive expiry, standard-rate reversion, genuine0%, missing-rate/date rejection, leap years, exact split reconciliation, unique priorities, conservation and global highest-rate allocation after a split clears.
- Authentication: nested split/rate/expiry edits invalidate confirmation; totals must match current owner/version account data. No financial record is written by the calculations.
- Browser: Capital One and Aqua/NewDay appear under Cards; both skip redundant type selection for manual credit-card entry. Normal Monzo and direct-API setup are separate. Direct setup is unconfigured and makes no provider request. Manual Monzo defaults current and supports separately named savings/pots.
- Desktop/phone mixed and0% promotion forms, follow-on rates, confirmation edits and mismatched totals pass. Existing insights, core entry, detail/reload/new-tab/Back and import recovery also pass.58routes×2views=116checks, no page errors.
- Independent review found the mixed avalanche needing to reconsider allocation when a high-rate split clears. A failing regression reproduced it; the corrected engine allocates remaining extra to the next highest-rate split across cards. Combined-model assumptions now disclose the separate simple monthly and mixed daily conventions.
- Added checked Gemini options for remaining promotional balances and a10% spending-target scenario. Past promotions use past-tense guidance rather than an impossible instruction to act before a past deadline. No additional real financial data or live bank call was sent for these checks.
- Local rollout preserves existing AI opt-in, per-request consent and daily limits. No new financial schema, bank registration, credentials or banking release changes are included. Normal deployment retains the encrypted-backup-first workflow.

## 2026-12-02 — Monzo direct

- Fresh `node scripts/verify.mjs`:282tests,282passed,0failed,0skipped. App image/build/typecheck passed; encrypted restore retained forced RLS and recovery outcomes, extractor network/credential isolation passed; disposable containers/volume/configuration removed.
- Protocol: fixed endpoints, no money movement, safe integer pennies, main balance excludes total_balance, parent-scoped pots, settlement states, bounded pages/body/timeouts and no retries.
- Encrypted014 state: owner/kind/resource/version AAD, forced RLS, optimistic races, owner context checks and redacted views. Normal011/012/014 remain unapplied pending setup.
- OAuth: owner/session/state/expiry/replay/cancellation, pending approval, lost token-save acknowledgement, serial refresh, disconnect result fencing and lost-refresh-acknowledgement/disconnect race. Real Chrome with two fake local origins confirmed Strict session absent on callback and present after same-origin Continue.
- Financial commands: explicit mapping with zero starting balances, main10000+pot2500=12500, parent association, idempotency, no history balance effects, pending exclusion, session/ledger-version review fences and manual-deletion tombstones. Report exclusions are supplied from saved entries on overlapping previews; same verified Monzo identity reuses encrypted mappings/source history on reconnect. Reciprocal Monzo/aggregator mapping check prevents a second active feed. Manual balance-affecting postings and statement rebases clear obsolete available-balance labels.
- Independent whole-feature review identified report-exclusion preservation, reconnect source continuity/lifetime connection capacity, approval retries, rejected-draft recovery and reciprocal feed guard defects. Failing regressions reproduced them; one fix pass and the fresh282-test suite verified corrections. No deferred review findings.
- Browser: desktop/phone complete synthetic Monzo flow, including approval403 then successful recheck, parent/pot mapping, booked-only review, separate balance confirmation and disconnect (20explicit fake writes). Manual provider flows, core entry, detail/reload/new-tab/Back, PDF import recovery, insights and mixed rates passed;116route/view checks, no page errors/overflow. No live Monzo call or financial data sent to AI.
- Re-running whole login suites against one retained disposable database hit the intended100-attempt global limiter; no application limit was weakened. The final full run used a fresh disposable database and passed.

Remaining: user must register a confidential Monzo client with the deployed exact callback, configure credentials privately, choose the real-data workspace and approve Monzo on-device. Actual institution payloads/coverage/permissions are unverified until that happens. No real balances/history have been read or imported. These checks are not security certification.

Normal rollout: encrypted backup created before deployment; app/ingress recreated with existing AI override retained. Login200, invalid callback400, public return bridge200, unauthenticated Monzo status401, connector script200; no-store/no-referrer verified. Server flags Monzo=false/AI=true; table checks confirm011/012/014 remain absent. No real bank call, registration or import was performed.

## 2026-12-02 — Monzo automatic return repair

- Reproduced the old manual bridge not returning automatically, the root redirect dropping `monzo_return`, and the UI not automatically completing a valid return. Browser and unit regressions failed before the repair.
- Public bridge now creates a fresh same-origin navigation directly to `/accounts?monzo_return=1#monzodirect`, retaining the Strict main session. Root compatibility preserves only the exact bounded marker. UI removes it before one authenticated completion attempt. Backend cookie/state/owner/session validation is unchanged.
- Missing-session login shows an explanation and restarts authorisation after a new login; it cannot transfer an old pending return to a different session.
- Actual Chrome against the disposable Next app and a synthetic cross-site provider passed automatic same-browser return, marker preservation, completion once, missing-session explanation and no completion after different login. Complete desktop/phone Monzo flow and116route/view checks passed. Independent read-only review found no actionable defects.
- Final disposable suite:285/285,0failed,0skipped. The new root-page regression initially exposed a missing source mount in the verifier; the targeted read-only mount was added and the suite passed. No live Monzo API call, real record mutation or credential inspection was used for these checks.

## 2026-12-02 — Combined Monzo import and refresh

- Full fresh disposable runner:298/298,0failed,0skipped; build/typecheck, encrypted restore/RLS outcomes and extractor isolation passed; disposable cleanup complete. Final timer/editing and background hydration/authentication checks passed9/9 after the final UI guard.
- Combined confirmation saves selected mappings, main/pot available balances and booked history atomically, with no visible intermediate zero-balance records. Verified12500p conservation from10000p main+2500p pot, idempotency, owner/session/ledger/account fences, repeated-refresh deduplication and preserved report exclusions.
- Explicit approved scope and encrypted settings govern refresh. Automatic sync is unchecked until opted in;15minutes is a local design choice because the public Monzo docs specify webhooks/429 backoff but no polling interval. No public webhook, tunnel or closed-app scheduler was added. Server cooldown/backoff, baseline conflict pause, unknown-movement review and stopping an in-flight automatic financial commit when disabled passed.
- Background requests do not extend the idle session; late ledger responses cannot hydrate a different owner. Automatic checks pause for hidden tabs and active financial forms/dialogs. No Gemini requests or real-data mutation journeys were used.
- Independent review found the first-import automatic checkbox initially checked. A failing regression reproduced it; the corrected first-import default is off, while already-approved enabled settings remain selected. No deferred important findings. An additional in-flight-disable regression failed before its fix and passed afterward.
- Desktop/phone synthetic browser journeys: one combined confirmation, nonzero retrieved balances, booked-only history, saved report exclusions, working account-detail Refresh and Manage/reconnect controls, explicit auto opt-in/off. Automatic OAuth return still passed; manual institution flows and116route/view checks passed with no page errors/overflow.
- Normal deployment is source-only after an encrypted backup; it does not fetch/import a real account or opt existing connections into automatic updates. Existing links can complete their first combined review through Finish account import.


## Pot labels and merchant auto-tagging — 2026-12-02

- Fresh disposable suite: 308/308 passed, zero skipped. Desktop/phone journeys covered 76 synthetic National Lottery entries, future import tagging, unchanged balances, pot labels and 118 routes without page errors. No live bank calls or saved-workspace mutation tests were used.
- Encrypted backup recovery and forced RLS rehearsal passed; extractor isolation passed; disposable resources removed.
- Independent review found manual-entry tagging and cross-owner draft retention. Both were reproduced with failing regressions and fixed; manual choices remain protected and owner changes clear the draft.
- Exact known-pot plus parent matching controls presentation. Existing report decisions and custom names remain unchanged. The user explicitly confirmed National Lottery → Gambling; applying that rule to eligible saved entries is a separate requested operation after backup/deployment.

- Normal rollout completed after encrypted backup; app and ingress healthy. The separately authorised National Lottery → Gambling operation activated the rule and tagged 16 eligible saved entries. This was requested classification, not a test. No further tests run after the user's instruction to skip them.
