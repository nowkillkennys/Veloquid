# UI Redesign Stage 3d — Add account Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review, quick disposable browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy one-screen Add account (`#bankstart`, `ui/add-account.js`, user-approved simplified flow) with a React screen: "Find your bank" search over the institution catalogue (Monzo direct shown first as **Live** → `#monzodirect`; every other institution labelled "Statement or manual"), a manual account form (name, type, balance — "amount owed" for cards/loans, bank/provider label) saved via `accounts.create`, plus "Import a statement" (`#statementplaceholder`) and the user's saved custom institutions. After saving, open the new account's React Account details. Also fix: **React screens show stale data after returning from a legacy screen** (e.g. adding a transaction in Classic view) — reload workspace data whenever the route moves from a legacy-rendered route to a React-rendered one.

**Architecture:** Read `ui/add-account.js`, `ui/monzo-direct.js` (Monzo catalogue routing), `ui/preferences-bridge.js` (saved custom institutions in preferences), `ui/institution-logos.js` / `lib/ui/institution-logos.ts`, `reference-ui/app.js` banks catalogue, `ui/session-bridge.js` `details()` + `accounts.create` command use (debt balance semantics: manual debt draft sent so the server stores the positive amount owed — see the stage-2 credit-card fix: the server stores debts as owed; `account-commands.ts` `checkedAccount`), and `lib/server/account-commands.ts` (create rules, displayType list). Build the catalogue list in a pure module `lib/accounts/catalogue.ts` (static UK institution list mirroring the legacy catalogue incl. Capital One, Aqua, Very, JD Williams, Octopus Energy, Apple + saved custom institutions from preferences; `search(query)`; `defaultTypeFor(institution)` mirroring legacy card/catalogue/other kinds) with tests. Command posting via `lib/client/account-update.ts` `postAccountCommand` (add `buildAccountsCreate(details)`), idempotency key per attempt (reuse on network/5xx).

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json`. "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Write tests (`tests/account-catalogue.test.mjs`, extend `tests/account-update-payload.test.mjs`), don't run them.
- Balance entry: for debt types the user types the amount owed (negative = in credit) and it must be stored as a debt (shown −£); for others the balance as typed. Match the legacy create payload exactly (read session-bridge `details()` with `signed=true` for manual rows) — add a unit test that a credit card "250" creates an account the server will store as £250 owed.
- No Monzo or provider calls; Monzo entry only navigates to `#monzodirect`. Keep "not a request for bank credentials" wording.
- Accessibility: labelled search and form, ≥44px, focus rings, role=alert errors; light/dark tokens; logos `alt=""`.
- Stale-data fix: in `AppShell`, when the normalised hash changes from a route not rendered by React to one that is (`#dashboard`, `#accounts`, `#accountdetail`, `#transactions` non-classic, `#transactiondetail`, `#bankstart`), call `reload()` (background, no skeleton).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): catalogue module + tests, create payload + tests, Add account screen, shell wiring, stale-data reload
- Report every legacy Add-account behaviour and where it lives now.
- Commit `feat(accounts): new Add account screen; refresh data after legacy screens`.

## Task 2: Verify and deploy (controller)
- Unit tests + full suite once; browser check (search "Capital", add a card owing £250 → shows −£250.00 and opens its details; Monzo → #monzodirect; Classic add transaction → back to Spending shows it without reload); backup + deploy; handover + memory.
