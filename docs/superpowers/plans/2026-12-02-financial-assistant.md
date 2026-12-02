# Veloquid Financial Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add usable, evidence-backed savings and debt scenarios to the selected Veloquid UI, with an optional consent-gated AI Studio explanation layer.

**Architecture:** Pure fixed-point calculators feed an authenticated, owner-scoped insights snapshot. The AI SDK Google adapter can explain only allowlisted snapshot facts, using structured recommendations and server-composed financial figures. The selected UI gains an insights flow through its existing bridge mechanism. Default deployment remains offline from providers.

**Tech Stack:** Existing Next.js/React/TypeScript/PostgreSQL, integer pennies, Vercel AI SDK Google provider and Zod. Resolve supported SDK versions from official documentation/package metadata during implementation; pin exact versions in package.json and pnpm-lock.yaml. Never add a second agent framework.

**Spec:** `docs/superpowers/specs/2026-12-02-financial-assistant-design.md`.

## Global Constraints

- Work only in `/Users/daniel/veloquid`; preserve the complete chosen desktop/mobile UI.
- No live bank requests, billing activation or private configuration inspection. Later explicit user authorisation allowed synthetic live Gemini checks only; app requests require per-request consent.
- Gemini stays disabled by default. AI Studio key configuration and live enablement are separate steps.
- Unknown APR remains unknown. A detected APR requires explicit confirmation tied to account/rate/type/source before use. Genuine 0% is supported.
- No raw PDF, password, account number or document text goes to AI.
- Read-only calculations and recommendations: no payment, cancellation or account mutation tools.
- Do not apply migrations011/012 or change BANKING_RELEASE_READY. Normal saved data is not a test fixture.
- Exact pennies, bounded fixed-point rates, explicit assumptions, safe errors, ownership/RLS and stale-session protections remain mandatory.

## Review Focus

- A user edits an APR after confirming it: confirmation must clear and the API must reject the stale confirmation.
- A credit card is in credit, or several debts use the same rate/balance: do not invert credits into debts; allocation ties must be deterministic.
- A payment barely covers rounded interest: return non-amortising rather than a false payoff date.
- A second tab switches user or an account changes after preview: reject the stale snapshot without displaying the old user's results.
- A provider timeout, malformed response or concurrency burst: consume the bounded attempt, expose no diagnostics, and retain usable local results.

## File boundaries and interfaces

- `lib/insights/contracts.ts`: request/result types, bounds and schemas; no I/O.
- `lib/insights/calculations.ts`: `compareDebt(input)`, `comparePortfolio(input)` and `planSavings(input)`; no I/O. Monetary inputs/outputs are canonical decimal penny strings. Rates use integer basis points.
- `lib/server/insights/snapshot.ts`: `readInsightSnapshot(owner, period)` returns bounded account/version data, aggregate evidence, missing fields and dated facts using existing owner-scoped loaders.
- `lib/server/insights/scenarios.ts`: `calculateScenarios(owner, request)` validates account versions, confirmed terms, source references and user assumptions, then calls the pure calculators.
- `lib/server/insights/usage.ts`: `reserveAiAttempt(owner, day)` atomically reserves the daily allowance before external calls.
- `lib/server/insights/gemini.ts`: `explainSnapshot(input, adapter?)` returns validated recommendation selections; the injectable adapter makes tests network-free.
- `app/api/insights/route.ts`: authenticated local snapshot GET and validated local scenario POST.
- `app/api/insights/explain/route.ts`: same-origin, consent-bound optional provider request.
- `ui/insights-bridge.js`: render/forms, confirmation clearing, navigation and transient local/AI results.
- `migrations/013-ai-usage.sql`: isolated usage counters with owner RLS; no banking schema dependency.
- `compose.ai.yml`, `scripts/configure-ai-key.mjs`: optional egress/secret mounting and masked local secret setup. Script must refuse to echo or overwrite an existing key without explicit local user action.
- `docs/financial-assistant.md`: assumptions, privacy, configuration, disablement and remaining limitations.

### Task 1: Exact local scenario engine

**Files:** Create `lib/insights/contracts.ts`, `lib/insights/calculations.ts`, `tests/insight-calculations.test.mjs`. Extend `scripts/verify.mjs` to run the new tests using the project's existing TypeScript test-import mechanism.

