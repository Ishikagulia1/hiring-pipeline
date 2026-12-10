const { query, withTransaction } = require('../config/db');
const { HttpError } = require('../utils/errors');
const { requireString, requireEmail } = require('../utils/http');
const { SOURCES, RECOMMENDATIONS } = require('../utils/constants');
const pipeline = require('../utils/pipeline');

// ---------- helpers ----------
async function lockApplication(client, id) {
  const { rows } = await client.query(
    `SELECT a.*, j.archived_at AS job_archived_at, j.title AS job_title
       FROM applications a JOIN jobs j ON j.id = a.job_id
      WHERE a.id = $1 FOR UPDATE OF a`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Application not found');
  return rows[0];
}

function assertJobNotArchived(app) {
  if (app.job_archived_at) {
    throw new HttpError(409, `The opening "${app.job_title}" is archived. Restore it before changing this application.`);
  }
}

async function addHistory(client, { applicationId, eventType, fromStage = null, toStage = null, actorId, note = null, feedbackId = null }) {
  await client.query(
    `INSERT INTO application_history (application_id, event_type, from_stage, to_stage, actor_id, note, feedback_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [applicationId, eventType, fromStage, toStage, actorId, note, feedbackId]);
}

/** Interviewers only ever see applications they are assigned to; a miss is a 404 so existence is not leaked. */
async function assertCanView(user, id) {
  const sql = user.role === 'recruiter'
    ? 'SELECT a.id FROM applications a WHERE a.id = $1'
    : `SELECT a.id FROM applications a JOIN application_interviewers ai
         ON ai.application_id = a.id AND ai.interviewer_id = $2 WHERE a.id = $1`;
  const { rows } = await query(sql, user.role === 'recruiter' ? [id] : [id, user.id]);
  if (!rows[0]) throw new HttpError(404, 'Application not found');
}

const PANEL_SQL = `(SELECT COALESCE(json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY u.name), '[]'::json)
                      FROM application_interviewers ai JOIN users u ON u.id = ai.interviewer_id
                     WHERE ai.application_id = a.id) AS panel`;
const DAYS_SQL = `FLOOR(EXTRACT(EPOCH FROM (now() - a.stage_entered_at)) / 86400)::int AS days_in_stage`;
const STALLED_SQL = `(a.rejected_at IS NULL AND a.stage <> 'hired' AND a.stage_entered_at < now() - make_interval(days => $STALL)) AS is_stalled`;

// ---------- reads ----------
const SORTS = {
  applied: 'a.created_at',
  updated: 'a.updated_at',
  stage: "array_position(ARRAY['applied','screening','interview','offer','hired'], a.stage)",
  name: 'lower(a.candidate_name)',
};

async function listApplications(user, q, stallDays) {
  const params = [];
  const where = [];
  const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
  const isRecruiter = user.role === 'recruiter';

  if (!isRecruiter) {
    add('EXISTS (SELECT 1 FROM application_interviewers ai WHERE ai.application_id = a.id AND ai.interviewer_id = ?)', user.id);
  } else {
    if (q.interviewer_id) add('EXISTS (SELECT 1 FROM application_interviewers ai WHERE ai.application_id = a.id AND ai.interviewer_id = ?)', Number(q.interviewer_id));
    if (q.unassigned === 'true') where.push('NOT EXISTS (SELECT 1 FROM application_interviewers ai WHERE ai.application_id = a.id)');
  }
  if (!(isRecruiter && q.include_archived === 'true')) where.push('j.archived_at IS NULL');

  const search = (q.q || '').trim();
  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(a.candidate_name ILIKE $${params.length} OR a.email ILIKE $${params.length})`);
  }
  for (const key of ['job_id', 'interviewer_id']) {
    if (q[key] !== undefined && q[key] !== '' && !Number.isInteger(Number(q[key]))) throw new HttpError(400, `Invalid ${key}`);
  }
  if (q.job_id) add('a.job_id = ?', Number(q.job_id));
  if (q.source && SOURCES.includes(q.source)) add('a.source = ?', q.source);
  if (q.stage === 'rejected') where.push('a.rejected_at IS NOT NULL');
  else if (q.stage === 'active') where.push("a.rejected_at IS NULL AND a.stage <> 'hired'");
  else if (pipeline.STAGES.includes(q.stage)) { add('a.stage = ?', q.stage); where.push('a.rejected_at IS NULL'); }
  if (q.stalled === 'true') { add("a.rejected_at IS NULL AND a.stage <> 'hired' AND a.stage_entered_at < now() - make_interval(days => ?)", stallDays); }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortExpr = SORTS[q.sort] || SORTS.updated;
  const dir = String(q.order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const pageSize = Math.min(Math.max(parseInt(q.page_size, 10) || 10, 1), 50);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);

  const countRes = await query(`SELECT COUNT(*)::int AS total FROM applications a JOIN jobs j ON j.id = a.job_id ${whereSql}`, params);
  const total = countRes.rows[0].total;

  const listParams = [...params, stallDays, pageSize, (page - 1) * pageSize];
  const n = params.length;
  const { rows } = await query(
    `SELECT a.id, a.job_id, a.candidate_name, a.email, a.source, a.stage, a.rejected_at, a.stage_entered_at,
            a.created_at, a.updated_at, j.title AS job_title, j.department, j.archived_at AS job_archived_at,
            (CASE WHEN a.rejected_at IS NOT NULL THEN 'rejected' ELSE a.stage END) AS display_stage,
            ${DAYS_SQL}, ${STALLED_SQL.replace('$STALL', `$${n + 1}`)}, ${PANEL_SQL}
       FROM applications a JOIN jobs j ON j.id = a.job_id
       ${whereSql}
      ORDER BY ${sortExpr} ${dir}, a.id DESC
      LIMIT $${n + 2} OFFSET $${n + 3}`, listParams);

  return { items: rows, total, page, page_size: pageSize, total_pages: Math.max(Math.ceil(total / pageSize), 1) };
}

