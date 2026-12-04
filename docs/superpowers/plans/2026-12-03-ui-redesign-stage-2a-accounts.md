# UI Redesign Stage 2a — Accounts overview + live peeks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new read-only React Accounts screen on `#accounts` (grouped accounts with pots, cards & loans, totals, logos, freshness, Monzo sync status) and live highlights in the Accounts / Spending / Bills peeks — all from one shared, auto-refreshing workspace data hook.

**Architecture:** Lift stage 1's `useHomeData` into a shell-level `useWorkspaceData` (also fetching `GET /api/monzo/status`, tolerant of failure) owned by `AppShell`; pass data to `HomeScreen`, the new `AccountsScreen` and the peeks. Pure modules: `lib/accounts/groups.ts` (grouping + legacy-equal totals), `lib/ui/institution-logos.ts` (TS port of `ui/institution-logos.js`), `lib/ui/peek-highlights.ts`. Adding/editing accounts, statements and account detail stay on the legacy screens (stage 2b adds card/loan details). No server, API or schema changes.

**Tech Stack:** Next.js 16.4.6, React 19.3.1, TypeScript, Tailwind v4 tokens, lucide-react. Tests: `node:test` + `tests/helpers/load-ts.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-03-ui-redesign-design.md` (§1 Accounts row + peek contents, §3, build order item 2). Stage 1 plan for conventions: `docs/superpowers/plans/2026-12-03-ui-redesign-stage-1-home.md`.

## Global Constraints

- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign` (PR #2). `npx -y pnpm@10.28.2` for typecheck/build, then `git checkout -- next-env.d.ts tsconfig.json`. If git/pnpm report "Bad CPU type", use `/usr/bin/git` / run without wrappers. Never read `.local/`.
- Read-only: only existing GETs (`/api/ledger`, `/api/planner`, `/api/preferences`, `/api/monzo/status`) with header `X-Veloquid-Owner: <user id>`. No server/API/schema changes. No inline scripts/external URLs.
- Money in integer pence (bigint/decimal strings); `formatMinor` from `lib/home/money.ts`; tabular numerals; debts `−£`, neutral colour.
- Legacy totals (must match): positive = Σ `signedMinor` of accounts with `included !== false` and `signedMinor > 0`; negative = Σ of included accounts with `signedMinor < 0`; net = positive + negative. Pots are separate accounts (Monzo main balances exclude pots), so they count.
- Legacy account detail URL: `/accounts?account=<uuid>#accountdetail` (see `ui/detail-navigation.js`, parameter `account`). Open it without a page reload: update the URL with `history.pushState`, then dispatch `new HashChangeEvent("hashchange")`.
- Theme tokens from stages 0–1 (light + dark). Accessibility: WCAG AA text, visible focus (`focus-visible:ring-2 focus-visible:ring-indicator`), buttons ≥ 44px tall for rows.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic` (naming the actual model is acceptable).

## File Structure

| File | Responsibility |
|---|---|
| `lib/accounts/groups.ts` (new) | `groupAccounts`, `accountTotals`, `isDebtKind` |
| `lib/ui/institution-logos.ts` (new) | `institutionLogo(nameOrKey)` — TS port of `ui/institution-logos.js` |
| `lib/ui/peek-highlights.ts` (new) | `peekHighlights(data, today)` → lines for Accounts/Spending/Bills peeks |
| `components/shell/use-workspace-data.ts` (new; replaces `components/home/use-home-data.ts`) | One auto-refreshing fetch for the shell |
| `components/home/home-screen.tsx` (modify) | Receive data via props instead of fetching |
| `components/accounts/accounts-screen.tsx` (new) | Accounts overview |
| `components/shell/app-shell.tsx`, `pill-dock.tsx`, `desktop-rail.tsx` (modify) | Own the data hook, show Accounts on `#accounts`, render peek highlights |
| `lib/home/types.ts` (modify) | `HomeAccount` gains optional `displayType`, `limitMinor`, `paymentMinor`, `due` |
| tests: `tests/accounts-groups.test.mjs`, `tests/institution-logos.test.mjs`, `tests/peek-highlights.test.mjs` (new) | Unit tests |

---

### Task 1: Account grouping, totals and logos

**Files:** Create `lib/accounts/groups.ts`, `lib/ui/institution-logos.ts`; modify `lib/home/types.ts`; tests `tests/accounts-groups.test.mjs`, `tests/institution-logos.test.mjs`.