**Interfaces:** `compareDebt({balanceMinor, annualRateBps, paymentMinor, startMonth})` returns baseline plus extra-2500/5000 penny scenarios. Each result has `status`, `months`, `interestMinor`, `endMonth` and `assumptions`. `comparePortfolio({debts, totalPaymentMinor, startMonth})` returns avalanche/snowball results. `planSavings({availableMinor,targetMinor,contributionMinor,startMonth})` returns a no-interest schedule summary. Public results are JSON-safe; BigInt stays internal.

- [x] Write failing tests with independently checked examples:

```js
assert.equal(compareDebt({balanceMinor:'10000', annualRateBps:0,
  paymentMinor:'3000', startMonth:'2026-12'}).baseline.months, 4);
assert.equal(compareDebt({balanceMinor:'10000', annualRateBps:1200,
  paymentMinor:'20000', startMonth:'2026-12'}).baseline.interestMinor, '100');
assert.equal(planSavings({availableMinor:'0',targetMinor:'10001',
  contributionMinor:'2500',startMonth:'2026-12'}).months, 5);
```

- [x] Run the focused test through the disposable project's verifier command; confirm missing-module/export failure before implementing.
- [x] Implement canonical input parsing: nonnegative money <=9999999999 pennies; rate integer 0..100000 basis points; startMonth valid YYYY-MM from1900..9999; maximum20 debts and600 monthly iterations. Reject unknown fields and unsupported ranges.
- [x] Calculate monthly interest as `(balance * BigInt(annualRateBps) + 60000n) / 120000n`; final payment is capped at balance plus interest. Month1 is startMonth. If payment does not reduce principal, return `non_amortising`; if600 months pass return `horizon_exceeded`. Date overflow is a validation failure. Never infer a rate when absent.
- [x] Portfolio: charge monthly interest, allocate confirmed payment floors capped at each debt's remaining amount, then distribute remaining fixed budget by strategy order. Ties use account ID. Release unused floors in the same month; retain a fixed total budget across future months. Reject budgets below floors. Return principal/interest/paid conservation totals for verification.
- [x] Add tests for missing rates, genuine0%, half-penny rounding, final partial payment, payment0, invalid amounts, non-amortisation, max horizon, date rollover, credit/zero balance exclusion, budget conservation, ties and a rate-order example where avalanche saves interest. Savings target already met returns0months; contribution0 with unmet target returns `unreachable`.
- [x] Run focused tests, typecheck and commit the independently usable engine.

### Task 2: Owner-scoped local insights API and APR confirmation

**Files:** Create snapshot/scenarios modules and `app/api/insights/route.ts`; create `tests/insight-api.test.mjs`. Read existing `lib/server/{ledger,ledger-storage,planner,planner-storage,accounts,http,auth}.ts`; preserve their account-then-planning lock order.

**Interfaces:** GET returns `{snapshotId, observedAt, period, accounts, evidence, missingInputs}`. POST accepts `{snapshotId, period, scenario, confirmedTerms}`. The server reloads records and recomputes a keyed fingerprint of the canonical snapshot; browser-provided balances never become authority. Term confirmations contain account ID/version, annualRateBps, rateType, source descriptor, confirmed value fingerprint and confirmedAt.

- [x] Write failing authenticated integration tests using synthetic accounts: missing owner header, forged owner, stale account version, modified APR after confirmation, unknown account and malformed source references all fail without financial writes.

```js
assert.equal((await request('/api/insights', {method:'POST',
  body: staleScenario, owner: user.id})).status, 409);
assert.equal((await request('/api/insights', {method:'POST',
  body: {...scenario,confirmedTerms:[]}, owner:user.id})).status, 400);
```

