# Current asset status

All graphics now use locally authored Veloquid SVGs. Extracted PNG/WebP assets were removed. See ASSET-PROVENANCE.md; historical layout references below concern screen structure, not current artwork.

# Bank/account flow scaffolding

Entry: Accounts → + / Add account, or #bankstart. Desktop and phone share the same routes and in-memory state.

1. Add accounts: choose an institution or enter manually.
2. Institution catalogue: search and type filters, generic institution starter entries, add a local custom entry.
3. Institution details: explicit “support not configured” state.
4. Account type: current, savings, card, loan, mortgage or other.
5. Method: Open Banking placeholder, statement placeholder or manual sample entry.
6. Permissions: explanatory read-only data preview; it does not grant consent.
7. Provider hand-off: no active provider button, credential fields or external navigation. Local return-state previews include example accounts, cancellation, expiry, error and reauthorisation.
8. Discovery: select imaginary returned accounts.
9. Matching: create new sample account or retain an existing sample account unchanged.
10. Review: show names, types, balances and match decisions.
11. Completion: add new in-memory sample accounts; explicitly not connected/imported/synchronised.

Manual branch: name, sample balance, GBP and inclusion flag → review → completion.
Statement branch: disabled file selection → explicit example extracted accounts → selection/matching/review. No file parsing, upload or extraction is performed.

Catalogue edits are local placeholders, not provider provisioning. Matching never overwrites balances or transactions. Confirming twice is guarded in memory. Reload or More → Reset sample data restores fixtures and catalogue. No real account numbers, passwords, access tokens or financial documents are collected.

Future integration boundaries are deliberately separate: institution/provider catalogue; provider authorisation adapter; return-state handling; account discovery; statement extraction adapter; owner-scoped account matching and transactional import. None is implemented by this UI-only copy. Do not connect the dead original endpoints or silently substitute fake success.

Recovered inspiration: institution picker/introduction/login layouts, OAuth matching and account-result states, account detail/edit layouts. Generic method choices and manual/review scaffolding are new placeholders for later work, not claimed recovered server behavior.

Syntax checked; no automated tests under the existing user pause. The actual finance app and database are separate.

## Catalogue / retail-credit accounts

The user clarified that “catalogue” means accounts like Very or JD Williams. Bankstart exposes that category separately. Example entries use generic icons and make no integration or eligibility claim. Account types include catalogue/retail credit, store card and other credit. Retail providers offer manual and statement-placeholder paths, not a claimed Open Banking integration. Manual fields include positive balance owed, limit, minimum-payment placeholder and optional due date. The balance owed becomes a negative liability in sample account totals; payment details are metadata, not an automatic calculation or transaction.
