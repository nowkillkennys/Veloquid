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

## Review and save

Discovery saves an encrypted review snapshot, not financial records. Select current/joint accounts and their pots; unknown products, deleted pots, unsupported currency and missing products remain visible for review. Map a parent before its pots. New records start at£0; matching an existing compatible owned account is explicit. Confirm that real records will share reports with any existing demo data.

Apply each retrieved **available** balance through its separate confirmation. It excludes pots; `total_balance` is never used as the parent amount. Applying a balance anchors existing balance-affecting ledger rows and records retrieval time. Pending card authorisations may already reduce that available amount. A regular pot is not described as an interest-bearing savings product.

Preview recent history (default30days;7or90days available). Dates use UTC. Review selected booked entries, especially pot/internal movements and spending-report exclusions. Pending/declined/ambiguous entries do not become booked ledger entries. Importing history has **no balance effect**. Repeated source IDs reconcile without duplicate posting; manual deletion is retained as a tombstone. Changed saved data invalidates a review. Preview expires after15minutes. No absence in a recent window is treated as a deletion.

Limits:100records/page,10pages/account,1000preview rows,1000combined saved source/ledger records,20mapping choices/command,200discovered choices,10retained provider identities and100retained attempts (expired attempts are reused). Narrow the date range when capacity is exceeded. Refresh/discovery are explicit; no polling or webhook receiver is added. Product coverage is whatever the direct API actually returns; Flex, separate savings products, APRs and interest capabilities are not invented.

Disconnect stops local reads/imports immediately. Unconfirmed provider logout is shown honestly; revoke Veloquid access in Monzo if needed. Saved accounts/history remain; no implicit deletion. An uncertain token exchange/refresh requires reauthorisation, rather than replaying a one-use credential. Reauthorising the same verified Monzo user reuses its encrypted connection, mappings and source history so deleted rows remain deleted and reconnects do not exhaust connection slots.

No bank password enters Veloquid, and no bank records go to Gemini automatically. The existing optional AI feature still needs its own displayed-summary consent. Automated checks use synthetic fixtures and the disposable project only; they must never mutate a real-data workspace.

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
