-- Opt-in "Keep me signed in on this device": additive, default false (existing sessions keep 30-minute idle).
-- Apply BEFORE deploying the app version that reads/writes this column. Old app code keeps working after it.
ALTER TABLE app_sessions ADD COLUMN IF NOT EXISTS remember boolean NOT NULL DEFAULT false;
