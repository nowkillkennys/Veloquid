# Veloquid connection status

The desktop/phone UI runs behind sign-in at port 13032 as a React app (shadcn/Tailwind). The legacy compatibility renderer, its bridge scripts and the static reference snapshot (former port 13031) were removed on 2026-12-04; there is no generated `public/ui` or `prepare-ui` step any more. Keep every flow when changing screens.

| Area | Implemented connection |
| --- | --- |
| Sign-in / account controls | Local Argon2id login, expiring/revocable sessions, sign-out, current-password-verified password changes that revoke every session |
| Accounts / retail credit | Encrypted saved accounts, signed liability display, provider/type labels, limits/payment/due metadata, inclusion settings, version checks and batch add/edit/remove |
| Transactions | Encrypted saved entries, manual posting or history-only entries, edits/deletion with atomic balance reversals, bulk tags and paired internal transfers |
| Dashboard / Quick View / reports | Saved transactions, selectable report months and periods, actual category totals, budget progress and untagged counts (the six-month mean and bars moved from Home to the Spend report in the 2026-12-05 tidy redesign, stated as "£X a month on average over six months"; the day-by-day chart and its insights also moved there from Transactions); internal/report-excluded movements omitted |
| Balance history | Latest recorded aggregate balance per UTC day on account/ledger mutations; no invented older history |
| Custom tags | Saved names/colours/icons/parents; uniqueness/cycle validation; stable IDs in transactions and budgets; deletion moves transactions to Uncategorised and detaches budgets/preferences atomically |
| Budgets | Saved targets, tracked tags, period settings and presets; outgoing spend in anchored weekly/four-weekly/monthly periods, net of refunds (positive entries in a tracked spending tag) |
| Planner | Saved finite series, scoped edits/deletes, paid markers, account selection and a calculated 30-day projection; overdue predictions counted on day one; no actual payments or interest estimation |
| Recurring bills | Subscription destination lists saved recurring planner series and opens the existing add/edit flow |
| Profile / preferences | Encrypted saved optional answers, privacy/layout, launch view, dashboard filters, report settings, in-app reminder switches, communication preferences, local feedback draft and custom institution directory |
| Statements | Local bounded text-PDF extraction, reviewed closing figures/history, optional balance rebasing with later posted entries, and reviewed CSV history import without balance posting |

## Explicit boundaries

- No live bank feed, OAuth provider, external AI, email delivery or push delivery is configured. Bank setup/management code is present behind a closed release latch; no live provider is active. In-app reminders use saved predictions; saved communication preferences do not send messages.
- PDF transaction tables are not automatically interpreted. Review extracted text, then enter/paste CSV rows and confirm the selected history. Image-only/scanned and encrypted PDFs are unsupported. High-confidence balance candidates still require human review.
- Parser outputs for APR/interest observations are not an automatic interest, amortisation or reconciliation engine. Saving a reviewed statement does not post fees or payments automatically. Reviewed closing-date records persist separately from current balances; applying an anchor is explicit.
- Transfers record both ledger sides and change recorded balances, not bank balances. To change a paired transfer, delete the pair and recreate it. Imported internal movements can be marked excluded from reports.
- All current data is demo data, but the connected app no longer presents seeded transactions as saved activity. Presets and suggestion/connection examples remain explicitly identified.

## Integrity and operational status

Owner-scoped forced RLS, versioned AES-256-GCM payloads, optimistic versions, idempotent command receipts and bounded same-origin writes are used throughout. Account/ledger/planner commands acquire the owner account lock; operations touching tag/budget/ledger/preferences data also acquire the planning lock in that order. Tag-only operations take the planning lock and never wait for the account lock.

Account deletion retains transactions and predictions unassigned, and reviewed statements as history. Statement rebasing is optional, rejects older anchors when a newer applied anchor exists, treats the selected date as end-of-day, and adds only later balance-posted entries. Changed manual account balances anchor the posted entries already present. Metadata-only edits preserve anchors. Statement anchors exclude entries dated on/before their closing date from later balance deltas, so editing/deleting already included history does not count it twice.

Limits: 25 custom tags, 20 budgets, 240 predictions (24 per new series), 1,000 transactions, 200 imported rows per batch, 50 custom institutions and 1,000 reviewed statements. Use exact server-side pennies; display charts are derived from those records.

