# UI Redesign Stage 6c — Statements and Quick View

> Lean mode: one implementation task, tests written (builder may run its own unit files), one combined Opus review (review gates + document passwords), disposable browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy `#statementplaceholder` (Statements: PDF/CSV upload, transient PDF password, OCR toggle, extracted text + provenance, suggested figures, "Record a reviewed statement balance" with confirm tick + optional rebase, "Import reviewed transaction history" CSV preview/select/exclude/confirm with duplicate blocking, statement APR review/suggestion, reviewed statement history list if legacy shows it, and the 5b AI suggestion panel: Use these figures / Put rows in CSV draft (append, never overwrite) / Apply to account rates) with a React screen, and `#quickview` (legacy Quick View summary) with either a React Quick View or a redirect to Home if everything it shows is already on Home (decide by reading it; if anything is unique, port it as a Home section/link — the user approved "app always opens on Home", Quick View may become a Home sub-view).

**Read first:** `ui/statements-bridge.js` (all of it, incl. 5b AI changes), `public/ui/*.js` statement/quickview renderers, `app/api/statements/route.ts`, `app/api/statements/extract/*`, `lib/server/statements.ts`, `lib/server/statement-history.ts`, `lib/server/ai/statement.ts`, `docs/statement-imports.md`, the per-account "Statements" links (Account details → `#statementplaceholder`), `lib/ai/rates-proposal.ts`, the APR hook (`window.veloquidOfferAprSuggestion` owned by AppShell), `tests/statement-ui.test.mjs`, `tests/pdf-*.test.mjs`, `tests/browser-journeys.mjs` statement steps.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/` or `/run/secrets`. No real AI/network requests. Write tests; you may run your new/affected unit files with `node --test`. No server changes.
- CLAUDE.md binding: explicit review before any saved financial change (confirm tick, preview, row selection, duplicate blocking — all kept exactly); preserve OCR provenance and its confirmation gate; **document passwords**: uncontrolled/transient input, sent only in the upload body as today, cleared after use, never in React state beyond the submit, never in storage/URL/logs; size/page caps and messages identical; 80 s client timeout as today; third-party notices preserved. Exact pence. Idempotency/version/409 handling as the legacy commands.
- AI suggestions exactly as 5b (labels, only prefill, append-not-overwrite, rates proposal via existing memory-only hand-off).
- Pre-selected account from Account details' "Statements" link keeps working (`?account=` or the existing mechanism).
- Never reuse legacy `data-*` names on React elements; the legacy statement page becomes hidden — make sure the legacy bridge no longer double-handles uploads on the React route. Update `tests/statement-ui.test.mjs` / browser journeys if they drive the legacy DOM (keep `node --check tests/browser-journeys.mjs` passing) — if a legacy jsdom test can't apply any more, replace it with an equivalent model test, never just delete coverage.
- Accessibility & tokens as previous stages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single)
- Report every legacy behaviour and where it lives now; Quick View decision.
- Commit `feat(statements): new Statements screen and Quick View`.

## Task 2: Verify and deploy (controller)
- Suite once; disposable browser check (readable fixture upload → figures → reviewed balance save; CSV rows preview → import → duplicates blocked on re-import; protected fixture with password → password field cleared; Account details "Statements" preselects the account); backup + deploy.
