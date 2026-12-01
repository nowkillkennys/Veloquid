# Veloquid

- Work in `/Users/daniel/veloquid`. The complete chosen desktop/mobile UI is the app UI. Keep every screen and flow; do not redesign or replace it with a reduced shell.
- The signed-in app is at port 13032. Port 13031 serves only the static `reference-ui` snapshot. Never serve the project root.
- Current data is demo data; future data may be real. Do not reset or overwrite saved data or the previous app/database in `/Users/daniel/money-dashboard-uk`.
- Accounts, transactions/transfers, tags, budgets, planner/recurring bills, profile, preferences, institution entries, feedback drafts and reviewed statements now persist. Reports/charts use saved activity. See PORTING.md for exact semantics and limits.
- Keep bank/provider hand-off previews honest. Bank-feed provider selection is pending: Stripe Financial Connections covers US/Canada; Enable Banking’s published coverage is EEA-only and UK support is unconfirmed. Do not register an Enable Banking UK app based on the old code. TrueLayer Data API v3 documents UK support; evaluate actual bank coverage/access/cost before selecting it. Gemini must stay off under the user’s free-only condition and current UK API requirements (docs/provider-setup.md). Live bank feeds, AI, email and push delivery are unconfigured. Do not add services or send financial documents externally without explicit permission and a known destination.
- Current SVG assets are locally authored and may be used; see ASSET-MANIFEST.json. Preserve third-party notices, including the reused statement parser's MIT notice.
- The compatibility UI renderer is transitional. Componentise it gradually without losing functionality or changing the chosen design.
- Automated tests and runtime mutation journeys remain paused until the user resumes them. Compilation/build, source inspection and read-only visual/operational checks are allowed. Never claim a build establishes financial correctness or security certification.

## Security and data integrity

- Retain AES-256-GCM with fresh nonces and purpose/owner/resource/version authenticated context; Argon2id passwords; HttpOnly/SameSite sessions, expiry/revocation, login limits and server-enforced ownership. Never invent cryptography or trust a browser owner ID as authority.
- Financial commands must validate bounded input, use exact pennies, optimistic versions, atomic balance effects and idempotent receipts. Keep the account-then-planning lock order. Preserve unrelated metadata and financial history.
- Private `.local/compose.env`, `.local/access.md` and `.local/backup.key` must never be inspected, printed, committed or served. Normal app/backup processes may read required configuration internally. Only pending command UUIDs belong in browser storage; no passwords, account/document bodies or financial records.
- PDF extraction runs in a separate container without database/key environment or database access. Keep size/page/output/CPU/memory limits, temporary-file cleanup and explicit review before any saved financial change. No PDF goes to AI automatically.
- Use `node scripts/backup.mjs` for new encrypted backups; the separate backup key is required for recovery. Never regenerate data/backup keys after saving encrypted data.
- Before real-data/public release, resume verification, rehearse backup recovery, verify TLS and encrypted storage/backups, implement key rotation/recovery, review MFA/idle-lock UX and complete security review. Do not claim “bank-grade” or certification without evidence.
