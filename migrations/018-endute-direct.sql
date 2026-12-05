-- Endute Connect direct connector. Additive only; independent of 011/012 (aggregators) and 014 (Monzo).
-- Sealed rows: payloads are AES-256-GCM envelopes bound to purpose/owner/resource/version (see lib/server/endute/storage.ts).
BEGIN;
-- One 'workspace' row per owner (connection snapshot, account mappings, sync checkpoints, source links, quarantine,
-- category mapping, settings, pending review) and one 'verify' row (latest webhook verification code, 1 h TTL).
CREATE TABLE endute_states (
 user_id uuid NOT NULL REFERENCES app_users(id),
 kind text NOT NULL CHECK(kind IN ('workspace','verify')),
 payload jsonb NOT NULL CHECK(octet_length(payload::text)<=3000000),
 version integer NOT NULL CHECK(version>0),
 PRIMARY KEY(user_id,kind)
);
-- Processed webhook envelope ids (dedupe). Ids are opaque and carry no financial data.
CREATE TABLE endute_webhook_events (
 user_id uuid NOT NULL REFERENCES app_users(id),
 event_id text NOT NULL CHECK(char_length(event_id)<=200),
 event_type text NOT NULL CHECK(char_length(event_type)<=100),
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,event_id)
);
-- Durable webhook job queue: persisted before the 2xx reply; done only after a successful refresh.
CREATE TABLE endute_jobs (
 user_id uuid NOT NULL REFERENCES app_users(id),
 id uuid NOT NULL,
 event_id text NOT NULL CHECK(char_length(event_id)<=200),
 kind text NOT NULL CHECK(kind IN ('refresh','status')),
 payload jsonb NOT NULL CHECK(octet_length(payload::text)<=65536),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','done','failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,id),
 UNIQUE(user_id,event_id,kind)
);
CREATE INDEX endute_jobs_due ON endute_jobs(user_id,status,next_attempt_at);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['endute_states','endute_webhook_events','endute_jobs'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY owner_only ON %I USING(user_id=nullif(current_setting(''app.user_id'',true),'''')::uuid) WITH CHECK(user_id=nullif(current_setting(''app.user_id'',true),'''')::uuid)',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON endute_states TO veloquid_finance;
GRANT SELECT,INSERT,UPDATE,DELETE ON endute_webhook_events, endute_jobs TO veloquid_finance;
COMMIT;
