const { query } = require('../config/db');
const { asyncHandler } = require('../utils/http');

exports.recruiter = asyncHandler(async (req, res) => {
  const [cards, byJob, byStage, rejected, weekly] = await Promise.all([
    query(`SELECT
      (SELECT COUNT(*)::int FROM jobs WHERE status = 'open' AND archived_at IS NULL) AS open_positions,
      (SELECT COUNT(*)::int FROM applications a JOIN jobs j ON j.id = a.job_id
        WHERE a.rejected_at IS NULL AND a.stage <> 'hired' AND j.archived_at IS NULL) AS active_applications,
      (SELECT COUNT(*)::int FROM interview_schedules s JOIN applications a ON a.id = s.application_id JOIN jobs j ON j.id = a.job_id
        WHERE s.status <> 'cancelled' AND a.rejected_at IS NULL AND j.archived_at IS NULL
          AND s.scheduled_at >= date_trunc('week', now()) AND s.scheduled_at < date_trunc('week', now()) + interval '7 days') AS interviews_this_week,
      (SELECT COUNT(DISTINCT h.application_id)::int FROM application_history h JOIN applications a ON a.id = h.application_id
        WHERE h.event_type = 'stage_changed' AND h.to_stage = 'hired' AND a.stage = 'hired' AND a.rejected_at IS NULL
          AND h.created_at >= date_trunc('month', now())) AS hires_this_month`),
    query(`SELECT j.id, j.title,
            COUNT(a.id) FILTER (WHERE a.rejected_at IS NULL AND a.stage <> 'hired')::int AS active,
            COUNT(a.id) FILTER (WHERE a.rejected_at IS NULL AND a.stage = 'hired')::int AS hired,
            COUNT(a.id) FILTER (WHERE a.rejected_at IS NOT NULL)::int AS rejected,
            COUNT(a.id)::int AS total
       FROM jobs j LEFT JOIN applications a ON a.job_id = j.id
      WHERE j.archived_at IS NULL GROUP BY j.id ORDER BY total DESC, j.title`),
    query(`SELECT s.stage, COUNT(a.id)::int AS count
       FROM unnest(ARRAY['applied','screening','interview','offer','hired']) WITH ORDINALITY AS s(stage, ord)
       LEFT JOIN (applications a JOIN jobs j ON j.id = a.job_id AND j.archived_at IS NULL) ON a.stage = s.stage AND a.rejected_at IS NULL
      GROUP BY s.stage, s.ord ORDER BY s.ord`),
    query(`SELECT COUNT(*)::int AS count FROM applications a JOIN jobs j ON j.id = a.job_id
            WHERE a.rejected_at IS NOT NULL AND j.archived_at IS NULL`),
    query(`SELECT to_char(w.week, 'YYYY-MM-DD') AS week_start, COUNT(a.id)::int AS count
       FROM generate_series(date_trunc('week', now()) - interval '12 weeks', date_trunc('week', now()), interval '1 week') AS w(week)
       LEFT JOIN applications a ON a.created_at >= w.week AND a.created_at < w.week + interval '1 week'
      GROUP BY w.week ORDER BY w.week`),
  ]);
  res.json({
    cards: cards.rows[0],
    by_job: byJob.rows,
    by_stage: [...byStage.rows, { stage: 'rejected', count: rejected.rows[0].count }],
    weekly: weekly.rows,
  });
});

exports.interviewer = asyncHandler(async (req, res) => {
  const me = req.user.id;
  const [counts, upcoming, pending] = await Promise.all([
    query(`SELECT COUNT(*)::int AS assigned,
                  COUNT(*) FILTER (WHERE a.rejected_at IS NULL)::int AS active
             FROM application_interviewers ai JOIN applications a ON a.id = ai.application_id JOIN jobs j ON j.id = a.job_id
            WHERE ai.interviewer_id = $1 AND j.archived_at IS NULL`, [me]),
    query(`SELECT s.id, s.application_id, s.scheduled_at, s.duration_minutes, s.location, a.candidate_name, j.title AS job_title
             FROM interview_schedules s JOIN applications a ON a.id = s.application_id JOIN jobs j ON j.id = a.job_id
            WHERE s.interviewer_id = $1 AND s.status = 'scheduled' AND s.scheduled_at >= now() - interval '1 day' AND a.rejected_at IS NULL
            ORDER BY s.scheduled_at LIMIT 10`, [me]),
    query(`SELECT a.id, a.candidate_name, a.stage, j.title AS job_title
             FROM application_interviewers ai JOIN applications a ON a.id = ai.application_id JOIN jobs j ON j.id = a.job_id
            WHERE ai.interviewer_id = $1 AND a.rejected_at IS NULL AND j.archived_at IS NULL
              AND a.stage IN ('interview','offer','hired')
              AND NOT EXISTS (SELECT 1 FROM interview_feedback f WHERE f.application_id = a.id AND f.interviewer_id = $1)
            ORDER BY a.updated_at DESC LIMIT 10`, [me]),
  ]);
  res.json({ counts: counts.rows[0], upcoming_interviews: upcoming.rows, awaiting_feedback: pending.rows });
});
