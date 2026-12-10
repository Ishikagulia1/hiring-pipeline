# Decisions

> The first five are real design choices made while producing this code. Decision 2 was reversed *during design, before any code was written*
> (inside the AI-assisted session). If testing or deployment makes you reverse something else, add it with a **Later reversed:** line: that
> is more convincing evidence than this one. Be ready to explain every entry on the review call.

## Decision 1 - Keep `stage` when rejecting; store rejection as `rejected_at`

- **Chose:** `applications.stage` always holds the last real pipeline stage; rejection sets `rejected_at`. Reinstating clears it.
- **Rejected:** A `'rejected'` value in `stage` plus a `previous_stage` column.
- **Why:** The brief demands reinstatement to the *exact* stage. With the two-column design the previous stage can drift out of sync or be lost by a bug; with one column it cannot be lost. Cost: every "active" query must add `rejected_at IS NULL`, which I handle with a partial index and a derived `display_stage`.

## Decision 2 - Key alert dismissals on `stage_entered_at`, not on the stage name

- **Chose:** `alert_dismissals` UNIQUE (application_id, `stage_entered_at`). A dismissal suppresses only the stall episode that started at that moment.
- **Rejected:** Unique (application_id, stage), or a `dismissed` boolean on the application.
- **Why:** A boolean would suppress alerts forever, which the brief forbids. (application_id, stage) is nearly right but fails when a candidate is rejected and reinstated into the same stage: the second stall would stay hidden. Using the stage-entry timestamp makes every new episode (advance *or* reinstate) a fresh alert with no cleanup job.
- **Later reversed:** My first draft of this design used (application_id, stage). I changed it to `stage_entered_at` while reasoning through the reinstate case, before writing the schema. Reinstatement also resets `stage_entered_at` to now, so time spent rejected never counts as "stuck".

## Decision 3 - Compute stalled alerts at query time

- **Chose:** Alerts are a SQL query over `stage_entered_at < now() - 10 days` minus dismissed episodes.
- **Rejected:** A scheduled job that writes alert rows.
- **Why:** Free hosts sleep, so a scheduler would miss runs; stored alerts could disagree with the data. A query is always correct, and the partial index keeps it cheap. Cost: the badge count is a query on each navigation.

## Decision 4 - Database triggers for append-only history and the interviewer-role rule

- **Chose:** `forbid_modification()` triggers (UPDATE/DELETE/TRUNCATE) on `application_history` and `interview_feedback`; a role-check trigger on `application_interviewers`; RESTRICT foreign keys.
- **Rejected:** Relying on "no update route exists" alone; or revoking privileges from a separate DB role.
- **Why:** The brief asks for database-level protection. Triggers work on a single managed Supabase user with no extra setup. Limitation (documented in schema.md): the table owner could drop them; a separate low-privilege role is the stronger fix.

## Decision 5 - Raw SQL with `pg` instead of an ORM

- **Chose:** Hand-written parameterised SQL in services/controllers.
- **Rejected:** Prisma / Sequelize.
- **Why:** The list endpoint (dynamic filters, stage-rank sort, window counts), the dashboard aggregates and `FOR UPDATE` row locks are clearer and more controllable in SQL, and there is no generate/migrate toolchain to break on a free host. Cost: no compile-time schema checking, so column-name typos only surface at runtime.

## Decision 6 - Interviewers see only their own feedback

- **Chose:** In the timeline an interviewer sees stage events and *their own* feedback; recruiters see all feedback.
- **Rejected:** Showing every panelist's feedback to every panelist.
- **Why:** Independent feedback avoids anchoring on a colleague's verdict. The brief only requires interviewers to leave feedback, so this is a judgement call to confirm with the team.

## Decision 7 - Define "open application" as not rejected, not hired, on a non-archived opening

- **Chose:** The same definition for the "Active applications" card and the CSV snapshot.
- **Rejected:** Including hired candidates in the export.
- **Why:** One definition keeps the dashboard and the export consistent. If the team wants hires in the snapshot, change the one WHERE clause in `exportCsv`.
