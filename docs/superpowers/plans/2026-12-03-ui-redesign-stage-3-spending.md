# UI Redesign Stage 3 — Spending screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A read-only React Spending screen on `#transactions`: month switcher, spending vs previous month, category bars, "to sort" prompt, and the month's transactions grouped by day with search and filters; rows open the legacy transaction detail. Add transaction, Sort uncategorised, Budgets and Spend report stay legacy and are linked.

**Architecture:** Pure module `lib/spending/list.ts` (month navigation, filtering, search, day grouping, display category/amount) built on stage 1's `lib/home/spending.ts` (`categoryOf`, `spendingForMonth`, `tagMap`, `uncategorisedCount`). `SpendingScreen` reads the shell's shared `useWorkspaceData` (no new fetches). AppShell shows it on `#transactions` like Accounts, hiding the legacy container. Rows open legacy detail via a generalised `openDetail(route, param, id)` (pushState `?<param>=<id>#<route>` + synthetic hashchange) — Accounts' `openAccount` is refactored onto it. No server changes.

**Spec:** `docs/superpowers/specs/2026-12-03-ui-redesign-design.md` §1 Spending. Conventions: stage 1/2a plans.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. `npx -y pnpm@10.28.2` typecheck/build, then `git checkout -- next-env.d.ts tsconfig.json`. "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`.
- **User instruction: write tests but run them only at the end of the stage** (controller runs them). Implementers run typecheck (and build when touching components).
- Read-only: no server/API changes. Money integer pence; `formatMinor`; debits shown `−£`, credits `+£` in `text-primary`.
- Category rules = legacy (`categoryOf`, pot transfers "Pot transfer"). The list shows ALL transactions of the month (incl. transfers and excluded, like legacy `#transactions`); excluded rows get a muted "Not in reports" tag, transfers a "Transfer" tag. The month total and category bars use `spendingForMonth` (dashboard tags), matching Home.
- Legacy transaction detail URL: `?transaction=<uuid>#transactiondetail` (`ui/detail-navigation.js`).
- Accessibility: rows ≥ 44px buttons with focus ring, labelled search/filters, `role="status"` skeleton; light/dark tokens.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic` (naming the actual model is acceptable).

## Task 1: Spending list logic (pure)

**Files:** Create `lib/spending/list.ts`, `tests/spending-list.test.mjs`.

**Produces:**
```ts
export function shiftMonth(month: string, n: number): string;               // "2026-01",-1 → "2025-12"
export function monthLabel(month: string): string;                          // "2026-12" → "December 2026"
export interface ListFilter { search?: string; category?: string; accountId?: string; direction?: "all" | "in" | "out" }
export interface ListRow { id: string; name: string; date: string; amountMinor: string; category: string; accountName?: string; tags: ("Transfer" | "Not in reports" | "Pot")[] }
export interface DayGroup { date: string; label: string; rows: ListRow[]; netMinor: bigint }
export function monthRows(input: { transactions: LedgerTx[]; tags: Map<string, TagLike>; accounts: { id: string; name: string }[]; month: string; filter?: ListFilter }): DayGroup[];
```
Rules: only rows whose `date` starts with `month`; search = case-insensitive match on `name + " " + category`; `category` filter exact; `accountId` filter on `account`; direction in/out by sign; groups sorted newest date first, rows within a day keep input order reversed (newest entry first); `label` = "Today" / "Yesterday" relative to a `today` param? — keep pure: label = `"Wed 3 Dec"` (`en-GB`, `{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}` from `T12:00:00Z`); `netMinor` = Σ amounts of the day's shown rows; tags: `transferId` → "Transfer", `excludeFromReports` → "Not in reports", `bankMovement` → "Pot".

- [ ] Write `tests/spending-list.test.mjs` covering: shiftMonth across years both ways; monthLabel; month filter; search on name and on category; category/account/direction filters; day grouping order and netMinor; tags. (Do not run — controller runs at the end.)
- [ ] Implement; `npx -y pnpm@10.28.2 typecheck`. Commit `feat(spending): month list logic`.

## Task 2: Spending screen + shell wiring

**Files:** Create `components/spending/spending-screen.tsx`; modify `components/shell/app-shell.tsx` (add `onSpending`, generalise `openAccount` into `openDetail(route, param, id)`), `components/accounts/accounts-screen.tsx` only if its prop name changes (keep `onOpenAccount` prop; implement via `openDetail`).

**Screen:**
- Header "Spending" and a row of links: **Sort uncategorised** (`#quicktag`, with a count badge from `uncategorisedCount`), **Budgets** (`#budgets`), **Spend report** (`#reports`), **Choose categories** (`#dashboardoptions`), and **Classic list & add** (the escape hatch below — adding, importing, transfers and bulk tagging live in the legacy Transactions screen).
- Month switcher (‹ December 2026 ›; next disabled beyond current month).
- Summary card: spent this month (`spendingForMonth` total), vs previous month (same wording as Home: "£X more/less than all of <Month>"), category bars (top 6, colour dot, amount), each bar a button that sets the category filter.
- Filters: search input, category select (All + categories present this month), account select (All + accounts), direction segmented (All / Out / In). "Clear" when any active.
- List: day groups (label + day net), rows: name, small line category · account · tags, amount right (`−£`/`+£`), button → `onOpenTransaction(id)`.
- Empty states; skeleton; stale note (reuse the "Couldn't refresh" pattern from Home).
- **Classic view escape hatch** (so add/import/transfer/bulk-tag in the legacy Transactions screen remain reachable — they save data): a "Classic list & add" button sets `sessionStorage.setItem("veloquid:classic-transactions","1")` and dispatches hashchange; AppShell shows legacy (not the React screen) on `#transactions` while that flag is set; the legacy screen gets a small shell banner "Classic view · Back to new Spending" that clears the flag. (sessionStorage holds only this UI flag — no financial data.)

**Shell:** `onSpending = hash !== null && normaliseHash(hash) === "#transactions" && !classic`; render like Accounts; pass `data/state/stale/reload/onNavigate/onOpenTransaction`. `openDetail("transactiondetail","transaction",id)`.

- [ ] Implement; typecheck + build. Commit `feat(spending): new Spending screen on #transactions`.

## Task 3: Verify and deploy (controller)
- [ ] Run unit tests (all `tests/*-*.test.mjs` touched this redesign) + full suite once.
- [ ] Disposable browser check: add 3 transactions in one month and 1 in the previous month; month switch, filters, category-bar filter, row → legacy detail → Back, Classic view → add transaction → back to new Spending.
- [ ] Backup + deploy; push; update handover.
