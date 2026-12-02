# Monzo Direct Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Connect the user's own Monzo account through server-side OAuth and safely preview/review real balances, pots and history before import.

**Architecture:** An independently gated Monzo subsystem uses a fixed-endpoint read-only client, owner/session-bound OAuth attempts, encrypted RLS state and explicit versioned import commands. Existing manual accounts, pure reconciliation and the selected UI are reused; aggregator release gates are unchanged. A public return bridge preserves Strict session cookies without exposing codes to JavaScript.

**Tech Stack:** Existing Next.js/TypeScript/PostgreSQL, Node cryptography/fetch, Zod, current AES-GCM/Argon2id/session helpers. No Auth0 migration, new banking SDK, hosted service or browser token storage.

**Spec:** `docs/superpowers/specs/2026-12-02-monzo-direct-design.md` — approved by the user as “Approve and implement”.

## Global Constraints

- Work in `/Users/daniel/veloquid`; retain all chosen desktop/mobile screens and existing saved demo records.
- BANKING_RELEASE_READY stays false; migrations011/012 stay unapplied to the normal database; Plaid production remains denied.
- Monzo is read-only except token exchange/refresh/logout. Fixed Monzo hosts and allowed paths only; no redirects, transfers, deposits, withdrawals or annotation calls.
- No live bank calls before explicit deployment/configuration and user authorisation. Automated tests use synthetic fixtures/fake transport and the disposable database only.
- No actual client secret, code, token or financial body in logs, tool output, tracked files or browser storage. Masked private setup only; server processes may internally read their required secret file.
- No network call while holding a database transaction. Account→planning→Monzo lock order. Encrypted/versioned owner state, forced RLS, idempotent financial commands and safe errors.
- Only reviewed history is imported, with affectsBalance=false. Balances are separately reviewed/labelled available, not fabricated posted balances. No automatic Gemini request.

## Review Focus

- A cross-site callback omits Strict session cookies: bridge must restore same-origin completion without weakening sign-in or exchanging for the wrong owner.
- Refresh succeeds remotely but local acknowledgement is lost: do not reuse the old refresh token or revoke a connection which may already be saved.
- Parent available balance excludes pots while total_balance includes them: count each penny once and preserve parent association.
- User deletes/edits an account or switches session during a preview: stale completion/import must fail without changing saved records.
- Page cap, pending/declined rows, duplicate IDs or unclear pot movement: do not report incomplete data as complete spending history.

## File/Interface Map

`lib/server/monzo/types.ts` defines all durable schemas and public DTOs. `client.ts` handles Monzo protocol/normalisation. `storage.ts` owns encrypted state/locks/readiness. `oauth.ts` owns attempts/return validation/refresh/revocation. `imports.ts` owns discovery/mapping/history/balance commands. `http.ts` owns session/header/origin handling and safe errors. No client or request is created at module import.

Public DTOs never contain raw provider credentials/IDs/cursors. A discovered choice uses an owner/connection-scoped opaque choiceId; local account IDs are already protected by existing owner checks. Runtime state retains raw provider IDs only inside encryption. Use strict schemas at every command, transport and storage boundary.

### Task 1: Fixed-endpoint client and domain contracts

**Files:** Create `lib/server/monzo/{types,client}.ts`, `tests/monzo-client.test.mjs`.

**Interfaces:** `MonzoClient` produces `exchange(code,signal): Promise<MonzoToken>`, `refresh(token,signal): Promise<MonzoToken>`, `accounts(token,signal): Promise<MonzoAccount[]>`, `balance(token,accountId,signal): Promise<MonzoBalance>`, `pots(token,accountId,signal): Promise<MonzoPot[]>`, `transactions(token,accountId,range,cursor,signal): Promise<MonzoPage>`, `revoke(token,signal): Promise<void>`. Constructor accepts a private credential reader and injectable fetch for tests. `MonzoToken` has accessToken, refreshToken|null, expiresAt and providerUserId; `MonzoBalance` has availableMinor/currency/observedAt. `MonzoPage` has normalised rows, nextCursor and complete. All stored/DTO types come from strict Zod schemas in types.ts. Export pure normaliseBalance(raw) and normaliseTransaction(raw,accountId) helpers from client.ts for boundary tests.

- [x] Write tests first with synthetic transport: exact host/path/method, code/refresh form fields, rejected redirects, safe expiry/token type, unsupported account/currency, pending/declined rows and exact signed pennies. Add the Review Focus page/ID cases.

