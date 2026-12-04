# UI Redesign Stage 3f — Spend report + Sort uncategorised Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review, browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace two legacy Spending-tab screens with React:
1. **Spend report** (`#reports`; legacy `public/ui/features.js` `reports()` + `ui/analytics-bridge.js` overrides: month selection, In/Out tabs, category breakdown pie/bars, top merchants with counts, income vs outgoing, refunds handling, exclusions; any report decisions/custom labels for pots — see CLAUDE.md "existing report decisions/custom labels remain intact"). Use the same spend rules as Home/Budgets (`lib/home/spending.ts`). Charts: simple accessible CSS/SVG bars (no new chart dependency) with text equivalents; tap a category or merchant → Spending filtered (existing presets `presetSpendingCategory` / search).
2. **Sort uncategorised** (`#quicktag`; legacy `ui/quick-tag.js`): groups of uncategorised outgoing entries by merchant (top 40), pick a tag per group → `transaction.tags` for all ids in the group (ledger version + idempotency key), optional "always tag this merchant" rule save via the existing tag-rules API exactly as legacy `saveRule` does, rule-suggestion banner behaviour preserved where it lives on React screens (or left to legacy where legacy renders it). After tagging, the group disappears and a status note shows.

**Architecture:** Server unchanged. Pure helpers: `lib/spending/report.ts` (month report: totals in/out/net, category rows with share, merchant rows with count, refunds) and `lib/spending/quick-tag.ts` (uncategorised groups, matching legacy normalisation of merchant names) with `tests/spend-report.test.mjs`, `tests/quick-tag.test.mjs`. Reuse `buildTransactionTags`/`postLedgerCommand` from `lib/client/ledger-command.ts`. For the rule save, read `ui/quick-tag.js` `saveRule` and `app/api/tag-rules/route.ts` (versions, idempotency, encrypted rules preserved: "Preserve rules on tag edits" — never overwrite other rules; mirror legacy read-modify-write precisely) and put the client in `lib/client/tag-rules.ts`.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Write tests, don't run them.
- Do NOT reuse legacy `data-*` attribute names on React elements (legacy capture handlers on window/document react to them — this broke budget Details in 3e). Use new names.
- Money exact (bigint pence, `formatMinor`). Idempotency per attempt; 409 → reload + status; 401 → /login; 400 → message. Manual tags must keep legacy semantics (server sets manualTag). Auto-tag rules: only new imports or explicit backfills auto-tag — Sort uncategorised applies the chosen tag only to the listed ids; never backfill beyond what legacy does.
- AppShell: React screens on `#reports` and `#quicktag` (legacy hidden); Spending tab highlighted. Shell already refreshes legacy↔React data.
- Accessibility: charts have text equivalents/tables, ≥44px targets, labelled selects, role=status/alert; tokens light/dark.
- If `tests/browser-journeys.mjs` drives legacy #reports/#quicktag, update those steps (new selectors).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): helpers + tests, Spend report screen, Sort uncategorised screen, shell wiring
- Report every legacy behaviour of both screens and where it lives now (or why not).
- Commit `feat(spending): new Spend report and Sort uncategorised screens`.

## Task 2: Verify and deploy (controller)
- Tests + suite once; browser check (report totals match Home for the month; tag a merchant group in Sort uncategorised; rule option); backup + deploy; handover + memory.
