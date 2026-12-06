const express = require('express');
const db = require('../db');
const { asyncHandler, requireRole } = require('../middleware/auth');

const router = express.Router();

// Every job-opening route is recruiter-only. Interviewers get 403 here.
router.use(requireRole('recruiter'));

const STATUSES = ['open', 'closed'];

// Validates and trims the incoming job fields.
function cleanJob(body) {
  const title = String(body.title ?? '').trim();
  const department = String(body.department ?? '').trim();
  const description = String(body.description ?? '').trim();
  const status = body.status ?? 'open';

  if (!title) return { error: 'Title is required.' };
  if (title.length > 120) return { error: 'Title must be 120 characters or fewer.' };
  if (!department) return { error: 'Department is required.' };
  if (department.length > 80) return { error: 'Department must be 80 characters or fewer.' };
  if (description.length > 5000) return { error: 'Description is too long (max 5000 characters).' };
  if (!STATUSES.includes(status)) return { error: 'Status must be "open" or "closed".' };
  return { value: { title, department, description, status } };
}

// Fetches a job by :id or sends a 400/404 and returns null.
async function findJob(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'Invalid job opening id.' });
    return null;
  }
  const result = await db.query('SELECT * FROM job_openings WHERE id = $1', [id]);
  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Job opening not found.' });
    return null;
  }
  return result.rows[0];
}

// List: default = not archived. ?archived=true = archived only.
router.get('/', asyncHandler(async (req, res) => {
  const archived = req.query.archived === 'true';
  const result = await db.query(
    `SELECT * FROM job_openings
     WHERE (archived_at IS NOT NULL) = $1
     ORDER BY created_at DESC`,
    [archived]
  );
  res.json({ jobs: result.rows });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const job = await findJob(req, res);
  if (job) res.json({ job });
}));

router.post('/', asyncHandler(async (req, res) => {
  const { error, value } = cleanJob(req.body);
  if (error) return res.status(400).json({ error });

  const result = await db.query(
    `INSERT INTO job_openings (title, department, description, status, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [value.title, value.department, value.description, value.status, req.user.id]
  );
  res.status(201).json({ job: result.rows[0] });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const job = await findJob(req, res);
  if (!job) return;
  const { error, value } = cleanJob(req.body);
  if (error) return res.status(400).json({ error });

  const result = await db.query(
    `UPDATE job_openings
     SET title = $1, department = $2, description = $3, status = $4, updated_at = now()
     WHERE id = $5 RETURNING *`,
    [value.title, value.department, value.description, value.status, job.id]
  );
  res.json({ job: result.rows[0] });
}));

// Open / close a job.
router.patch('/:id/status', asyncHandler(async (req, res) => {
  const job = await findJob(req, res);
  if (!job) return;
  if (!STATUSES.includes(req.body.status)) {
    return res.status(400).json({ error: 'Status must be "open" or "closed".' });
  }
  const result = await db.query(
    'UPDATE job_openings SET status = $1, updated_at = now() WHERE id = $2 RETURNING *',
    [req.body.status, job.id]
  );
  res.json({ job: result.rows[0] });
}));

router.post('/:id/archive', asyncHandler(async (req, res) => {
  const job = await findJob(req, res);
  if (!job) return;
  if (job.archived_at) return res.status(409).json({ error: 'This job opening is already archived.' });
  const result = await db.query(
    'UPDATE job_openings SET archived_at = now(), updated_at = now() WHERE id = $1 RETURNING *',
    [job.id]
  );
  res.json({ job: result.rows[0] });
}));

router.post('/:id/restore', asyncHandler(async (req, res) => {
  const job = await findJob(req, res);
  if (!job) return;
  if (!job.archived_at) return res.status(409).json({ error: 'This job opening is not archived.' });
  const result = await db.query(
    'UPDATE job_openings SET archived_at = NULL, updated_at = now() WHERE id = $1 RETURNING *',
    [job.id]
  );
  res.json({ job: result.rows[0] });
}));

module.exports = router;
