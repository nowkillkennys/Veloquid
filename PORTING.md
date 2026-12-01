# Veloquid port status

The chosen UI remains the reference. Each screen is ported into React and connected to the new app's authenticated services, rather than loading global prototype scripts into production.

| Area | Current state |
| --- | --- |
| Desktop/phone shell | First React account shell port; uses the chosen palette/assets/navigation |
| Sign-in/session | Local Argon2id login, hashed tokens, revocation, absolute/idle expiry, rate limits |
| Accounts | Persistent encrypted demo accounts; exact pennies; negative card/catalogue/loan display |
| Bank/catalogue add-flow screens | Preserved in reference; first connected account form accepts manual provider names |
| Transactions/refunds/reconciliation | Next port; old app remains reference, not copied blindly |
| Debts and PDF extraction/review | Next port; retain the existing reviewed pipeline/command semantics |
| Budgets, reports, goals, subscriptions | Later port; preserve capability rather than drop routes |
| Planner, custom tags, profile wizard | Reference UI; persistence still needed |
| Bank/provider connections | Not connected in Veloquid |
| AI | Optional later integration, not configured |

Old app/source database untouched. All current Veloquid data is demo data; no import from the old database. No public deployment. Automated tests remain paused.

Security follow-ups before real-data release: deployment TLS/HSTS and encrypted storage/backups; restore rehearsal; keyring rotation/recovery; passkeys/MFA/idle UX; broader security review and resumed user-approved verification. Current crypto has a versioned single-key envelope; it does not yet include a rotation CLI.
