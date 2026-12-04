# UI Redesign Stage 5b — AI statement reading (PDF → reviewed suggestions)

> Lean mode: one implementation task, tests written then run by the controller, one combined Opus review (documents leave the app), disposable browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Authority:** user decision 2026-12-03, reconfirmed 2026-12-04 (automatic AI incl. statement PDFs and account numbers, with the off switch from 5a). CLAUDE.md on this branch (4d97389). Spec §2 "Statements": Gemini reads uploaded PDFs alongside the local extractor; the result goes through the existing statement review before anything is saved.

**Goal:** When a PDF statement is uploaded on `#statementplaceholder` and AI is allowed (`requireAi` from 5a: server configured AND `automaticAi !== false`), the server additionally asks Gemini to read the PDF and returns **suggestions only**, shown in the existing review UI alongside the local extractor's output:
- statement closing date, closing balance / amount owed, credit limit, minimum payment, payment due date → offered as pre-fill for the existing "Record a reviewed statement balance" form (user still ticks "I checked these figures…" and submits through the existing command);
- transaction rows (date, description, signed amount) → offered as a pre-filled CSV draft in the existing "Import reviewed transaction history" textarea (user still previews, selects rows and confirms; duplicate blocking unchanged);
- rates & fees (purchase/cash/balance-transfer APRs, promo rate + end date, fees) → offered via the existing `window.veloquidOfferAprSuggestion` hook for Money insights AND as an "Apply to account rates" proposal that opens the stage-2b rates sheet pre-filled (unconfirmed; user saves through `account.update`).
Every AI-provided figure is labelled "✦ AI suggestion — check against your statement". Nothing AI-provided is saved without the existing user review step.

**Architecture (read first):** `docs/statement-imports.md`, `lib/server/statements.ts`, `app/api/statements/route.ts` + `app/api/statements/extract/*`, the extractor container contract (`compose*.yml`, worker source) — the extractor stays isolated with no DB/key/network and is NOT given AI. The **app** server, which already receives the upload body to forward to the extractor, sends the same (already unlocked? — NO: if the PDF is password-protected, only send to Gemini the text/rows the local extractor produced, never the password and never an encrypted PDF; for unprotected PDFs send the PDF bytes inline as `application/pdf`) to Gemini via `lib/server/ai/generate.ts` (extend `generateJson` to accept an optional inline file part; keep 15 s→ raise to 30 s for this feature only, no retries, no tools, zod-validated output, `reserveAiAttempt` daily cap 10 shared). Limits: reuse the upload caps (5 MiB, page caps); if over the AI file cap (choose ≤ 5 MiB) skip AI with a note. PDF bytes held in memory only for the request; never written to disk/DB/logs; no AI output persisted. Recent-requests ring buffer records feature "statement" metadata only. Owner/session/origin checks as existing statement routes. Client: extend the statement screen (legacy renderer `ui/statements-bridge.js` — this screen is still legacy; add the AI suggestion panel via the bridge with new, non-colliding element ids/data attributes, or minimal React island if simpler) to show AI suggestions with "Use these" buttons that only fill the existing forms.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. **Never read `.local/` or `/run/secrets`. Make NO real Gemini/network request** (tests stub generation). Write tests; you MAY run your new unit tests with `node --test <files>` (not the full suite).
- CLAUDE.md binding: PDF extraction stays in the separate container without DB/key; keep size/page/output/CPU/memory limits and temp cleanup; explicit review before any saved financial change; preserve OCR provenance/review gates; never persist document passwords (never send them to AI either); third-party notices preserved.
- Off switch / not configured → no AI call, statement flow exactly as today.
- Never reuse legacy `data-*` names for new React elements; new legacy-bridge attributes must not collide with existing ones. Keep `node --check tests/browser-journeys.mjs` passing.
- Tests: `tests/ai-statements.test.mjs` (gate refusal → no call; protected PDF → no PDF bytes/password in payload; output schema validation; suggestions never auto-saved; size cap skip), plus update docs/statement-imports.md and docs/financial-assistant.md.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single)
- Commit `feat(ai): AI statement reading with reviewed suggestions`.

## Task 2: Verify and deploy (controller)
- Tests + suite once; disposable browser check (AI not configured → statement import unchanged; readable fixture still works); backup + deploy; user tries a real statement on gizmo.
