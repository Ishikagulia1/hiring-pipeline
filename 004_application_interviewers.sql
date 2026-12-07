-- Many-to-many: an application has many interviewers, an interviewer sits on many applications.
CREATE TABLE application_interviewers (
  application_id INTEGER NOT NULL REFERENCES applications(id),
  user_id        INTEGER NOT NULL REFERENCES users(id),
  assigned_by    INTEGER NOT NULL REFERENCES users(id),
  assigned_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, user_id)
);

CREATE INDEX application_interviewers_user_idx ON application_interviewers (user_id);
