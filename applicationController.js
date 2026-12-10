const { query } = require('../config/db');
const env = require('../config/env');
const svc = require('../services/applicationService');
const { toCsv } = require('../utils/csv');
const { label } = require('../utils/pipeline');
const { HttpError } = require('../utils/errors');
const { asyncHandler, parseId, requireString } = require('../utils/http');

const detail = (req, id) => svc.getApplication(req.user, id, env.stallDays);

exports.list = asyncHandler(async (req, res) => res.json(await svc.listApplications(req.user, req.query, env.stallDays)));
exports.get = asyncHandler(async (req, res) => res.json(await detail(req, parseId(req.params.id))));
exports.history = asyncHandler(async (req, res) => res.json({ items: await svc.getHistory(req.user, parseId(req.params.id)) }));

exports.create = asyncHandler(async (req, res) => {
  const id = await svc.createApplication(req.user, req.body);
  res.status(201).json(await detail(req, id));
});
exports.update = asyncHandler(async (req, res) => {
  const id = await svc.updateApplication(req.user, parseId(req.params.id), req.body);
  res.json(await detail(req, id));
});

exports.advance = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await svc.advance(req.user, id, req.body?.to_stage);
  res.json(await detail(req, id));
});
exports.reject = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const reason = requireString(req.body, 'reason', { max: 1000, optional: true });
  await svc.reject(req.user, id, reason);
  res.json(await detail(req, id));
});
exports.reinstate = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await svc.reinstate(req.user, id);
  res.json(await detail(req, id));
});

exports.bulk = asyncHandler(async (req, res) => {
  const reason = requireString(req.body, 'reason', { max: 1000, optional: true });
  res.json(await svc.bulk(req.user, req.body?.action, req.body?.ids, reason));
});

exports.addInterviewer = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await svc.addInterviewer(req.user, id, parseId(req.body?.interviewer_id, 'interviewer_id'));
  res.status(201).json(await detail(req, id));
});
exports.removeInterviewer = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await svc.removeInterviewer(req.user, id, parseId(req.params.interviewerId, 'interviewer id'));
  res.json(await detail(req, id));
});

exports.submitFeedback = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await svc.submitFeedback(req.user, id, req.body || {});
  res.status(201).json(await detail(req, id));
});

// ---- interviews (schedules) ----
const DURATION = (v) => {
  const n = v === undefined ? 45 : Number(v);
  if (!Number.isInteger(n) || n < 15 || n > 480) throw new HttpError(422, 'duration_minutes must be between 15 and 480');
  return n;
};
const readDate = (v) => {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) throw new HttpError(422, 'scheduled_at must be a valid date and time');
  return d.toISOString();
};

exports.scheduleInterview = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const interviewerId = parseId(req.body?.interviewer_id, 'interviewer_id');
  const when = readDate(req.body?.scheduled_at);
  const duration = DURATION(req.body?.duration_minutes);
  const location = requireString(req.body, 'location', { max: 200, optional: true }) || '';
  const { rows } = await query(
    `SELECT a.rejected_at, EXISTS (SELECT 1 FROM application_interviewers ai WHERE ai.application_id = a.id AND ai.interviewer_id = $2) AS on_panel
       FROM applications a WHERE a.id = $1`, [id, interviewerId]);
  if (!rows[0]) throw new HttpError(404, 'Application not found');
  if (rows[0].rejected_at) throw new HttpError(409, 'This application is rejected; reinstate it before scheduling interviews.');
  if (!rows[0].on_panel) throw new HttpError(422, 'That person is not on this application\'s interview panel. Assign them first.');
  await query(
    `INSERT INTO interview_schedules (application_id, interviewer_id, scheduled_at, duration_minutes, location, created_by)
     VALUES ($1,$2,$3,$4,$5,$6)`, [id, interviewerId, when, duration, location, req.user.id]);
  await query('UPDATE applications SET updated_at = now() WHERE id = $1', [id]);
  res.status(201).json(await detail(req, id));
});

exports.updateInterview = asyncHandler(async (req, res) => {
  const interviewId = parseId(req.params.id);
  const sets = []; const params = [interviewId];
  const push = (col, v) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  if (req.body.status !== undefined) {
    if (!['scheduled', 'completed', 'cancelled'].includes(req.body.status)) throw new HttpError(422, 'status must be scheduled, completed or cancelled');
    push('status', req.body.status);
  }
  if (req.body.scheduled_at !== undefined) push('scheduled_at', readDate(req.body.scheduled_at));
  if (req.body.duration_minutes !== undefined) push('duration_minutes', DURATION(req.body.duration_minutes));
  if (req.body.location !== undefined) push('location', requireString(req.body, 'location', { max: 200, optional: true }) || '');
  if (!sets.length) throw new HttpError(422, 'Nothing to update');
  const { rows } = await query(`UPDATE interview_schedules SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING application_id`, params);
  if (!rows[0]) throw new HttpError(404, 'Interview not found');
  await query('UPDATE applications SET updated_at = now() WHERE id = $1', [rows[0].application_id]);
  res.json(await detail(req, rows[0].application_id));
});

// ---- CSV snapshot: every open (active) application and its current stage ----
exports.exportCsv = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.candidate_name, a.email, a.source, a.stage, a.created_at, a.stage_entered_at, a.updated_at,
            j.title AS job_title, j.department,
            FLOOR(EXTRACT(EPOCH FROM (now() - a.stage_entered_at)) / 86400)::int AS days_in_stage
       FROM applications a JOIN jobs j ON j.id = a.job_id
      WHERE a.rejected_at IS NULL AND a.stage <> 'hired' AND j.archived_at IS NULL
      ORDER BY j.title, array_position(ARRAY['applied','screening','interview','offer','hired'], a.stage), a.candidate_name`);
  const csv = toCsv([
    { header: 'Application ID', value: (r) => r.id },
    { header: 'Candidate', value: (r) => r.candidate_name },
    { header: 'Email', value: (r) => r.email },
    { header: 'Job opening', value: (r) => r.job_title },
    { header: 'Department', value: (r) => r.department },
    { header: 'Source', value: (r) => r.source },
    { header: 'Current stage', value: (r) => label(r.stage) },
    { header: 'Days in stage', value: (r) => r.days_in_stage },
    { header: 'Applied at', value: (r) => r.created_at },
    { header: 'Last updated', value: (r) => r.updated_at },
  ], rows);
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="pipeline-snapshot-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': 'no-store',
  });
  res.send('\uFEFF' + csv);
});
