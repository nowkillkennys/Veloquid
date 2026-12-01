BEGIN;
GRANT UPDATE(password_hash) ON app_users TO veloquid_auth;
COMMIT;
