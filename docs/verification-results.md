# Verification results — 2026-12-01

The user resumed tests and runtime verification. Work used generated synthetic users, balances, statements and cryptographic keys in isolated Node 22 containers and disposable PostgreSQL volumes. The normal Veloquid workspace/database and its private configuration were not used for mutation tests. Live providers and AI remained disabled.

## Completed checks

The final combined clean-environment run passed **113 automated checks**, with **0 failures and 0 skipped tests**, on Node 22.23.5. Its generated containers, volume and configuration were removed successfully.

- 15 logic/regression checks: AES-GCM nonce/context/tamper behavior, lifecycle validation/transitions/redaction, exact money, conservative reconciliation and uncertain-COMMIT recovery. The compensation regression uses injected transaction outcomes; it is not physical network-fault injection against a live provider.
- 35 real PostgreSQL checks: forced RLS and role grants, encrypted round trips, owner/resource/version AAD replay, optimistic writes, concurrent one-use completion, rollback and strict runtime schema validation.
- 17 HTTP journeys: login cookies/CSRF/owner checks, account liability/credit signs, idempotency, ledger create/edit/move/delete, anchors, paired transfers, stale concurrent writes, duplicate imports, statement rebasing/history preservation/type-change rejection, tag detachment, planner leap-year monthly recurrence/scoped removal, account deletion/history retention, cross-owner boundaries, closed bank gates, synthetic text-PDF extraction/malformed rejection and all-session password revocation.

Browser checks in the disposable workspace exercised desktop/phone switching, empty-state navigation, manual credit-card entry, positive credit and negative debt display, save completion, saved-account reload, valid CSV preview, edited CSV invalidation and invalid-CSV rejection. No browser console errors were observed in those checked journeys. This was representative functional checking, not an exhaustive accessibility/device/browser audit.

- 8 offline adapter/webhook checks: Hosted Link result binding, signed balances and transaction amounts, full pagination/restart/limit behavior, generated RSA application JWT verification, Enable Banking continuation and identifier semantics, conservative account kinds and generated EC webhook signatures/body hashes/timestamps. Provider responses/key retrieval were synthetic; no provider was contacted.

Additional suites cover 14 planner/tag/calendar database boundaries, 11 analytics and budget boundaries, 8 HTTP session/rate-limit/request-size boundaries, and 5 authenticated backup-format checks. Transfers and excluded transactions are omitted from the spending graph regardless of the route opened first.

An encrypted `pg_dump` backup was authenticated, decrypted and restored into a separate disposable database. Fixture row counts and recovery outcomes for every encrypted resource matched the source; forced row-level security remained enabled. Deliberately invalid ciphertext fixtures failed authentication in both databases. The rehearsal used synthetic keys, not the saved workspace keys.

## Issues found and corrected

1. Bank runtime storage accepted an invalid authorisation phase. A failing database test demonstrated acceptance, then passed after adding strict validation on writes and decrypted reads, including handshakes, jobs, amounts/dates, mappings and source identity.
2. Manual account creation could save successfully while leaving the browser on review. Avoiding redundant history replacement in the preference renderer resolved the observed navigation failure; the repeat browser journey reached Accounts saved and showed the saved negative balance. Account-flow copy was corrected to describe saved behaviour.

3. The spending graph could count transfers and excluded transactions when entered through transaction routes. A regression test reproduced the inflated total; the graph now applies its own report exclusions.

The full queue is retained in docs/verification-queue.md. A successful build or this set of checks does not establish certification or production security readiness.

## Re-running

Run `node scripts/verify.mjs` (or the package test command) with Docker available. The runner builds app/extractor images, generates a fresh `veloquid-check-*` project on loopback port 13033, runs the automated suites and encrypted database restore rehearsal, then removes only that project's containers, volume and generated configuration. No normal `.local/compose.env`, access credentials, backup key or saved workspace is read or reset by the runner. Logs from this session are private under `.local/verification/`.

If a previous verification state file exists, the runner stops without changing containers. Resolve that specific disposable run before starting another. Do not use broad Docker cleanup commands. The manual browser fixture helper is only for the disposable verification environment.

## Still unverified

Actual Plaid/Enable Banking entitlement, UK institution/account coverage, provider requests/consent/OAuth and external bank data have not been exercised. Real-data migration, bank-schema application to the saved workspace, restore rehearsal with actual operational keys, production TLS/host storage encryption, key rotation/recovery, MFA, full accessibility/device testing and independent security review remain separate work. Bank migrations 011/012 were applied only in disposable verification databases; the saved workspace remains on 001–010.
