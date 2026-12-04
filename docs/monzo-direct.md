# Monzo direct personal connection

Veloquid supports your own Monzo developer client, separately from Plaid/Enable Banking. Those aggregator gates remain closed. There are no payment, transfer, pot-deposit or withdrawal operations. The personal Developer API is not a public-app banking licence.

## Setup

1. Deploy the completed routes disabled: `node scripts/monzo-deployment.mjs deploy`. This preserves any existing AI override.
2. In Manage OAuth Clients create a **confidential/server-side** client named **Veloquid**, with redirect URI **`http://127.0.0.1:13032/api/monzo/callback`**. If the portal refuses loopback HTTP, stop and agree an HTTPS deployment; do not introduce a public tunnel automatically.
3. Choose a local workspace. A separate workspace for real records is recommended because the existing records are demo data. The connector never resets them. Provisioning a new workspace remains a separate local operator action.
4. In your own terminal, from `/Users/daniel/veloquid`, run `node scripts/configure-monzo.mjs`. It asks for confidential-client confirmation, an existing Veloquid username, client ID and secret with echo disabled. Nothing secret belongs in chat or command arguments. It refuses an existing file rather than overwriting it.
5. The file `.local/monzo-client.json` is0600 under a0700 directory. Do not inspect/print it; only the setup/server processes should internally use it. A client is bound to one local owner because Monzo permits only one active access token per client/user.
6. Run `node scripts/monzo-deployment.mjs enable`. It takes an encrypted backup, applies **014 only**, and mounts credentials/egress into the app only. It preserves the existing AI override and never enables aggregators. Use `disable` to remove the runtime mount/egress; saved mappings remain protected. Disconnect in the app before disabling if you want to remove linked local accounts.
7. Open the signed-in app → Add account → **Monzo — direct API**, then authorise. Sign in/approve with Monzo on your own device. The public return bridge automatically opens the signed-in account screen and finishes the OAuth return once. A Continue link remains as a fallback. Check app approval, then deliberately discover accounts. If the original sign-in is missing, the login screen explains how to restart safely; a different login cannot finish the old attempt.

## Combined import and refresh

After app approval, choose the current/joint accounts and their pots. Existing links—including links created earlier at£0—can be included. Select **Review accounts, balances and transactions**, inspect the summary and report exclusions, then **Confirm and import everything**. One atomic command saves mappings, retrieved available balances and selected booked history. No intermediate zero-balance account is exposed. Pending/declined/unclear rows are not posted as booked history; history itself has no balance effect. Available main balance excludes pots, so every penny is counted once. A normal pot is not assumed to earn interest.

Existing demo records are retained and may share reports with real records. Matching an existing compatible owned account is explicit. Account/ledger/session/version changes invalidate a review rather than overwriting it. Repeated source IDs reconcile without duplication; manual deletion remains a source tombstone and report exclusions/notes/tags are preserved. Unselected new booked rows are remembered as deliberately skipped.

After confirmation, **Refresh linked accounts** and **Refresh account** in account details update approved balances/history together. **Manage / reconnect Monzo** replaces the extracted credentials control; no Monzo password is collected. Manual accounts show their connection status honestly.

Automatic refresh is **off until explicitly selected** in the combined review or enabled later. It runs approximately every15minutes while Veloquid is open, visible and signed in, with a60-second due check and server cooldown across tabs. It does not run when the app is closed or extend the idle session. You can turn it off during an in-flight read; that read cannot then commit an automatic financial update. Manual refresh is also throttled against repeated clicks.

Monzo's published reference describes transaction webhooks and429 backoff, but no recommended polling interval. Fifteen minutes is a conservative choice for this local app, not a Monzo requirement. A webhook would require a callback reachable by Monzo; no public tunnel or webhook receiver has been added. Provider errors back off for30minutes; permission problems and conflicting manual edits request attention. Previously reviewed classifications remain; new movements without reliable merchant evidence require combined review instead of guessing they are spending or internal pot transfers. See [Monzo documentation](https://docs.monzo.com/#webhooks).

Limits remain100records/page,10pages/account,1000preview rows,1000combined saved source/ledger records,20account choices/commit,200discovered choices and10retained provider identities. Recent history defaults30days, with7or90days available. A cap/failure aborts the whole operation and asks for a narrower range; absence in a recent window never means deletion.

Disconnect immediately stops local reads/imports. Unconfirmed provider logout stays visible; saved accounts/history remain. Same-identity reauthorisation preserves source history and mappings, but new sync permission must be confirmed. No bank records go to Gemini automatically. Automated verification uses synthetic fixtures and the disposable database only.

## Verification commands

`node scripts/verify.mjs` exercises the disposable database, encrypted restore and extractor isolation. `tests/monzo-strict-browser.mjs` additionally verifies actual cross-site Strict-cookie behaviour with fake local origins; supply PLAYWRIGHT_MODULE and CHROME_PATH for the local browser runtime. The `monzo` journey in `tests/browser-journeys.mjs` exercises desktop/phone UI with intercepted synthetic Monzo responses, never a live bank.

