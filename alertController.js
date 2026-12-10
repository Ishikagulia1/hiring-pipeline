const { query, withTransaction } = require('../config/db');
const env = require('../config/env');
const { HttpError } = require('../utils/errors');
const { asyncHandler, parseId } = require('../utils/http');
const { label } = require('../utils/pipeline');

// An alert exists while: not rejected, not at the terminal stage, job not archived, in the stage for MORE than stallDays,
// and the current stall episode (identified by stage_entered_at) has not been dismissed.
const ALERT_WHERE = `a.rejected_at IS NULL AND a.stage <> 'hired' AND j.archived_at IS NULL
  AND a.stage_entered_at < now() - make_interval(days => $1)
  AND NOT EXISTS (SELECT 1 FROM alert_dismissals d WHERE d.application_id = a.id AND d.stage_entered_at = a.stage_entered_at)`;

exports.list = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT a.id AS application_id, a.candidate_name, a.email, a.stage, a.stage_entered_at, j.id AS job_id, j.title AS job_title,
            FLOOR(EXTRACT(EPOCH FROM (now() - a.stage_entered_at)) / 86400)::int AS days_in_stage
       FROM applications a JOIN jobs j ON j.id = a.job_id WHERE ${ALERT_WHERE} ORDER BY a.stage_entered_at`, [env.stallDays]);
  res.json({ items: rows, count: rows.length, threshold_days: env.stallDays });
});

exports.count = asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT COUNT(*)::int AS count FROM applications a JOIN jobs j ON j.id = a.job_id WHERE ${ALERT_WHERE}`, [env.stallDays]);
  res.json({ count: rows[0].count });
});

exports.dismiss = asyncHandler(async (req, res) => {
  const id = parseId(req.params.applicationId, 'application id');
  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT a.id, a.stage, a.stage_entered_at FROM applications a JOIN jobs j ON j.id = a.job_id
        WHERE a.id = $2 AND ${ALERT_WHERE} FOR UPDATE OF a`, [env.stallDays, id]);
    if (!rows[0]) {
      const exists = await client.query('SELECT 1 FROM applications WHERE id = $1', [id]);
      throw new HttpError(exists.rowCount ? 409 : 404, exists.rowCount ? 'There is no active stalled alert for this application' : 'Application not found');
    }
    await client.query(
      `INSERT INTO alert_dismissals (application_id, stage, stage_entered_at, dismissed_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [id, rows[0].stage, rows[0].stage_entered_at, req.user.id]);
  });
  res.json({ dismissed: true, note: `Dismissed for the current ${label((await query('SELECT stage FROM applications WHERE id = $1', [id])).rows[0].stage)} stage only. It will return if the candidate advances and stalls again.` });
});
