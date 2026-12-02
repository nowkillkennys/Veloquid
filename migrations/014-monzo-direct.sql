BEGIN;
CREATE TABLE monzo_states (
 user_id uuid NOT NULL REFERENCES app_users(id),
 id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('attempt','connection')),
 payload jsonb NOT NULL CHECK(octet_length(payload::text)<=3000000),
 version integer NOT NULL CHECK(version>0),
 PRIMARY KEY(user_id,id,kind)
);
ALTER TABLE monzo_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE monzo_states FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON monzo_states USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON monzo_states FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON monzo_states TO veloquid_finance;
COMMIT;