**Interfaces — Produces:**
- `lib/home/types.ts` `HomeAccount` adds `displayType?: string; limitMinor?: string | null; paymentMinor?: string | null; due?: string;` (keep existing fields).
- `groups.ts`: `isDebtKind(kind: string): boolean` (`credit_card | catalogue | loan | mortgage`); `interface CurrentGroup { account: HomeAccount; pots: HomeAccount[]; potsMinor: bigint }`; `groupAccounts(accounts: HomeAccount[]): { current: CurrentGroup[]; savings: HomeAccount[]; debts: HomeAccount[]; other: HomeAccount[] }` — pots (accounts with `parentAccountId` matching an account in the list) are nested under their parent and not listed elsewhere; an orphan pot (parent missing) goes to `savings`; `current` = kind `current`; `savings` = kind `savings`; `debts` = `isDebtKind`; `other` = everything else; order within each group preserved from input. `accountTotals(accounts: HomeAccount[]): { positiveMinor: bigint; negativeMinor: bigint; netMinor: bigint }` per the Global Constraints rule.
- `institution-logos.ts`: `institutionLogo(value: string | null | undefined): string | null` — same table, aliases and matching as `ui/institution-logos.js` (`window.veloquidInstitutionLogo`): lower-case, strip non-alphanumerics, exact key first, else first alias whose key the normalised value starts with; returns `/assets/institution-<key>.png` (or `/assets/institution-monzo-logo.svg` for monzo) — note the leading `/`.

- [ ] **Step 1: Failing tests**

`tests/accounts-groups.test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {groupAccounts,accountTotals,isDebtKind}=loadTs('lib/accounts/groups.ts');
const acc=(id,kind,signedMinor,extra={})=>({id,name:id,provider:'P',kind,signedMinor:String(signedMinor),...extra});
const list=[
  acc('monzo','current',128640,{provider:'Monzo'}),
  acc('rent','savings',2000,{parentAccountId:'monzo'}),
  acc('isa','savings',62000,{parentAccountId:'monzo'}),
  acc('nationwide','savings',50000),
  acc('orphan','savings',100,{parentAccountId:'gone'}),
  acc('cap1','credit_card',-25000,{provider:'Capital One'}),
  acc('aqua','credit_card',-40000,{included:false}),
  acc('cash','cash',1500),
];
test('debt kinds',()=>{for(const k of ['credit_card','catalogue','loan','mortgage'])assert.ok(isDebtKind(k));assert.ok(!isDebtKind('current'));});
test('groups nest pots under their parent and keep order',()=>{
  const g=groupAccounts(list);
  assert.deepEqual(g.current.map(c=>[c.account.id,c.pots.map(p=>p.id),c.potsMinor]),[['monzo',['rent','isa'],64000n]]);
  assert.deepEqual(g.savings.map(a=>a.id),['nationwide','orphan']);
  assert.deepEqual(g.debts.map(a=>a.id),['cap1','aqua']);
  assert.deepEqual(g.other.map(a=>a.id),['cash']);
});
test('totals match the legacy positive/negative rule (included only, pots count)',()=>{
  assert.deepEqual(accountTotals(list),{positiveMinor:244240n,negativeMinor:-25000n,netMinor:219240n});
});
```
(128640+2000+62000+50000+100+1500 = 244240; Aqua excluded.)

`tests/institution-logos.test.mjs`:
```js
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {loadTs} from './helpers/load-ts.mjs';
const {institutionLogo}=loadTs('lib/ui/institution-logos.ts');
const legacy=(()=>{const w={};vm.runInNewContext(readFileSync(new URL('../ui/institution-logos.js',import.meta.url),'utf8'),{window:w});return w.veloquidInstitutionLogo;})();
const names=['Monzo','monzo-direct','Capital One','Capital One UK','Aqua (NewDay)','NewDay','Lloyds Bank','Starling Bank','Metro Bank','NatWest','TSB','Santander','HSBC','Halifax','Barclays','Nationwide','Very','JD Williams','Octopus Energy','Apple','Revolut','Manual','',null];
test('TS port matches the legacy lookup for every known name (with a leading /)',()=>{
  for(const n of names){const l=legacy(n);assert.equal(institutionLogo(n),l?'/'+l:null,String(n));}
});
```

- [ ] **Step 2:** `node --test tests/accounts-groups.test.mjs tests/institution-logos.test.mjs` → FAIL.

