CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('recruiter', 'interviewer')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Emails are unique regardless of upper/lower case.
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));
