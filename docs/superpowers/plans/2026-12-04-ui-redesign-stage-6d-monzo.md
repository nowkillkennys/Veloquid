# UI Redesign Stage 6d — Bank connections & Monzo (screens only)

> Lean mode: one implementation task, tests written (builder may run its own unit files), one combined Opus review, disposable browser check (Monzo not configured locally — states only). REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Context:** gizmo runs a LIVE Monzo direct connection for the user (real read-only data, instant-update webhooks registered, automatic refresh on). This stage must not change any Monzo/bank server behaviour. See `docs/monzo-direct.md`, CLAUDE.md Monzo paragraph, memory notes in docs/claude-handover.md.

**Goal:** Replace the legacy screens `#monzodirect` (Monzo setup/status: not configured / configured-not-connected / connect (OAuth start) / awaiting app approval / connected: accounts & pots mapping, initial or conflicting import = ONE combined review/confirmation, refresh/sync now, "use Monzo categories" action, automatic refresh checkbox, instant updates (webhooks) toggle/status, disconnect with confirm, pot labels) and `#bankconnections` (bank connections hub: Monzo card + the latched aggregator section exactly as legacy presents it — Plaid sandbox/Enable Banking stay blocked/"not available" per `BANKING_RELEASE_READY=false`; keep all honest hand-off wording) with React screens. Also the account-detail Monzo card links keep working.

**Keep exactly (do NOT port or modify):** the background automatic refresh scheduler in `ui/monzo-connection.js` (lines ~97–112: setInterval, visibility handling, `X-Veloquid-Background`, conflict pause, owner/epoch guards) — it must keep running on every route (it is not UI). If the legacy file mixes UI rendering and the scheduler, split the scheduler into its own small legacy file loaded the same way (or keep the file and stub only its render functions), and prove with tests that the scheduler still runs. OAuth return navigation (`/api/monzo/callback` → app route) must land on the new React screen with the same status/next-step behaviour (`tests/monzo-return-navigation.test.mjs`).

**Read first:** `ui/monzo-connection.js`, `ui/monzo-direct.js`, `ui/bank-connections.js`, `ui/banking-bridge.js`, `ui/connected-commands.js`, legacy renderers in `public/ui/*.js` (`featurePages.monzodirect`, `bankconnections`, `bankreview`), every `app/api/monzo/*` and `app/api/banking/*` route (request/response shapes, versions, idempotency, review payloads), `lib/server/monzo/*`, `docs/monzo-direct.md`, `docs/claude-handover.md` (Monzo notes), tests `tests/monzo-*.test.mjs`, `tests/banking.test.mjs`, `tests/provider-*.test.mjs`, browser journeys touching these screens.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/` (incl. `monzo-client.json`) or `/run/secrets`. **No real Monzo/bank/network calls.** No server changes. Write tests; you may run your new/affected unit files with `node --test`.
- Combined review/confirmation for initial or conflicting imports stays ONE explicit step with the same data shown (accounts, pots, balances, counts, conflicts) and the same command; subsequent refresh limited to approved mappings; conflicts pause automatic refresh with visible status; automatic refresh checkbox default/semantics unchanged; refresh never extends idle sessions (background header); no closed-app scheduler. Disconnect: confirm dialog with legacy wording; data kept/removed exactly as legacy says. Webhook toggle semantics unchanged. Pot labels via exact provider-ID + parent account.
- Never imply production or bank-grade; keep honest provider hand-offs (Plaid sandbox = synthetic; production blocked; Enable Banking UK pending; TrueLayer not selected).
- Legacy jsdom tests that target replaced legacy DOM: replace with equivalent model/unit tests — never just delete coverage; scheduler tests must still pass unchanged. Never reuse legacy `data-*` names on React elements; ensure legacy handlers no longer double-handle on the React routes. Keep `node --check tests/browser-journeys.mjs` passing.
- Accessibility & tokens as previous stages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single)
- Report every legacy behaviour and where it lives now; how the scheduler is preserved; which legacy tests were replaced by what.
- Commit `feat(monzo): new Bank connections and Monzo screens`.

## Task 2: Verify and deploy (controller)
- Suite once; disposable check (not-configured states, bank connections hub honest copy, scheduler still registered on React routes); backup + deploy; user checks Monzo status/sync on gizmo (the controller cannot sign in as the user).
