BEGIN;
CREATE TABLE planner_sets(user_id uuid PRIMARY KEY REFERENCES app_users(id),payload jsonb NOT NULL,version integer NOT NULL CHECK(version>0));
ALTER TABLE planner_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE planner_sets FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON planner_sets USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON planner_sets FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON planner_sets TO veloquid_finance;
COMMIT;
