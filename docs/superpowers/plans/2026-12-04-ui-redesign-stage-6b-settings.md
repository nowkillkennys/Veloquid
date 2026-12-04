# UI Redesign Stage 6b — Settings & security, Profile Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review, browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy settings family with React screens reachable from ☰ "Settings & security" and "Profile questions": `#settings` (hub), `#accountsettings`, `#loginsettings` (change password via `app/api/auth/password`), `#securitypreview`/`#authpreview` (whatever security/session info legacy shows — sessions, sign-out-everywhere, idle lock, login limits text), `#subscriptions`, `#notifications`-style preference toggles (notifications, billReminders, productEmails, researchEmails, view, launchQuickView, includeCredits, dashboard categories, Monzo automatic refresh setting if it lives here — read where it lives), `#about`, `#support` (feedback drafts persist — keep save behaviour), `#help`, and `#profilewizard`/profile (`app/api/profile`, `ui/profile-bridge.js`). Every legacy behaviour and wording that saves data, enforces security or gives a review gate stays. Drop nothing that saves data. Hide balances stays dropped (user decision).

**Architecture:** Server unchanged. Read fully before coding: `ui/preferences-bridge.js`, `ui/profile-bridge.js`, `ui/session-bridge.js` (sign-out, session expiry handling), legacy renderers in `public/ui/*.js` for each page above (grep `featurePages.settings`, `accountsettings`, `loginsettings`, `securitypreview`, `authpreview`, `subscriptions`, `about`, `support`, `profilewizard`, `help`), `app/api/auth/*`, `app/api/preferences/route.ts`, `lib/server/preferences.ts` (whitelist — note optional `payday` added in 4a), `app/api/profile/route.ts`, `lib/server/profile.ts`, `lib/server/auth.ts` (password rules, Argon2id, session revocation on password change — display legacy wording; never weaken). Preferences writes: one shared client `lib/client/preferences.ts` (read-modify-write preserving every field, version, idempotency key reuse on network/5xx, 409 message) — migrate `saveReportGrouping` and `savePayday` (currently in `lib/client/tag-rules.ts`) onto it without behaviour change. Pure helpers + `tests/preferences-client.test.mjs`, `tests/profile-model.test.mjs`.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Write tests, don't run them. No server changes.
- Security (binding, CLAUDE.md): password change uses the existing endpoint only; password fields are never stored in state beyond submit, never in storage/URL/logs, `autocomplete` attributes correct (`current-password`/`new-password`); no client-side "remember password"; session/sign-out behaviour identical; only pending command UUIDs in browser storage. Do not add MFA or change auth flows. Do not claim certification or "bank-grade".
- AI settings: show the existing AI/Gemini enablement state read-only or with the existing legacy toggle semantics ONLY if legacy had one — do not add new AI switches (stage 5 is pending a user decision).
- Monzo settings: keep existing Monzo automatic-refresh checkbox semantics wherever they live; do not touch Monzo connection/auth flows (Bank connections & Monzo is a later stage).
- Never reuse legacy `data-*` attribute names on React elements. Keep `node --check tests/browser-journeys.mjs` passing; update journeys that drive these screens.
- AppShell: React screens on the routes above (legacy hidden); ☰ entries unchanged; any route not rebuilt stays legacy and linked.
- Accessibility & tokens as previous stages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): shared preferences client + tests, Settings hub + sub-screens, Profile, Support/About/Help, shell wiring
- Report every legacy behaviour and where it lives now; list any route left legacy and why.
- Commit `feat(settings): new Settings, security and Profile screens`.

## Task 2: Verify and deploy (controller)
- Tests + suite once; browser check (toggle a preference and reload → persisted, other prefs intact incl. payday; change password on the disposable user → old fails, new works, other sessions per legacy; profile answers save; support draft persists); backup + deploy; handover + memory.
