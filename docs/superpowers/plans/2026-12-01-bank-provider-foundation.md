# Bank Provider Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking. Execute inline unless the user explicitly chooses delegation.

**Goal:** Prepare a disabled, provider-independent bank-connection foundation for Plaid and Enable Banking inside the full Veloquid UI.

**Architecture:** Shared public status types and internal adapter contracts separate UI from provider transport details. An authenticated status endpoint reports disabled configuration honestly; a compatibility bridge replaces simulated connection success with provider setup information while preserving manual and statement routes. No transport or credentials are needed in this phase.

**Tech Stack:** Existing TypeScript, Next.js App Router, React, plain-JavaScript UI bridges and Node.js 22. No new packages in this phase.

**Spec:** `docs/superpowers/specs/2026-12-01-bank-connections-design.md`

## Global Constraints

- Keep the complete chosen Veloquid UI.
- Both providers remain disabled until credentials, coverage, terms and costs are confirmed.
- No payment initiation, AI integration, external account registration or credential migration from the old app.
- Automated tests and runtime mutation journeys remain paused by user instruction; builds/source checks may run.
- No live enablement until provider replies and user configuration.
- Preserve the existing account-then-planning lock order and exact-penny semantics.
- Never inspect private configuration or keys; no provider network calls or dependency installation in this phase.

## Phase boundary

This plan delivers the first preparation phase in the approved spec: contracts, disabled configuration/status UI and documented setup. It deliberately does not deliver OAuth callbacks, encrypted connection persistence, imports or durable jobs. Those dependent phases require their own concrete implementation plans against these contracts. Existing callback continues to fail closed. There is no enabled setting that can accidentally activate an unimplemented adapter.

## Review Focus

1. A configured-looking environment must still report disabled; configuration is not proof of a working connection.
2. Changing users during status loading must not render a previous user's response.
3. Clicking legacy simulated-success controls must not create a financial account through the bank-feed path.
4. Manual/PDF/CSV routes must remain accessible when provider status fails.
5. Unsupported institution coverage must remain unknown rather than become a green supported badge.

These conditions receive source checks in their owning tasks and recorded executable-test cases for when the user resumes testing; do not write or run tests during the pause.

## File map

- Create `lib/banking/types.ts`: safe provider/institution/status DTOs and stable IDs.
- Create `lib/server/banking/contracts.ts`: server-only adapter protocol, distinct start/finish shapes and staged sync data types.
- Create `lib/server/banking/providers.ts`: disabled provider registry and public status builder.
- Create `app/api/banking/status/route.ts`: authenticated, owner-checked, non-cached read endpoint.
- Create `ui/banking-bridge.js`: existing-flow status/disabled handoff renderer and simulation guard.
- Modify `components/complete-ui.tsx`: append bridge after existing adapters.
- Modify `scripts/prepare-ui.mjs`: include canonical banking bridge in generated public files.
- Modify `docs/provider-setup.md`, `docs/verification-queue.md`, `PORTING.md`: precise readiness, deferred verification and next-phase boundaries.

### Task 1: Shared contracts and disabled registry

**Consumes:** existing server-only conventions; no database or network dependency.
**Produces:** `bankingStatus(): BankingStatus` and discriminated adapter types for later transports.

- [x] Inspect the approved spec and existing encryption, HTTP and UI preparation modules before editing.
- [x] Define the public identity and status contract in `lib/banking/types.ts`:

```ts
export type ProviderId = 'plaid' | 'enable-banking';
export type InstitutionId = 'monzo-uk' | 'barclays-uk' | 'revolut-uk' | 'capital-one-uk' | 'aqua-uk';
export type Environment = 'sandbox' | 'production';
export interface ProviderStatus {
  id: ProviderId;
  name: string;
  enabled: false;
  reason: 'awaiting-provider-confirmation';
}
export interface BankingStatus {
  providers: ProviderStatus[];
  institutions: { id: InstitutionId; name: string; coverage: 'unconfirmed' }[];
}
```

- [x] Define adapter interfaces in `lib/server/banking/contracts.ts`. All credentials remain internal; owner is supplied by the authenticated service, never a browser authority. `StartInput` contains owner ID, attempt ID, registered redirect URL, one-use state and environment. `StartResult` is a discriminated union: Plaid `{provider:'plaid',linkToken:string}` or Enable Banking `{provider:'enable-banking',authorizationUrl:string}`. `FinishInput` is provider-discriminated public token versus authorisation code. `ConnectionSecret` is provider-discriminated access token/item ID versus session ID. Define `ExternalAccount` with provider account ID, currency, account kind, masked identification, and optional typed balance with observed-at timestamp. Define `ExternalTransaction` with provider account/transaction IDs, currency, signed minor-unit string, booked/pending status, date and description. Define `SyncBatch` with added/modified records, explicit removed IDs, next cursor and completeness. Define `BankAdapter` methods `start`, `finish`, `accounts`, `sync`, `revoke`, all asynchronous with bounded service-owned input. Document that Enable Banking continuation keys are not persistent incremental cursors, and adapters may report unavailable capabilities rather than fabricate removals or stable IDs.
- [x] Implement `bankingStatus()` as a fresh fixed object with both providers disabled and all five coverage values unconfirmed. Do not read credential environment variables, expose private paths or construct provider clients. Public DTOs must not import server modules.
- [x] Source-review the registry against Review Focus 1 and 5: no truthy environment check enables anything; Barclays is not relabelled Barclaycard; Aqua is not marked unsupported.
- [x] Run the existing typecheck only: `pnpm typecheck`. If pnpm is unavailable, use the repository's installed package manager without installing or updating dependencies.
- [x] Commit only the new contract/registry files with message `Add disabled bank provider contracts`.

