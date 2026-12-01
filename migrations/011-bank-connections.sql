BEGIN;
CREATE TABLE bank_authorisation_attempts (
  user_id uuid NOT NULL REFERENCES app_users(id),
  id uuid NOT NULL,
  payload jsonb NOT NULL CHECK(octet_length(payload::text) <= 100000),
  version integer NOT NULL CHECK(version > 0),
  PRIMARY KEY(user_id,id)
);
CREATE TABLE bank_connections (
  user_id uuid NOT NULL REFERENCES app_users(id),
  id uuid NOT NULL,
  payload jsonb NOT NULL CHECK(octet_length(payload::text) <= 100000),
  version integer NOT NULL CHECK(version > 0),
  PRIMARY KEY(user_id,id)
);
ALTER TABLE bank_authorisation_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_authorisation_attempts FORCE ROW LEVEL SECURITY;
ALTER TABLE bank_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_connections FORCE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON bank_authorisation_attempts
  USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid)
  WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
CREATE POLICY owner_only ON bank_connections
  USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid)
  WITH CHECK(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
REVOKE ALL ON bank_authorisation_attempts,bank_connections FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON bank_authorisation_attempts,bank_connections TO veloquid_finance;
COMMIT;
