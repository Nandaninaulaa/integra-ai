DO $$ BEGIN CREATE TYPE meeting_recurrence AS ENUM ('daily', 'weekly', 'biweekly', 'monthly'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE meeting_series_status AS ENUM ('active', 'cancelled', 'completed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE meeting_provisioning_status AS ENUM ('pending', 'provisioning', 'ready', 'failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS meeting_series (
  id text PRIMARY KEY, user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  agent_id text REFERENCES agents(id) ON DELETE SET NULL, name text NOT NULL, agenda text,
  recurrence meeting_recurrence NOT NULL, recurrence_day integer, starts_at timestamptz NOT NULL, timezone text NOT NULL,
  ends_at timestamptz, status meeting_series_status NOT NULL DEFAULT 'active',
  created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meeting_series_user_status_idx ON meeting_series(user_id, status);
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS series_id text REFERENCES meeting_series(id) ON DELETE SET NULL;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS occurrence_key text;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS original_occurrence_key text;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS occurrence_modified boolean NOT NULL DEFAULT false;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS provisioning_status meeting_provisioning_status NOT NULL DEFAULT 'pending';
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS database_provisioned boolean NOT NULL DEFAULT true;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS stream_provisioned boolean NOT NULL DEFAULT false;
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS webhook_provisioned boolean NOT NULL DEFAULT false;
DO $$ BEGIN
  ALTER TABLE meeting_series ADD CONSTRAINT meeting_series_recurrence_day_chk CHECK (recurrence_day IS NULL OR recurrence_day BETWEEN 1 AND 31);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE meeting_series ADD CONSTRAINT meeting_series_end_after_start_chk CHECK (ends_at IS NULL OR ends_at >= starts_at);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS meetings_series_occurrence_idx ON meetings(series_id, occurrence_key);
CREATE INDEX IF NOT EXISTS meetings_series_scheduled_idx ON meetings(series_id, scheduled_at);