### Task 2: Authenticated provider status endpoint

**Consumes:** `bankingStatus(): BankingStatus`, `requireUser`, `HttpError`, `json`, `failure` from existing modules.
**Produces:** `GET /api/banking/status` returning the public DTO only.

- [x] Follow `app/api/preferences/route.ts` ownership checks exactly: require signed-in user and compare `x-veloquid-owner` against session user ID; mismatch returns 409 through `failure`.
- [x] Implement `GET` with no provider calls or secrets:

```ts
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (request.headers.get('x-veloquid-owner') !== user.id)
      throw new HttpError(409, 'Sign-in changed. Reload your workspace.');
    return json(bankingStatus());
  } catch (error) { return failure(error); }
}
```

- [x] Confirm `json` returns no-store headers; add them locally if not inherited. Do not introduce a POST/connect route, accepting callback or new database migration in this phase.
- [x] Source-review Review Focus 2; add deferred queue cases for unauthenticated and owner-mismatched requests. Do not call the authenticated endpoint with credentials during the pause.
- [x] Run `pnpm typecheck` and `git diff --check`, then commit endpoint with message `Expose authenticated disabled banking status`.

### Task 3: Connect existing bank flow to honest readiness status

**Consumes:** public status DTO, existing owner-aware request/session helpers, existing `featurePages`, `flowGo` and page-render wrapper conventions.
**Produces:** bank-flow setup/status views that cannot simulate an actual live connection.

- [x] Read `ui/session-bridge.js`, `ui/preferences-bridge.js`, `reference-ui/bank-flow.js` and `scripts/prepare-ui.mjs` in full for wrapper and capture ordering. Use the existing bridge mechanism rather than changing the static reference snapshot.
- [x] Create an IIFE in `ui/banking-bridge.js`; load status through the existing owner-aware session helper. Ignore a response after owner/session changes; hold status only in memory. On failure, render `Bank connection setup is unavailable. You can still add a manual account or import a statement.` Escape every interpolated label using the existing trusted escaping helper.
- [x] Override the production `bankpermissions`, `bankhandoff` and `bankreturn` page functions with matching existing markup/classes. Show the selected institution, both provider names and `Awaiting provider confirmation — not connected`. Explain read-only balances/transactions and keep back/manual/statement navigation. No buttons labelled successful, authorised or connected. Do not ask for bank credentials.
- [x] Preserve `bankdiscovery`, `bankmatching` and `bankreview` page routes but block provider-preview access with a setup explanation until real authenticated discovery exists. Do not delete the layouts or affect manual account confirmation.
- [x] Install an early window-capture guard for legacy live-preview outcomes and non-manual confirmation so original document listeners cannot create sample financial accounts. Restrict the guard to the bank-feed path: statement bridge controls and manual paths keep their current handlers. Do not patch all `data-flow-confirm` events indiscriminately. Source-review against Review Focus 3 and 4.
- [x] Add the bridge after `statements-bridge.js` in `components/complete-ui.tsx` and include it in `scripts/prepare-ui.mjs`. Follow established render/hydration wrappers; no financial payload is added to browser storage.
- [x] Run `pnpm typecheck`, `node --check ui/banking-bridge.js` and `git diff --check`. Do not perform account creation or authenticated mutation journeys.
- [x] Commit source bridge/loader/preparation changes with message `Prepare honest bank provider setup in existing flow`.

### Task 4: Documentation, verification boundary and handoff

**Consumes:** completed tasks 1–3 and approved full design.
**Produces:** a buildable, reviewable disabled foundation with accurate next steps.

- [x] Update `PORTING.md` and `docs/provider-setup.md`: provider status and adapter contracts exist; transports, lifecycle persistence, sync and live feeds do not. List five target institutions without promising support. Keep existing coverage evidence and access/cost uncertainty.
- [x] Add these exact deferred scenarios to `docs/verification-queue.md`: missing session rejects status; changed owner rejects status and stale UI response; environment keys do not enable providers; legacy success/confirm cannot create bank-feed accounts; manual and statement routes remain usable after status error; all five coverage labels remain unconfirmed. Record that none were executed under the pause.
- [x] Run `pnpm build` and `git diff --check`. Review generated output inclusion and no secret/config diffs using filenames only; never inspect private files. Do not deploy or label the bank connection operational based on this build.
- [x] Review full diff against the spec's first preparation phase. Confirm no credentials, external requests, new services, provider SDK installation, callbacks accepting codes or financial import writes were introduced.
- [x] Commit documentation with message `Document bank provider foundation and deferred checks`.
- [x] Report source/build evidence, unchanged disabled live access and unrun mutation/security journeys. Next plan covers real provider transports plus encrypted authorisation/connection storage; later plan covers mapping, bounded staged imports, reconciliation, durable jobs and revocation. Neither becomes live without access confirmation and resumed verification.

## Self-review

The first-phase outcome covers the spec's adapter separation, safe readiness UI, five-institution scope and no-activation boundary. No endpoint can execute the adapter interfaces yet. All five Review Focus conditions are assigned source checks and explicit deferred verification scenarios. Full sync/storage requirements remain mandatory for dependent phases; this foundation must never be described as complete bank connectivity.

Execution note: Completed the disabled foundation on `feat/bank-provider-foundation`. Verification used source inspection, JS syntax, host typecheck and Docker Node22 production build; tests/runtime mutation journeys remained paused. No merge, deployment or provider activation. Existing locked dependencies were automatically materialised by the host pnpm wrapper; no manifest/lockfile changes.
