BEGIN;
CREATE TABLE IF NOT EXISTS ai_usage(user_id uuid NOT NULL REFERENCES app_users(id),day date NOT NULL,attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 10),lease uuid,lease_until timestamptz,PRIMARY KEY(user_id,day),CHECK((lease IS NULL)=(lease_until IS NULL)));
ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_only ON ai_usage;
CREATE POLICY owner_only ON ai_usage USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid) WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON ai_usage FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON ai_usage TO veloquid_finance;
COMMIT;
