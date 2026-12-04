# UI Redesign Stage 6e-3 — Remove the legacy renderer

> Lean mode: one implementation task, tests run by the builder for affected files, controller runs the full suite, one combined Opus review, disposable browser check of all routes. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Context:** since 6e-2 the app runs with `LEGACY_RENDERER=false` (app/accounts/page.tsx); no legacy script loads; every route is React; no legacy-only saving action remains (6e-1). This stage deletes the dead code.

**Delete (verify each is unreferenced by the build/runtime first — grep):**
- `components/complete-ui.tsx`, the `LEGACY_RENDERER` branch and anything only it used; `lib/ui-markup.ts` (generated) and its generator.
- `scripts/prepare-ui.mjs` and its calls in `package.json` scripts (`dev`, `build`, `typecheck`) and `Dockerfile` (line ~10); generated `public/ui/*.js` (gitignored) and the `.gitignore` entry if now pointless.
- `ui/*.js` (all bridge files, incl. ui/monzo-scheduler.js which is replaced by lib/monzo/scheduler.ts), `reference-ui/` (app/features/extras/bank-flow/finishing/desktop js, index.html, styles.css, assets/, README.md), the root-level older snapshot (`app.js`, `bank-flow.js`, `features.js`, `extras.js`, `finishing.js`, `desktop.js`, `index.html`, `styles.css`, root `assets/` — CHECK `ASSET-MANIFEST.json`: if it hashes root `assets/` files, keep those assets or move them and update the manifest so provenance stays verifiable; never delete provenance records).
- `app/legacy.css`, `app/shell-legacy.css`, their imports in `app/globals.css`, the `legacy`/`legacy-overrides` cascade layers if now empty; then enable Tailwind preflight if it was disabled for legacy (check `app/globals.css`) and fix any visual regressions it causes.
- Legacy jsdom/vm tests that load deleted files: `tests/ui-recovery.test.mjs`, `tests/monzo-background-ui.test.mjs`, `tests/analytics.test.mjs`, `tests/auto-tags-ui.test.mjs`, `tests/detail-navigation.test.mjs`, `tests/insight-ui.test.mjs`, `tests/institution-flow.test.mjs`, `tests/institution-logos.test.mjs` (legacy file), `tests/card-catalogue.test.mjs` (reads public/ui/app.js) — for EACH: if it asserts behaviour that still matters (analytics spend rules, auto-tag UI rules, institution logos/catalogue, detail navigation reload/new-tab/Back), port the assertions to the React/TS equivalent (lib/home/spending.ts, lib/accounts/catalogue.ts, lib/ui/institution-logos.ts, the React detail routes) before deleting; never just drop coverage. Remove them from `scripts/verify.mjs`.
- `public/assets/*` files used only by legacy (grep the React code + manifest before deleting; keep institution logos and anything in ASSET-MANIFEST.json).

**Keep:** `THIRD-PARTY-NOTICES.txt`, `ASSET-MANIFEST.json`, `ASSET-PROVENANCE.md`, the statement parser and its MIT notice (server/extractor side), all `app/api/**`, `lib/server/**`.

**Update:** `tests/browser-journeys.mjs` — rewrite every legacy selector (`.complete-ui`, `featurePages`, `#main`, `#feature-dialog`, `data-*` legacy attributes, `go(page,'addaccount')` catalogue steps, `.source-account strong`, `[data-account-details]`, `[data-tx-detail]`) to the React screens; keep each journey's intent; `node --check` must pass. `README.md`, `PORTING.md` (renderer removed), `docs/claude-handover.md`. `CLAUDE.md` line about "The compatibility UI renderer is transitional…" → state that the UI is the React app (shadcn/Tailwind) and the legacy renderer was removed on 2026-12-04; keep the detail-link and no-functionality-loss rules.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`, `/usr/bin/git`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout) if they change. Never read `.local/` or `/run/secrets`. No network/AI. **No server/API behaviour changes.** Docker build must still work (`docker build --target app .`). Commit in small steps (deletions grouped by area).
- Run affected unit tests with `node --test`; the controller runs the full suite.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single)
- Report what was deleted, what was kept and why, which tests were ported to what, preflight result.
- Final commit `chore: remove the legacy renderer`.

## Task 2: Verify and deploy (controller)
- Full suite; docker build; disposable browser check of all routes (light/dark, phone/desktop quick look for preflight regressions); backup + deploy.
