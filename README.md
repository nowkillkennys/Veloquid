# Veloquid

Veloquid is being built as the main application in this folder, preserving the chosen desktop/phone interface. The original app remains separate and unchanged.

## Full chosen UI

The signed-in app mounts the complete selected desktop/phone interface: dashboard, accounts, bank/catalogue add flows, transactions, tags, budgets, reports, planner, settings, profile wizard, help and onboarding. It uses a transitional compatibility renderer generated from `reference-ui/`, rather than a finished React component port. Do not drop screens while progressively replacing this layer.

Account creation (including batch add from the bank flow), editing, removal and inclusion/credit-limit/payment metadata use the authenticated encrypted database. Exact pennies are authoritative on the server; liabilities display as negative balances. Existing matches are retained unchanged. Remove permanently deletes demo account metadata; there is no saved transaction ledger in this foundation yet.

Profile names and the optional About you answers (pronoun, approximate yearly salary and goal) are saved in encrypted owner-scoped records. Finish commits the wizard; unfinished answers stay in memory. Skipping a question leaves it blank, and resetting demo examples preserves saved accounts/profile. Concurrent stale saves are rejected. No optional answer is sent to a provider or AI.

Custom tags support saved names, colours, approved icons and optional parents (up to 25 custom tags). Create, rename and delete use encrypted owner-scoped records, version checks and save recovery. Duplicate names and parent cycles are rejected. Saved tags are available in transaction/budget selectors; transaction assignments remain demo changes, while budget targets and tag selections are saved. Resetting demo examples preserves saved tag definitions.

Budget create/edit/delete and the preset flow save up to 20 targets, their tracked tag IDs, and period preferences. Amounts use exact server-side pennies. Renaming tags retains budget associations; deleting a tag detaches it from saved budgets transactionally. A budget left without tags is flagged for editing. Resetting demo examples keeps saved budgets. Spending totals remain tied to the selected demo transaction month; changing period settings does not yet recalculate historical periods.

Planner predictions, recurring series, paid markers and account selections are saved in encrypted owner-scoped records. Series dates are generated on the server, including weekly day selection and month-end clamping. Scope controls update/delete one occurrence, following occurrences or the whole series. Removing an account keeps its predictions unassigned for later editing. Paid markers only annotate the planner: no payments, ledger entries or balance changes are made. The existing chart/date strip remains illustrative, and totals cover all selected unpaid occurrences.

Other screens work with labelled, in-memory demo fixtures and reset on reload. Account transactions are not yet persistent; saved budget definitions currently calculate spending from the demo transaction fixtures. Provider hand-off, discovery and statement screens are previews only; they do not contact services or import documents. All current data is demo data.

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

Sensitive account and profile payloads use AES-256-GCM, fresh 96-bit nonces and owner/resource/version authenticated context. Keys stay outside Git and the database in the private local environment. Passwords use Argon2id; session tokens are random and only their hashes are stored. Finance tables use forced owner RLS. Session user IDs determine ownership; the browser owner context is only a stale-session check. Same-origin bounded JSON writes, rate limits and least-privilege roles are enforced.

Only pending account/profile/tag/budget/planner command UUIDs, not credentials or account data, is retained in browser session storage for save recovery. Repeated requests with the same key replay the receipt; changing a committed request's details is rejected. Unknown outcomes retain the key and instruct the user to retry the original details.

No bank-grade certification is claimed. Database-volume/disk encryption, encrypted backups/recovery, production TLS/key management/rotation, MFA/passkeys, full accessibility/device checks and independent security review remain release gates. The localhost demo uses HTTP only with an explicit loopback-only exception. The application encryption layer does not prove the Docker volume itself is encrypted.

## Verification

TypeScript compilation, JavaScript syntax checks and the production build passed for the full UI restoration. Containers reported healthy, and the restored dashboard was visually inspected in the existing signed-in tab. No login/account mutation journeys or automated tests were run under the user's testing pause. Runtime correctness and security certification are not established by the build.

## Sources and assets

All 34 SVGs are locally authored; see ASSET-MANIFEST.json and ASSET-PROVENANCE.md. No extracted PNG/WebP artwork is used. Follow CLAUDE.md for the fixed UI choice and implementation constraints. THIRD-PARTY-NOTICES.txt retains the previous project's MIT notice for reviewed/reused concepts and patterns; dependency licences still apply.
