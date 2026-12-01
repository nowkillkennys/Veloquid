# Veloquid UI foundation

Veloquid is the user's chosen desktop/phone UI foundation for a personal-finance app. It contains the full browsable screen set and offline sample flows; backend integration remains separate work.

## Run locally

    python3 -m http.server 13031 --bind 127.0.0.1 --directory /Users/daniel/veloquid

Desktop: http://127.0.0.1:13031/?view=desktop#dashboard

The Desktop/Phone switch retains in-memory changes. Reload/reset restores sample data. No external dependencies, remote fonts, analytics or original services are used.

## Assets and assistant handover

All extracted PNG/WebP artwork has been removed and replaced with 34 locally authored SVGs. `assets/` is allowed project source for UI integration, not an off-limits directory. Institution tiles use generic building/name identifiers, not official bank-logo artwork.

Read CLAUDE.md, ASSET-PROVENANCE.md and ASSET-MANIFEST.json before relying on earlier claims about extracted assets. Historical Android layout references explain how the screen structure was studied; they do not describe the current graphics. Do not restore extracted images from the original download.

## Screens and flows

Dashboard pie/list views, Quick View, account list/details/editing, bank/provider selection, catalogue/retail-credit accounts, manual account creation, placeholder provider return/discovery/matching/review, transaction details/filtering/batch tags, custom tags/icon/colour selection, budgets/details/presets/period preferences, reports and period groupings, planner predictions/series/paid status/account inclusion, profile wizard, settings, onboarding and help.

Catalogue/retail credit means accounts such as the user's Very and JD Williams examples, distinct from a bank/provider directory. Retail balances are negative liabilities in the sample model. Limits/minimum payments/due dates are entered metadata, not interest or repayment calculations.

Login, recovery, feedback, provider authorisation and import screens explicitly remain disabled or local previews. They do not collect credentials, send messages, read statements or connect banks.

## Integration boundary

Use the complete UI as the foundation, porting its components into the target framework and connecting them to authenticated owner-scoped data and commands. Preserve the existing finance backend's financial consistency, sessions, migrations, idempotency and version guards. Do not use this template's synthetic balances or in-memory storage as a production ledger.

Charts remain illustrative. Reports total dated sample records and do not invent annual history. Account balances are sample snapshots. Budget-period controls are settings previews. Planner generation is bounded to 24 sample occurrences; paid toggles do not post financial transactions. All changes reset on reload.

See BANK-FLOW.md and SCREEN-COVERAGE.md for details. The working app and its database are separate and were not modified by the asset replacement.

## Verification

JavaScript syntax and asset references checked; rendered preview inspected. Automated tests remain paused by user instruction. No production-readiness or legal-clearance certification is claimed.
