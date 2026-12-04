# UI Redesign Stage 6e-1 — Port the last legacy-only data-saving actions

> Lean mode: one implementation task, tests written (builder may run its own unit files), one combined Opus review, disposable browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Inventory (2026-12-04):** the only data-saving actions still exclusive to the legacy renderer are:
1. **Add transaction** and **Transfer** — classic `#transactions` view (`ui/ledger-bridge.js` ~120-216: `transaction.create`, `transfer.create` → POST `/api/ledger`; server `lib/server/ledger.ts` ~139/179). Reached via "Add, import or transfer (classic)" (`components/spending/spending-screen.tsx:79`).
2. **Add account via the catalogue browse-all flow** — `#addaccount` → `#bankpreview`/`#accounttype`/`#connectionmethod`/`#bankmanual`/`#bankreview`/`#bankcomplete`/`#catalogentry` (`reference-ui/bank-flow.js`, `window.veloquidSaveFlow` in `ui/session-bridge.js` ~210-235 → `accounts.create`). Reached via "Browse all institutions" (`components/accounts/add-account-screen.tsx:142`).
3. **Budget presets** (`#budgetoptions`/`#presetbudgets`, `reference-ui/extras.js`, saved via `ui/budgets-bridge.js`) reached from "Example budgets" (`budgets-screen.tsx:82`), and **budget detail** (`#budgetdetail?budget=<uuid>`, `reference-ui/features.js:34`: spend/goal, largest transaction, tag chips, the period's transactions, Edit/Delete) reached from the card "Details" button.

**Goal:** React replacements so none of these needs the legacy renderer:
1. Spending screen: **+ Add** sheet with two modes — Transaction (name, amount, direction in/out, date, account, tag, notes, affects balance, exclude from reports — exactly the legacy `transaction.create` field set and defaults) and Transfer (from account, to account, amount, date, notes — exactly legacy `transfer.create`); plus "Import statement" link to `#statementplaceholder`. Ledger version + idempotency key (reuse on network/5xx), 409/401/400 like `lib/client/ledger-command.ts`. Remove the "classic" escape hatch (`goClassic`, sessionStorage flag `veloquid:classic-transactions`, the shell's classic banner/branch) once every classic action is covered (bulk tag/edit/delete are already covered by Transaction details + Sort uncategorised — confirm by reading `ui/ledger-bridge.js`; if the classic view had any other saving action, port it too).
2. Add account: replace "Browse all institutions" with an in-screen full catalogue list (all institutions from `lib/accounts/catalogue.ts` + saved custom institutions, grouped/alphabetical, searchable) using the existing manual form/preset; if the legacy flow captured anything the React form lacks (credit limit, minimum payment, due date, included-in-totals, catalogue-specific fields, custom institution saving to preferences), add those fields to the React form with identical validation/payload. Redirect `#addaccount` and the bank-flow step hashes to `#bankstart` (REDIRECTS).
3. Budgets: **Example budgets** as a React sheet listing the legacy presets (same names/limits/tags from `reference-ui/extras.js` `localPresets`) → selecting one opens the existing budget sheet pre-filled (user saves). **Budget detail** as a React screen on `#budgetdetail` reading `?budget=<uuid>` (reload/new tab/Back preserved — CLAUDE.md detail-link rule; `ui/detail-navigation.js` behaviour), showing spend/goal for the current period, largest transaction, tag chips, the period's transactions (rows → Transaction details via openDetail), Edit (existing sheet) and Delete (existing dialog). Drop the shell's legacy-refresh special case for `budgetdetail` in `openDetail` once React owns it. Redirect `#budgetoptions`/`#presetbudgets`/`#budgetsettings` → `#budgets`.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/` or `/run/secrets`. No network/AI requests. **No server changes.** Write tests; you may run your new/affected unit files with `node --test`.
- Exact pence; payloads identical to legacy (read the legacy handlers and server `checked` functions); debts entered as amount owed where legacy did; transfer semantics (both sides, balance effects) unchanged — server-side.
- Never reuse legacy `data-*` names on React elements; keep `node --check tests/browser-journeys.mjs` passing and update its steps that drove these legacy screens (new selectors).
- Accessibility & tokens as previous stages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single)
- Report every ported behaviour and where it lives; confirm no legacy-only saving action remains (list any you find).
- Commit `feat: port add transaction/transfer, catalogue add account, budget presets and detail`.

## Task 2: Verify and deploy (controller)
- Suite once; disposable browser check (add transaction + transfer → balances; catalogue add with limit/payment; preset budget → save; budget detail reload/new tab/Back); backup + deploy.
