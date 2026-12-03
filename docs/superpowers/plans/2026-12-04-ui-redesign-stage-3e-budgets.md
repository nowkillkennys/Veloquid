# UI Redesign Stage 3e — Budgets Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review, quick disposable browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy Budgets screen (`#budgets`, `ui/budgets-bridge.js` + the reference-ui budgets renderer) with a React screen under the Spending tab: per-budget cards (tag/category, limit, spent this period, remaining or over, progress bar using the same spend rules as Home — refunds reduce spend, excluded/transfer/pot rows ignored), a total row, and **Add / Edit / Remove budget** in sheets/dialogs that save through the existing budgets API. Every legacy budget behaviour stays (period handling, which categories can be budgeted, validation, version/idempotency, removal wording). Link each budget to Spending filtered to its tag.

**Architecture:** Server unchanged — read `app/api/budgets/route.ts` and `lib/server/budgets.ts` fully (command names, fields, version semantics, limits) and `ui/budgets-bridge.js` (legacy UI, commands, confirm wording, how "used" is computed — compare with `ui/analytics-bridge.js` `budgetUsed`/`spendRow` and `lib/home/spending.ts`, which Home already uses; reuse the Home helpers so Budgets and Home agree). Pure helpers in `lib/budgets/model.ts` (`budgetProgress(budget, transactions, tags, month)` → spent/remaining/percent/over; command builders `buildBudgetCreate/Update/Remove`) with `tests/budgets-model.test.mjs`. Budgets data: add to `useWorkspaceData` (GET `/api/budgets` with the background header on polls) if not already fetched. Month navigation like Spending (`shiftMonth`/`monthLabel` from `lib/spending/list.ts`) if the legacy screen supports periods; otherwise current month only.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json`. "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Write tests, don't run them.
- Money exact (bigint pence, `formatMinor`); limits entered in pounds with ≤2 dp, validated as the server does. Idempotency key per attempt (reuse on network/5xx), version from the budgets GET, 409 → reload + close + status note, 401 → /login, 400 → server message.
- AppShell: React screen on `#budgets` (legacy hidden); Spending tab highlighted (TAB_OF already maps budgets → spending). Legacy data refresh is already handled by the shell when moving between React and legacy screens — don't duplicate it.
- Accessibility: labelled inputs, ≥44px, focus rings, role=alert errors, progress bars with `role="progressbar"` + aria values and a text equivalent; colour not the only "over budget" signal. Light/dark tokens.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): model + tests, Budgets screen + sheets, data hook, shell wiring
- Files: `lib/budgets/model.ts`, `tests/budgets-model.test.mjs`, `components/spending/budgets-screen.tsx` (+ `budget-sheet.tsx`), `components/shell/use-workspace-data.ts`, `components/shell/app-shell.tsx`.
- Report every legacy Budgets behaviour and where it lives now.
- Commit `feat(spending): new Budgets screen with add, edit and remove`.

## Task 2: Verify and deploy (controller)
- Unit tests + full suite once; browser check (add a £100 Groceries budget, add a £42.50 Groceries transaction → 42% used; edit limit; remove); backup + deploy; handover + memory.
