# Veloquid connection status

The complete chosen desktop/phone UI runs behind sign-in at port 13032. It uses a compatibility renderer generated from reference-ui; the screen-by-screen React rewrite is still future work. Keep the full UI and flows during that work. The separate port 13031 site is the unchanged reference snapshot.

| Area | Implemented connection |
| --- | --- |
| Sign-in / account controls | Local Argon2id login, expiring/revocable sessions, sign-out, current-password-verified password changes that revoke every session |
| Accounts / retail credit | Encrypted saved accounts, signed liability display, provider/type labels, limits/payment/due metadata, inclusion settings, version checks and batch add/edit/remove |
| Transactions | Encrypted saved entries, manual posting or history-only entries, edits/deletion with atomic balance reversals, bulk tags and paired internal transfers |
| Dashboard / Quick View / reports | Saved transactions, selectable report months and periods, actual category totals, recorded six-month means, budget progress and untagged counts; internal/report-excluded movements omitted |
| Balance history | Latest recorded aggregate balance per UTC day on account/ledger mutations; no invented older history |
| Custom tags | Saved names/colours/icons/parents; uniqueness/cycle validation; stable IDs in transactions and budgets; deletion moves transactions to Uncategorised and detaches budgets/preferences atomically |
| Budgets | Saved targets, tracked tags, period settings and presets; gross outgoing spend in anchored weekly/four-weekly/monthly periods; incoming refunds reported separately |
| Planner | Saved finite series, scoped edits/deletes, paid markers, account selection and a calculated 30-day projection; overdue predictions counted on day one; no actual payments or interest estimation |
| Recurring bills | Subscription destination lists saved recurring planner series and opens the existing add/edit flow |
| Profile / preferences | Encrypted saved optional answers, privacy/layout, launch view, dashboard filters, report settings, in-app reminder switches, communication preferences, local feedback draft and custom institution directory |
| Statements | Local bounded text-PDF extraction, reviewed closing figures/history, optional balance rebasing with later posted entries, and reviewed CSV history import without balance posting |

## Explicit boundaries

- No live bank feed, OAuth provider, external AI, email delivery or push delivery is configured. Bank hand-off/discovery screens remain labelled previews. In-app reminders use saved predictions; saved communication preferences do not send messages.
- PDF transaction tables are not automatically interpreted. Review extracted text, then enter/paste CSV rows and confirm the selected history. Image-only/scanned and encrypted PDFs are unsupported. High-confidence balance candidates still require human review.
- Parser outputs for APR/interest observations are not an automatic interest, amortisation or reconciliation engine. Saving a reviewed statement does not post fees or payments automatically. Reviewed closing-date records persist separately from current balances; applying an anchor is explicit.
- Transfers record both ledger sides and change recorded balances, not bank balances. To change a paired transfer, delete the pair and recreate it. Imported internal movements can be marked excluded from reports.
- All current data is demo data, but the connected app no longer presents seeded transactions as saved activity. Presets and suggestion/connection examples remain explicitly identified.

## Integrity and operational status

Owner-scoped forced RLS, versioned AES-256-GCM payloads, optimistic versions, idempotent command receipts and bounded same-origin writes are used throughout. Account/ledger/planner commands acquire the owner account lock; operations touching tag/budget/ledger/preferences data also acquire the planning lock in that order. Tag-only operations take the planning lock and never wait for the account lock.

Account deletion retains transactions and predictions unassigned, and reviewed statements as history. Statement rebasing is optional, rejects older anchors when a newer applied anchor exists, treats the selected date as end-of-day, and adds only later balance-posted entries. Changed manual account balances anchor the posted entries already present. Metadata-only edits preserve anchors. Statement anchors exclude entries dated on/before their closing date from later balance deltas, so editing/deleting already included history does not count it twice.

Limits: 25 custom tags, 20 budgets, 240 predictions (24 per new series), 1,000 transactions, 200 imported rows per batch, 50 custom institutions and 1,000 reviewed statements. Use exact server-side pennies; display charts are derived from those records.

Migrations 001–010 are applied to this local Veloquid database. The previous app/database is untouched. Before future migrations, create an encrypted backup and review which migrations are unapplied; Docker init scripts only run automatically for a new volume.

Build/type/syntax checks and container health are the permitted verification while tests are paused. Runtime financial/password/PDF journeys and calculation tests have not been run. Resume verification, security review, backup restore rehearsals and deployment/key-management checks before real-data or public release. Application AES and an isolated PDF worker do not establish certification or encrypted host volumes.

Provider decision remains open: the old code contained Enable Banking, but its current official coverage lists EEA countries and omits the UK. Do not register/activate it for UK feeds without confirmation. Prepared sandbox signing material is unused. Stripe Financial Connections currently covers US/Canadian accounts, not UK accounts. TrueLayer Data API v3 documents UK support and is a candidate requiring coverage/access/cost checks before selection. API app registration and owner-bound consent orchestration are not active. Gemini stays disabled under the user’s free-only condition and current UK-facing API requirements. See docs/provider-setup.md for checked sources and setup boundaries.

## Disabled bank-provider foundation (2026-12-01)

Shared Plaid/Enable Banking adapter contracts and authenticated, owner-checked `/api/banking/status` are prepared. The production UI bridge reports both providers disabled and all five target institutions (Monzo UK, Barclays UK, Revolut UK, Capital One UK, Aqua/NewDay) as coverage unconfirmed. Existing published-coverage evidence is not production approval. Legacy provider-success simulations cannot save accounts through the bank-feed flow; manual entry and statement imports remain available.

No provider SDK/client, external request, accepting OAuth callback, encrypted connection records, durable jobs or live transaction synchronisation is implemented in this phase. Existing callback still fails closed. Next phase needs provider transports and encrypted authorisation/connection lifecycle storage; mapping/reconciliation and durable syncing follow. No credentials or paid services were activated.

## Encrypted bank lifecycle storage (2026-12-01)

Source now includes validated ten-minute authorisation attempts, owner/resource/version-bound AES-256-GCM connection records, one-time state verification and version/generation-checked lifecycle transitions. Public connection views explicitly omit tokens, session IDs, state and external identifiers. A separate owner advisory-lock namespace serialises capacity checks and local attempt completion; completion must run inside the authenticated `forOwner` transaction. Limits are 100 retained attempts and 50 retained connections per owner, with no automatic record deletion.

Migration `011-bank-connections.sql` is **unapplied**. No new records, provider codes, tokens or live connections were created. No route invokes the repository; callback still rejects authorisation codes and provider status remains disabled. Lifecycle saves currently accept only validated transitions and reject metadata/secret replacements; verified reconnect/consent/sync operations require a subsequent service. Local attempt completion does not solve uncertainty from a remote token exchange. Remote revocation must be confirmed by that future service before it records disconnected.

`createAttempt` reads only an exact trusted server redirect configuration (`VELOQUID_PLAID_REDIRECT_URI` or `VELOQUID_ENABLE_BANKING_REDIRECT_URI`); neither is configured here. No API client, key migration, external network call or paid activation was added. Before eventual schema application, take an encrypted backup and resume role/ownership/rollback verification. Do not deploy this as functioning bank connectivity.