```js
assert.equal(normaliseBalance({balance:10000,total_balance:12500,currency:'GBP'}).availableMinor,'10000');
assert.throws(()=>normaliseBalance({balance:1.2,currency:'GBP'}));
assert.equal(normaliseTransaction({id:'tx_fixture',amount:-1234,currency:'GBP',created:'2026-12-01T12:00:00Z',settled:''},'acc_fixture').status,'pending');
```

- [x] Run `node --test tests/monzo-client.test.mjs`; confirm missing implementation fails. Use the existing load-ts helper with fake transport.
- [x] Implement fetch to api.monzo.com with redirect:error,8-second per-call timeout,2MiB response cap and safe fixed errors. Only OAuth token/logout and documented GET account/balance/pot/transaction operations exist. Validate all money as safe integers within app bounds before converting to penny strings; never use total_balance as main available balance.
- [x] Pagination: max100/page, recent30-day default and90-day selectable range, forward progress/duplicate checks, no auto retry. Return a capacity/incomplete error rather than a falsely complete batch. Pending/declined/unknown settlement stays out of booked history. Do not classify pot movements from merchant-name guesses.
- [x] Run focused tests/typecheck; commit the independently testable client.

### Task 2: Independent encrypted state and lifecycle

**Files:** Create `migrations/014-monzo-direct.sql`, `lib/server/monzo/storage.ts`, `tests/monzo-storage.test.mjs`; extend isolated runner/restore checks.

**Interfaces:** `monzoSchemaReady(c):Promise<boolean>`, `monzoLock(c,owner):Promise<void>`, `loadMonzoState(c,owner,id,kind):Promise<StoredState|null>`, `saveMonzoState(c,owner,id,kind,version,state):Promise<number>`, `listMonzoConnections(c,owner):Promise<ConnectionView[]>`. `StoredState` is `{version:number,data:Attempt|Connection}`. Attempts carry session/state digests, fixed redirect, expiry and claimed/uncertain/completed phases. Connections carry encrypted tokens, provider user ID, generation/lease, approval state, discoveries, mappings, source records and bounded cursors. Views are explicit safe projections.

- [x] Write failing disposable DB tests for encryption AAD owner/kind/resource/version, tamper rejection, version races, RLS and lease generation; no normal DB reads.

```sql
CREATE TABLE monzo_states(user_id uuid NOT NULL REFERENCES app_users(id),id uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('attempt','connection')),payload jsonb NOT NULL CHECK(octet_length(payload::text)<=3000000),version integer NOT NULL CHECK(version>0),PRIMARY KEY(user_id,id,kind));
ALTER TABLE monzo_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE monzo_states FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON monzo_states USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON monzo_states FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON monzo_states TO veloquid_finance;
```

- [x] Wrap migration in BEGIN/COMMIT and use bounded, schema-validated payloads. Seal/open with `veloquid:monzo:v1:<kind>:<owner>:<id>:<version>`. Check SQL owner context before each repository operation. Use static SQL, optimistic versions and owner advisory lock. Limit retained attempts100, connections10 and one usable pending authorisation per owner.
- [x] Implement schema readiness via to_regclass, including safe absence handling when Monzo is disabled. Do not make absence cache permanent; enablement may apply migration without process-private schema assumptions.
- [x] Run storage/RLS/restore tests, then commit.

### Task 3: OAuth callback, Strict-cookie bridge and token lifecycle

**Files:** Create `lib/server/monzo/{oauth,http,configuration}.ts`, `app/api/monzo/{status,start,callback,complete,approval,disconnect}/route.ts`, `app/monzo/return/page.tsx`, `tests/monzo-oauth.test.mjs`, `tests/monzo-session.test.mjs`.

**Interfaces:** `startMonzo(owner,session):Promise<{authorizationUrl}>`; `captureReturn(request):Response` transports bounded encrypted return data only; `completeMonzo(owner,session,returnEnvelope):Promise<ConnectionView>`; `checkMonzoApproval(owner,id,version):Promise<ConnectionView>`; `withMonzoAccess(owner,id,work):Promise<T>` serializes/fences refresh; `disconnectMonzo(owner,id,version):Promise<ConnectionView>`. HTTP helpers use existing requireUser, cookieName, readWrite and stale-owner headers. Callback URI is exact appOrigin plus `/api/monzo/callback`.

