# PWA and push notifications

Push is **optional**. It is configured only when the `compose.push.yml` override is applied (via `.local/push-enabled.json`). Without it the app works as before, Settings → Notifications shows "not set up" and nothing is sent.

## What it adds
- **PWA**: `public/manifest.webmanifest` (standalone, start `/accounts#dashboard`), icons in `public/icons` (rendered by `scripts/make-icons.mjs` from `public/assets/veloquid.svg`), iOS meta tags, and `public/sw.js`.
- **Service worker**: caches only `/offline.html` and one icon. It never caches pages, API responses or financial data; navigations are network-first and fall back to the offline page only when the network fails. It shows `push` notifications and, on tap, opens `/accounts` at a whitelisted hash (`#dashboard #transactions #budgets #planner #accounts`). Registered by the signed-in page only. It is same-origin, so it works behind Cloudflare Access (the manifest link uses `crossorigin="use-credentials"` for the same reason).
- **Web Push server** (`web-push` 3.6.7): payloads are encrypted per RFC 8291; the push service sees only ciphertext plus that a message was sent and when.
- **Storage** (`migrations/017-push-subscriptions.sql`): `push_subscriptions` (endpoint and keys sealed with AES-256-GCM, context `veloquid:push-subscription:v1:<owner>:<id>:1`; endpoint HMAC for uniqueness; created/last success/failure count; RLS owner-only; max 10 devices) and `push_sent` (idempotency keys, pruned after 60 days). Missing tables are treated as "not set up".
- **Endpoints** (`POST /api/push/subscribe|unsubscribe|test`, `GET /api/push/status`): signed-in, owner header, exact-origin JSON, strict zod. Endpoints must be https on `web.push.apple.com`, `fcm.googleapis.com`, `updates.push.services.mozilla.com` or `*.notify.windows.com`. 404/410 from a push service deletes the subscription; 20 consecutive other failures also do.
- **VAPID**: public key from `VELOQUID_VAPID_PUBLIC_KEY`; private key only from `/run/secrets/vapid_private_key` (mounted from `.local/vapid.key`, mode 0600, owned by the app user), never logged or returned. Subject is `VELOQUID_VAPID_SUBJECT` or the app's HTTPS origin.

## What is sent (no browser session needed)
Payload = title, body, route, tag. No account numbers. Several new transactions in one refresh become one "N new transactions". Preferences: master `notifications`; `billReminders` (bills and payday); optional `pushTypes {transactions,bills,payday,budgets}` (default on) and `pushHideAmounts` (transactions say "New transaction"; bills/budgets omit amounts).
1. New Monzo transaction: after the webhook-triggered or browser refresh imports it. The first check only records existing transactions, so enabling push never replays history.
2. Bill due tomorrow and 3. payday tomorrow: an in-process check at most hourly (`instrumentation.ts`, first run 2 minutes after start), sent in UK daytime (09:00 to 20:59), once per item per day via `push_sent`.
4. Budget over its limit: once per budget per period, after a refresh or the hourly check.
Background checks never touch or extend sessions.
Transaction alerts show the merchant or payee name and amount, bill alerts the bill name, and budget alerts the budget name, unless "Hide amounts and names" is on, in which case alerts are generic ("New transaction", "A bill is due tomorrow", "A budget is over its limit") and carry no names or amounts in the payload either.
"Sign out all devices" and password change delete every push subscription for the owner (single-device sign-out does not); devices must be re-enabled afterwards. The VAPID subject must be an https:// URL or mailto: address, otherwise push reports not configured (the loopback http demo origin therefore needs `VELOQUID_VAPID_SUBJECT`).

## Deploy order (gizmo; each step needs your approval)
1. `node scripts/backup.mjs`.
2. Apply the migration: `docker compose --env-file .local/compose.env -f compose.yml exec -T db psql -U postgres -d veloquid -v ON_ERROR_STOP=1 < migrations/017-push-subscriptions.sql`.
3. On the server: `node scripts/push-setup.mjs` (creates `.local/vapid.key`, `.local/vapid.pub`, `.local/push-enabled.json`; never prints the private key; refuses to overwrite; never regenerate once devices subscribed).
4. `node scripts/monzo-deployment.mjs deploy` (preserves the AI and Monzo overrides and adds `compose.push.yml`). `scripts/ai-deployment.mjs` also preserves the push override.
5. On iPhone: open https://veloquid.hibbard3d.uk in Safari, Share → Add to Home Screen, open the Home Screen app, Settings → Notifications → Enable notifications on this device, then Send a test notification.
Rollback: delete `.local/push-enabled.json` and redeploy; the tables stay harmlessly.

## Limits
No closed-app scheduler beyond the app's own process; if the app container is down nothing is sent. Notification delivery by Apple/Google is best-effort. iOS needs 16.4+ and a Home Screen install.
