# Remaining verification queue

Verification resumed on 2026-12-01. See docs/verification-results.md and the executable tests for completed evidence. Items below remain open; they are not implied by a successful build or the representative checks already run.

## Provider access and live setup

- Provider confirmation on personal-use eligibility, costs, UK institution/card coverage, limits, and separate sandbox/production entitlement.
- Real provider callbacks/denial/expiry/logout and registered HTTPS redirects; Hosted Link availability and bank-specific Enable Banking consent duration/host policy.
- Physical network interruption at token exchange/COMMIT, cleanup uncertainty, provider-side consent review and reconnect without ambiguous duplicated history.
- Real-account statement/balance signs, pending transitions, account-scope changes, bank-specific identifiers, limits and currency behavior.
- Do not open the release latch or send bank data until access and deployment review are complete. Saved-workspace bank migrations 011/012 remain unapplied.

## Financial and UI boundaries beyond exercised cases

- Broader overlapping-budget/category drill-down combinations and browser rendering across historical months. Automated checks cover weekly/four-weekly/monthly boundaries, refunds/exclusions and tag parent cycles/rename/delete cascades.
- Broader browser planner editing and projection combinations. Automated checks cover weekday intervals/end dates/year bounds, scoped edits/removal, paid-occurrence preservation, overdue/day 30 projection and no-selected-account behavior.
- Full keyboard/focus/accessibility and other devices/browser engines. All 56 registered routes rendered in desktop and phone Chromium; core forms, stale two-tab account edits, lost-response recovery and pending-read session changes were exercised. This does not cover every combination of controls.
- Broader real-world PDF layouts, pathological PDF memory/CPU behavior and physical worker/process crashes. Automated checks cover old-preview invalidation, failed/timed-out reads, sign-in changes mid-read, malformed/incorrect-password rejection, successful local OCR/unlocking, upload/page limits, busy recovery, temporary-file cleanup and credential/database isolation. English OCR and password entry are implemented locally. Broader poor-quality scans, rotated layouts, non-English documents and physical worker crashes remain separate cases; partly scanned pages may need the explicit OCR-all-pages option.
- Jobs/worker end-to-end lease expiry, backoff, races with disconnect/reconnect, revocation uncertainty and retry UX. Provider network behavior remains untested; polling is the prepared path and no public webhook receiver is registered.
- Multi-device/browser session UX under concurrent requests. HTTP checks cover missing/malformed sessions, logout, idle/absolute expiry, disabled users, login rate limits, oversized requests and password revocation.

## Operations and release

- Operational recovery/key custody with actual deployment keys. The isolated synthetic encrypted backup restore rehearsal and corruption/wrong-key rejection now pass.
- Production TLS, encrypted host/database volumes/backups, rotation/recovery, MFA/idle-lock UX and independent security review. No bank-grade/certification claim.
- Storage/retention policy before larger histories: current caps remain 1,000 transactions/sources, 100 retained attempts, 50 connections, 20 budgets and 240 predictions. No silent truncation/deletion.
- Review/apply bank migrations only after backup and release approval; do not reset saved volumes.