- [ ] **Step 3: Implement.** Read `ui/institution-logos.js` and port its `logos`, `aliases`, `path` and matcher exactly (prefix the returned path with `/`). Implement `groups.ts`:
```ts
import type { HomeAccount } from "@/lib/home/types";
import { sumMinor } from "@/lib/home/money";
const DEBT = new Set(["credit_card", "catalogue", "loan", "mortgage"]);
export const isDebtKind = (kind: string) => DEBT.has(kind);
export interface CurrentGroup { account: HomeAccount; pots: HomeAccount[]; potsMinor: bigint }
export function groupAccounts(accounts: HomeAccount[]) {
  const ids = new Set(accounts.map((a) => a.id));
  const isPot = (a: HomeAccount) => !!a.parentAccountId && ids.has(a.parentAccountId);
  const current: CurrentGroup[] = [], savings: HomeAccount[] = [], debts: HomeAccount[] = [], other: HomeAccount[] = [];
  for (const a of accounts) {
    if (isPot(a)) continue;
    if (a.kind === "current") {
      const pots = accounts.filter((p) => p.parentAccountId === a.id);
      current.push({ account: a, pots, potsMinor: sumMinor(pots.map((p) => p.signedMinor)) });
    } else if (a.kind === "savings" || a.parentAccountId) savings.push(a);
    else if (isDebtKind(a.kind)) debts.push(a);
    else other.push(a);
  }
  // Pots whose parent is not a current account still need a home.
  for (const a of accounts) if (isPot(a) && !current.some((c) => c.account.id === a.parentAccountId)) savings.push(a);
  return { current, savings, debts, other };
}
export function accountTotals(accounts: HomeAccount[]) {
  const included = accounts.filter((a) => a.included !== false);
  const positiveMinor = sumMinor(included.filter((a) => BigInt(a.signedMinor) > 0n).map((a) => a.signedMinor));
  const negativeMinor = sumMinor(included.filter((a) => BigInt(a.signedMinor) < 0n).map((a) => a.signedMinor));
  return { positiveMinor, negativeMinor, netMinor: positiveMinor + negativeMinor };
}
```
Extend `HomeAccount` in `lib/home/types.ts` with the optional fields above.

- [ ] **Step 4:** Tests pass. **Step 5: Commit** — `feat(accounts): grouping, legacy totals and TS institution logos`

---

### Task 2: Shared workspace data and live peek highlights

**Files:** Create `components/shell/use-workspace-data.ts`, `lib/ui/peek-highlights.ts`, `tests/peek-highlights.test.mjs`; delete `components/home/use-home-data.ts`; modify `components/home/home-screen.tsx`, `components/shell/app-shell.tsx`, `components/shell/pill-dock.tsx`, `components/shell/desktop-rail.tsx`.

**Interfaces:**
- Consumes: stage 1 `lib/home/*`; Task 1 `groupAccounts`.
- Produces: `useWorkspaceData(userId: string): { state: "loading"|"ready"|"error"; data?: WorkspaceData; error?: string; reload: () => void }` with `WorkspaceData = HomeData & { monzo: MonzoStatus | null }`, `MonzoStatus = { connections: { id: string; phase: string; accountIds: string[]; sync?: { enabled: boolean; lastSuccessAt: string | null; error: string | null } }[] }`. Same refresh behaviour as stage 1's hook (visibility, focus, 60 s while visible, `veloquid:data-changed`, no skeleton flash, 401 → `/login`, `fetchedAt`). `/api/monzo/status` failures (e.g. 503 when Monzo is disabled) → `monzo: null`, never an error state.
  `peekHighlights(data: HomeData, today: string): Record<"accounts"|"spending"|"bills", { label: string; value: string; tone?: "danger" }[]>` (max 2 lines each):
  - accounts: largest-balance current account → `{label: "<name> · +N pots", value: formatMinor(balance)}` (omit "+N pots" when none); largest debt by amount owed → `{label: "<name> owed", value: formatMinor(signed)}` (+ `· min £X` in label when `paymentMinor` present).
  - spending: if `uncategorisedCount > 0` → `{label: "To sort", value: "<n>"}`; always `{label: "Spent this month", value: formatMinor(total)}`.
  - bills: first of `upcomingBills(events, today, 1)` → `{label: "Next: <name> · <short date>" , value: formatMinor(amount), tone: overdue ? "danger" : undefined}`; payday from `nextPayday` → `{label: "Payday · <name>", value: "in N days" | "today"}`.
  `HomeScreen({ data, state, error, reload, onNavigate })` — same rendering, no fetching. `PillDock` and `DesktopRail` take `highlights?: ReturnType<typeof peekHighlights>` and show the lines for a tab above its links (peek) / under the active tab (rail).

