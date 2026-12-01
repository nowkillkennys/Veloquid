BEGIN;
CREATE TABLE tag_sets(user_id uuid PRIMARY KEY REFERENCES app_users(id),payload jsonb NOT NULL,version integer NOT NULL CHECK(version>0));
ALTER TABLE tag_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE tag_sets FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON tag_sets USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON tag_sets FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON tag_sets TO veloquid_finance;
COMMIT;