References: [Monzo developer documentation](https://docs.monzo.com/), including authentication, refreshing access, pots, balances and pagination. Build/test evidence is not security certification; operational TLS, key recovery/rotation and public-release review remain separate.

## Implementation decisions

- Retained the user-selected Veloquid feature checkout rather than creating another working folder. A different checkout would require moving the local changes; no main merge or remote push was requested for this task.
- Skill bookkeeping uses the compatible system Git via PATH; the installed alternate Git reports a CPU incompatibility. Product/runtime configuration was unaffected.
- One private Monzo client is bound to one selected workspace because the provider permits one active token per client/user. Multiple independent workspaces would need a different ownership/client design.
- Transaction normalisation requires the requested account context to reject cross-account contamination; callers must supply it.
- Already-completed full-suite evidence was recorded directly rather than rerunning the same checks through the skill wrapper. Exact commands/counts are recorded in verification-results.md.
- Encrypted callback transport has its own tested module; this adds a module without granting callback ownership authority.
- Account mapping and history use one action-discriminated import endpoint; balances remain a separate command. Encrypted sources store the reconciliation engine’s full contract rather than a preliminary hash-only shape. No normal-data schema conversion was needed.
- The active UI bridge loads after the existing manual institution flow, preserving those handlers; this adds one ordered script.

The independent review’s important findings were reproduced and fixed; there are no deferred review findings. Live activation remains dependent on private setup and user approval.

## Account and pot display (2 December 2026)

Linked pots show the type “Pot”, are listed directly under their parent account in their original order, and the parent shows a combined total “With N pots: £X in total”. Refresh and balance times are shown as relative times (“5 min ago”) instead of raw timestamps. Source-backed pot movements that are still Uncategorised get the client-side category “Pot transfer”, so they no longer appear under the Uncategorised filter, spending chart or budgets; a pot movement the user tags keeps that tag. Report inclusion still follows the saved exclusion flag.

Pot detail pages show read-only “Pot activity” derived from the parent current account's source-backed pot movements. The read-only presentation adds `bankMovement.potAccountId` by exact Monzo pot ID → local mapping (never stored, never name-matched), so renamed pots still match and nothing posts twice.

## Payee names

Monzo responses for bank transfers include a `counterparty` object with the recipient's `name` in practice, although the public API reference does not document it. Veloquid reads `counterparty.name` defensively (optional; ignored when absent or malformed; never stored in reconciliation sources). New imported entries whose description is still the raw bank reference take the payee name before merchant rules run, so rules can match the payee. Existing entries are renamed only via the explicit “Categorise existing entries from Monzo” action, and only while they still show the original description. Merchant expansion (`expand[]=merchant`) is documented only for single-transaction retrieval and is not used.

## Refunds and top-ups

Positive entries in a spending category (not Income, Uncategorised or Pot transfer) are treated as refunds and reduce that category's spending in the dashboard chart, budgets, monthly averages and category reports, instead of being ignored. Documented Monzo top-ups (`is_load: true`, positive amount) are imported as excluded from reports, because they move the user's own money in; existing saved top-ups change only through the explicit “Categorise existing entries from Monzo” action.

## Community research (2 December 2026)

Public Monzo Community threads and open-source clients (not official docs) report: re-approval roughly every 90 days (calls then fail with `forbidden.insufficient_permissions`/`verification_required` — surfaced in the app as a re-approve prompt); `counterparty` {name, sort_code, account_number, user_id}; pot transfers carrying `metadata.pot_account_id` and/or `scheme: uk_retail_pot` (the latter an official Monzo Open Banking code); investment/ISA pots absent from `/pots`; custom categories as `category_<id>`; `categories` maps for splits; no published rate-limit numbers (back off on 429); list ordering reports conflict (Veloquid fails safe if not ascending). Veloquid's pot detection (exact pot ID in description under the correct parent account) matched all observed pot movements and round-ups in the saved data; scheme/metadata signals are not relied on until verified against a real response.

## Simplified screens (user-approved 2026-12-02)

Add account is one screen (`ui/add-account.js`): Monzo status/connect, statement import, an inline manual-account form (saved through the existing `accounts.create` command), and a link to the full institution catalogue. Both Monzo tiles open Monzo direct. The Monzo screen shows last sync, auto-sync state and **Sync now**; review/import, categorise-and-name, auto-sync toggle and disconnect sit under “More options”. During connect, the page checks in-app approval automatically (every 5 s, up to ~3 min), then loads and previews account choices; the single import confirmation remains manual. Auto-sync is a visible checkbox that defaults to on for new imports (user-approved 2026-12-02); categorise/name existing entries stays opt-in. Linked account pages show **Sync now**.

Add account starts with **Find your bank**: a search over the institution catalogue (including custom entries) showing how each bank can be added today — Monzo “Live” (direct API), others “Statement or manual”. Picking a non-live bank pre-fills the manual form; picking Monzo opens the Monzo screen. `capability()` in `ui/add-account.js` is the single place to switch a bank to Live once an approved Open Banking provider's server-side bank list is available (Enable Banking UK access is pending the provider's reply).

## Webhooks (hosted demo)

`POST /api/monzo/webhook/<secret>` accepts Monzo's unsigned `transaction.created`/`transaction.updated` deliveries. The secret path segment comes from `MONZO_WEBHOOK_SECRET` in the private `.local/compose.env` (32–128 URL-safe characters; unset = endpoint returns 404). A delivery is only a hint: nothing from the payload is stored; the matching connection (by `data.account_id` among its synced accounts) gets a normal authenticated refresh that honours auto-sync, paused states and the 30-second minimum, but not the 15-minute schedule. Behind Cloudflare Access, only `/api/monzo/webhook/*` bypasses Access. Registering the webhook with Monzo (`POST /webhooks`) is a write to the user's Monzo account and needs the user's go-ahead. The user registers it from Monzo → More options → **Turn on instant updates** (`POST /api/monzo/notifications`, signed-in and owner-checked, outside the Access-bypassed path). It needs the HTTPS origin and webhook secret, lists existing webhooks per linked auto-synced current account (`GET /webhooks`) and only adds the secret URL where it is missing. The secret URL is never returned to the browser.
