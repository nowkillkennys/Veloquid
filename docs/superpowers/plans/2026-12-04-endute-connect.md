# Endute Connect — research and implementation plan

> Status: PLAN ONLY (2026-12-04). Nothing built, no Endute account, key or connection created. Veloquid remains a demo.
> Research sources (read 2026-12-04, read-only): endute.com/connect, /connect/docs (quickstart, authentication, pagination-and-errors, endpoints, bank-sync, data-freshness, webhooks, reconsent), /pricing, /coverage, /frequently-asked-questions, /terms-of-use, /privacy-policy, /security, and the OpenAPI schema https://api.endute.com/v1/openapi.json (3.0.3, "Endute Connect API" 1.0).

## 1. What Endute Connect is (facts that shape the design)

| Area | Finding |
|---|---|
| Operator / regulation | Elision Ltd (No. 16544567) t/a Endute; UK account information via **Finexer Ltd (FCA FRN 925695)**, Elision as agent (security page also cites FRN 1058465). Verify on the FCA register before going live. |
| Permitted use | **Personal use, your own accounts only** (Terms 17.2) — matches Veloquid. Keys/data must not be shared. |
| Cost | £3.99/month for the first 5 connected accounts (+£0.50 each), or £39.90/year (+£5 each). Sandbox free. Export endpoint: 4 downloads/day. |
| Coverage | "110+ UK institutions" (user confirmed the banks they need are listed); credit cards appear as `account_type: credit_card`. |
| API shape | **Read-only** REST, base `https://api.endute.com/v1`, GET/HEAD only. Auth: `Authorization: Bearer edk_<8>_<43>` (one personal key reads *all* your accounts; no scopes, no OAuth, no per-user tokens). Keys are created in the portal (connect.endute.com), shown once, revoked instantly; rotate = create new → switch → revoke. |
| Linking banks | **Only in Endute's portal** ("Link a bank" → bank → bank's own consent screen). No API to create/delete connections, list institutions, pass a redirect URI or receive a callback. Reconnect is also portal-only. |
| Endpoints we need | `GET /v1/accounts` (array: id uuid, institution, name, masked_identifier, account_type current/savings/credit_card/cash/loan/investment, currency, status, sandbox, last_synced_at, oldest_booking_date, transaction_count, consent_renewal_due, available_history_days); `GET /v1/accounts/{id}/balances` (single object; `balance` decimal string up to **4 dp**; credit cards **negative = owed**; cached, never live); `GET /v1/accounts/{account_id}/transactions?from&to&include_pending&cursor` → `{next, previous, results}` (100/page fixed, newest first, `next` absolute URL); `GET /v1/connections` (id, institution, status, expires_at, sandbox). Investment endpoints exist but are out of scope. |
| Transactions | `id` uuid (**dedupe key**), booking_date, value_date, `amount` decimal string 2 dp **signed, negative = money out**, currency, description (raw), counterparty (nullable), `enrichment` {merchant_name, category (e.g. "Groceries", "Income"), brand_domain, confidence 0–1, source inferred/rule/curated/bank}, `pending` (pending rows only on the first page, a snapshot to *replace* each read), optional bank codes (MCC, end_to_end_id, mandate_id…). Duplicates may be served; banks deliver late → re-read a window and dedupe on `id`. |
| Freshness | Scheduled sync by Endute: ~every 2 h at best, ~4×/day for many banks. **No on-demand refresh.** History up to 730 days (often 90 under PSD2): `available_history_days` / `oldest_booking_date`. |
| Consent | UK 90-day reconfirmation (often renewable in the portal without bank sign-in; warnings ~10 days ahead by email/portal). Connection statuses: linked, initiated, awaiting_auth, rejected, suspended, expired, error. Suspended/expired = data still served, syncing stops. |
| Webhooks | Registered in the portal (≤3 endpoints, HTTPS 443, public, **no redirects**, valid cert). Events: `account.transactions.available`, `account.pending_transactions.available`, `account.balance.updated`, `connection.status.changed`, `webhook.verify` (8-char code to enter in the portal, 1 h), `webhook.test`. Envelope {id, type, created_at, api_version, data} — **no financial data**. Headers `Endute-Webhook-Id`, `Endute-Webhook-Timestamp`, `Endute-Webhook-Signature: v1=<hex>` = HMAC-SHA256(secret `whsec_…`, "{timestamp}.{raw body}"); reject > 5 min old; source IP 91.99.147.11; retries 1 m → 24 h; 20 failures disable the endpoint. |
| Errors / limits | `{"error":{"code","message"}}`; 401 not_authenticated / invalid_api_key / user_inactive; 403 subscription_lapsed / demo_account / connect_not_available; 404 not_found (also for foreign ids); 429 throttled + Retry-After. **120 req/min per key, 50,000/day.** |
| Data handling | Endute's primary hosting Germany (pages also say EU/US — inconsistent); logs 120 days; consent records + 90 days. |
| Schema caveats | Docs say several fields can be null where the schema says required/non-null (Connection.expires_at, Balance.balance/fetched_at). Parse leniently. |