- [x] Implement snapshot under one owner transaction with existing locks and loaders. Bound period to one completed calendar month or the current month to date. Include at most1000 saved rows,20 selected accounts and40 aggregate facts; return an explicit unsupported-scope notice instead of silently dropping selected records. Exclude transfer/report-excluded rows; separate gross outgoing, refunds and net totals. Recurring bills are review candidates, not claimed savings.
- [x] Use user-entered or locally extracted APR candidates only. For a statement-derived candidate, confirm the saved statement/evidence belongs to the owner if a saved reference exists; otherwise label a transient upload/manual value as user-supplied, never as server-verified. Require rate type `purchase` and explicit simple-balance confirmation for this model. Cash/transfer/promotional/mixed-rate data produces an unsupported-model response.
- [x] Require checked account/rate/source confirmation and recompute its binding from exact canonical fields; a client confirmation is an acknowledgement, not proof that an APR is correct. Refuse future confirmation timestamps and expire transient confirmation after the session ends. Preserve source date/page when known without inventing them.
- [x] Test Capital One34.5% ->3450basis points; edit to35% clears/rejects old confirmation;0% passes; absent source date/page stays absent. Test transfers/card repayments excluded, refunded spending labels, month boundaries, owner switching, stale snapshot and strict unknown-field rejection.
- [x] Run focused engine/API tests, typecheck and commit. No new financial records are written by this task.

### Task 3: Consent-gated Gemini adapter and durable limits

**Files:** Create Gemini/usage modules, explain route, migration013, `tests/insight-ai.test.mjs`, optional Compose override and masked configuration script. Modify package manifests and verification runner only as needed.

**Interfaces:** `explainSnapshot({snapshot, consent, signal}, adapter?)` validates consent against the snapshot and returns up to5 `{kind,factIds,scenarioId,explanationKey}` selections. `explanationKey` is an allowlisted explanation template identifier; the server renders prose/amounts from known facts. Unconstrained model prose is not displayed in the initial slice, preventing an apparently well-shaped response from inventing rates or savings. `reserveAiAttempt` allows10 attempts per owner per UTCday and1in-flight request per owner.

- [x] Write failing fake-adapter tests proving no provider call when disabled, key missing, consent absent/stale or daily allowance exhausted. Tests supply fake secret readers; never touch the real local key.

```js
let called = 0;
const fake = async () => { called++; return {recommendations:[]}; };
await assert.rejects(() => explainSnapshot(disabledInput, fake));
assert.equal(called, 0);
```

- [x] Verify current official AI SDK Google API/structured-output docs; install and pin `ai`, `@ai-sdk/google`, `zod`. Use a server-only explicit provider instance with a fixed Google endpoint and configured model allowlist. No AI Gateway, web search, URL context, caching or tool calls. Set maxRetries0, abort timeout15seconds, maxOutputTokens1000 and an input budget of8000 UTF8bytes. Reject oversized input before reserving/calling; keep responses bounded by the SDK/provider request caps and validate the schema.
- [x] Read key from an opt-in read-only secret file once within the server adapter, never from NEXT_PUBLIC variables. Default enabled=false. Do not log requests/responses/keys or propagate provider diagnostics; return only disabled/unavailable/limited/invalid_response states. Configure Google developer logging separately before live enablement; app code cannot promise provider-side zero retention.
- [x] Implement usage table with owner/day/count and in-flight lease expiry. Use an atomic SQL reservation enforcing10/day and one active lease; consume attempts even on timeout/failure, release lease in finally, expire abandoned leases. FORCE ROW LEVEL SECURITY and grant only required columns/commands to the finance role. Use a separate non-banking migration runner that refuses to execute011/012. Test migration on disposable DB only; do not apply normal schema without the implementation's final reviewed operational step.
- [x] Add optional `compose.ai.yml` mounting `.local/gemini.key` as `/run/secrets/gemini_api_key`, adding an egress network only to app and setting explicit model/enable flags. Do not attach extractor or DB to egress. Base compose stays disabled/internal. Key setup is a local masked-TTY script, mode0600 inside .local0700; no key in shell arguments/history/chat/output. Test with generated fake keys in a temporary directory and verify cleanup/refusal to overwrite.
- [x] Reject model references outside snapshot, unsupported template IDs, duplicate recommendations and extra fields. Render only local fact-backed templates. Include provider=google/model/observedAt status without financial body logs. Test prompt injection in merchant text cannot reach the external payload, wrong IDs fail, concurrent requests obey allowance and timeout retains local results.
- [x] Run focused tests and typecheck; commit adapter and operational docs together. Do not enable the override or call Gemini.

### Task 4: Preserve-UI insights flow

**Files:** Create `ui/insights-bridge.js`, `tests/insight-ui.test.mjs`; modify `scripts/prepare-ui.mjs` and the existing script-loader component found from `app/page.tsx`; extend `tests/browser-journeys.mjs` and document in `docs/financial-assistant.md`. Do not edit generated public/ui files directly.

