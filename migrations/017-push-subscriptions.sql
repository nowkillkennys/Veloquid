-- Web Push: owner-scoped device subscriptions and a sent-notification ledger. Additive; apply BEFORE deploying
-- the app version that uses it (the app treats missing tables as "push not set up").
BEGIN;
CREATE TABLE push_subscriptions (
 user_id uuid NOT NULL REFERENCES app_users(id),
 id uuid NOT NULL,
 endpoint_hash text NOT NULL CHECK(endpoint_hash ~ '^[a-f0-9]{64}$'),
 -- AES-256-GCM envelope of {endpoint,p256dh,auth}; the endpoint is a capability URL and is never stored in clear.
 payload jsonb NOT NULL CHECK(octet_length(payload::text)<=4096),
 created_at timestamptz NOT NULL DEFAULT now(),
 last_success_at timestamptz,
 failure_count integer NOT NULL DEFAULT 0 CHECK(failure_count>=0),
 PRIMARY KEY(user_id,id),
 UNIQUE(user_id,endpoint_hash)
);
CREATE TABLE push_sent (
 user_id uuid NOT NULL REFERENCES app_users(id),
 key text NOT NULL CHECK(char_length(key)<=200),
 sent_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,key)
);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE push_sent ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_sent FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON push_subscriptions USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
CREATE POLICY owner_only ON push_sent USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON push_subscriptions,push_sent FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON push_subscriptions,push_sent TO veloquid_finance;
COMMIT;
