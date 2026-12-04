-- Stage 5a: automatic AI features share the daily allowance, raised from 10 to 40 attempts per owner per UTC day.
-- Idempotent. Until applied, the old CHECK (1..10) still stops attempts 11+ and the app reports the allowance as used.
BEGIN;
ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_attempts_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_attempts_check CHECK(attempts BETWEEN 1 AND 40);
COMMIT;