**Interfaces:** Add a Money insights link within existing More navigation and a hash route following current route handling. Forms call local POST and optional explain POST; no direct Google requests. Keep scenario/confirmation/results only in current page memory and clear on logout/owner change.

- [x] Write failing bridge tests for account34.5% candidate, explicit confirm/edit, edits clearing confirmation, unknown APR, provider disabled, safe text rendering and back navigation. Inspect the existing renderer hooks before adding the route; preserve UUID detail routes and draft handling.
- [x] Render a local spending summary, debt and savings forms, missing-input notices, baseline/+£25/+£50 and portfolio strategy comparison. Show assumptions beside results, source/page/date beside APR, and user-confirmed vs verified source labels. Never auto-select a rate or accept a checkbox bound to an earlier value.
- [x] Add an optional Ask Gemini action with a visible Google destination and an exact data summary, consent for that request and disabled reason while unavailable. Show local results even if AI fails. Use escaped strings/textContent for all data; no output HTML/URLs. Disable duplicate submits, support cancellation and clear consent on snapshot/input changes.
- [x] In synthetic browser journeys, complete local scenarios on desktop/phone, enter/confirm34.5%, edit after confirmation, use0%, hit unsupported promo/mixed rates, navigate Back/reload and switch owner. Assert no provider request before enabled+consented. Validate existing detail/import/account flows still function.
- [x] Update CLAUDE.md briefly with the real enabled/disabled state and pointer to detailed docs. Document scenario assumptions, key setup, logging, daily limits, opt-in egress, how to disable and the fact that local confirmations are not lender verification.
- [x] Run `node scripts/verify.mjs`, which builds/typechecks/tests only disposable infrastructure and rehearses restore/isolation; run the expanded browser journeys against that fixture. Resolve failures before reporting completion. Commit reviewed implementation; do not push without a configured remote and user scope.

## Self-review and handoff

The tasks cover the approved design and APR amendment: calculators, authenticated evidence, transient confirmed terms, bounded provider adapter, durable quota, preserved UI and isolated verification. No live enablement is implied by possession of an API key. A local request-count cap does not establish Google billing eligibility or guarantee a money cap. Current UI has no dedicated insights screen, so the bridge must add this flow without deleting or redesigning any existing one.

Suggested execution method: native implementation in this session, task by task, because these four tasks share strict contracts. A final independent review follows the complete implementation; no per-task agent fan-out is necessary.

## Execution update: connection test brought forward

The user asked to connect and test AI immediately, before the full assistant. A separate CLI slice from Task3 now provides masked private key setup and one fixed-synthetic Google request through the pinned AI SDK. It has no database/PDF/app-configuration access and does not enable the running app. Four fake-key/mocked-provider tests and TypeScript checks pass; an independent review found no important issues. That initial connection slice was followed by the complete implementation and verification recorded below.

## Completed implementation and rulings — 2026-12-02

All four tasks are implemented in the selected UI. Task commits were consolidated into one reviewed feature change after the shared interfaces passed verification. Pure unit tests ran on the host using synthetic inputs; database/browser writes ran only in generated disposable projects. The existing feature checkout and user-selected project path were retained. The completed in-app adapter uses the existing private AI Studio key; no billing setup was changed.

Review findings were reproduced with failing tests and corrected: canonical APR comparison ignores property insertion order, and portfolio simulation no longer declares failure solely from first-month aggregate growth. Browser testing caught the legacy notice wording pass removing embedded controls; it now edits text nodes without removing buttons/links. The deployment helper recreates ingress after app networking changes and checks HTTP through ingress. Owner/session async results are fenced by a mount generation.

Evidence: 232 automated tests pass with zero failures/skips; backup restore and PDF-worker isolation pass. Desktop/phone insights journeys pass, preserve account balances and make no provider call in disabled mode. Existing core, detail/reload/new-tab/Back and import recovery journeys pass, plus 114 route/view checks without page errors. One explicitly consented live Gemini request using disposable synthetic records returned HTTP200 and checked suggestions; the pre-consent click made zero requests.

Local deployment completed after an encrypted backup. Only migration013 was applied to the normal database; banking release/schema gates were unchanged. Gemini is enabled via the opt-in override, login/static HTTP checks pass, and normal financial records were not sent for deployment verification. See docs/financial-assistant.md for model limitations and disablement.
