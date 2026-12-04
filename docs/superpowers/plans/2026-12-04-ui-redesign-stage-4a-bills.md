# UI Redesign Stage 4a — Bills (planner, predictions, suggestions, payday) Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review, browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy Bills screens `#planner` (Upcoming & recurring: planner calendar/list of predictions with paid state, planner settings/selection), `#predictions`/`#predictionoptions`/`#plannersettings` (add/edit/remove a prediction: name, amount in/out, account, frequency, next date, tag, end date/count if legacy supports it) and `#suggestions` (local recurring detector suggestions → "Add to Bills") with React screens under the Bills tab, and add the spec's **payday** block: "Next payday" (detected from recurring income per `lib/home/bills.ts nextPayday`) with a **manual payday setting** (user-set next payday date + frequency: weekly / four-weekly / monthly on a day / last working day) stored in preferences (read-modify-write like `saveReportGrouping` in `lib/client/tag-rules.ts`; add a field such as `payday: { mode: "auto" | "manual", next, frequency }` — check `lib/server/preferences.ts` validation: if the server rejects unknown preference fields, STOP and report rather than changing the server). Home's payday countdown and Balance After Bills must use the manual payday when set (update `nextPayday` input + Home wiring), with unit tests.

**Architecture:** Server unchanged (unless the preference check above blocks — then report). Read fully: `ui/planner-bridge.js`, `ui/recurring.js`, `app/api/planner/route.ts`, `lib/server/planner.ts` (commands `prediction.create/update/remove/paid`, `planner.selection`; versions; fields; frequency semantics; how "paid" posts or doesn't post transactions; Pot "Paid from" link), legacy reference-ui planner/prediction renderers in `public/ui/*.js` (find `planner`, `predictions`, `suggestions` feature pages). Pure helpers in `lib/bills/model.ts` (upcoming list grouped by date with in/out totals, prediction command builders preserving unchanged fields, suggestion → prediction draft) and `lib/bills/payday.ts` (manual payday next-date calculation incl. last working day, merged with detected payday) with `tests/bills-model.test.mjs`, `tests/payday.test.mjs`. Reuse `detectRecurring`, `nextPayday`, `upcomingBills`, `formatMinor`.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Write tests, don't run them.
- Never reuse legacy `data-*` attribute names on React elements (legacy capture handlers react to them).
- Financial commands: exact pence, optimistic version, idempotency key per attempt (reuse on network/5xx), 409 → reload + status, 401 → /login, 400 → server message. "Mark paid" keeps legacy semantics exactly (whatever it posts/records) and asks for confirmation if legacy did. Keep the account-then-planning lock order (server-side; just don't add client-side multi-step writes that bypass it).
- Legacy detail routes that remain legacy: open them via the shell's `openDetail` (which refreshes legacy data first for legacy routes — extend its legacy-route list if you link to another legacy detail route).
- AppShell: React screens on `#planner` and `#suggestions` (legacy hidden); `#predictions`/`#predictionoptions`/`#plannersettings` either rebuilt as sheets inside the planner screen (preferred — then redirect those hashes to `#planner` via REDIRECTS in nav-model and keep any UUID selection behaviour) or left legacy and linked. Bills tab highlighted.
- Accessibility & tokens as previous stages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): helpers + tests, Bills screen (upcoming, payday, predictions add/edit/remove/paid), Suggestions screen, Home payday wiring, shell wiring
- Report every legacy behaviour of the replaced screens and where it lives now.
- Commit `feat(bills): new Bills screen with payday, predictions and suggestions`.

## Task 2: Verify and deploy (controller)
- Tests + suite once; browser check (add a monthly £50 bill; mark paid; set manual payday → Home countdown and Balance After Bills change; suggestion → add); backup + deploy; handover + memory.