## 2. Design decision: an "Endute direct" connector modelled on Monzo direct

Endute is a **personal read-only key + portal-linked banks**, not an OAuth aggregator. The dormant aggregator framework (`lib/server/banking/*`, migrations 011/012, `BANKING_RELEASE_READY`) assumes per-connection OAuth/redirect consent hosted by us — none of which exists here. Therefore:

- Build Endute as a **separate direct connector** alongside Monzo direct (same proven patterns: private secret file, owner-bound, discovery → **one combined review** → approved mappings → refresh, webhook-as-hint → authenticated refresh, conflicts pause).
- **Leave 011/012 unapplied and the banking latch closed.** Plaid/Enable Banking code stays dormant; CLAUDE.md is updated to record Endute as the selected UK bank-feed provider.
- **Monzo stays on Monzo direct.** If the user also links Monzo in Endute, discovery flags it ("already connected directly") and defaults to **skip** to avoid double counting.

## 3. Components

1. **Secrets & setup** — `scripts/endute-setup.mjs` (run on the server in the user's own terminal): prompts for the API key with hidden input (user never pastes it in chat), validates the `edk_` format, writes `.local/endute.key` (0600, O_EXCL/O_NOFOLLOW, never printed), optionally the webhook secret `.local/endute-webhook.key`, and `.local/endute-enabled.json`; makes one test call (`GET /v1/connections`) and prints only counts/status. `compose.endute.yml` mounts both as `/run/secrets/*` (read-only) and adds an egress network; `scripts/monzo-deployment.mjs` preserves the override like AI/push. App reads the key exactly like the Gemini/VAPID keys (owner/UID/mode checks, no logging).
2. **Client** `lib/server/endute/client.ts` — Bearer auth, 15 s timeout, Retry-After on 429 (bounded), error-code mapping (lapsed subscription → clear status, not a crash), cursor pagination that only follows `next` URLs on `api.endute.com` (SSRF guard), page cap per account per run, tolerant zod schemas (nullable mismatches), decimal strings → integer pence (transactions 2 dp exact; balances 4 dp → round half-up to pence with a provenance note).
3. **Storage** — `migrations/018-endute-direct.sql` (owner-scoped, RLS, sealed rows with purpose/owner context, like 014): connection snapshot, account mappings (Endute account id ↔ Veloquid account id, kind, include history from), sync state (last window read, last balance), seen-transaction source links (Endute `id` → ledger row), pending snapshot, processed webhook ids (dedupe), latest webhook verification code (1 h TTL).
4. **Discovery & combined review** (`/api/endute/discover`, `/api/endute/combined`, `/api/endute/confirm`) — list connections + accounts (+ current balance); flag sandbox (`sandbox: true` never mixes with real data by default), already-linked Monzo, suspended/expired; user chooses per account: create new Veloquid account / match existing compatible account / skip; history start (default: from `oldest_booking_date`, capped); **one explicit confirmation** shows accounts, opening balances, counts and conflicts before anything is saved (CLAUDE.md review gate). Credit cards: Endute negative balance (owed) → Veloquid stored owed convention via existing account commands.
5. **Import & refresh** (`lib/server/endute/sync.ts`) — routine refresh reads an overlapping window (last 10 days) with `include_pending=false`; **weekly full reconciliation** re-reads everything Endute still serves (dedupe makes it cheap) to catch late bookings and corrections; first import reads full history; dedupe on Endute `id`; **invalid rows are never silently dropped** — the run is marked *incomplete*, shown in the UI with the count and reason, and the account's sync checkpoint and balance are NOT advanced until a clean run (rows that fail validation are kept in a quarantine list for review); idempotent receipts; account-then-planning locks; never touch manual edits/tags (existing source-link rules); payee from `enrichment.merchant_name` → `counterparty` → description; Endute category → Veloquid tag only for **new imports** and only when no merchant auto-tag rule matches (CLAUDE.md auto-tag precedence), via a small editable mapping (Groceries→Groceries, Income→Income, …; unknown → Uncategorised). **Transfer rules (explicit):** (a) money moved between two of your linked accounts (opposite amounts, same value within ±3 days, counterparty/reference matching where available) becomes one transfer pair — excluded from spending and income; (b) paying a credit card from a current account is a transfer (the card's purchases are already counted as spending, so the repayment is not); (c) card interest, fees and charges count as costs (Bills/fees), not transfers; (d) partial, ambiguous or one-sided matches are never auto-paired — they are flagged for review; (e) existing manual transfer decisions and Monzo pot rules are preserved. Balances refreshed from `/balances` (cached by Endute) with `fetched_at` shown as "as of".
6. **Pending** — held only as a short-lived cache (replaced on every read, never written to the ledger or history), shown read-only in Spending as "Pending (from Endute)" (decision to confirm).
7. **Triggers** — (a) **webhook (durable)**: `POST /api/endute/webhook` verifies the HMAC over the raw body, 5-min window, constant-time compare, dedupes envelope `id`, **persists a queued job before answering 2xx**, and the job is marked done only after the named account(s) refresh succeeds (bounded retries with backoff; the 2-h poll is the backstop); `webhook.verify` stores the code so Settings can show it for the user to type into the portal; `connection.status.changed` updates status. (b) **server-side poll** every 2 h as a safety net (decision below). (c) **Manual "Sync now"** (just re-reads; Endute has no live refresh — copy says "fetches the latest data Endute has").
8. **Reconsent & status** — Bank connections screen + account detail show status, `last_synced_at`, and "Renew access in Endute by <consent_renewal_due>" with a link to connect.endute.com; push notification 7 days and 1 day before (new push type `bankConsent`); suspended/expired → banner, refresh paused, data kept.
9. **UI** — Bank connections: Endute card (configured?, connections, accounts, last sync, renewal dates, webhook status + verification code, "Link a bank in Endute" link, "Review accounts & import", "Sync now", auto-refresh toggle, Disconnect = stop local reads/imports, keep history; revocation happens in Endute's portal). Add account "Find your bank": only banks **actually linked in your Endute account** (from `/v1/connections` institution names) show "Live via Endute" — never assumed from Endute's marketing coverage; Monzo stays "Live (direct)". Security status page lists Endute.
10. **AI & push** — Endute-imported data is ordinary saved data: local reports use it; AI uses it only under the user's existing automatic-AI decision (2026-12-03/04, CLAUDE.md) — i.e. only while the Automatic AI switch is on, and the switch stops all sending. Push "new transactions" covers Endute imports via the existing notify pipeline.
11. **Cloudflare** — webhook path needs an **Access bypass for `/api/endute/webhook` only** + a WAF rule allowing only 91.99.147.11 to that path (no 302s or Endute disables the endpoint after 20 failures). Monzo's webhook path already has a bypass; extend the same way.
12. **Docs** — `docs/endute-direct.md`; CLAUDE.md banking paragraph updated (Endute selected for UK feeds; aggregator latch stays closed; Endute key never inspected/printed).

## 4. Phases

| Phase | Work | Needs from the user |
|---|---|---|
| E0 | This plan approved; decisions in §6 answered. | Approve. |
| E1 | Client, schemas, decimal/pagination/error handling, signature verification — unit tests with recorded **synthetic** fixtures shaped from the OpenAPI schema (no network). | — |
| E2 | Migration 018, storage, discovery, combined review, import/refresh, UI, setup script + compose override. Disposable-stack tests with a fake Endute server. | — |
| E3 | **Sandbox run in a separate workspace**: user creates a free Endute account, provisions "Endute Sandbox Bank", creates an API key and runs `endute-setup.mjs` (key never in chat). Sandbox data is imported only into a **separate test user/workspace or a disposable stack** — never the real workspace. | Create account + sandbox + key; approve backup → 018 → deploy. |
| E4 | **Webhooks**: Cloudflare Access bypass + IP rule for the webhook path; user registers the URL in the portal, we show the verify code, test event. | Approve Cloudflare change; register URL. |
| E5 | **Real banks**: user subscribes (£3.99/mo), links their banks in the portal; we review & import (combined review). Remove/hide sandbox data. | Subscribe, link banks, confirm the combined review. |

Each phase: plan → build (subagents) → tests → Opus review (security/data) → browser check → backup → deploy, as for the redesign.

## 5. Risks & mitigations

- **One key reads everything** → mounted secret, never logged/returned; rotation documented; disconnect deletes the local key file via the setup script.
- **Provider schema drift / nullable mismatches** → lenient parsing of nullable fields; rows that still fail are quarantined, the run is marked incomplete and checkpoints/balances don't advance (no silent gaps).
- **Duplicates / late bookings / corrections** → dedupe on Endute `id`; overlapping 10-day refresh + weekly full reconciliation.
- **Double counting** (Monzo direct + Endute Monzo; transfers between linked accounts) → skip-by-default + existing reconciliation.
- **Credit-card sign** → explicit mapping test (Endute −£250 owed → Veloquid card owing £250).
- **4 dp balances** → round to pence with provenance.
- **Subscription lapse (403 subscription_lapsed)** → status "Endute subscription lapsed — data kept, syncing paused", no retries storm.
- **Rate limits** → per-run page caps, Retry-After, 2-h poll, webhook-scoped refreshes (well under 120/min, 50k/day).
- **Webhook exposure** → HMAC + timestamp + IP allow-list + dedupe; payloads carry no financial data.
- **Regulatory** → confirm Finexer FRN 925695 on the FCA register before E5.

## 6. Decisions needed from the user

1. **Closed-app syncing**: allow a server-side poll every ~2 h even when the app is closed, as a backstop to Endute webhooks (Monzo direct already refreshes server-side from its webhooks when the app is closed; its in-app 15-min check is the backup)? *Recommend: yes.*
2. **Pending transactions**: show read-only (not saved) — or ignore? *Recommend: show read-only.*
3. **Endute categories**: use them for new imports when no merchant rule matches — or always import as Uncategorised and use the sort helper? *Recommend: use them (editable mapping).*
4. **Monzo in Endute**: keep Monzo on the direct connection and skip Endute's Monzo by default? *Recommend: yes.*
5. **Billing**: monthly (£3.99) or annual (£39.90) — decide after the sandbox proves useful; doesn't block development.

## 7. Review notes (2026-12-04)
An external review (ChatGPT, relayed by the user) was assessed. Adopted: no silent row drops (incomplete runs + quarantine, checkpoints held), weekly full reconciliation, explicit transfer rules, sandbox in a separate workspace, durable webhook jobs, confirmed-only "Live via Endute" labels, pending wording, Monzo-refresh wording, billing deferred. Not adopted: "per-request AI consent" — superseded by the user's automatic-AI decision (2026-12-03/04) recorded in CLAUDE.md; the Automatic AI switch remains the control.

## 8. Decisions (2026-12-04, controller after review; user asked "have a think")
1. Closed-app poll: YES — every 2 h, linked accounts only, paused while a run is incomplete or a connection is suspended/expired/lapsed (< 100 calls/day). Needed before webhooks exist (E4).
2. Pending transactions: DEFERRED — not in the first build (Monzo direct shows none; avoids double counting across totals/budgets/AI/push/chart). Revisit for all providers once real data flows.
3. Endute categories: opt-in tick in the combined review ("Use Endute's categories for new transactions", default on); applied only to new imports, only when no merchant rule matches, and only when enrichment.source is rule/curated/bank or confidence ≥ 0.8; otherwise Uncategorised. Editable mapping.
4. Skip accounts already connected directly: Monzo by institution name plus masked-identifier match as a second check; default skip in the review.
5. Billing: deferred until the sandbox proves useful.
