# Veloquid

- Build the main app in `/Users/daniel/veloquid`.
- Keep Veloquid’s chosen desktop/mobile UI, screens and flows. Do not redesign it unless asked.
- Turn the prototype into an organised production app with proper components and persistent data.
- Review and selectively reuse backend functionality from `/Users/daniel/money-dashboard-uk`, including authentication, financial calculations, safe saving and PDF import/review.
- Current app data is demo data. Keep the old app and database as a reference/fallback; do not reset or overwrite them without instruction. Do not assume future data is also demo data.
- Current assets are newly authored SVGs; they may be used. See `ASSET-MANIFEST.json`. Preserve required notices for any reused code.
- Bank and catalogue/retail-credit connections are placeholders until properly implemented. Never pretend sample data is real.
- AI is optional and not connected. Do not add external services or send financial documents without permission.
- Automated tests remain paused until the user resumes them. Compilation/build and source inspection are allowed.

## Security

- Build for sensitive financial data even while current data is demo data. Do not claim “bank-grade” or certification without evidence.
- Use established cryptography: AES-256-GCM for stored provider tokens and other application-encrypted secrets, unique random nonces, authenticated metadata and a versioned key format. Keep keys outside source control and the encrypted database; plan rotation and recovery. Never invent cryptography.
- Use Argon2id password hashing with current OWASP parameters; never store plaintext passwords or encrypt passwords with AES.
- Require HTTPS for deployment, secure HttpOnly/SameSite session cookies, expiry/revocation, login rate limits and server-enforced authorisation. Plan passkeys/MFA and server-enforced idle locking before real-data release.
- Enforce per-user access on every read/write, least-privilege database roles, validated requests and transactional/idempotent financial commands. Never trust a user ID from the browser.
- Require encrypted database storage and encrypted backups with keys managed separately; document and verify deployment configuration rather than assuming application AES encrypts the whole database.
- Keep secrets and financial content out of browser storage, logs and source control. Restrict PDF size/type/resources and temporary retention. No document data goes to AI without explicit permission.
- Before real-data/public use, resume the user-approved verification process, verify backup recovery and complete security review. A passing build is not security verification.

## Current implementation

The complete chosen UI is mounted behind sign-in at port 13032, including desktop/phone layouts and every reference screen/flow. Never replace it with an accounts-only shell or missing-screen placeholders. The compatibility renderer currently reuses the selected UI scripts; gradually organise these into components without dropping screens or changing the design. Account creation, batch add, editing and removal connect to encrypted, owned PostgreSQL records. The profile/About you flow also saves encrypted optional answers, with version checks and save recovery. Custom tag definitions (names, colours, approved icons and optional parents) also persist with owner checks, graph validation and save recovery. Budget targets, tracked tag IDs and period preferences also persist with exact pennies and version checks; tag deletion detaches saved budget references transactionally. Spending still uses demo transactions, and period settings do not recalculate historical spending yet. Planner predictions/series, paid markers and selected accounts now persist with server-generated recurrence dates and exact pennies. Account removal keeps linked predictions unassigned; no planner action posts a transaction or changes balances. The planner chart remains illustrative. Other screens remain explicitly labelled in-memory demos pending backend connections. Bank/statement/AI flows are previews, not integrations.

The static reference snapshot remains at port 13031. Serve only reference-ui with Python, never the main project root. Private .local/compose.env and .local/access.md must never be read/printed, committed or served. No tests have resumed. See README.md and PORTING.md.