Migrations 001–010 are applied to this local Veloquid database. The previous app/database is untouched. Before future migrations, create an encrypted backup and review which migrations are unapplied; Docker init scripts only run automatically for a new volume.

Verification resumed on2026-12-01. Automated logic/database/HTTP checks and representative synthetic browser journeys run in a disposable environment; see docs/verification-results.md for actual coverage. Provider access, backup restore rehearsals, full UI/accessibility, security review and deployment/key-management checks remain before real-data/public release. Application AES and an isolated PDF worker do not establish certification or encrypted host volumes.

Provider decision remains open: the old code contained Enable Banking, but its current official coverage lists EEA countries and omits the UK. Do not register/activate it for UK feeds without confirmation. Prepared sandbox signing material is unused. Stripe Financial Connections currently covers US/Canadian accounts, not UK accounts. TrueLayer Data API v3 documents UK support and is a candidate requiring coverage/access/cost checks before selection. API app registration and owner-bound consent orchestration are not active. Gemini stays disabled under the user’s free-only condition and current UK-facing API requirements. See docs/provider-setup.md for checked sources and setup boundaries.

## Redesign divergences (Home screen)

- Home spending ignores the legacy includeCredits option; the card shows spending only (refund credits within selected categories still net off, and the total is the sum of positive categories, as in the legacy pie).
- Balance After Bills excludes all pots (only included, top-level current accounts).
- Home always shows the current calendar month, not the saved viewMonth.
- Overdue unpaid outgoings (date before today) are included in Next bills and Balance After Bills.
- The app always opens on Home; the Quick View launch preference no longer applies (still saved, checkbox hidden).

## Prepared bank connections (2026-12-01)

Plaid Hosted Link and Enable Banking redirect/session adapters, encrypted lifecycle/runtime storage, account mapping, conservative history reconciliation, reviewed balance application, consent metadata, durable jobs and optional internal polling worker are implemented in source. The existing full UI contains disabled setup and management screens. No SDK dependency was added; documented REST operations are used. See docs/provider-setup.md for exact scope and known limits.

The release latch is false; migrations011/012 remain unapplied, no credentials are configured, no provider API calls or account consents occurred. Existing app data is unchanged. Representative synthetic tests and runtime journeys now run in isolation; they do not verify live provider behavior or establish certification. Provider replies, credentials, reviewed deployment configuration, resumed verification and schema application are required before activation. The optional worker/edge override is not running; no public webhook receiver is configured. Bank records have strict capacity limits and ambiguous references fail for review rather than silently merging.

## Card & loan rates and fees (stage 2b, 2026-12-03)

- Debt accounts (credit card, catalogue, loan, mortgage) can store up to 6 rate lines inside the encrypted account payload: kind (purchase, cash, balance_transfer, money_transfer, other), APR in basis points (2 dp; a third decimal is accepted only when it is 0), optional promotional rate + end date, optional fee in basis points with an optional minimum in pence, optional label. "Other" lines may be fee-only (e.g. non-sterling 2.75%) and then need a label.
- `account.update` / `accounts.create` accept `rates` and `ratesSource`. Omitted `rates` keep the saved rates (so legacy edits never wipe them); `rates: []` clears them; `ratesConfirmedAt` is set by the server. `ratesSource` is only applied together with non-empty `rates`. Non-debt accounts reject rates; changing an account to a non-debt kind drops them.
- The idempotency fingerprint now includes the rates input, so a save that was pending in a browser during the deploy may return 409 on retry (fail-safe, no duplicate write).

## Classic views removed (stage 6e-1)
- The classic Transactions view and its escape hatch are gone. Add transaction, Transfer and multi-select bulk "Tag selected" now live in the React Spending screen. The `viewMonth` preference is no longer written and nothing reads it.
- The legacy add-account wizard hashes (`#addaccount`, `#bankpreview`, `#accounttype`, `#connectionmethod`, `#bankpermissions`, `#bankhandoff`, `#bankreturn`, `#bankdiscovery`, `#bankmatching`, `#bankmanual`, `#bankreview`, `#bankcomplete`, `#catalogentry`) redirect to `#bankstart`. The gated provider-setup steps (permissions, hand-off, return, discovery, matching) stay unreachable while `BANKING_RELEASE_READY` is false.
- `#budgetoptions`, `#presetbudgets` and `#budgetsettings` redirect to `#budgets`; budget details are the React `#budgetdetail?budget=<uuid>` screen.
