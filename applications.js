const express = require('express');
const db = require('../db');
const { asyncHandler, requireRole } = require('../middleware/auth');
const pipeline = require('../pipeline');

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- helpers ----------

function parseId(value, res, label = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: `Invalid ${label}.` });
    return null;
  }
  return id;
}

// Validates and trims candidate fields.
function cleanApplication(body) {
  const candidate_name = String(body.candidate_name ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const source = String(body.source ?? '').trim();
  const notes = String(body.notes ?? '').trim();

  if (!candidate_name) return { error: 'Candidate name is required.' };
  if (candidate_name.length > 120) return { error: 'Candidate name must be 120 characters or fewer.' };
  if (!email) return { error: 'Email is required.' };
  if (email.length > 254 || !EMAIL_RE.test(email)) return { error: 'Please enter a valid email address.' };
  if (!pipeline.SOURCES.includes(source)) {
    return { error: `Source must be one of: ${pipeline.SOURCES.join(', ')}.` };
  }
  if (notes.length > 5000) return { error: 'Notes are too long (max 5000 characters).' };
  return { value: { candidate_name, email, source, notes } };
}

// Sends the result of a pipeline function as an HTTP response.
function sendResult(res, result) {
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.json({ application: result.application });
}

const DUPLICATE_MESSAGE =
  'This email already has an active (non-rejected) application for this job opening.';

// Loads one application the CURRENT USER is allowed to see.
// Interviewers only get it if they are on its panel; otherwise it looks like it does not exist.
async function findVisible(req, res) {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return null;

  const params = [id];
  let scope = '';
  if (req.user.role === 'interviewer') {
    params.push(req.user.id);
    scope = `AND EXISTS (SELECT 1 FROM application_interviewers ai
                         WHERE ai.application_id = a.id AND ai.user_id = $2)`;
  }
  const result = await db.query(
    `SELECT a.*, j.title AS job_title, j.status AS job_status, (j.archived_at IS NOT NULL) AS job_archived
     FROM applications a
     JOIN job_openings j ON j.id = a.job_opening_id
     WHERE a.id = $1 ${scope}`,
    params
  );
  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Application not found.' });
    return null;
  }
  return result.rows[0];
}

// ---------- list (recruiter: all; interviewer: only their panel) ----------

router.get('/', asyncHandler(async (req, res) => {
  const params = [];
  const where = [];

  if (req.user.role === 'interviewer') {
    params.push(req.user.id);
    where.push(`EXISTS (SELECT 1 FROM application_interviewers ai
                        WHERE ai.application_id = a.id AND ai.user_id = $${params.length})`);
  }
  if (req.query.job_id) {
    const jobId = parseId(req.query.job_id, res, 'job id');
    if (!jobId) return;
    params.push(jobId);
    where.push(`a.job_opening_id = $${params.length}`);
  } else if (req.user.role === 'recruiter') {
    where.push('j.archived_at IS NULL'); // default view hides archived openings
  }

  const result = await db.query(
    `SELECT a.id, a.job_opening_id, a.candidate_name, a.email, a.source, a.stage,
            a.rejected_from_stage, a.stage_entered_at, a.created_at, a.updated_at,
            j.title AS job_title,
            (SELECT count(*)::int FROM application_interviewers x WHERE x.application_id = a.id) AS panel_size
     FROM applications a
     JOIN job_openings j ON j.id = a.job_opening_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.created_at DESC
     LIMIT 500`,
    params
  );
  res.json({ applications: result.rows });
}));

// ---------- one application with everything the detail page needs ----------

router.get('/:id', asyncHandler(async (req, res) => {
  const app = await findVisible(req, res);
  if (!app) return;

  const [panel, timeline, interviews, others] = await Promise.all([
    db.query(
      `SELECT u.id, u.name, u.email
       FROM application_interviewers ai JOIN users u ON u.id = ai.user_id
       WHERE ai.application_id = $1 ORDER BY u.name`,
      [app.id]
    ),
    db.query(
      `SELECT e.id, e.event_type, e.from_stage, e.to_stage, e.comment, e.created_at,
              u.name AS actor_name, u.role AS actor_role
       FROM application_events e JOIN users u ON u.id = e.actor_id
       WHERE e.application_id = $1 ORDER BY e.created_at DESC, e.id DESC`,
      [app.id]
    ),
    db.query('SELECT id, scheduled_at FROM interviews WHERE application_id = $1 ORDER BY scheduled_at', [app.id]),
    // Earlier/other applications by the same email (recruiters only): so a re-applicant's history is findable.
    req.user.role === 'recruiter'
      ? db.query(
          `SELECT a.id, a.stage, a.created_at, j.title AS job_title
           FROM applications a JOIN job_openings j ON j.id = a.job_opening_id
           WHERE lower(a.email) = lower($1) AND a.id <> $2
           ORDER BY a.created_at DESC`,
          [app.email, app.id]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  res.json({
    application: app,
    next_stage: pipeline.nextStageOf(app.stage),
    panel: panel.rows,
    timeline: timeline.rows,
    interviews: interviews.rows,
    other_applications: others.rows,
    can_give_feedback: req.user.role === 'interviewer', // findVisible already proved they are on the panel
  });
}));

// ---------- create / edit (recruiter only) ----------

router.post('/', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const jobId = parseId(req.body.job_opening_id, res, 'job opening id');
  if (!jobId) return;
  const { error, value } = cleanApplication(req.body);
  if (error) return res.status(400).json({ error });

  const job = await db.query('SELECT id, status, archived_at FROM job_openings WHERE id = $1', [jobId]);
  if (job.rowCount === 0) return res.status(404).json({ error: 'Job opening not found.' });
  if (job.rows[0].archived_at) return res.status(409).json({ error: 'This job opening is archived. Restore it first.' });
  if (job.rows[0].status !== 'open') return res.status(409).json({ error: 'This job opening is closed to new applications.' });

  try {
    const created = await db.withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO applications (job_opening_id, candidate_name, email, source, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [jobId, value.candidate_name, value.email, value.source, value.notes, req.user.id]
      );
      await pipeline.addEvent(client, {
        applicationId: inserted.rows[0].id, type: 'created', to: 'applied', actorId: req.user.id,
      });
      return inserted.rows[0];
    });
    res.status(201).json({ application: created });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: DUPLICATE_MESSAGE });
    throw err;
  }
}));

