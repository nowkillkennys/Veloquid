# Verification queued while tests are paused

These checks have not been run. Resume only when the user asks.

- Ledger: exact pennies; create/edit/delete; account moves; negative liabilities and positive credit balances; history-only entries; account-version and ledger-version races; idempotent retry after unknown outcomes.
- Transfers: equal opposite sides; same-account rejection; exclusion from reports; pair deletion; removed accounts; anchors on either side.
- Balance anchors: pre/post-closing date entries; edits/deletion/date changes around closing; manual balance corrections; metadata-only edits retaining anchors; rebasing with later posted entries; older anchor rejection; applying an existing history-only statement.
- Tags/budgets/preferences: rename and delete a tag referenced by transactions/budgets/dashboard; stale simultaneous saves; duplicate names/parent cycles; monthly clamp and weekly/four-weekly budget boundaries; refunds and excluded movements.
- Planner: month-end/leap-year recurrence, weekdays/intervals/end dates, single/following/all edits/deletion, paid markers, orphaned accounts, overdue inclusion and 30-day projection boundaries.
- Session/credential boundaries: sign-out/expiry/idle expiry, cross-user tabs, password verification/rate limits, disabled users, all-session revocation, CSRF/body limits and financial/key data absent from logs/storage.
- Statements: bounded PDF worker, malformed/encrypted/scanned PDFs, temporary-file removal, no worker credentials/DB access, confidence/provenance, reviewed CSV quotations/dates/duplicates, history-only imports and explicit closing-date rebases.
- UI: every chosen desktop/phone route, modal sequencing, keyboard/accessibility, saved preferences, empty states, import errors, stale forms and saved-vs-preview wording.
- Backup recovery: independently verify GCM authentication and restore using both backup and data keys; corruption/wrong-key failure; production TLS, host-volume encryption, rotation/recovery and security review.

## Bank-provider foundation — deferred, not executed

- Missing session rejects banking status; mismatched owner returns 409 and stale-owner UI responses are ignored.
- Configured-looking environment values cannot enable either provider.
- Legacy outcome/confirmation buttons, direct non-manual save-hook calls and discovery/matching forms cannot create bank-feed sample accounts.
- Manual account save and reviewed PDF/CSV routes remain usable when banking status fails.
- All five target institutions display unconfirmed coverage; no supported badge appears.
- Callback remains fail-closed; no codes or credentials are stored.

Only compilation, syntax and source checks were performed for this slice. Runtime financial, owner-race and security journeys remain paused.
