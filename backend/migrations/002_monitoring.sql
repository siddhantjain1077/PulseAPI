-- Per-endpoint monitoring settings, richer incidents and indexes for history queries.
-- Additive only: the 1.x release keeps working against this schema.

ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS monitoring_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS check_interval_seconds INTEGER NOT NULL DEFAULT 60;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS timeout_ms INTEGER NOT NULL DEFAULT 10000;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS latency_threshold_ms INTEGER NULL;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS request_headers JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE endpoints ADD COLUMN IF NOT EXISTS request_body TEXT NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_alerts BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS public_status_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_seen_at TIMESTAMP NULL;

ALTER TABLE incidents ADD COLUMN IF NOT EXISTS severity VARCHAR(20) NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS status_code INTEGER NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS failed_checks INTEGER NOT NULL DEFAULT 0;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS last_failure_at TIMESTAMP NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS root_cause TEXT NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS resolution_notes TEXT NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS deduplicated BOOLEAN NOT NULL DEFAULT FALSE;

-- At most one open incident per endpoint. Limited to rows written by this release so that
-- duplicates left behind by 1.x cannot make the migration fail.
CREATE UNIQUE INDEX IF NOT EXISTS uq_incidents_one_open_per_endpoint
  ON incidents(endpoint_id) WHERE status = 'ONGOING' AND deduplicated;

CREATE TABLE IF NOT EXISTS incident_events (
  id SERIAL PRIMARY KEY,
  incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  event_type VARCHAR(30) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_incident_events_incident ON incident_events(incident_id, created_at);

ALTER TABLE api_logs ADD COLUMN IF NOT EXISTS incident_id INTEGER NULL
  REFERENCES incidents(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_api_logs_incident ON api_logs(incident_id) WHERE incident_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_api_logs_endpoint_time
  ON api_logs(endpoint_id, checked_at DESC) INCLUDE (status, status_code, response_time);
CREATE INDEX IF NOT EXISTS idx_incidents_endpoint_time ON incidents(endpoint_id, started_at DESC);
