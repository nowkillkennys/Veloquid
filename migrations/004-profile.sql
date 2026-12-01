BEGIN;
CREATE TABLE profiles(user_id uuid PRIMARY KEY REFERENCES app_users(id),payload jsonb NOT NULL,version integer NOT NULL CHECK(version>0));
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON profiles USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON profiles FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON profiles TO veloquid_finance;
COMMIT;
