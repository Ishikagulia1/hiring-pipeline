-- Scheduled interviews (needed for "interviews scheduled this week" on the dashboard).
CREATE TABLE interviews (
  id             SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id),
  scheduled_at   TIMESTAMPTZ NOT NULL,
  created_by     INTEGER NOT NULL REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX interviews_application_idx ON interviews (application_id);
CREATE INDEX interviews_scheduled_idx   ON interviews (scheduled_at);
