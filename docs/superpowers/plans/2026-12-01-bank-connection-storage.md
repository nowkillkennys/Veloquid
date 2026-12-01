# Bank Connection Storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Preserve inline execution chosen by the user. Do not activate providers.

**Goal:** Add encrypted, owner-isolated authorisation attempts and connection lifecycle storage underneath the existing disabled provider foundation.

**Architecture:** A pure lifecycle module validates transitions and bounded persisted data. A PostgreSQL repository seals each version with existing encryption helpers and uses forced RLS plus optimistic writes. No HTTP route invokes this repository yet; the public callback and status remain disabled. This separates local persistence from external transport and consent side effects.

**Tech Stack:** Existing TypeScript, PostgreSQL, pg and Node crypto; no new packages.

**Spec:** `docs/superpowers/specs/2026-12-01-bank-connections-design.md`

## Global Constraints

- Keep the complete chosen Veloquid UI.
- Both providers remain disabled until credentials, coverage, terms and costs are confirmed.
- No payment initiation, AI integration, external account registration or credential migration from the old app.
- Automated tests and runtime mutation journeys remain paused by user instruction; builds/source checks may run.
- Never inspect private configuration or signing/encryption keys.
- No migrations applied to any running database in this slice; only create a reviewable migration file.
- No new connect/finish routes, callback processing, SDKs or provider network calls.
- Existing callback remains fail-closed and `/api/banking/status` continues to report disabled.

## Review Focus

1. A valid encrypted row belonging to another owner must fail authentication under the current owner's context.
2. Repeated, expired or simultaneous attempt completion must never create two connections.
3. Disconnect/reconnect must invalidate a stale worker's generation and reject stale writes.
4. Redacted connection views must not disclose access tokens, session IDs, state or external account IDs.
5. Corrupt/oversized payloads and unsupported transitions must fail closed without overwriting history.

Each task records precise deferred scenarios for these cases. No tests are written/run while paused, and no source review is called runtime proof.

## Delivery boundary

This is the encrypted lifecycle-storage portion of the approved design. Provider transports, account mapping, staged financial imports, durable jobs and live enablement remain dependent work. Do not implement pretend successful sync or consent handling to demonstrate this repository. A subsequent provider-transport plan must address external-call uncertainty and cleanup before exposing any connect route.

## File map

- Create `migrations/011-bank-connections.sql`: forced-RLS encrypted row tables and least-privilege grants.
- Create `lib/server/banking/lifecycle.ts`: lifecycle types, bounded runtime validation and transition rules.
- Create `lib/server/banking/storage.ts`: encrypted repository and atomic attempt completion.
- Modify `docs/provider-setup.md`, `docs/verification-queue.md` and `PORTING.md`: unapplied schema and precise limits.
- Retain `lib/server/banking/contracts.ts` as internal transport vocabulary; do not enable a concrete adapter.

### Task 1: Lifecycle types and validation

**Consumes:** `ProviderId`, `Environment` from `lib/banking/types.ts`; `ConnectionSecret` from internal contracts.
**Produces:** validated `Attempt`, `Connection`, `ConnectionView`, `transitionConnection` and `connectionView`.

- [x] Read the approved design, current encryption/db/http modules, contracts, migration grants and command lock conventions.
- [x] Create `lifecycle.ts` with these exact state/data shapes:

```ts
export type ConnectionState = 'awaiting_mapping' | 'connected' |
  'reconnect_required' | 'disconnect_pending' | 'disconnected';
export interface Attempt {
  id: string;
  ownerId: string;
  provider: ProviderId;
  environment: Environment;
  stateDigest: string;
  redirectUrl: string;
  createdAt: string;
  expiresAt: string;
  status: 'pending' | 'consumed' | 'cancelled';
}
export interface Connection {
  id: string;
  ownerId: string;
  provider: ProviderId;
  environment: Environment;
  state: ConnectionState;
  generation: number;
  institutionLabel: string;
  secret: ConnectionSecret | null;
  consentExpiresAt: string | null;
  lastSuccessfulSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface ConnectionView {
  id: string;
  provider: ProviderId;
  environment: Environment;
  state: ConnectionState;
  institutionLabel: string;
  consentExpiresAt: string | null;
  lastSuccessfulSyncAt: string | null;
}
```

- [x] Use strict runtime object/field validation on decrypted data: UUIDs; exact enum values; finite ISO UTC timestamps; safe positive generation; labels trimmed 1–80 characters; bounded token/session fields up to 16 KiB; reject a secret whose provider differs from the connection. Disconnected records require null secret. Reject unknown properties, not just unknown states. Maximum decrypted JSON UTF-8 size is 64 KiB per record.
- [x] Generate state with `randomBytes(32).toString('base64url')`; persist only `fingerprint({purpose:'bank-state-v1',state})`. Attempt lifetime is ten minutes. Redirect URL must equal an exact registered server configuration value, never a browser-supplied URL. Keep generation functions internal; no endpoint or browser token is added.
- [x] Implement `connectionView(connection)` with explicit field construction; never object spread or deletion of secret fields after spreading. It returns exactly `ConnectionView`.
- [x] Implement transition table: awaiting_mapping → connected or disconnect_pending; connected → reconnect_required or disconnect_pending; reconnect_required → awaiting_mapping or disconnect_pending; disconnect_pending → disconnected. Terminal disconnected cannot reconnect in place. Any identity/provider/environment change is rejected; reconnect creates a fresh attempt. Increment generation on every state transition; preserve last sync/consent metadata unless explicitly replaced by a verified caller. Repeated same-state request is a no-op that does not advance generation; it must still require the current optimistic version.
- [x] Record deferred cases for secret-provider mismatch, malformed timestamp, 64KiB overflow, explicit DTO redaction and all rejected state transitions.
- [x] Run production-target TypeScript compilation in Docker (existing build stage) and `git diff --check`; do not run lifecycle functions as mutation journeys.
- [x] Commit with `Add validated bank connection lifecycle types`.