async function getApplication(user, id, stallDays) {
  await assertCanView(user, id);
  const { rows } = await query(
    `SELECT a.*, j.title AS job_title, j.department, j.status AS job_status, j.archived_at AS job_archived_at,
            (CASE WHEN a.rejected_at IS NOT NULL THEN 'rejected' ELSE a.stage END) AS display_stage,
            ${DAYS_SQL}, ${STALLED_SQL.replace('$STALL', '$2')}, ${PANEL_SQL}
       FROM applications a JOIN jobs j ON j.id = a.job_id WHERE a.id = $1`, [id, stallDays]);
  const ivParams = user.role === 'recruiter' ? [id] : [id, user.id];
  const interviews = await query(
    `SELECT s.id, s.interviewer_id, u.name AS interviewer_name, s.scheduled_at, s.duration_minutes, s.location, s.status
       FROM interview_schedules s JOIN users u ON u.id = s.interviewer_id
      WHERE s.application_id = $1 ${user.role === 'recruiter' ? '' : 'AND s.interviewer_id = $2'}
      ORDER BY s.scheduled_at DESC`, ivParams);
  const { rows: mine } = user.role === 'interviewer'
    ? await query('SELECT COUNT(*)::int AS n FROM interview_feedback WHERE application_id = $1 AND interviewer_id = $2', [id, user.id])
    : { rows: [{ n: 0 }] };
  return { application: rows[0], interviews: interviews.rows, my_feedback_count: mine[0].n };
}

/** Timeline. Interviewers see stage events and only their own feedback (so panel feedback stays independent). */
async function getHistory(user, id) {
  await assertCanView(user, id);
  const { rows } = await query(
    `SELECT h.id, h.event_type, h.from_stage, h.to_stage, h.note, h.created_at,
            u.name AS actor_name, u.role AS actor_role, f.rating, f.recommendation, f.comments
       FROM application_history h
       JOIN users u ON u.id = h.actor_id
       LEFT JOIN interview_feedback f ON f.id = h.feedback_id
      WHERE h.application_id = $1
        AND (h.event_type <> 'feedback_submitted' OR $2::boolean OR h.actor_id = $3)
      ORDER BY h.created_at DESC, h.id DESC`,
    [id, user.role === 'recruiter', user.id]);
  return rows;
}

// ---------- writes ----------
async function assertNoActiveDuplicate(client, jobId, email, exceptId) {
  const { rows } = await client.query(
    `SELECT id FROM applications WHERE job_id = $1 AND email = $2 AND rejected_at IS NULL AND id <> COALESCE($3, 0) LIMIT 1`,
    [jobId, email, exceptId || null]);
  if (rows[0]) throw new HttpError(409, `A non-rejected application from ${email} already exists for this opening (application #${rows[0].id}).`);
}

function readSource(body, optional) {
  const source = body.source;
  if (source === undefined && optional) return undefined;
  if (!SOURCES.includes(source)) throw new HttpError(422, `source must be one of: ${SOURCES.join(', ')}`);
  return source;
}

