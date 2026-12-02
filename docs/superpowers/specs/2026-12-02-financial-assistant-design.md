# Veloquid financial assistant

Status: implemented and verified on 2026-12-02. The user subsequently authorised synthetic live Gemini testing and optional local enablement; each app request still requires displayed-summary consent.

## Purpose and agreed constraints

Help the user understand spending, find realistic savings and compare ways to repay credit cards and catalogue debts. Explain recorded account and card terms. Preserve the complete selected Veloquid desktop/mobile UI. Use cloud Gemini through the reusable Vercel AI SDK Google provider; do not introduce a replacement finance app or a second UI framework.

All existing workspace data is demo data. Verification must nevertheless use the isolated verification project. No live provider call, billing activation, private configuration inspection or financial document upload is part of implementation. Gemini remains disabled pending an eligible, explicitly configured provider setup consistent with the user's cost requirements.

## Existing code and gaps

`lib/domain/accounts.ts` stores exact penny balances and optional limits, payments and due dates. Debts have a negative signed net-worth balance; their stored amount owed may be positive. Preserve both semantics, including a card in credit.

Existing account data has no verified purchase APR, cash APR, transfer APR, savings AER or promotional expiry. These must not be inferred from institution names or invented by the model. Existing ledger, planner, budgets and authentication provide the foundation for owner-scoped observations. No AI subsystem exists yet.

## Architecture

1. A pure financial calculation module accepts bounded, validated inputs and returns exact penny results plus explicit assumptions. It performs no network calls or writes.
2. An authenticated insights service loads only the signed-in owner's records using existing ownership/RLS helpers. It builds a bounded, dated snapshot with evidence identifiers, exclusions and missing-data notices. A stale browser owner header is rejected using the existing API convention.
3. A server-only AI SDK adapter sends a minimised snapshot to Gemini only after configuration and explicit per-request consent. It has no payment, browsing, file, SQL or mutation tools. No provider secrets enter browser code.
4. A preserved-UI bridge adds a Money insights entry using existing navigation and visual styles. Local calculations work while cloud AI is unavailable. It clearly distinguishes calculated results from AI explanations and never presents offline templates as generated AI.

No bank schema changes or banking release-latch changes are needed. No unrestricted chatbot or autonomous agent is included.

## Financial inputs and calculations

Start with scenario-only terms entered and confirmed by the user. A rate extracted from a statement is an unconfirmed suggestion: for example, Capital One purchase APR 34.5%, with source statement date and page when available. Offer confirm and edit before any calculation uses that rate. Confirmation must bind to the exact account, rate, rate type and source; changing any of these clears confirmation. Record the confirmation time in the transient scenario. Preserve the distinction between user-confirmed and provider-verified information. Do not persist new APR metadata in this first slice. Account-term persistence and provider enrichment can be added separately using the established encrypted/versioned command patterns.

For each eligible revolving debt, require the balance, purchase annual rate and a fixed monthly payment. Unknown rates block interest/payoff estimates; explicit 0% is valid. An amount owed of zero or a credit balance is not a debt to repay. Mixed-rate balances, promotional expiries, fees and contractual minimum-payment formulas are outside this first model: display a limitation and require an appropriate simple-balance scenario rather than silently treating them as homogeneous debt.

Use fixed-point rates and integer pennies. For the simple model, disclose the nominal annual-rate/12 monthly interest assumption, monthly half-up penny rounding, interest before end-of-month payment, no fees, no new purchases and a fixed payment. This is an estimate, not a statement reproduction or lender payment quote. Cap duration at 600 months; return a clear non-amortising or horizon-exceeded result rather than an invented date.

Compare the entered baseline payment with an additional £25 and £50 per month. Return months, total interest and interest saved only for valid comparable scenarios. Calendar dates use an explicit scenario start month. Do not assume extra repayments are affordable.

For multi-card comparison, use a user-entered fixed total payment budget and per-card payment floors; reject a budget below their sum. Compare highest-rate-first and smallest-balance-first using deterministic tie-breaking by account ID. Allocate floors before extra payments and roll released payments forward. The same interest and limitation disclosures apply. Do not claim the floors are contractual minimums unless the user has checked them.

Savings targets use a target, available amount and proposed monthly contribution. The initial result is a no-interest contribution schedule. Interest-bearing savings projections require a separate supported AER model; never use borrowing APR as savings interest.

## Spending and account explanations

Use saved, dated transactions and planner entries. Exclude transfers and report-excluded rows; do not count both card purchases and internal card repayments as spending. Show the observed period and supporting transaction or recurring-bill identifiers. A recurring payment is a candidate for review, not proof that it is unused or cancellable. A lower spending target is a user-selectable scenario, not guaranteed savings.

Show recorded limits, balances, due dates and checked payment amounts. Missing rates, fees, eligibility, rewards or promotional terms remain unknown. Do not invent card benefits or recommend new products using model memory. Open Banking can later enrich only fields actually supplied and verified.

## AI contract and guardrails

Use schema-constrained output with a small fixed set of insight types, plain-text explanation, evidence IDs and assumption IDs. Financial amounts, payoff results and saving estimates are produced by our calculation engine, not accepted from model output. Validate every referenced ID against the current snapshot. Reject unsupported claims or malformed output; fall back to the local result without retrying indefinitely.

Do not send raw statements, passwords, account numbers, full names or unneeded transaction descriptions. Use pseudonymous account labels and allowlisted aggregate evidence. Treat merchant/document text as untrusted data. Render output as escaped text, without HTML or executable links.

Before a cloud request, show the intended destination and data summary and require explicit user action. Apply bounded request size, snapshot size, input/output tokens, a request timeout, cancellation, no automatic retries and a persistent per-owner daily request allowance. A request-count cap is not a monetary spending guarantee; live enablement also requires an agreed provider budget/quota. The user has an AI Studio key; no key has been provided to the app. Use a separate opt-in Compose override with a read-only secret file and an explicit enable switch; the normal app remains on internal-only networks. Never open or print the private secret file during development. Do not log prompts, outputs or financial payloads. Disabling AI must leave manual tracking and local scenarios functional.

## API and failure behaviour

Use read-only authenticated endpoints for the snapshot/local scenarios and a same-origin validated POST for the optional AI request. Never trust browser balances, account ownership or precomputed savings. Re-read owner records before calculation; reject unknown fields, unsupported inputs and stale account versions. Return structured missing-input, unsupported-scenario, disabled, rate-limit and provider-unavailable states using existing safe error helpers.

Keep AI responses transient in the initial slice: no conversation history, browser storage of financial bodies or new database of recommendations. Daily usage counters contain only owner/time/count metadata under the same ownership protections.

## Verification and acceptance

Tests cover explicit 0%, unknown rates, card credit balances, exact rounding, final partial payments, non-amortising payments, horizon bounds, £25/£50 comparisons, allocation budget conservation and deterministic multi-card ordering. Verify transfers/exclusions, owner isolation, stale versions, strict output validation, unknown evidence rejection, disabled-by-default behaviour, consent, limits and provider timeouts with fake adapters only.

Exercise the actual preserved desktop/mobile UI in the disposable project: open insights, enter a scenario, inspect assumptions, correct invalid data and navigate back without losing unrelated drafts. Confirm no provider call occurs in disabled mode or before consent. Existing account/import/navigation checks remain applicable.

Complete means local insights and scenarios are usable in the selected UI, the Gemini adapter is implemented and tested with synthetic responses, configuration remains disabled and limitations are documented. Live Gemini activation and bank approval are separate external prerequisites, not a reason to simulate a successful connection.
