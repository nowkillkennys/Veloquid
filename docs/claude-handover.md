# Claude handover — 2 December 2026

Work in `/Users/daniel/veloquid`. Read `CLAUDE.md` first. The complete Veloquid UI is the chosen app UI; preserve all desktop/mobile screens and flows.

## Completed today

- Monzo direct private OAuth and automatic same-browser return, preserving the signed-in workspace.
- Combined reviewed import of current accounts/pots, available balances and booked transactions; repeat refresh deduplicates records.
- Account-detail Refresh and Manage/reconnect controls connected. Optional automatic refresh runs about every 15 minutes only while visible/signed in, pauses on conflicts, and does not extend idle sessions. No closed-app scheduler or public webhook.
- Friendly current-account and pot movement labels using exact known pot IDs plus their parent account. Existing custom names/report decisions preserved; new known pot movements default to excluded from spending reports.
- Owner-encrypted merchant auto-tag rules, management UI under Tags → Automatic tagging rules, and merchant shortcut from transaction details. Future imports apply rules; explicit backfill affects eligible uncategorised entries only. Manual choices, transfers and known pot movements are protected.
- User confirmed National Lottery → Gambling. After encrypted backup and deployment, the normal workspace action activated the rule and tagged **16 eligible existing transactions**. The user's reported 76 was not treated as a verified matching count. Do not overwrite remaining manually classified records.

## Current state

Normal app: `http://127.0.0.1:13032`; reference-only snapshot: port 13031. Normal app deployed and healthy. Gemini and Monzo private overrides preserved. Aggregator release latch remains false; migrations 011/012 remain unapplied, independent Monzo migration 014 already applied.

Saved records now contain real Monzo data: never reset them or use them for mutation tests. Private `.local` credentials/keys must never be inspected, printed or committed. No automatic financial data disclosure to Gemini.

## Verification and limits

Before the user's latest stop-testing instruction: 308/308 disposable tests passed, desktop/phone journeys included 76 synthetic auto-tag entries and 118 routes, encrypted restore/RLS and extractor isolation passed. Review fixes covered manual-entry protection and cross-owner draft clearing. Disposable resources cleaned up. User now says **SKIP TESTS FOR NOW**; do not run more until requested.

See `docs/verification-results.md`, `docs/auto-tagging.md`, `docs/monzo-direct.md`, and `docs/financial-assistant.md` for details. Tests/build evidence is not a security certification.

## Git and next steps

Branch `feat/bank-provider-foundation`. Implementation commit `12f2fa3`; this handover is committed afterward. User supplied `https://github.com/nowkillkennys/Veloquid.git`; configured as `origin`. Publishing the committed handover and app to `main` in that previously empty repository. Local development branch remains `feat/bank-provider-foundation`.

User should refresh the app and review the labels/rule. If reported National Lottery entries remain uncategorised, inspect merchant-name variants read-only before proposing additional rules; preserve deliberate tags. Continue only the next work the user requests, without rebuilding the chosen UI.
