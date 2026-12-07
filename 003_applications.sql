CREATE TABLE applications (
  id                  SERIAL PRIMARY KEY,
  job_opening_id      INTEGER NOT NULL REFERENCES job_openings(id),
  candidate_name      TEXT NOT NULL,
  email               TEXT NOT NULL,
  source              TEXT NOT NULL,
  notes               TEXT NOT NULL DEFAULT '',
  stage               TEXT NOT NULL DEFAULT 'applied'
                      CHECK (stage IN ('applied', 'screening', 'interview', 'offer', 'hired', 'rejected')),
  -- Remembers where a rejected application came from, so reinstating restores the exact stage.
  rejected_from_stage TEXT
                      CHECK (rejected_from_stage IN ('applied', 'screening', 'interview', 'offer', 'hired')),
  -- When the application entered its current stage (used for stalled alerts on Day 3).
  stage_entered_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by          INTEGER NOT NULL REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- rejected_from_stage must be set exactly when the application is rejected.
  CONSTRAINT rejected_stage_consistent
    CHECK ((stage = 'rejected') = (rejected_from_stage IS NOT NULL))
);

CREATE INDEX applications_job_idx   ON applications (job_opening_id);
CREATE INDEX applications_stage_idx ON applications (stage);

-- One live (non-rejected) application per email per opening. A rejected candidate may re-apply.
CREATE UNIQUE INDEX applications_one_active_per_email_idx
  ON applications (job_opening_id, lower(email))
  WHERE stage <> 'rejected';
