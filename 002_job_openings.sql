CREATE TABLE job_openings (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  department  TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  archived_at TIMESTAMPTZ,                       -- NULL = not archived
  created_by  INTEGER NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
