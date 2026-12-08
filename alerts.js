const express = require('express');
const db = require('../db');
const { asyncHandler, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('recruiter'));

const STALLED_DAYS = 10;

// An alert exists for an application when ALL of these hold:
//  - it is still moving through the pipeline (not hired, not rejected) in a non-archived opening
//  - it entered its current stage MORE than 10 days ago
//  - nobody has dismissed the alert for this exact stay (same stage_entered_at)
// $1 is the number of days.
const STALLED_FROM = `
  FROM applications a
  JOIN job_openings j ON j.id = a.job_opening_id
  WHERE a.stage IN ('applied', 'screening', 'interview', 'offer')
    AND j.archived_at IS NULL
    AND a.stage_entered_at < now() - make_interval(days => $1::int)
    AND NOT EXISTS (
      SELECT 1 FROM alert_dismissals d
      WHERE d.application_id = a.id AND d.stage_entered_at = a.stage_entered_at
    )`;

router.get('/count', asyncHandler(async (req, res) => {
  const result = await db.query(`SELECT count(*)::int AS count ${STALLED_FROM}`, [STALLED_DAYS]);
  res.json({ count: result.rows[0].count });
}));

router.get('/', asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT a.id AS application_id, a.candidate_name, a.email, a.stage, a.stage_entered_at,
            j.title AS job_title,
            floor(extract(epoch FROM (now() - a.stage_entered_at)) / 86400)::int AS days_in_stage
     ${STALLED_FROM}
     ORDER BY a.stage_entered_at ASC`,
    [STALLED_DAYS]
  );
  res.json({ alerts: result.rows, threshold_days: STALLED_DAYS });
}));

// Dismiss the alert for ONE application. The dismissal is stored against the application's
// current stage_entered_at, read inside SQL so no timestamp precision is lost.
router.post('/:applicationId/dismiss', asyncHandler(async (req, res) => {
  const id = Number(req.params.applicationId);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid application id.' });

  const result = await db.query(
    `INSERT INTO alert_dismissals (application_id, stage_entered_at, dismissed_by)
     SELECT a.id, a.stage_entered_at, $3::int ${STALLED_FROM} AND a.id = $2
     ON CONFLICT DO NOTHING`,
    [STALLED_DAYS, id, req.user.id]
  );
  if (result.rowCount === 0) {
    return res.status(404).json({ error: 'This application has no active stalled alert to dismiss.' });
  }
  res.json({ ok: true });
}));

module.exports = router;