- [x] Write failing synthetic OAuth tests:256-bit state,10-minute expiry, session/owner mismatch, one use, replay/cancellation, no credential in DTO/logs, app-approval pending, no auto retry, lease loss and lost COMMIT acknowledgement. Use fake provider and durable-store outcomes.

```js
await assert.rejects(()=>completeMonzo(owner,'different-session',returnEnvelope));
assert.equal(provider.exchangeCalls,0);
await completeMonzo(owner,session,returnEnvelope);
await assert.rejects(()=>completeMonzo(owner,session,returnEnvelope));
assert.equal(provider.exchangeCalls,1);
```

- [x] Start requires same-origin authenticated POST, fixed local origin/client configuration and explicit Monzo enablement. Persist attempt before returning the auth.monzo.com URL. Unknown caller fields/destinations are rejected.
- [x] Public callback accepts unique bounded code/state/error parameters, sets a5-minute HttpOnly/Strict encrypted transport cookie, and303-cleans the URL to `/monzo/return`. It does not query by an untrusted owner or exchange credentials. Return page has no bank data and only a same-origin Continue link. Completion verifies persisted owner/session/state/expiry/claim, clears transport cookie, exchanges once, saves token first and reports awaiting Monzo app approval.
- [x] Refresh is claimed/serialized before network; rotate atomically. If outcome is uncertain, require re-authorisation, not another attempt with a possibly consumed token. Resolve durable acknowledgement before cleanup/revocation. Disconnect fences all read/import jobs before provider logout; unconfirmed provider revocation stays visible.
- [x] Test real browser Strict-cookie return using a fake cross-site authorisation server and synthetic app sessions. Inspect only test values. Test expired login and a different login require a new attempt, not a forced session transfer.
- [x] Run focused tests/typecheck; commit OAuth lifecycle.

### Task 4: Reviewed accounts, pots, balances and transaction history

**Files:** Create `lib/server/monzo/imports.ts`, `app/api/monzo/{discover,review,import,balance,sync}/route.ts`, `tests/monzo-imports.test.mjs`; modify `lib/server/account-commands.ts`, `lib/server/accounts.ts` and account UI projection only where required for safe available-balance labels/parent links.

**Interfaces:** `discoverMonzo(owner,id,version):Promise<DiscoveryView>`; `reviewMonzo(owner,id,version,range,choices):Promise<ImportPreview>`; `importMonzo(owner,commandKey,body):Promise<ImportReceipt>`; `applyMonzoBalance(owner,commandKey,body):Promise<BalanceReceipt>`; `assertMonzoAccountUnlinked(c,owner,accountId):Promise<void>`. `DiscoveryView` returns opaque choices/parent choices and safe currency/type/time labels. `ImportPreview` binds an exact saved snapshot/version and selected booked rows to a preview digest. Financial commits require current local account versions and idempotency receipts.

- [x] Write failing isolated tests for main10000+pot2500=12500 (never22500), parent linkage, deleted pots, unsupported products, existing account mapping, available-vs-posted labels, duplicate imports, concurrent edits/session changes, history-only posting, manual source tombstones and unclear internal movements.

```js
assert.equal(discovery.main.availableMinor,'10000');
assert.equal(discovery.pots[0].availableMinor,'2500');
assert.equal((BigInt(discovery.main.availableMinor)+BigInt(discovery.pots[0].availableMinor)).toString(),'12500');
assert.equal(imported.transactions[0].affectsBalance,false);
assert.equal(balanceAfterHistoryImport,balanceBeforeHistoryImport);
```

- [x] Discover current/joint/pots with exact parent association. Show unsupported/deleted items honestly. Default to new records; matching existing owned compatible accounts is explicit. Create selected accounts/mappings together with command receipt; max20 choices/commit, no name-based merge. Preserve demo records and show combined-data context before import.
- [x] Stage selected recent history under encryption with bounded pagination and operation deadlines. A page failure/capacity limit is review-only, not a partial complete import. Limit1000 combined source/ledger records and10pages/account, returning a clear narrower-range recovery when exceeded. Preserve pending/declined separation. Users explicitly review spending/report exclusions, especially possible pot movements.
- [x] Import booked records with the existing pure reconciliation engine as history only. Atomically save ledger, sources and cursor. Apply an available balance only through a separate explicit versioned command, with retrieval-time label and existing ledger-anchor semantics. No initial provider read changes financial records.
- [x] Add active Monzo mapping guard to account deletion independently of aggregator latch/Monzo enabled flag; safely handle schema absence. Acquire planning before the Monzo lock, preserve cross-provider lock order, and keep disconnected/orphaned child records visible without implicit deletion.
- [x] Run tests/restore checks; commit the import boundary.

