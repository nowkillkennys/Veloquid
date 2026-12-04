# UI Redesign Stage 5c — AI sort helper, AI-found outgoings, money profile

> Lean mode: one implementation task, tests written (builder may run its own unit files), one combined Opus review, disposable browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Authority:** automatic AI confirmed by the user 2026-12-03/2026-12-04 (CLAUDE.md on this branch). Spec §2 rows "Sort helper", "Outgoings", "Money profile". Builds on 5a (`lib/server/ai/{gate,generate,context,service}.ts`, `/api/ai/*`, recent-requests ring buffer, daily cap 10 shared, `requireAi`/`aiDecision`).

**Goal:**
1. **Sort helper** (`#quicktag`, `components/spending/quick-tag-screen.tsx`): when AI is allowed, a "✦ Suggest tags" button (one AI request for all visible groups — not automatic per group, to protect the 10/day cap) → `POST /api/ai/sort-suggestions` → per merchant group `{merchant, tagId (must be an existing tag id incl. custom; never Income unless amounts are incoming), confidence: low|medium|high, reason ≤ 120 chars}`. UI shows the suggestion inside each group with **Accept** (selects the tag in that group's existing picker — the user still presses the existing Tag button, which keeps all existing eligibility/rule logic), **Skip**. "Always" uses the group's existing "Always tag this merchant" checkbox. Nothing is tagged without the user pressing the existing button.
2. **AI-found outgoings** (`#suggestions`, `components/bills/suggestions-screen.tsx`): below the local detector's list, "✦ Find more with AI" → `POST /api/ai/outgoings` → up to 10 `{name, amountPounds (2dp string), direction out|in, frequency (One-off|Weekly|Monthly|Yearly, interval), nextDate YYYY-MM-DD, evidence: string ≤120}` validated; each has **Review** which opens the existing prediction sheet pre-filled (user saves via the existing `prediction.create`). Exclude items already planned (server filters by normalised name against planner events + local detector results).
3. **Money profile**: optional preference `moneyProfile: { notes: string ≤ 2000 chars, updatedAt: ISO string }` (server whitelist exactly like `payday`/`automaticAi`: optional, strict when present). Shown/editable/deletable in `#aisettings` ("What the AI knows about you" textarea + Save + Delete). AI maintenance: the Home insight-card generation (5a) also returns an optional `profileUpdate` (≤ 2000 chars) that the server saves as `moneyProfile.notes` ONLY when automatic AI is allowed AND the user has not set `moneyProfileLocked: true` (add this optional boolean too; UI checkbox "Don't let AI update this"). The profile text is included in the AI context (5a context builder) for Ask/cards/outgoings. AI-written profile carries "✦ AI updated <date>".

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. **Never read `.local/` or `/run/secrets`. Make NO real AI/network request** (stub generation). Write tests; you may run your new/affected unit files with `node --test` (not the full suite).
- New routes follow 5a exactly: `requireAi` first (403/503), requireUser + owner header + origin/sec-fetch checks for POST, zod `.strict()` input, strict output schema, whitelisted tag ids/routes, no retries/tools, shared daily cap, recent-requests metadata only, generic errors. Context built server-side only.
- AI only suggests: sort helper and outgoings never write financial data; the only AI-initiated write is `moneyProfile.notes` (non-financial preference text) and only when allowed and not locked, via the preferences read-modify-write preserving all other fields and version (on 409, skip silently).
- No AI output persisted except the money profile; nothing in browser storage.
- Never reuse legacy `data-*` names on React elements. Keep `node --check tests/browser-journeys.mjs` passing.
- Tests: `tests/ai-sort.test.mjs`, `tests/ai-outgoings.test.mjs`, `tests/ai-profile.test.mjs` (pref validation, lock respected, off → no write, 409 skip), extend `tests/preferences-automatic-ai.test.mjs` if needed. Update docs/financial-assistant.md.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single)
- Commit `feat(ai): sort helper, AI-found outgoings and money profile`.

## Task 2: Verify and deploy (controller)
- Suite once; disposable check (AI unconfigured → buttons hidden/disabled with note; money profile edit/delete persists, other prefs intact); backup + deploy.
