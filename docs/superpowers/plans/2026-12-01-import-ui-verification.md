# Remaining import and UI verification

Goal: verify the chosen complete Veloquid UI, rejected PDF imports and safe recovery from stale/interrupted saves; correct reproduced failures without changing the design.

Authorisation: user requested these checks and fixes; all existing data is demo. Use only generated disposable fixtures for mutation tests and preserve normal private configuration. No live provider/AI requests or bank release changes.

- [x] Exercise actual PDF endpoint/isolated worker with scanned, encrypted, oversized, malformed and too-many-page fixtures. Verify no saved changes and recovery after failure.
- [x] Exercise actual UI command scripts with interrupted responses, retry receipts, stale versions, changed drafts and duplicate clicks. Add regression tests before fixes.
- [x] In the disposable browser, visit all registered desktop and phone routes, check visible content/errors and account/manual/catalogue flows. Exercise edits, custom tags, transactions, budgets, planner and reviewed imports.
- [x] Verify stale edits across tabs and interrupted saves in the browser. Preserve idempotency and server ownership.
- [x] Run the full clean disposable suite and encrypted restore rehearsal; update verification evidence with exact scope and remaining limitations. Commit verified changes and refresh port13032.

Files: new PDF/UI recovery test suites; ui bridges only where a reproduced failure warrants a fix; scripts/verify.mjs for suite registration; docs/verification-results.md and docs/verification-queue.md for evidence.
