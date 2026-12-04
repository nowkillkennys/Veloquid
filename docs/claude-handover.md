# Claude handover — 2 December 2026

Work in `/Users/daniel/veloquid`. Read `CLAUDE.md` first. The complete Veloquid UI is the chosen app UI; preserve all desktop/mobile screens and flows.

## Completed today

- Monzo direct private OAuth and automatic same-browser return, preserving the signed-in workspace.
- Combined reviewed import of current accounts/pots, available balances and booked transactions; repeat refresh deduplicates records.
- Account-detail Refresh and Manage/reconnect controls connected. Optional automatic refresh runs about every 15 minutes only while visible/signed in, pauses on conflicts, and does not extend idle sessions. No closed-app scheduler or public webhook.
- Friendly current-account and pot movement labels using exact known pot IDs plus their parent account. Existing custom names/report decisions preserved; new known pot movements default to excluded from spending reports.
- Owner-encrypted merchant auto-tag rules, management UI under Tags → Automatic tagging rules, and merchant shortcut from transaction details. Future imports apply rules; explicit backfill affects eligible uncategorised entries only. Manual choices, transfers and known pot movements are protected.
- User confirmed National Lottery → Gambling. After encrypted backup and deployment, the normal workspace action activated the rule and tagged **16 eligible existing transactions**. The user's reported 76 was not treated as a verified matching count. Do not overwrite remaining manually classified records.

## Current state

Normal app: `http://127.0.0.1:13032`; reference-only snapshot: port 13031. Normal app deployed and healthy. Gemini and Monzo private overrides preserved. Aggregator release latch remains false; migrations 011/012 remain unapplied, independent Monzo migration 014 already applied.

Saved records now contain real Monzo data: never reset them or use them for mutation tests. Private `.local` credentials/keys must never be inspected, printed or committed. No automatic financial data disclosure to Gemini.

## Verification and limits

Before the user's latest stop-testing instruction: 308/308 disposable tests passed, desktop/phone journeys included 76 synthetic auto-tag entries and 118 routes, encrypted restore/RLS and extractor isolation passed. Review fixes covered manual-entry protection and cross-owner draft clearing. Disposable resources cleaned up. User now says **SKIP TESTS FOR NOW**; do not run more until requested.

See `docs/verification-results.md`, `docs/auto-tagging.md`, `docs/monzo-direct.md`, and `docs/financial-assistant.md` for details. Tests/build evidence is not a security certification.

## Git and next steps

Branch `feat/bank-provider-foundation`. Implementation commit `12f2fa3`; this handover is committed afterward. User supplied `https://github.com/nowkillkennys/Veloquid.git`; configured as `origin`. Publishing the committed handover and app to `main` in that previously empty repository. Local development branch remains `feat/bank-provider-foundation`.

User should refresh the app and review the labels/rule. If reported National Lottery entries remain uncategorised, inspect merchant-name variants read-only before proposing additional rules; preserve deliberate tags. Continue only the next work the user requests, without rebuilding the chosen UI.

## Update — 2 December 2026 (afternoon)

- Dashboard: 38 legacy Monzo pot movements excluded from reports via `scripts/exclude-existing-pot-movements.mjs --confirmed` after backup (Nov spending £1,923.15 → £1,288.39). New tags (any screen) are added to Dashboard Options automatically; Gambling predates this and needs ticking once by the user.
- Automation chunks deployed and pushed to main: Monzo categories tag new imports (explicit "Categorise existing entries from Monzo" for saved rows); one-tap starter UK merchant rules (rule limit 150); Sort uncategorised screen (`#quicktag`); rule suggestion banner after manual tagging. See docs/auto-tagging.md.
- Monzo docs reviewed: no documented counterparty/payee name on list transactions (merchant expansion documented only on single retrieve), webhooks need a public URL (not configured), 90-day limit after 5 minutes post-auth.
- Tests still skipped at the user's request; only type checks/syntax checks ran. User has not yet pressed "Categorise existing entries from Monzo" or "Add starter rules".
- Later the same afternoon (all deployed after backups and pushed): pots grouped under the parent with total, “Pot” type labels, relative times; uncategorised pot movements show category “Pot transfer”; pot detail “Pot activity” (by exact pot ID); Planner → Suggested uses a local recurring-payment detector; rename rules (“Show as”) for bank references, including “Who is this?” on Sort uncategorised; “Tag as Income” for regular incoming payments; dashboard Tidy up card. Disposable suite passed 308/308 at 61665c4; re-run requested at 197bbed.
- Final state 2 Dec (14:20): Monzo payee names applied (17 entries; rent = HARLOW DISTRICT COUNCIL, weekly £20 paid from Rent pot, already in planner by the user). Rules saved via the app after backups: Aqua → "Aqua credit card repayment" / Debt repayment; DWP EESA → "DWP ESA" / Income; DWP UC → "DWP Universal Credit" / Income; Seccl → "Monzo ISA (round-ups)" / Savings & investments, not spending. Gambling ticked in Dashboard Options; November spending £1,368.04 with no uncategorised outgoings. User wants the DWP ESA fortnightly suggestion left visible in Planner → Suggested (do not add it as a prediction). One personal payment remains uncategorised by choice.
- 15:00: Add account simplified to one screen (ui/add-account.js) and Monzo screen reduced to status + Sync now + More options with guided approval polling; CLAUDE.md now permits user-approved UI simplification. Refunds net against category spending; Monzo top-ups excluded; payee names; rename and not-spending rules. Auto-sync and backfill stay opt-in (CLAUDE.md). Enable Banking docs show 30 EEA markets and no UK; its bank list (GET /aspsps) needs app credentials. Pending user choice: build unified bank search with Live/Statement-or-manual labels now, or after a UK provider is chosen. Disposable suite 308/308 at 77e5fbf.
- 15:07: Add account has “Find your bank” search (Monzo Live first; others Statement or manual; picking pre-fills manual form). Auto-sync defaults on (user-approved; CLAUDE.md updated). Enable Banking: user says UK access is by arrangement and has emailed them (pending). Webhooks planned for the future “gizmo” server deployment. Suite 308/308 at 7e215c9.