router.put('/:id', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return;
  const { error, value } = cleanApplication(req.body);
  if (error) return res.status(400).json({ error });

  try {
    const result = await db.query(
      `UPDATE applications
       SET candidate_name = $1, email = $2, source = $3, notes = $4, updated_at = now()
       WHERE id = $5 RETURNING *`,
      [value.candidate_name, value.email, value.source, value.notes, id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Application not found.' });
    res.json({ application: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: DUPLICATE_MESSAGE });
    throw err;
  }
}));

// ---------- pipeline actions (recruiter only) ----------

router.post('/:id/advance', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return;
  const result = await db.withTransaction((client) =>
    pipeline.advance(client, id, req.user.id, req.body.to_stage)
  );
  sendResult(res, result);
}));

router.post('/:id/reject', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return;
  const reason = String(req.body.reason ?? '').trim();
  if (reason.length > 1000) return res.status(400).json({ error: 'Reason is too long (max 1000 characters).' });
  const result = await db.withTransaction((client) => pipeline.reject(client, id, req.user.id, reason));
  sendResult(res, result);
}));

router.post('/:id/reinstate', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return;
  try {
    const result = await db.withTransaction((client) => pipeline.reinstate(client, id, req.user.id));
    sendResult(res, result);
  } catch (err) {
    // Another active application with the same email was created while this one was rejected.
    if (err.code === '23505') return res.status(409).json({ error: DUPLICATE_MESSAGE });
    throw err;
  }
}));

// ---------- interview panel (recruiter only) ----------

router.post('/:id/interviewers', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return;
  const userId = parseId(req.body.user_id, res, 'user id');
  if (!userId) return;

  const app = await db.query('SELECT id FROM applications WHERE id = $1', [id]);
  if (app.rowCount === 0) return res.status(404).json({ error: 'Application not found.' });

  const user = await db.query('SELECT id, role FROM users WHERE id = $1', [userId]);
  if (user.rowCount === 0) return res.status(404).json({ error: 'User not found.' });
  if (user.rows[0].role !== 'interviewer') {
    return res.status(400).json({ error: 'Only users with the interviewer role can be assigned to an interview panel.' });
  }

  const result = await db.query(
    `INSERT INTO application_interviewers (application_id, user_id, assigned_by)
     VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [id, userId, req.user.id]
  );
  if (result.rowCount === 0) return res.status(409).json({ error: 'This interviewer is already on the panel.' });
  res.status(201).json({ ok: true });
}));

router.delete('/:id/interviewers/:userId', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  const userId = parseId(req.params.userId, res, 'user id');
  if (!id || !userId) return;
  const result = await db.query(
    'DELETE FROM application_interviewers WHERE application_id = $1 AND user_id = $2',
    [id, userId]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: 'That interviewer is not on this panel.' });
  res.json({ ok: true });
}));

// ---------- feedback (interviewers on the panel only) ----------

router.post('/:id/feedback', requireRole('interviewer'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return;
  const comment = String(req.body.comment ?? '').trim();
  if (!comment) return res.status(400).json({ error: 'Feedback cannot be empty.' });
  if (comment.length > 3000) return res.status(400).json({ error: 'Feedback is too long (max 3000 characters).' });

  const onPanel = await db.query(
    'SELECT 1 FROM application_interviewers WHERE application_id = $1 AND user_id = $2',
    [id, req.user.id]
  );
  // Same answer as "does not exist" so interviewers cannot probe other applications.
  if (onPanel.rowCount === 0) return res.status(404).json({ error: 'Application not found.' });

  await pipeline.addEvent(db, { applicationId: id, type: 'feedback', actorId: req.user.id, comment });
  res.status(201).json({ ok: true });
}));

// ---------- schedule an interview (recruiter only) ----------

router.post('/:id/interviews', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, res, 'application id');
  if (!id) return;
  const when = new Date(req.body.scheduled_at);
  if (Number.isNaN(when.getTime())) return res.status(400).json({ error: 'Please choose a valid date and time.' });

  const app = await db.query('SELECT stage FROM applications WHERE id = $1', [id]);
  if (app.rowCount === 0) return res.status(404).json({ error: 'Application not found.' });
  if (app.rows[0].stage !== 'interview') {
    return res.status(409).json({ error: 'Interviews can only be scheduled while the application is in the Interview stage.' });
  }

  await db.query(
    'INSERT INTO interviews (application_id, scheduled_at, created_by) VALUES ($1, $2, $3)',
    [id, when.toISOString(), req.user.id]
  );
  res.status(201).json({ ok: true });
}));

module.exports = router;