### Task 5: Complete chosen UI connection and review flow

**Files:** Extend `ui/monzo-direct.js`; modify account grouping bridge/script ordering only as needed; extend `scripts/prepare-ui.mjs`, `tests/browser-journeys.mjs`; create `tests/monzo-ui.test.mjs`.

**Interfaces:** Route `#monzodirect` shows status/configuration/authorise/check-approval/discovery/review/explicit-save/refresh/disconnect states. It calls authenticated same-origin Monzo routes only. Keep pending command UUIDs only in browser storage; all financial/token state stays server-side or transient in memory. Mount generations fence late responses across owner changes.

- [x] Write failing UI/browser journeys for configured/unconfigured states, denied/cancelled/pending approval, discovered account types (no bank-wide type guessing), parent/pot display, available balance wording, duplicate/stale preview, refresh/disconnect and no provider/AI request on ordinary page render.
- [x] Preserve the existing direct route entry/manual fallback and all chosen UI styles. Add Authorise only when configuration/schema are ready; never fake success. After bridge return, complete through authenticated POST and then prompt for Monzo app approval as needed. Clear drafts/review selections on owner/version changes.
- [x] Show new-versus-existing mapping, demo/real context, chosen date range, selected booked rows, exclusions and an explicit import confirmation. Keep local pending/declined data separate. Provide a separate reviewed balance action and safe disconnect status. Display pots under their parent without hiding standalone manual records.
- [x] Exercise desktop/phone, reload, new-tab/Back, old manual type flow, imports and existing financial insights in the disposable workspace. Confirm no automatic bank/AI action and no key in static bundles.
- [x] Commit UI after focused browser/route checks pass.

### Task 6: Private setup, deployment and user-controlled real-data check

Local implementation, independent review, verification and disabled deployment are complete. Remaining unchecked real-data steps require the user’s confidential client registration, private credentials and on-device approval.

**Files:** Create `scripts/{configure-monzo,monzo-deployment}.mjs`, `compose.monzo.yml`, `docs/monzo-direct.md`; update CLAUDE.md/provider docs/verification results and the isolated test runner.

**Interfaces:** `node scripts/configure-monzo.mjs` is masked local-only setup; no secret arguments or overwrite by default. `node scripts/monzo-deployment.mjs enable|disable` internally uses the normal backup/config processes, applies only014 and deploys the opt-in app mount/network while preserving existing AI configuration. It never prints credentials or activates other bank providers.

- [x] Test private0600/0700 secret setup, exact byte preservation, no echo/overwrites, wrong client type/configuration, enable/disable composition and no secret sent to extractor/DB. Fake credentials only.
- [x] Run the complete disposable suite, backup/restore, extractor isolation and desktop/phone routes. Complete an independent review; reproduce/fix important findings and rerun relevant checks. Record evidence, limitations and any design rulings.
- [x] Build/deploy the callback/return route disabled first and verify safe HTTP behaviour. Then give the user the exact verified callback URI for the Monzo confidential client. If Monzo refuses loopback registration, stop and resolve HTTPS with the user; do not create a tunnel automatically.
- [ ] After the user privately configures credentials and chooses the real-data test workspace, take an encrypted backup, apply014 only and enable the Monzo override. Start authorisation only on the user's explicit app action. The user signs in/approves Monzo on their device; no banking password enters Veloquid.
- [ ] Preview real data first and report only counts/status for verification. The user explicitly chooses any saved import/balance application. Never run synthetic mutation journeys against real records or send them to Gemini automatically. If credentials/approval are not available, report the precise remaining prerequisite while leaving the completed connector safely disabled.

## Self-review and execution handoff

All design sections map to these tasks: protocol/read-only transport(1), encryption/RLS/lifecycle storage(2), OAuth/Strict-cookie/refresh/disconnect(3), mapping/balances/history/deletion integrity(4), preserved UI/owner races(5), private configuration/deployment/real-data prerequisites(6). The five Review Focus cases are pinned to task tests. The generic aggregator schemas/latch remain separate. Source/credential/real-data privacy boundaries are explicit.

Recommended execution: native implementation in this chat, task by task, then an independent whole-feature review. External client registration and Monzo authorisation remain user actions after the callback is concrete and verified.
