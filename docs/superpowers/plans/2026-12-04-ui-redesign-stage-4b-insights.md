# UI Redesign Stage 4b — Money insights & debt planner Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review, browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy `#insights` screen (`ui/insights-bridge.js` → `featurePages.insights`, server `app/api/insights/route.ts` + `app/api/insights/explain`, `lib/server/insights/{scenarios,snapshot,request,gemini,usage}.ts`) with a React screen under Bills. Keep every legacy behaviour (see docs/financial-assistant.md): simple and reconciled mixed/promotional repayment estimates, savings targets, session-bound rate confirmation, local evidence, and the existing AI Studio (Gemini) suggestion flow **exactly as it works today** (whatever consent/disclosure/enablement it currently enforces server-side — do not change AI behaviour or consent in this stage; stage 5 owns AI). Add the debt planner view the spec asks for: per debt account (cards/loans/catalogue) show balance owed, saved rates & fees (from `lib/domain/account-rates.ts`, set in stage 2b), minimum payment, and a deterministic "pay £X a month → months to clear / total interest" calculator plus a side-by-side "which card is cheaper" comparison using saved purchase APRs (no AI; label it an estimate; promotional rates with end dates respected if account-rates supports them).

**Architecture:** Read fully before coding: `ui/insights-bridge.js`, `public/ui/*.js` insights renderer pieces it relies on, `app/api/insights/route.ts`, `app/api/insights/explain/*`, `lib/server/insights/*.ts`, `docs/financial-assistant.md`, `lib/domain/account-rates.ts`, `components/accounts/rates-sheet.tsx`. Reuse server scenarios where the API already returns them; any client-side maths goes in a pure `lib/insights/debt.ts` (exact pence/bigint; monthly interest = balance × APR/12 rounded per month as the server's `scenarios.ts` does — mirror its rounding and payment-order rules exactly, and if the server already computes a scenario, display it rather than recomputing) with `tests/insights-debt.test.mjs`. Rate confirmation stays session-bound as legacy (do not persist new consent).

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/` (incl. `.local/gemini.key`). Write tests, don't run them. No server changes.
- Do NOT make any real Gemini/AI request while building; no new external calls. Keep every existing AI gate/consent/disclosure the server enforces.
- Never reuse legacy `data-*` attribute names on React elements.
- Money exact; estimates clearly labelled; no "advice" wording (CLAUDE.md: not a licensed adviser — keep legacy disclaimers).
- AppShell: React screen on `#insights` (legacy hidden); Bills tab highlighted. Add an "Insights & debt planner" entry/link on the Bills screen if not already reachable.
- Accessibility & tokens as previous stages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): debt helpers + tests, Insights screen (legacy parity + debt planner), shell wiring
- Report every legacy Insights behaviour and where it lives now; state explicitly how the Gemini flow is preserved.
- Commit `feat(bills): new Money insights and debt planner`.

## Task 2: Verify and deploy (controller)
- Tests + suite once; browser check on disposable data (two cards with different APRs → comparison and payoff estimate; savings target; no AI call made); backup + deploy; handover + memory.
