# UI Redesign Stage 6a — Tags, rules & merchants Implementation Plan

> Lean mode: one implementation task, tests written and run once at the end, one combined Sonnet review, browser check. REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Replace the legacy `#tags` (tag list: add/rename/recolour/delete custom tags, tag usage counts), `#tagrules` (merchant auto-tag rules: list, add/edit/delete, display name / "Show as", apply to existing entries = explicit backfill; the prefill draft from Transaction details' "Always tag this merchant" shortcut and Sort uncategorised's link) and `#merchants` (merchant list/summary, whatever legacy offers) with React screens reachable from ☰ "Tags & rules" / "Merchants". Every legacy behaviour stays.

**Architecture:** Server unchanged. Read fully before coding: `ui/tags-bridge.js`, `ui/auto-tags.js`, `ui/quick-tag.js` (rule save), legacy renderers in `public/ui/*.js` for tags/tagrules/merchants (grep `featurePages.tags`, `tagrules`, `merchants`, `customTags`), `app/api/tags/route.ts`, `app/api/tag-rules/route.ts`, `lib/server/tags.ts`, `lib/server/auto-tags.ts`, `lib/domain/auto-tags.ts`, `lib/domain/starter-rules.ts`, `docs/auto-tagging.md`. Reuse `lib/client/tag-rules.ts` (saveMerchantRule etc.) and extend it with list/edit/delete exactly as the server accepts. Pure helpers `lib/tags/model.ts` (usage counts, validation, command builders preserving unchanged fields) with `tests/tags-model.test.mjs`.

**Shortcut prefill:** today the Transaction details "Always tag this merchant" button (`data-auto-tag-transaction` + `data-merchant`/`data-tag-id`) relies on the legacy capture handler in `ui/auto-tags.js` to prefill the legacy #tagrules draft. Replace with a React-owned prefill (module-level `presetRuleDraft({merchant, tagId})` read by the new #tagrules screen) and remove the legacy `data-auto-tag-transaction` attribute from the React button so the legacy handler no longer fires. Same for any Sort-uncategorised link.

## Global Constraints
- Worktree `/Users/daniel/veloquid/.claude/worktrees/cloudflare-access-handover`, branch `feat/ui-redesign`. typecheck/build via `npx -y pnpm@10.28.2`, restore `next-env.d.ts`/`tsconfig.json` (git checkout). "Bad CPU type" → no wrapper / `/usr/bin/git`. Never read `.local/`. Write tests, don't run them. No server changes.
- CLAUDE.md rules (binding): merchant auto-tag rules are owner-encrypted within tag_sets; **preserve rules on tag edits and remove rules when their target is deleted** (server behaviour — never re-implement client-side); only new imports or **explicitly requested** backfills may auto-tag (any "apply to existing" must be an explicit user action with legacy wording); manual tag choices (incl. Uncategorised), transfers and known pot movements are protected; National Lottery → Gambling is an active user-confirmed rule — must survive untouched. Built-in tags (Income, Uncategorised, etc.) keep their legacy restrictions (non-deletable/renamable as legacy).
- Delete tag: confirm dialog with legacy wording incl. what happens to entries and rules using it.
- Versions + idempotency per attempt (reuse on network/5xx), 409 → reload + status, 401 → /login, 400 → server message.
- Never reuse legacy `data-*` attribute names on React elements.
- AppShell: React screens on `#tags`, `#tagrules`, `#merchants` (legacy hidden). If tests/browser-journeys.mjs drives these legacy screens, update them and keep `node --check tests/browser-journeys.mjs` passing.
- Accessibility & tokens as previous stages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01HZ227BnjEjsrzkzdFMuaic`.

## Task 1 (single): model + tests, three screens, shortcut prefill, shell wiring
- Report every legacy behaviour and where it lives now.
- Commit `feat(tags): new Tags, rules and Merchants screens`.

## Task 2: Verify and deploy (controller)
- Tests + suite once; browser check (add custom tag, rename, add rule from Transaction details shortcut, apply to existing explicitly, delete tag → its rule removed, built-in tags protected); backup + deploy; handover + memory.