### Task 2: Owner-scoped schema and encrypted repository

**Consumes:** Task1 validated lifecycle types and `seal/open/fingerprint`, `forOwner` helpers.
**Produces:** database migration and repository operations accepting an existing `PoolClient` inside authenticated `forOwner` transactions.

- [x] Add transactional migration `011-bank-connections.sql` with two tables:

```sql
CREATE TABLE bank_authorisation_attempts (
  user_id uuid NOT NULL REFERENCES app_users(id),
  id uuid NOT NULL,
  payload jsonb NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  PRIMARY KEY(user_id,id)
);
CREATE TABLE bank_connections (
  user_id uuid NOT NULL REFERENCES app_users(id),
  id uuid NOT NULL,
  payload jsonb NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  PRIMARY KEY(user_id,id)
);
```

- [x] Enable and FORCE ROW LEVEL SECURITY on both tables; copy the existing `app.user_id` owner-only USING/WITH CHECK policies from migration010. Revoke PUBLIC privileges; grant finance role only SELECT/INSERT/UPDATE. Do not grant auth role access. Include BEGIN/COMMIT. Do not apply migration or rebuild DB volume.
- [x] Use encrypted contexts `veloquid:bank-attempt:v1:${owner}:${id}:${version}` and `veloquid:bank-connection:v1:${owner}:${id}:${version}`. Validate decrypted identity equals query owner/id; context alone is not a substitute for payload validation. Select/update by both owner and resource ID even with RLS.
- [x] Define repository functions `insertAttempt(c, attempt)`, `loadAttempt(c, owner, id)`, `insertConnection(c, connection)`, `loadConnection(c, owner, id)`, `saveConnection(c, owner, id, expectedVersion, expectedGeneration, next)` and `listConnectionViews(c, owner)`. Loads return `{version,data}` or null. Inserts have version1 and duplicate IDs fail. Save uses SQL `WHERE user_id=$1 AND id=$2 AND version=$3` and checks current generation while row locked; no matching row is a conflict, never an upsert. Every next payload is revalidated and freshly sealed.
- [x] Cap retained connection records at 50 per owner and attempts at 100 per owner, checked under an owner-specific advisory transaction lock using an explicit namespace separate from financial locks. Never take account/planning locks here or call external services while locked. Attempts count includes consumed/cancelled rows; at capacity return a clear error, no silent deletion. List is bounded and ordered by local ID; returns redacted views only. Future retention cleanup requires an explicit policy rather than silently discarding evidence.
- [x] Implement `completeAttempt(c, owner, attemptId, state, connection)` with a row lock: verify pending state, time window and state digest using constant-time comparison of equal-length validated digest buffers. Connection owner/provider/environment must match attempt; require fresh connection state awaiting_mapping, generation1, no claimed successful sync. Atomically mark attempt consumed and insert connection in the caller's single transaction. A retry/replay must conflict, not insert again. External exchange is not invoked here; do not claim this local atomicity solves uncertainty in a provider exchange.
- [x] `saveConnection` must reject stale generation/version, immutable identity changes and invalid state transitions. Final disconnected transition clears encrypted secret only after the eventual service has confirmed provider revocation; repository cannot claim remote revocation. Deletion is not an exposed operation.
- [x] Source-review against Review Focus1–5; add deferred cross-owner ciphertext swap, concurrent completion, stale-generation write, secret-redaction and corruption cases to the verification queue.
- [x] Run TypeScript build and `git diff --check`. Inspect schema text only, no database journeys. Commit with `Prepare encrypted owner-scoped bank connection storage`.

### Task 3: Documentation and verification handoff

**Consumes:** Tasks1–2, existing disabled endpoint/callback and Docker build.
**Produces:** reviewable, unapplied storage foundation with honest readiness status.

- [x] Update provider setup and PORTING: encrypted repository/schema exist in source; migration011 is unapplied; no records, codes or tokens have been created; callback/status remain disabled; no provider transport or live sync exists.
- [x] Add all Task1/2 deferred cases to verification queue and include rollback failure, wrong key/version context, zero updated rows, resource limits, and rejection of generation regression. Mark every runtime case unexecuted under the user pause.
- [x] Before any eventual migration application, require the normal encrypted backup and schema-role verification workflow when verification resumes. Do not run it in this phase.
- [x] Run final Docker Node22 production build and `git diff --check`. Review git diff filenames to ensure no private files/manifest/provider credentials were changed. No tests, authenticated mutations, external provider calls or migration execution.
- [x] Review full phase diff independently according to the active execution skill. Fix material issues using allowed source/build checks and report the test limitation explicitly.
- [x] Commit docs with `Document unapplied banking lifecycle storage and verification boundary`.
- [x] Report source/build status and remaining transport/mapping/sync work; do not describe storage preparation as a bank connection.

## Self-review

This plan implements only encrypted lifecycle persistence from the approved design. It does not enable UI consent or provider networking; this prevents unverified callback/exchange logic from handling tokens. All five review-focus conditions have explicit repository/validation work and named deferred verification cases. Provider request retries, callback reauthentication, cross-provider mapping, sync jobs, reconciliation and confirmed remote revocation remain required dependent plans before live use.

Execution: implemented on `feat/bank-provider-foundation`; migration011 remains unapplied, no route calls the repository. Source review caught backward transition timestamps; both pure transition and persistence now reject regression. Docker Node22 build is the compile check; tests and runtime mutation/security journeys remain unexecuted per user instruction. No keys/configuration inspected, no provider transport or live enablement.