async function createApplication(user, body) {
  const jobId = Number(body.job_id);
  if (!Number.isInteger(jobId) || jobId <= 0) throw new HttpError(422, 'job_id is required');
  const data = {
    candidate_name: requireString(body, 'candidate_name'),
    email: requireEmail(body),
    source: readSource(body),
    notes: requireString(body, 'notes', { max: 5000, optional: true }) || '',
  };
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id, status, archived_at, title FROM jobs WHERE id = $1 FOR SHARE', [jobId]);
    const job = rows[0];
    if (!job) throw new HttpError(404, 'Job opening not found');
    if (job.archived_at) throw new HttpError(409, 'This opening is archived. Restore it before adding applications.');
    if (job.status !== 'open') throw new HttpError(409, 'This opening is closed. Reopen it before adding applications.');
    await assertNoActiveDuplicate(client, jobId, data.email);
    const ins = await client.query(
      `INSERT INTO applications (job_id, candidate_name, email, source, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [jobId, data.candidate_name, data.email, data.source, data.notes, user.id]);
    await addHistory(client, { applicationId: ins.rows[0].id, eventType: 'created', toStage: 'applied', actorId: user.id, note: 'Application created' });
    return ins.rows[0].id;
  });
}

async function updateApplication(user, id, body) {
  return withTransaction(async (client) => {
    const app = await lockApplication(client, id);
    const patch = {};
    if (body.candidate_name !== undefined) patch.candidate_name = requireString(body, 'candidate_name');
    if (body.email !== undefined) patch.email = requireEmail(body);
    if (body.source !== undefined) patch.source = readSource(body, false);
    if (body.notes !== undefined) patch.notes = requireString(body, 'notes', { max: 5000, optional: true }) || '';
    const keys = Object.keys(patch);
    if (!keys.length) throw new HttpError(422, 'Nothing to update');
    if (patch.email && patch.email !== app.email && !app.rejected_at) await assertNoActiveDuplicate(client, app.job_id, patch.email, id);
    const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
    await client.query(`UPDATE applications SET ${sets}, updated_at = now() WHERE id = $1`, [id, ...keys.map((k) => patch[k])]);
    return id;
  });
}

async function advance(user, id, toStage) {
  return withTransaction(async (client) => {
    const app = await lockApplication(client, id);
    assertJobNotArchived(app);
    const check = pipeline.checkAdvance(app, toStage);
    if (!check.ok) throw new HttpError(check.status, check.message);
    await client.query('UPDATE applications SET stage = $2, stage_entered_at = now(), updated_at = now() WHERE id = $1', [id, check.next]);
    await addHistory(client, { applicationId: id, eventType: 'stage_changed', fromStage: app.stage, toStage: check.next, actorId: user.id });
    return { id, candidate_name: app.candidate_name, from: app.stage, to: check.next };
  });
}

async function reject(user, id, reason) {
  return withTransaction(async (client) => {
    const app = await lockApplication(client, id);
    assertJobNotArchived(app);
    const check = pipeline.checkReject(app);
    if (!check.ok) throw new HttpError(check.status, check.message);
    await client.query('UPDATE applications SET rejected_at = now(), updated_at = now() WHERE id = $1', [id]); // stage untouched on purpose
    await addHistory(client, { applicationId: id, eventType: 'rejected', fromStage: app.stage, actorId: user.id, note: reason || null });
    return { id, candidate_name: app.candidate_name, from: app.stage, to: 'rejected' };
  });
}

async function reinstate(user, id) {
  return withTransaction(async (client) => {
    const app = await lockApplication(client, id);
    assertJobNotArchived(app);
    const check = pipeline.checkReinstate(app);
    if (!check.ok) throw new HttpError(check.status, check.message);
    // A reinstated candidate gets a fresh stall clock: the days spent rejected should not count as "stuck in stage".
    await client.query('UPDATE applications SET rejected_at = NULL, stage_entered_at = now(), updated_at = now() WHERE id = $1', [id]);
    await addHistory(client, { applicationId: id, eventType: 'reinstated', toStage: check.restoreTo, actorId: user.id, note: `Reinstated to ${pipeline.label(check.restoreTo)}` });
    return { id, candidate_name: app.candidate_name, from: 'rejected', to: check.restoreTo };
  });
}

/** Each application is processed in its own transaction so one failure never blocks the rest. */
async function bulk(user, action, rawIds, reason) {
  if (!['advance', 'reject'].includes(action)) throw new HttpError(422, 'action must be "advance" or "reject"');
  if (!Array.isArray(rawIds) || !rawIds.length) throw new HttpError(422, 'Select at least one application');
  const ids = [...new Set(rawIds.map(Number))];
  if (ids.length > 100) throw new HttpError(422, 'You can act on at most 100 applications at once');
  if (ids.some((n) => !Number.isInteger(n) || n <= 0)) throw new HttpError(422, 'ids must be positive integers');

  const names = new Map((await query('SELECT id, candidate_name FROM applications WHERE id = ANY($1::bigint[])', [ids])).rows.map((r) => [r.id, r.candidate_name]));
  const results = [];
  for (const id of ids) {
    try {
      const r = action === 'advance' ? await advance(user, id) : await reject(user, id, reason);
      results.push({ id, candidate_name: r.candidate_name, ok: true, from: r.from, to: r.to,
        message: action === 'advance' ? `Advanced from ${pipeline.label(r.from)} to ${pipeline.label(r.to)}` : `Rejected at ${pipeline.label(r.from)}` });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      results.push({ id, candidate_name: names.get(id) || null, ok: false, message: err.message });
    }
  }
  const succeeded = results.filter((r) => r.ok).length;
  return { action, summary: { requested: ids.length, succeeded, failed: ids.length - succeeded }, results };
}

// ---------- interviewer panel ----------
async function addInterviewer(user, id, interviewerId) {
  return withTransaction(async (client) => {
    await lockApplication(client, id);
    const { rows } = await client.query('SELECT id, name, role, is_active FROM users WHERE id = $1', [interviewerId]);
    if (!rows[0]) throw new HttpError(404, 'User not found');
    if (rows[0].role !== 'interviewer') throw new HttpError(422, `${rows[0].name} is a ${rows[0].role}. Only users with the interviewer role can be assigned.`);
    if (!rows[0].is_active) throw new HttpError(422, `${rows[0].name}'s account is deactivated.`);
    const ins = await client.query(
      `INSERT INTO application_interviewers (application_id, interviewer_id, assigned_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
      [id, interviewerId, user.id]);
    if (!ins.rowCount) throw new HttpError(409, `${rows[0].name} is already on this panel.`);
    await client.query('UPDATE applications SET updated_at = now() WHERE id = $1', [id]);
    await addHistory(client, { applicationId: id, eventType: 'interviewer_assigned', actorId: user.id, note: rows[0].name });
  });
}

async function removeInterviewer(user, id, interviewerId) {
  return withTransaction(async (client) => {
    await lockApplication(client, id);
    const { rows } = await client.query('SELECT name FROM users WHERE id = $1', [interviewerId]);
    const pending = await client.query(`SELECT 1 FROM interview_schedules WHERE application_id = $1 AND interviewer_id = $2 AND status = 'scheduled' LIMIT 1`, [id, interviewerId]);
    if (pending.rowCount) throw new HttpError(409, 'This interviewer has a scheduled interview for the application. Cancel or complete it before removing them.');
    const del = await client.query('DELETE FROM application_interviewers WHERE application_id = $1 AND interviewer_id = $2', [id, interviewerId]);
    if (!del.rowCount) throw new HttpError(404, 'That interviewer is not on this panel');
    await client.query('UPDATE applications SET updated_at = now() WHERE id = $1', [id]);
    await addHistory(client, { applicationId: id, eventType: 'interviewer_unassigned', actorId: user.id, note: rows[0]?.name || null });
  });
}

// ---------- feedback ----------
async function submitFeedback(user, id, body) {
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(422, 'rating must be a whole number from 1 to 5');
  if (!RECOMMENDATIONS.includes(body.recommendation)) throw new HttpError(422, `recommendation must be one of: ${RECOMMENDATIONS.join(', ')}`);
  const comments = requireString(body, 'comments', { max: 5000 });
  return withTransaction(async (client) => {
    await lockApplication(client, id);
    const onPanel = await client.query('SELECT 1 FROM application_interviewers WHERE application_id = $1 AND interviewer_id = $2', [id, user.id]);
    if (!onPanel.rowCount) throw new HttpError(404, 'Application not found'); // not assigned == invisible
    const fb = await client.query(
      `INSERT INTO interview_feedback (application_id, interviewer_id, rating, recommendation, comments) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [id, user.id, rating, body.recommendation, comments]);
    await client.query('UPDATE applications SET updated_at = now() WHERE id = $1', [id]);
    await addHistory(client, { applicationId: id, eventType: 'feedback_submitted', actorId: user.id, note: 'Feedback submitted', feedbackId: fb.rows[0].id });
    return fb.rows[0].id;
  });
}

module.exports = {
  listApplications, getApplication, getHistory, createApplication, updateApplication,
  advance, reject, reinstate, bulk, addInterviewer, removeInterviewer, submitFeedback, assertCanView,
};
