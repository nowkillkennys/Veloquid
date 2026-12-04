# UI Redesign Stage 3c — Transaction details Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy Transaction details screen with a React screen on `#transactiondetail` (`?transaction=<uuid>`), keeping every legacy action: view (payee/name, category incl. "Pot transfer" display category, amount, date, account, notes, balance-effect note, tags Transfer/Not in reports/Pot), **Change tag** (quick picker → `transaction.tags`), **Edit transaction** (sheet → `transaction.update`), **Remove** (confirm dialog → `transaction.remove`), "Paid from <pot>" (legacy `ui/recurring.js` potFor/paidFrom), and the merchant-rule shortcut (legacy `ui/auto-tags.js` `data-auto-tag-transaction` → rule creation; if not rebuilt, link to `#tagrules` with the merchant name shown so the user can add the rule).

**Architecture:** Server unchanged. Ledger commands (`lib/server/ledger.ts`) use the **ledger version** (whole ledger, from `GET /api/ledger` `version`) plus an idempotency key; add `ledgerVersion` to the shell's `WorkspaceData`. New pure helpers in `lib/client/ledger-command.ts`: `buildTransactionUpdate(tx, ledgerVersion, changes)` (send the full `checked` field set — name, date, amount (pounds string, signed), account, tagId, notes, affectsBalance, excludeFromReports — from the stored transaction with only `changes` applied), `buildTransactionTags(ids, tagId, ledgerVersion)`, `buildTransactionRemove(id, ledgerVersion)`, `postLedgerCommand(userId, body, key)` (POST `/api/ledger`, headers `X-Veloquid-Owner`, `Idempotency-Key`; 400/401/409 handling like `postAccountCommand`). Read `lib/server/ledger.ts` fully first: confirm which stored metadata `transaction.update` preserves (transferId, bankMovement, manualTag, tagRuleId, payee, Monzo source links) and whether Monzo-imported or transfer rows are editable/removable — mirror restrictions in the UI (disable with an explanation) instead of letting the server refuse.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json`. "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Write tests (`tests/ledger-command.test.mjs`), don't run them.
- Money exact (pence strings → pounds strings with sign; never floats). Idempotency key per attempt, reused on network/5xx. 409 → reload + close + status note. Manual tag choice must set the same flags legacy sets (check how legacy "Change tag" marks `manualTag`; the server may set it — confirm).
- Edit sheet sends only fields the user changed on top of the latest stored values (same dirty-field approach as stage 3b).
- Remove confirm wording from legacy (`ui/ledger-bridge.js` remove handler).
- AppShell: React screen on `#transactiondetail` (legacy hidden); not-found state; Back returns to Spending with its remembered filters; TAB highlight already maps to Spending.
- Accessibility: labelled inputs, focus rings, ≥44px, role=alert errors, no nested buttons; light/dark tokens.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): helpers + tests + screen + sheets + shell wiring
- Files: `lib/client/ledger-command.ts`, `tests/ledger-command.test.mjs`, `components/spending/transaction-detail-screen.tsx`, `components/spending/edit-transaction-sheet.tsx`, `components/shell/use-workspace-data.ts` (ledgerVersion), `components/shell/app-shell.tsx`.
- Report every legacy transaction-detail action and where it lives now.
- Commit `feat(spending): new Transaction details with tag, edit and remove`.

## Task 2: Verify and deploy (controller)
- Unit tests + full suite once; disposable browser check (open a transaction, change tag, edit amount, remove a test transaction, Back keeps Spending filters); backup + deploy; handover + memory update.
