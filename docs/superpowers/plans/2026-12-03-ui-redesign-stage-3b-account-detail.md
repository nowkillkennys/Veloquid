# UI Redesign Stage 3b — Account details, Edit and Remove Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax. Lean mode (user budget): write tests, run them once at the end; reviewers Sonnet/Haiku.

**Goal:** Replace the legacy Account details screen with a React screen on `#accountdetail` (account from `?account=<uuid>`): summary, details, rates (reusing the stage-2b sheet), Monzo status for linked accounts, recent transactions for this account, and actions — **Edit account** (React sheet → `account.update`) and **Remove account** (confirm → `account.remove`). Everything the legacy screen offered stays reachable.

**Architecture:** Reuse `useWorkspaceData` (accounts include `version`, `balanceMinor`, details; ledger transactions). Generalise `lib/client/account-update.ts`: `buildAccountUpdate(account, changes)` where `changes` may override name/provider/kind/balance/included/limit/payment/due/displayType/rates/ratesSource (rates omitted unless changed, so the server preserves them), and add `buildAccountRemove(account)`; both posted with the existing `postAccountUpdate`-style function (rename to `postAccountCommand`). Server is unchanged: `lib/server/account-commands.ts` `checkedAccount` is the source of truth for fields and validation (name/provider 1–80 chars, kind in `accountKinds`, balance pounds with 2 dp — debts entered as amount owed, negative allowed only where the server allows; limit/payment optional pounds; due YYYY-MM-DD; displayType from the server's allowed list per kind — read it). `AppShell` shows the React screen on `#accountdetail` and hides legacy (Classic escape hatch NOT needed: every legacy action is covered — verify by reading `reference-ui/app.js accountDetail()`, `ui/session-bridge.js` accountdetail overrides, `ui/monzo-connection.js` accountdetail hooks, `ui/statements-bridge.js` if it adds account actions; anything not covered must be linked, e.g. "Statements" → `#statementplaceholder`, Monzo pot activity → keep a "Pot activity (classic)" link if not rebuilt).

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json`. "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Don't run tests (controller runs them at the end).
- Financial command rules: idempotency key per attempt (reuse only on network error or 5xx), `X-Veloquid-Owner`, current `version`; 409 → reload + close sheet + status note; 401 → /login; 400 → show server message. Never send `signedMinor` as balance; send stored `balanceMinor` unless the user edited the balance (then the pounds they typed; for debts "amount owed").
- Remove: a confirm dialog (Radix `Dialog`/`AlertDialog` via shadcn pattern, not `window.confirm`) stating the legacy wording: "Remove <name>? Linked predictions and transactions are kept unassigned, and reviewed statements are kept as history. This cannot be undone." On success → navigate to `#accounts`.
- Linked (Monzo) accounts: show the edit sheet but disable fields the server rejects for linked accounts (kind/balance — confirm from server code) with an explanation; Monzo section links to `#monzodirect`.
- Money exact (bigint/pence strings); tokens light/dark; labelled inputs, focus rings, ≥ 44px, no nested buttons.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1: Command payload helpers (pure) + tests (not run)
- Generalise `lib/client/account-update.ts` as above (keep `poundsFromMinor`, `percentToBps`), add `buildAccountRemove`, `postAccountCommand`; update the rates sheet to use the new names; extend `tests/account-update-payload.test.mjs` (edit name only → other fields unchanged and NO `rates` key; edit balance → typed pounds; remove payload `{action:"account.remove",id,version}`).
- Add `accountTransactions(transactions, accountId, limit)` in `lib/spending/list.ts` (newest first) + tests.
- typecheck; commit `feat(accounts): account command helpers for edit and remove`.

## Task 2: Account details screen, Edit sheet, Remove dialog, shell wiring
- `components/accounts/account-detail-screen.tsx`: header (logo, name, provider · type, balance, freshness, "Not in totals"), details card (limit or overdraft, minimum payment, due, statement anchor `statementAsOf`), rates card (describeRate lines + Edit rates → existing `RatesSheet`) for debt kinds, Monzo card for linked accounts, recent transactions (20, rows → transaction detail via `openDetail`), "View all in Spending" (sets the Spending account filter — expose a setter from the stage-3 module state or pass via URL `?accountFilter=` — choose the module-state setter), actions row: Edit account, Remove account, Statements (`#statementplaceholder`).
- `components/accounts/edit-account-sheet.tsx`, `components/ui/dialog.tsx` (shadcn Dialog primitive) and remove confirm.
- AppShell: `onAccountDetail` on `#accountdetail` reads `account` from `location.search`; not found → "Account not found" + back link; Back returns to Accounts (existing popstate fix). TAB_OF already maps accountdetail → accounts.
- typecheck + build; commit `feat(accounts): new Account details with edit and remove`.

## Task 3: Verify and deploy (controller)
- Unit tests + full suite once; disposable browser check (open detail, edit name, edit balance, rates still there, remove a test account, Back behaviour); backup + deploy; handover update.