- [ ] **Step 1: Failing test** `tests/peek-highlights.test.mjs`: build a `HomeData` fixture (one Monzo current £1,286.40 with two pots, Capital One −£250 with `paymentMinor:"2500"`, transactions: one eligible uncategorised −£9.99 this month + groceries −£42.50, events: rent −£20 on today+2, DWP +£250.40 on today+6) and assert exact lines, e.g. accounts `[{label:"Monzo · +2 pots",value:"£1,286.40"},{label:"Capital One owed · min £25.00",value:"−£250.00"}]`, spending `[{label:"To sort",value:"1"},{label:"Spent this month",value:"£52.49"}]`, bills `[{label:"Next: Rent · <date>",value:"−£20.00"},{label:"Payday · DWP",value:"in 6 days"}]`. Use a fixed `today` string and compute the expected short date with the same formatter you implement (`en-GB`, `{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}` from `T12:00:00Z`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Implement** `peek-highlights.ts` with the stage 1 functions; move the fetching code from `components/home/use-home-data.ts` into `components/shell/use-workspace-data.ts` (add the Monzo status fetch via `Promise.allSettled` for that one request only); delete the old file; `AppShell` calls `useWorkspaceData(userId)` once, computes `highlights = data ? peekHighlights(data, todayFromFetch) : undefined`, passes props to `HomeScreen`, `PillDock`, `DesktopRail`. Render highlight lines in the peek above the links as rows: label left (`text-muted-foreground text-xs`), value right (`tabular font-semibold`, `text-danger` when tone danger).
- [ ] **Step 4:** `node --test tests/home-*.test.mjs tests/ui-*.test.mjs tests/peek-highlights.test.mjs tests/accounts-groups.test.mjs tests/institution-logos.test.mjs`, typecheck, build → pass.
- [ ] **Step 5: Commit** — `feat(shell): shared workspace data and live peek highlights`

---

### Task 3: Accounts screen

**Files:** Create `components/accounts/accounts-screen.tsx`; modify `components/shell/app-shell.tsx`.

**Interfaces:** Consumes `WorkspaceData`, `groupAccounts`, `accountTotals`, `isDebtKind`, `institutionLogo`, `formatMinor`, `relativeTime`, `Card`/`CardTitle`. Produces `AccountsScreen({ data, state, error, reload, onNavigate, onOpenAccount }: …; onOpenAccount: (id: string) => void)`.

- [ ] **Step 1: Screen content** (single column on phone, two columns ≥ xl like Home):
  - Header row: "Accounts" + a "+ Add account" button → `onNavigate("#bankstart")`.
  - Totals card: three figures — "You have" (`positiveMinor`), "You owe" (`negativeMinor`, shown as `−£`), "Net" (`netMinor`); caption "Accounts marked 'not in totals' are excluded".
  - Monzo card (only when `data.monzo` has a connection with `phase === "connected"`): "Monzo · Live", last sync `relativeTime(sync.lastSuccessAt)`, "Auto-sync on/off", error text when `sync.error` (`permission` → "Monzo needs you to re-approve access"), and "Manage Monzo →" → `onNavigate("#monzodirect")`.
  - Sections (Card each, omit empty): **Current accounts** (each current account row, then its pots indented with a "Pot" label and a footer "With N pots: £X in total"), **Savings**, **Cards & loans** (row shows owed `−£`, and under the name: `limit £X · min £Y · due <date>` for whichever of `limitMinor`/`paymentMinor`/`due` exist), **Other**.
  - Row = full-width button (≥ 44px, focus ring) → `onOpenAccount(id)`: logo (`institutionLogo(provider) ?? institutionLogo(name) ?? "/assets/account-balance.svg"`, 32px, rounded, `alt=""`), name, small line `displayType ?? kind label` + ` · Updated <relativeTime>` when `balanceObservedAt`, balance right (tabular). Accounts with `included === false` get a muted "Not in totals" tag.
  - Loading skeleton (`role="status"`), error state with "Try again", and empty state "No accounts yet — add your first account" with the Add button.
- [ ] **Step 2: Shell wiring.** In `AppShell` add `onAccounts = hash !== null && normaliseHash(hash) === "#accounts"`; render `AccountsScreen` like Home (own scroll container, `pb-[88px] xl:pb-0`), hide `.vq-content` when `onHome || onAccounts`. Implement `openAccount(id)`: `const u = new URL(location.href); u.searchParams.set("account", id); u.hash = "accountdetail"; history.pushState(null, "", u); dispatchEvent(new HashChangeEvent("hashchange"));` and pass it as `onOpenAccount`. Keep Back working: pressing Back from `#accountdetail` returns to `#accounts` and shows the React screen.
- [ ] **Step 3:** Tests, typecheck, build pass. **Commit** — `feat(accounts): new Accounts overview on #accounts`

---

### Task 4: Verify and deploy (controller)

- [ ] Existing suite (`npx -y pnpm@10.28.2 test`) passes.
- [ ] Disposable browser check (synthetic user; add a current account, a pot is not possible manually — add a savings account and a credit card via the legacy Add account form): phone + desktop, light + dark: groups, totals, logos, "Not in totals", Add account, row → legacy account detail and Back returns to the React Accounts screen; peeks show live highlights on phone and rail.
- [ ] Backup + deploy to gizmo, push, PR #2 updated; tell the user what to look at.
