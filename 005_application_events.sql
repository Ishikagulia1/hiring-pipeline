-- The timeline. Append-only: a trigger refuses every UPDATE, DELETE and TRUNCATE.
CREATE TABLE application_events (
  id             SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id),
  event_type     TEXT NOT NULL
                 CHECK (event_type IN ('created', 'stage_changed', 'rejected', 'reinstated', 'feedback')),
  from_stage     TEXT,
  to_stage       TEXT,
  actor_id       INTEGER NOT NULL REFERENCES users(id),
  comment        TEXT,                      -- feedback text or rejection reason
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX application_events_app_idx ON application_events (application_id, created_at);

CREATE FUNCTION application_events_block_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'application_events is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER application_events_no_update_delete
  BEFORE UPDATE OR DELETE ON application_events
  FOR EACH ROW EXECUTE FUNCTION application_events_block_changes();

CREATE TRIGGER application_events_no_truncate
  BEFORE TRUNCATE ON application_events
  FOR EACH STATEMENT EXECUTE FUNCTION application_events_block_changes();
