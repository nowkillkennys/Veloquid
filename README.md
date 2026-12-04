# Veloquid

Veloquid is being built as the main application in this folder, preserving the chosen desktop/phone interface. The original app remains separate and unchanged.

## Connected app

The desktop/phone UI is a React app (shadcn/Tailwind components) inside the authenticated Next.js app. Accounts, transactions, paired transfers, custom tags, budgets, planner series/recurring bills, profile, preferences, institution entries and reviewed statement history use encrypted owner-scoped PostgreSQL records. Dashboards, reports, budget periods and the 30-day planner projection use saved data. No seeded financial activity is silently presented as saved records.

Manual transactions may update the recorded balance; history imports do not. Transaction edits/deletion reverse applicable prior posted effects atomically. Entries already included in a reviewed closing or manual balance anchor do not move that balance twice. Internal transfers have linked ledger sides and are excluded from spending/income reports. Marking a planner prediction paid does not post a transaction or make a payment. Historical balance charts show recorded snapshots rather than fabricated older values.

Text PDFs are extracted locally in an isolated worker. Review closing figures/date before saving statement history. Optional rebasing uses the closing balance plus later posted transactions; older anchors cannot replace newer applied anchors. CSV imports require review and preserve balances. PDF transaction-table interpretation, OCR, live bank feeds, external AI, email and push delivery are not configured. See PORTING.md for capabilities, limits and outstanding release requirements.

The legacy compatibility renderer (generated bridge scripts and the static reference snapshot) was removed on 2026-12-04; every route is a React screen. Detail links keep their selected record UUID in the URL.

## Local setup

Use Docker. No host dependency install or provider account is needed.

    node scripts/local-config.mjs
    docker compose --env-file .local/compose.env -f compose.yml build app extractor
    docker compose --env-file .local/compose.env -f compose.yml up -d --wait db app extractor ingress
    node scripts/demo-login.mjs

App: http://127.0.0.1:13032/login

The generated demo sign-in is in private `.local/access.md`. Passwords are not printed. Both local files are ignored by Git; keep them private. Configuration generation retains existing keys/passwords instead of overwriting them. Do not delete/regenerate keys after saving encrypted data.

Do not serve the main project root with a static file server: it contains private local configuration.

## Data and security boundaries

This uses a new `veloquid` Compose project and database volume. It does not share or reset the old app's database, login or credentials. Runtime auth and finance roles are separate; admin credentials are available only to the opt-in provisioning tool. The app/DB use an internal network and a loopback ingress; this is not a public deployment recipe.

Sensitive account and profile payloads use AES-256-GCM, fresh 96-bit nonces and owner/resource/version authenticated context. Keys stay outside Git and the database in the private local environment. Passwords use Argon2id; session tokens are random and only their hashes are stored. Finance tables use forced owner RLS. Session user IDs determine ownership; the browser owner context is only a stale-session check. Same-origin bounded JSON writes, rate limits and least-privilege roles are enforced.

Only pending account/profile/tag/budget/planner command UUIDs, not credentials or account data, is retained in browser session storage for save recovery. Repeated requests with the same key replay the receipt; changing a committed request's details is rejected. Unknown outcomes retain the key and instruct the user to retry the original details.

No bank-grade certification is claimed. Database-volume/disk encryption, encrypted backups/recovery, production TLS/key management/rotation, MFA/passkeys, full accessibility/device checks and independent security review remain release gates. The localhost demo uses HTTP only with an explicit loopback-only exception. The application encryption layer does not prove the Docker volume itself is encrypted.

## Installable app and push notifications

Veloquid is installable as a PWA (iPhone: Share, Add to Home Screen). Push notifications are optional and configured only when the `compose.push.yml` override is enabled; see docs/push-notifications.md.

## Verification and backups

Verification resumed on2026-12-01. The isolated suite exercises financial, authentication, database and synthetic PDF behavior, with representative desktop/phone browser journeys. See docs/verification-results.md for the exact evidence and docs/verification-queue.md for remaining work. Tests/builds do not establish certification or verify live provider behavior.

Create a new encrypted backup before migrations:

    node scripts/backup.mjs

Backups use a separate local AES-256-GCM key in private `.local/backup.key`, outside the database and backup directory. Keep that key and the separate application data-encryption configuration securely with your recovery material; losing it loses access to those backups. Older demo backups created before this command may be unwrapped dumps and must stay private. Restore rehearsal and production key management remain release gates. The generated initial demo-access file is not updated after a user changes their password.

Sessions: 30-minute idle limit and 8-hour absolute lifetime by default. Sign-in has an opt-in "Keep me signed in on this device" (login body `remember: boolean`, unticked by default) that stores a server-side `remember` flag on the session: 30 days idle, 90 days absolute (`lib/server/session-policy.ts`); the browser never chooses the limit. Background polling (GET with `X-Veloquid-Background: true`) never extends a session. Sign-out ends this device's session; "Sign out all devices" (Settings → My account) and password change delete every session of the user, remembered ones included. Requires `migrations/016-session-remember.sql` (additive, default false); apply it after a backup and before deploying the app version that uses it.

Migrations 001–010 are applied locally. Fresh volumes run init scripts automatically; existing volumes require deliberate application of new migrations after backup. Do not reset a volume or regenerate keys to perform an upgrade.

## Sources and assets

All 34 SVGs are locally authored; see ASSET-MANIFEST.json and ASSET-PROVENANCE.md. No extracted PNG/WebP artwork is used. Follow CLAUDE.md for the fixed UI choice and implementation constraints. THIRD-PARTY-NOTICES.txt retains the previous project's MIT notice for reviewed/reused concepts and patterns; dependency licences still apply.

Provider setup: see docs/provider-setup.md. Enable Banking signup alone is not an active bank connection, and its current published coverage omits the UK. Provider selection is pending UK coverage checks; Stripe Financial Connections is also not a UK-feed replacement. Gemini remains disabled under the current free-only preference. No bank consent or AI upload was performed.

Bank integration preparation: Plaid and Enable Banking source adapters, existing-UI management and queued syncing are implemented behind a closed release latch. New schemas are unapplied, providers remain disabled, and no live calls were made. See [provider setup](docs/provider-setup.md) for coverage uncertainty, configuration, storage limits and required verification. The optional banking compose override/worker is not enabled.

Verification is resumed. Run `node scripts/verify.mjs` to build and test a fresh isolated Docker project; it cleans up its generated fixtures and volume afterward. See [verification results](docs/verification-results.md) and [remaining checks](docs/verification-queue.md). Live provider access remains disabled.
