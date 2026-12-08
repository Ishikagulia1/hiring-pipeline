-- A dismissal belongs to ONE stay in ONE stage, identified by stage_entered_at.
-- When the application advances, stage_entered_at changes, the old dismissal no longer matches,
-- and a new stalled alert can appear. Dismissals are therefore never "permanent".
CREATE TABLE alert_dismissals (
  application_id   INTEGER NOT NULL REFERENCES applications(id),
  stage_entered_at TIMESTAMPTZ NOT NULL,
  dismissed_by     INTEGER NOT NULL REFERENCES users(id),
  dismissed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, stage_entered_at)
);
