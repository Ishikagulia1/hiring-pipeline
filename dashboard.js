const express = require('express');
const db = require('../db');
const { asyncHandler, requireRole } = require('../middleware/auth');
const { STAGES } = require('../pipeline');

const router = express.Router();
router.use(requireRole('recruiter'));

// "Active" = still moving through the pipeline (not Hired, not Rejected) in a non-archived opening.
const ACTIVE = "('applied', 'screening', 'interview', 'offer')";

router.get('/', asyncHandler(async (req, res) => {
  const [openPositions, active, interviews, hires, byJob, byStage, weekly] = await Promise.all([
    db.query("SELECT count(*)::int AS n FROM job_openings WHERE status = 'open' AND archived_at IS NULL"),
    db.query(
      `SELECT count(*)::int AS n FROM applications a JOIN job_openings j ON j.id = a.job_opening_id
       WHERE a.stage IN ${ACTIVE} AND j.archived_at IS NULL`
    ),
    // date_trunc('week', ...) starts on Monday (server time zone, UTC on most hosts).
    db.query(
      `SELECT count(*)::int AS n FROM interviews i
       JOIN applications a ON a.id = i.application_id
       WHERE a.stage IN ${ACTIVE}
         AND i.scheduled_at >= date_trunc('week', now())
         AND i.scheduled_at <  date_trunc('week', now()) + interval '7 days'`
    ),
    // A hire = an application that moved to Hired this month and is still Hired.
    db.query(
      `SELECT count(DISTINCT e.application_id)::int AS n
       FROM application_events e JOIN applications a ON a.id = e.application_id
       WHERE e.event_type = 'stage_changed' AND e.to_stage = 'hired' AND a.stage = 'hired'
         AND e.created_at >= date_trunc('month', now())`
    ),
    db.query(
      `SELECT j.id, j.title, j.status,
              count(a.id) FILTER (WHERE a.stage IN ${ACTIVE})::int AS active,
              count(a.id)::int AS total
       FROM job_openings j LEFT JOIN applications a ON a.job_opening_id = j.id
       WHERE j.archived_at IS NULL
       GROUP BY j.id ORDER BY active DESC, j.title`
    ),
    db.query(
      `SELECT a.stage, count(*)::int AS n
       FROM applications a JOIN job_openings j ON j.id = a.job_opening_id
       WHERE j.archived_at IS NULL GROUP BY a.stage`
    ),
    // generate_series gives one row per week, so weeks with zero applications still appear.
    db.query(
      `SELECT to_char(w.week, 'YYYY-MM-DD') AS week, count(a.id)::int AS n
       FROM generate_series(date_trunc('week', now()) - interval '12 weeks',
                            date_trunc('week', now()), interval '1 week') AS w(week)
       LEFT JOIN applications a ON date_trunc('week', a.created_at) = w.week
       GROUP BY w.week ORDER BY w.week`
    ),
  ]);

  const stageCounts = Object.fromEntries(byStage.rows.map((r) => [r.stage, r.n]));
  res.json({
    open_positions: openPositions.rows[0].n,
    active_applications: active.rows[0].n,
    interviews_this_week: interviews.rows[0].n,
    hires_this_month: hires.rows[0].n,
    by_job: byJob.rows,
    by_stage: [...STAGES, 'rejected'].map((stage) => ({ stage, count: stageCounts[stage] || 0 })),
    weekly: weekly.rows,
  });
}));

module.exports = router;