## Resume point — gizmo hosting (2 Dec 2026, ~15:40)

- Demo restored on gizmo VM 121 (`veloquid@192.168.1.158`, IP reserved); counts/schema/RLS identical to the Mac; Monzo **off** on the VM (only one instance may use the Monzo token). Mac remains the live Monzo copy. Reach VM copy via `ssh -N -L 13034:127.0.0.1:13032 veloquid@192.168.1.158` → http://localhost:13034.
- VM firewall `veloquid-firewall.service` allows port 13032 only from cloudflared LXC 116 (192.168.1.90 — user asked to reserve it).
- Webhook endpoint `/api/monzo/webhook/<secret>` committed (secret via `MONZO_WEBHOOK_SECRET` in VM `.local/compose.env`; unset = 404). Not yet deployed to the VM.
- Cloudflare: claude.ai connector “cloudflare” is connected (restart needed to load tools). Hostname chosen: **veloquid.hibbard3d.uk** → `http://192.168.1.158:13032` on the existing token-managed tunnel; add Access app (user's email, one-time PIN) plus a bypass for `/api/monzo/webhook/*`. Show the user the exact changes first.
- **Done 2 Dec (Cloudflare, via connector, user-approved):** reusable policies "Veloquid owner" (Allow, user's email, 24h) and "Veloquid Monzo webhook bypass"; Access apps "Veloquid" (veloquid.hibbard3d.uk, one-time PIN only) and "Veloquid Monzo webhook" (`/api/monzo/webhook/*`, Bypass). Gizmo tunnel ingress (v75): the pre-existing unprotected `veloquid.hibbard3d.co.uk` route renamed to `veloquid.hibbard3d.uk` → `http://192.168.1.158:13032`; proxied CNAME added in hibbard3d.uk; the .co.uk CNAME deleted. Verified: main hostname 302 → hibbard3d.cloudflareaccess.com login; webhook path bypasses Access (502 until cut-over makes the origin reachable).
- Then cut-over (confirm first): stop Mac app + final backup → restore on VM → VM `.local/compose.host.yml` origin `https://veloquid.hibbard3d.uk` and ingress `ports: !override ["13032:8080"]` → copy Monzo client config, update its redirect URI, generate webhook secret (never print) → user updates the Monzo portal redirect and approves in the app → register webhook with Monzo (`POST /webhooks`, user's go-ahead).

## Cut-over to gizmo — done 2 Dec 2026 (~16:30, user said "do it all")

- Mac app and database **stopped** (data volume intact) after a final encrypted backup `veloquid-2026-12-02T16-28-12-791Z.pg.aesgcm`. Do not restart the Mac stack with Monzo enabled: the VM is now the only Monzo instance.
- VM: data/command/backup key fingerprints confirmed identical to the Mac; older 15:18 VM copy replaced (its backup file kept) by restoring the final backup (1 user, 6 accounts, 1 ledger, 14 tables). Code shipped by `git archive` (see `~/veloquid/.source-commit`).
- VM `.local/compose.host.yml`: origin `https://veloquid.hibbard3d.uk`; ingress `0.0.0.0:13032:8080` (IPv4 only, because the `VELOQUID` iptables chain covers IPv4; only 192.168.1.90 accepted). Monzo client config copied with redirect `https://veloquid.hibbard3d.uk/api/monzo/callback`; `MONZO_WEBHOOK_SECRET` generated in VM `compose.env` (never printed). `monzo-deployment.mjs enable` ran (backup taken; 014 already present). AI/Gemini is **not** enabled on the VM.
- Verified: public URL 302 → Access login; webhook path bypasses Access and the app returns 404 for a wrong secret; LAN connections from the Mac to :13032 are dropped.
- User actions outstanding: update the Monzo developer-portal redirect URI to the HTTPS callback (needed for any future re-authorisation), sign in via the one-time PIN, check sync works, then press Monzo → More options → **Turn on instant updates** to register the webhook.
- 22:43: Monzo webhook verified end to end (user's transfer → 5 deliveries, all 200). ~22:50: AI/Gemini enabled on the VM at user request (`.local/gemini.key` copied unprinted, `ai-deployment.mjs enable` after backup; per-request consent unchanged). Fixed one-screen Add account saving credit card/loan balances as plus balances (df930a6, deployed). The user had already corrected their Capital One card by hand; it was left as is.

## Resume point — UI redesign (3 Dec 2026, end of session)

- Branch `feat/ui-redesign` (draft PR #2), worktree `.claude/worktrees/cloudflare-access-handover`. Spec: `docs/superpowers/specs/2026-12-03-ui-redesign-design.md`. Plans per stage in `docs/superpowers/plans/2026-12-03-ui-redesign-stage-*.md`.
- Deployed on gizmo (after backups): stage 0 (shell: pill + peeks, rail, ☰, Midnight neon, light/dark), stage 1 (Home: balance after bills, payday, spending, bills, tidy-up), stage 2a (Accounts overview + live peeks; background-header fix for idle sessions; Back/account-detail fix), stage 2b (card/loan rates & fees with Edit rates sheet). Suite 310/310 at the 2b code.
- User decisions recorded in memory: automatic AI incl. PDFs with an off switch; tests may use saved demo data (backup first); Hide balances dropped; app always opens on Home; real bank logos OK.
- Also deployed 3 Dec (later): stage 3 Spending screen (month switcher, category bars, day-grouped list with filters, classic escape hatch for add/import/transfer/bulk-tag), stage 3b Account details (React detail, Edit account sheet sending only changed fields, Remove dialog, rates card, Monzo card, pot activity), legacy dark-mode text colour hotfix. User decision: replace ALL old screens (no interim reskin).
- Also deployed: stage 3c Transaction details (view, Change tag, Edit sheet with dirty fields, Remove incl. both transfer sides, Paid from pot, merchant-rule shortcut). Browser check skipped for 3c (budget); suite 310/310.
- Next: Add account rebuild, Budgets / Spend report / Sort uncategorised, then stage 4 Bills (planner/predictions, payday setting, debt planner using saved rates/fees), stage 5 AI (Ask, insights, sort helper, outgoings, PDF reading incl. rate extraction, money profile, what-if), stage 6 cleanup. Workflow: write the stage plan, subagent-driven build with reviews, suite + disposable browser check, backup + deploy. User is budget-conscious: prefer Sonnet/Haiku reviewers, run tests once per stage.
- User still to do: enter Capital One rates (Purchases/Cash/BT 30.34%, cash fee 3% min £3, non-sterling 2.75% fee-only) via Accounts → Edit rates; compare Home "Spending this month" with the old Spend report.
Browser check 3c done: view, change tag, edit amount (tag kept), remove → Spending OK; found stale data after classic add (fix in 3d).
- Stage 3d deployed (2026-12-04): React Add account (#bankstart: Find your bank, Monzo live → #monzodirect, statement import, manual form with "Amount owed" for debts, opens new account's details). Data freshness both ways: React screens reload after legacy screens; legacy bridge (`veloquidLedgerRefresh`) refreshes when moving onto a legacy screen. Browser-checked: Capital One £250 owed → −£250.00; classic add transaction sees React-created account; new Spending shows classic-added transaction. Suite 310/310.
- Next: Budgets / Spend report / Sort uncategorised, then stage 4 Bills (incl. manual payday), 5 AI, 6 cleanup.
- Stage 3e deployed (2026-12-04): React Budgets (#budgets: cards with spent/left/%, all-budgets total, Add/Edit/Remove, Change period, Example budgets → #budgetoptions, tag chips → Spending filtered, Details → legacy #budgetdetail?budget=<uuid>). Browser-checked: £100 Groceries budget + £42.50 spend = 42%; edit to £120; remove keeps others; Details works for fresh and existing budgets (shell refreshes legacy data before opening a legacy detail route).
- Note: tests/browser-journeys.mjs `details` journey still uses legacy selectors for accounts/transactions rows ([data-account-details], [data-tx-detail]) — those screens are React now; update when that journey is next run (it is not part of `pnpm test`).
- Next: Spend report (#reports) + Sort uncategorised (#quicktag) = stage 3f; then stage 4 Bills (incl. manual payday), 5 AI, 6 cleanup.
- Stage 3f deployed (2026-12-04): React Spend report (#reports: In vs Out / Categories / Merchant spend / Merchant frequency, period select saved to preferences via read-modify-write, refunds netted like Home, per-entry "not in reports" honoured incl. pots) and Sort uncategorised (#quicktag: merchant groups, tag + "Always" rule via tag-rules API with applyExisting, eligibility re-checked before tagging). Browser-checked: report In £1,000 / Out £49.80 matches Home; imported COSTA rows tagged Eating out + rule saved; manual Uncategorised choices untouched.
- Known differences: report opens on current month (legacy viewMonth not used); rule-suggestion banner only on legacy screens.
- Next: stage 4 Bills (planner, suggestions, insights/debt planner incl. manual payday + saved rates/fees), 5 AI, 6 cleanup.
