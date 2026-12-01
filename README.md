# Veloquid

Veloquid is being built as the main application in this folder, preserving the chosen desktop/phone interface. The original app remains separate and unchanged.

## First connected slice

Implemented: sign-in, sign-out, eight-hour revocable sessions with 30-minute idle expiry, persistent owned GBP accounts, exact penny input, negative liability display, encrypted account details and idempotent account creation. Accounts include current/savings/cash, credit cards, catalogue retail credit, loans and mortgages. Very/JD Williams can be entered as provider names; they are not live integrations.

Remaining screens are preserved in `reference-ui/` and explicitly labelled not yet connected in the new app. No prototype balances/charts are silently presented as real app data. Transactions, debt/PDF review, budgets/reports, goals/subscriptions, planner/tags and provider integration remain later slices.

## Local setup

Use Docker. No host dependency install or provider account is needed.

    node scripts/local-config.mjs
    docker compose --env-file .local/compose.env -f compose.yml build app
    docker compose --env-file .local/compose.env -f compose.yml up -d --wait db app ingress
    node scripts/demo-login.mjs

App: http://127.0.0.1:13032/login

The generated demo sign-in is in private `.local/access.md`. Passwords are not printed. Both local files are ignored by Git; keep them private. Configuration generation retains existing keys/passwords instead of overwriting them. Do not delete/regenerate keys after saving encrypted data.

UI reference: http://127.0.0.1:13031/?view=desktop#dashboard

To serve that reference separately:

    python3 -m http.server 13031 --bind 127.0.0.1 --directory /Users/daniel/veloquid/reference-ui

Do not serve the main project root with a static file server: it contains private local configuration. The reference folder contains only UI files/assets and its README.

## Data and security boundaries

This uses a new `veloquid` Compose project and database volume. It does not share or reset the old app's database, login or credentials. Runtime auth and finance roles are separate; admin credentials are available only to the opt-in provisioning tool. The app/DB use an internal network and a loopback ingress; this is not a public deployment recipe.

Sensitive account payloads (name, provider, currency and balance) use AES-256-GCM, fresh 96-bit nonces and owner/resource/version authenticated context. Keys stay outside Git and the database in the private local environment. Passwords use Argon2id; session tokens are random and only their hashes are stored. Finance tables use forced owner RLS. Session user IDs determine ownership; the browser owner context is only a stale-session check. Same-origin bounded JSON writes, rate limits and least-privilege roles are enforced.

Only the pending command UUID, not credentials or account data, is retained in browser session storage for save recovery. Repeated requests with the same key replay the receipt; changing a committed request's details is rejected. Unknown outcomes retain the key and instruct the user to retry the original details.

No bank-grade certification is claimed. Database-volume/disk encryption, encrypted backups/recovery, production TLS/key management/rotation, MFA/passkeys, full accessibility/device checks and independent security review remain release gates. The localhost demo uses HTTP only with an explicit loopback-only exception. The application encryption layer does not prove the Docker volume itself is encrypted.

## Verification

Fresh TypeScript compilation and production build passed. Independent source review found no concrete P1/P2 issues after follow-ups. Operational container health may be checked, but no login/account runtime journeys or automated tests were run under the user's testing pause. Runtime correctness and security certification are not established by the build.

## Sources and assets

All 34 SVGs are locally authored; see ASSET-MANIFEST.json and ASSET-PROVENANCE.md. No extracted PNG/WebP artwork is used. Follow CLAUDE.md for the fixed UI choice and implementation constraints. THIRD-PARTY-NOTICES.txt retains the previous project's MIT notice for reviewed/reused concepts and patterns; dependency licences still apply.
