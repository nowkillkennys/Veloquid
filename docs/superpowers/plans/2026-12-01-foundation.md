# Veloquid foundation implementation plan

Goal: Keep the chosen UI and deliver the first isolated Next.js slice: sign-in, encrypted persistent demo accounts and signed liability display.

Architecture: Next.js/React/TypeScript in this folder. Separate PostgreSQL database and least-privilege auth/finance roles. Retain the static UI under reference-ui and its existing preview. Port the accounts shell first; explicitly track remaining screens rather than silently use sample data in the authenticated app.

Constraints: Do not alter the old app, database, credentials or concurrent changes. No external authentication/provider/AI service. No automated tests under user pause. Compilation/build/source review only. No bank-grade or production-security claim.

- [x] Preserve the UI reference and initialise independent Git history.
- [x] Add pinned dependencies, Docker and an isolated private demo configuration.
- [x] Add Argon2id auth, session hashing/expiry/idle timeout, origin checks, rate limits and user-scoped database access.
- [x] Add AES-256-GCM encrypted account payloads, exact penny validation, idempotent creates and signed debt display.
- [x] Port the selected desktop/phone account presentation into React and add a sign-in screen plus provisioning CLI.
- [x] Compile/build, review changes, start local services and document limits. Do not run tests or use real data.

Review focus: no shared database volume, no secrets in Git/logs/browser storage, forged ownership, unsafe crypto/key reuse, stale or ambiguous saves, amount-sign/double-counting errors, missing UI destinations, and honest incomplete security/deployment gates.

## Verification record

Fresh TypeScript compilation and production image build passed after fixing a JSX syntax error. Source review found no concrete P1/P2 findings, including a follow-up review of stale-session owner-context guards. Initial nginx startup needed all temporary directories redirected to /tmp under the read-only runtime; that configuration is corrected. The isolated PostgreSQL/app containers are healthy and the ingress is running. The sign-in screen was visually inspected. A demo user was provisioned through stdin with credentials stored privately, not printed. No login/account save journeys, automated tests or real-data operations were run.

Known limits remain in README.md and PORTING.md. The initial connected slice is accounts, not the entire application. No remote repository or public deployment was created.
