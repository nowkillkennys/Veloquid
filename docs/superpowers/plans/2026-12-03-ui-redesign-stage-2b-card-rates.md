# UI Redesign Stage 2b — Card & loan rates and fees Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Save confirmed rates and fees per card/loan (several rate types, optional promotional rate with end date, optional % fee with minimum, provenance), show them on the Accounts screen, and edit them in a React sheet — via the existing `account.update` command with all its safety rules.

**Architecture:** A pure domain module `lib/domain/account-rates.ts` defines the shape (kinds match `lib/insights/contracts.ts` `componentSchema.kind`), validation and display text. `lib/server/account-commands.ts` accepts optional `rates`/`ratesSource` in `account.update`/`accounts.create` for debt kinds, stores them inside the encrypted account payload, and **preserves existing rates when an update omits them** (the legacy edit form never sends them). The React Accounts screen shows a rates summary per debt and an "Edit rates" sheet that posts `account.update` with an idempotency key, the current version, and the account's other fields unchanged.

**Tech Stack:** Next.js 16 / React 19, TypeScript, zod not required (hand validation like the existing command), Tailwind tokens, shadcn Sheet. Tests: `node:test` + `loadTs`; integration via the disposable suite (`tests/integration.test.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-03-ui-redesign-design.md` §2 "Account capabilities" (user decision 2026-12-03: several rate types per card and fees are stored too).

## Global Constraints

- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. `npx -y pnpm@10.28.2` for typecheck/build (then `git checkout -- next-env.d.ts tsconfig.json`). "Bad CPU type" → run without wrapper / `/usr/bin/git`. Never read `.local/`.
- Financial command rules (CLAUDE.md): bounded validated input, exact integers (basis points for rates/fees, pence for money), optimistic `version`, idempotent receipts (existing `command_receipts` flow), account-then-planning lock order (unchanged), **preserve unrelated metadata and history**. Encryption stays AES-256-GCM via the existing account payload — no schema/migration change.
- Rates are stored only for debt kinds (`credit_card`, `catalogue`, `loan`, `mortgage`). A non-debt account with non-empty `rates` → 400. Changing an account to a non-debt kind drops its rates.
- Omitted `rates` on update → keep previous `rates`, `ratesSource`, `ratesConfirmedAt`. Provided `rates` (array, may be empty) → replace; `ratesConfirmedAt` = server time (ISO) when non-empty, removed when empty.
- Display: APR as `29.9%` (basis points / 100, trim trailing zeros to at most 2 dp), dates `1 Mar 2027`, fees `3% fee (min £5.00)`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic` (naming the actual model is acceptable).

## File Structure

| File | Responsibility |
|---|---|
| `lib/domain/account-rates.ts` (new) | `AccountRate` type, `RATE_KINDS`, `checkRates`, `checkRatesSource`, `describeRate`, `percent` |
| `lib/domain/accounts.ts` (modify) | `AccountDetails` gains `rates?`, `ratesSource?`, `ratesConfirmedAt?` |
| `lib/server/account-commands.ts` (modify) | Accept/validate/preserve rates |
| `lib/home/types.ts` (modify) | `HomeAccount` gains `balanceMinor`, `version`, `rates?`, `ratesSource?`, `ratesConfirmedAt?` |
| `lib/client/account-update.ts` (new) | `buildAccountUpdate(account, rates, source)` pure payload builder + `postAccountUpdate` |
| `components/accounts/rates-sheet.tsx` (new) | Edit-rates sheet |
| `components/accounts/accounts-screen.tsx` (modify) | Rates summary + Edit rates button on debt rows |
| tests: `tests/account-rates.test.mjs`, `tests/account-update-payload.test.mjs` (new); `tests/integration.test.mjs` (extend) | |
| `PORTING.md` (modify) | Document rates/fees semantics |

---

### Task 1: Rates domain module

**Files:** Create `lib/domain/account-rates.ts`, `tests/account-rates.test.mjs`.

**Interfaces — Produces:**
```ts
export const RATE_KINDS = ["purchase", "cash", "balance_transfer", "money_transfer", "other"] as const;
export type RateKind = (typeof RATE_KINDS)[number];
export const RATE_LABELS: Record<RateKind, string> = { purchase: "Purchases", cash: "Cash withdrawals", balance_transfer: "Balance transfers", money_transfer: "Money transfers", other: "Other" };
export interface AccountRate {
  kind: RateKind;
  annualRateBps: number;          // 0..100000 (0%..1000%)
  promoRateBps?: number;          // 0..100000, requires promoEndsOn
  promoEndsOn?: string;           // YYYY-MM-DD real date, requires promoRateBps
  feeBps?: number;                // 0..10000 (0%..100%)
  feeMinMinor?: string;           // integer pence string 0..100000, requires feeBps
  label?: string;                 // 1..40 chars, trimmed, no control chars
}
export class RateInputError extends Error {}
export function checkRates(value: unknown): AccountRate[];          // throws RateInputError
export function checkRatesSource(value: unknown): string | undefined; // undefined/"" → undefined; else 1..80 chars trimmed, no control chars
export function percent(bps: number): string;                        // 2990 → "29.9%", 0 → "0%", 1234 → "12.34%"
export function describeRate(rate: AccountRate): string;            // see tests
```
Rules for `checkRates`: must be an array of at most 6 objects with only the fields above; integers in range; promo rate and end date both or neither; fee min only with a fee; at most one rate per kind except `other` (max 3 `other`); returns normalised copies (trimmed label, no undefined keys).

- [ ] **Step 1: Failing tests** `tests/account-rates.test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {checkRates,checkRatesSource,percent,describeRate,RateInputError}=loadTs('lib/domain/account-rates.ts');
test('percent formatting',()=>{
  assert.equal(percent(2990),'29.9%'); assert.equal(percent(0),'0%'); assert.equal(percent(1234),'12.34%'); assert.equal(percent(3000),'30%');
});
test('valid rates normalise',()=>{
  const r=checkRates([
    {kind:'purchase',annualRateBps:2990},
    {kind:'cash',annualRateBps:3990,feeBps:300,feeMinMinor:'500'},
    {kind:'balance_transfer',annualRateBps:2990,promoRateBps:0,promoEndsOn:'2027-03-01',feeBps:300,label:'  Intro offer '},
  ]);
  assert.deepEqual(r[2],{kind:'balance_transfer',annualRateBps:2990,promoRateBps:0,promoEndsOn:'2027-03-01',feeBps:300,label:'Intro offer'});
  assert.equal(r.length,3);
});
test('rejects bad input',()=>{
  const bad=[
    'x', [{kind:'purchase'}], [{kind:'nope',annualRateBps:1}], [{kind:'purchase',annualRateBps:-1}], [{kind:'purchase',annualRateBps:100001}],
    [{kind:'purchase',annualRateBps:1.5}], [{kind:'purchase',annualRateBps:1,promoRateBps:0}], [{kind:'purchase',annualRateBps:1,promoEndsOn:'2027-02-30',promoRateBps:0}],
    [{kind:'purchase',annualRateBps:1,feeMinMinor:'500'}], [{kind:'purchase',annualRateBps:1,feeBps:10001}], [{kind:'purchase',annualRateBps:1,feeBps:1,feeMinMinor:'1.5'}],
    [{kind:'purchase',annualRateBps:1},{kind:'purchase',annualRateBps:2}], [{kind:'purchase',annualRateBps:1,extra:1}],
    [{kind:'purchase',annualRateBps:1,label:'x'.repeat(41)}], Array.from({length:7},(_,i)=>({kind:'other',annualRateBps:i})),
  ];
  for(const b of bad)assert.throws(()=>checkRates(b),RateInputError,JSON.stringify(b).slice(0,80));
  assert.deepEqual(checkRates([]),[]);
});
test('source text',()=>{
  assert.equal(checkRatesSource(undefined),undefined); assert.equal(checkRatesSource(''),undefined);
  assert.equal(checkRatesSource(' Capital One statement Nov 2026 '),'Capital One statement Nov 2026');
  assert.throws(()=>checkRatesSource('x'.repeat(81)),RateInputError);
});
test('describe',()=>{
  assert.equal(describeRate({kind:'purchase',annualRateBps:2990}),'Purchases 29.9%');
  assert.equal(describeRate({kind:'balance_transfer',annualRateBps:2990,promoRateBps:0,promoEndsOn:'2027-03-01',feeBps:300,feeMinMinor:'500'}),'Balance transfers 0% until 1 Mar 2027, then 29.9% · 3% fee (min £5.00)');
  assert.equal(describeRate({kind:'other',annualRateBps:1990,label:'Plan B'}),'Plan B 19.9%');
});
```
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (pure; dates validated like `account-commands.ts` `due` — real calendar date via `T12:00:00Z` round trip; money via integer-string regex `^\d{1,6}$`; label/control-char check `/[\u0000-\u001f\u007f]/`; `describeRate` uses `RATE_LABELS` (or `label` for `other` when given), `percent`, a `toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})` date, and `formatMinor` from `lib/home/money.ts` for the minimum). **Step 4:** PASS. **Step 5: Commit** — `feat(accounts): card/loan rates and fees domain model`.

---

### Task 2: Server — store, validate and preserve rates

**Files:** Modify `lib/domain/accounts.ts`, `lib/server/account-commands.ts`; extend `tests/integration.test.mjs`.

**Interfaces:** Consumes Task 1. Produces: `AccountDetails` += `rates?: AccountRate[]; ratesSource?: string; ratesConfirmedAt?: string`. `account.update` / `accounts.create` accept optional `rates` and `ratesSource` inside `account`.

- [ ] **Step 1:** Read `lib/server/account-commands.ts` fully (`checkedAccount`, the update branch that builds `details` and preserves `statementAsOf`, `ledgerAnchorIds`, `parentAccountId`, `balanceType`/`balanceObservedAt`). Add `"rates"`, `"ratesSource"` to `onlyFields`. In `checkedAccount`, when `rates` is present (not `undefined`) validate with `checkRates` (map `RateInputError` → `HttpError(400, message)`), reject non-empty rates for non-debt kinds (`isDebt`), and carry `ratesProvided: true` alongside the row (do not put it in the encrypted details). Same for `ratesSource` via `checkRatesSource`.
- [ ] **Step 2:** In the update branch: if rates were provided → set `details.rates` (omit key when empty), `details.ratesSource` (when given and rates non-empty), `details.ratesConfirmedAt = new Date().toISOString()` when non-empty; else (omitted) and the new kind is a debt kind → copy `previous.rates`, `previous.ratesSource`, `previous.ratesConfirmedAt`. Non-debt new kind → no rates. Make sure the command fingerprint (idempotency signature) includes the rates input so a retry with different rates is rejected as before for other fields. In create: set rates when provided (debt only).
- [ ] **Step 3: Integration tests** — append to `tests/integration.test.mjs` (follow the file's helpers `post`, `get`, `updateAccount`, `account(...)`): (a) create a credit card, update it with two rates + source → `GET /api/accounts` returns those rates, `ratesSource`, and an ISO `ratesConfirmedAt`; (b) a legacy-style update of the same card WITHOUT `rates` (e.g. rename) keeps the rates; (c) update with `rates: []` clears them; (d) invalid rates (promo without end date) → 400 and nothing changes; (e) rates on a current account → 400. Read the file first and match its style (it runs only inside the disposable suite).
- [ ] **Step 4:** `npx -y pnpm@10.28.2 typecheck`, `node --test tests/account-rates.test.mjs`; the integration test runs in Task 4's suite. **Commit** — `feat(accounts): store card/loan rates and fees on accounts`.

---

### Task 3: Rates on the Accounts screen + edit sheet

**Files:** Create `lib/client/account-update.ts`, `tests/account-update-payload.test.mjs`, `components/accounts/rates-sheet.tsx`; modify `lib/home/types.ts`, `components/accounts/accounts-screen.tsx`.

**Interfaces:**
- `HomeAccount` += `balanceMinor: string; version: number; rates?: AccountRate[]; ratesSource?: string; ratesConfirmedAt?: string` (the accounts API already returns `balanceMinor` and `version`).
- `lib/client/account-update.ts`:
  ```ts
  export function poundsFromMinor(minor: string | null | undefined): string | null; // "25000" → "250.00", null → null
  export function buildAccountUpdate(a: HomeAccount, rates: AccountRate[], ratesSource?: string): { action: "account.update"; id: string; version: number; account: Record<string, unknown> };
  export async function postAccountUpdate(userId: string, body: ReturnType<typeof buildAccountUpdate>): Promise<{ ok: true } | { ok: false; status: number; message: string }>;
  ```
  `buildAccountUpdate` sends `name`, `provider`, `kind`, `balance: poundsFromMinor(a.balanceMinor)` (the stored, unsigned-for-debt value — NOT `signedMinor`), `included: a.included !== false`, `limit`, `payment` (pounds or omitted when null), `due` (when set), `displayType` (when set), `rates`, `ratesSource` (when set). `postAccountUpdate` POSTs `/api/account-commands` with headers `Content-Type: application/json`, `X-Veloquid-Owner`, `Idempotency-Key: crypto.randomUUID()` (generated once per save attempt and reused if the user presses Retry after a network error), and returns a friendly message for 400 (server message), 409 ("This account changed elsewhere — reloaded the latest details"), 401 (go to /login).
- `RatesSheet({ account, userId, open, onOpenChange, onSaved })` — shadcn `Sheet` (side bottom on phone, right on desktop) with `SheetTitle` "Rates & fees — <name>" and `SheetDescription` "From your statement or agreement".

- [ ] **Step 1: Failing test** `tests/account-update-payload.test.mjs`: `poundsFromMinor('25000') === '250.00'`, `('5') === '0.05'`, `(null) === null`; `buildAccountUpdate` for a credit card `{id,version:3,name:'Capital One',provider:'Capital One',kind:'credit_card',balanceMinor:'25000',signedMinor:'-25000',included:true,limitMinor:'100000',paymentMinor:'2500',due:'2026-12-18',displayType:'Credit card'}` with one rate equals `{action:'account.update',id,version:3,account:{name:'Capital One',provider:'Capital One',kind:'credit_card',balance:'250.00',included:true,limit:'1000.00',payment:'25.00',due:'2026-12-18',displayType:'Credit card',rates:[…],ratesSource:'Statement Nov 2026'}}`; and omits `limit`/`payment`/`due`/`displayType`/`ratesSource` when absent.
- [ ] **Step 2:** Run → FAIL; implement `account-update.ts`; PASS.
- [ ] **Step 3: Sheet form.** One row per rate: type `<select>` (RATE_LABELS; kinds already used are disabled except Other), APR % number input (step 0.01, 0–1000), optional "Promotional rate" toggle revealing promo % + end date, optional "Fee" toggle revealing fee % + minimum £, optional label (Other only), remove button. "+ Add rate" (max 6). "Where are these from?" text (≤80). Convert % → basis points with integer maths on the string (e.g. "29.9" → 2990; reject >2 decimals) — never `parseFloat * 100`. Validate client-side with `checkRates`/`checkRatesSource` before posting; show the error inline (`role="alert"`). Save → `postAccountUpdate`; on success call `onSaved()` (the shell's `reload()`) and close; on 409 call `onSaved()` and show the message; Cancel closes without saving. Labels on every input; focus ring; buttons ≥ 44px.
- [ ] **Step 4: Accounts screen.** Debt rows become a row container with the main detail button plus a separate "Edit rates" text button (no nested buttons). Under the name, when rates exist, list `describeRate` lines (max 3, then "+N more") and a muted line "From <ratesSource> · confirmed <relativeTime>"; when none: muted "No rates saved — add them from your statement". Pass `userId` and `reload` into `AccountsScreen` from `AppShell`.
- [ ] **Step 5:** Tests, typecheck, build pass. **Commit** — `feat(accounts): show and edit card/loan rates and fees`.

---

### Task 4: Verify and deploy (controller)

- [ ] Full suite `npx -y pnpm@10.28.2 test` (includes the new integration tests) passes.
- [ ] Disposable browser check: create a credit card, add purchase/cash (with fee)/balance-transfer (promo + fee) rates via the sheet, see them on the row; edit the card via the legacy account detail (rename) and confirm rates survive; clear rates. Phone + desktop.
- [ ] `PORTING.md`: document rates/fees fields, preservation rule, debt-only rule.
- [ ] Backup + deploy to gizmo; push; tell the user how to add their Capital One / Aqua rates.
