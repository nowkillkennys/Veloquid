# UI Redesign Stage 6e-2 — Port the legacy runtime pieces React still depends on

> Lean mode: one implementation task, tests written (builder may run its own unit files), one combined Opus review, disposable browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** After this stage React (and the remaining non-UI logic) depend on NOTHING loaded by `components/complete-ui.tsx` / `public/ui/*.js` / `ui/*.js`, so stage 6e-3 can delete the legacy renderer. Inventory (2026-12-04) of runtime dependencies:
- `ui/monzo-scheduler.js` — 60 s automatic Monzo refresh loop, focus/visibility triggers, due check, conflict pause, `X-Veloquid-Background`, owner/epoch guards, pagehide reset, mount status read, `veloquid:monzo-status` / `veloquid:monzo-background-error` / `veloquid:data-changed` events, `window.veloquidMonzoUi {busy, review}` guard, `veloquidMonzoStatus`/`veloquidMonzoRefreshStatus`/`veloquidAgo` (also used by legacy add-account.js — legacy-only now). Depends on `window.veloquidWorkspace.request` and `veloquidLedgerRefresh({background:true})`.
- `window.veloquidLedgerRefresh` / `veloquidPreferencesRefresh` / `veloquidMonzoRefreshStatus` called from React (`components/shell/app-shell.tsx`, `components/monzo/*`).
- `window.veloquidWorkspace` request layer (ui/session-bridge.js) — owner/session recovery; React has its own 401 handling.
- `window.veloquidUiMount` / `veloquidInitialRouteMissing` (complete-ui.tsx) and the shell's legacy hide/show + legacy↔React refresh effects.
- Session expiry/idle handling and sign-out wiring in the legacy session bridge (CLAUDE.md: HttpOnly/SameSite sessions, expiry/revocation, idle sessions must not be extended by background requests) — find what the legacy bridge does on the client for expiry/idle (redirect to /login on 401, owner-change detection, "Sign-in changed" handling) and make sure React has equivalent coverage before removal.

**Do:**
1. Port the Monzo scheduler to TypeScript as a React-owned module (`lib/monzo/scheduler.ts` + a `useMonzoScheduler()` hook mounted once in `AppShell`), behaviour-identical (same interval, triggers, guards, headers, pause rules, events), using a small typed request helper (`lib/client/request.ts`: owner header, JSON, background header option, 401 → /login, same-origin) instead of `veloquidWorkspace`. It refreshes React data via `veloquid:data-changed` (no legacy ledger). Port `tests/monzo-scheduler.test.mjs` to the TS module (same assertions + existing cases) — keep the old test passing until 6e-3 deletes the legacy file, or switch it in this stage if the legacy file is no longer loaded.
2. Stop loading `ui/monzo-scheduler.js` (remove from complete-ui.tsx + prepare-ui.mjs) once the TS scheduler is mounted — never run both.
3. Replace React's calls to `window.veloquidLedgerRefresh` / `veloquidPreferencesRefresh` / `veloquidMonzoRefreshStatus` with the shared `useWorkspaceData` reload or the new TS status store; remove the shell's legacy↔React refresh special cases that only existed for legacy screens (keep data freshness for React).
4. Ensure every React route works with the legacy renderer NOT mounted: add a temporary feature flag/env or simply stop rendering `<CompleteUi>` behind a constant `LEGACY_RENDERER=false` in `app/accounts/page.tsx`, keeping the code for 6e-3 deletion. Verify login redirect, owner change ("Sign-in changed"), 401 handling, idle-session non-extension (background header on all polls), and the Monzo OAuth return (`/accounts?monzo_return=1#monzodirect`) still work without legacy scripts. Unknown hashes → `#dashboard`.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`, use `/usr/bin/git`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). Never read `.local/` or `/run/secrets`. No Monzo/network/AI requests. **No server changes.** Write tests; you may run your new/affected unit files with `node --test`. Commit early and often.
- CLAUDE.md: background requests must not extend idle sessions; only pending command UUIDs in browser storage; never trust a browser owner ID as authority (server enforces); Monzo auto-refresh only while the app is visible and signed in; conflicts pause; no closed-app scheduler.
- Keep `node --check tests/browser-journeys.mjs` passing.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single)
- Report each dependency and its replacement; whether the legacy renderer is now unmounted.
- Final commit `refactor: run without the legacy renderer (TS Monzo scheduler, request layer)`.

## Task 2: Verify and deploy (controller)
- Suite once; disposable browser check across all routes with the legacy renderer unmounted (no console errors beyond expected); Monzo screen states; backup + deploy; user verifies Monzo auto-refresh on gizmo.
