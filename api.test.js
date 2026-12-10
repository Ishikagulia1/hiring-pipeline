// Integration tests. They WIPE and re-seed the database in TEST_DATABASE_URL - point it at a throwaway database.
// Run: TEST_DATABASE_URL=postgresql://... npm test      (skipped automatically when the variable is absent)
const test = require('node:test');
const assert = require('node:assert/strict');

const DB = process.env.TEST_DATABASE_URL;
const skip = DB ? false : 'TEST_DATABASE_URL not set';

let server; let base; let pool; let recruiter; let sam; let lena;

const call = async (method, path, token, body) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* csv */ }
  return { status: res.status, json, text, headers: res.headers };
};
const login = async (email, password) => (await call('POST', '/auth/login', null, { email, password })).json.token;

let seq = 0;
async function newJob(status = 'open') {
  const r = await call('POST', '/jobs', recruiter, { title: `Test Job ${Date.now()}-${++seq}`, department: 'QA', description: 'for tests', status });
  assert.equal(r.status, 201);
  return r.json.job;
}
async function newApp(jobId, name = 'Test Candidate') {
  const r = await call('POST', '/applications', recruiter, { job_id: jobId, candidate_name: name, email: `t${Date.now()}${++seq}@example.com`, source: 'linkedin' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.application;
}
async function interviewerId(email) {
  return (await pool.query('SELECT id FROM users WHERE email = $1', [email])).rows[0].id;
}

test.before(async () => {
  if (skip) return;
  process.env.DATABASE_URL = DB;
  process.env.JWT_SECRET = 'test-secret-not-for-production';
  process.env.DATABASE_SSL = process.env.DATABASE_SSL || (/localhost|127\.0\.0\.1/.test(DB) ? 'false' : 'true');
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/config/db'));
  await migrate({ reset: true, seed: true });
  const app = require('../src/app');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  recruiter = await login('recruiter@acme.test', 'Recruiter#2026');
  sam = await login('sam@acme.test', 'Interviewer#2026');
  lena = await login('lena@acme.test', 'Interviewer#2026');
});
test.after(async () => { if (server) server.close(); if (pool) await pool.end(); });

test('authentication: login, bad password, missing token, /me', { skip }, async () => {
  assert.ok(recruiter && sam);
  assert.equal((await call('POST', '/auth/login', null, { email: 'recruiter@acme.test', password: 'wrong' })).status, 401);
  assert.equal((await call('POST', '/auth/login', null, { email: 'nobody@acme.test', password: 'x' })).status, 401);
  assert.equal((await call('GET', '/applications')).status, 401);
  assert.equal((await call('GET', '/applications', 'garbage')).status, 401);
  const me = await call('GET', '/auth/me', sam);
  assert.equal(me.json.user.role, 'interviewer');
  assert.equal(me.json.user.password_hash, undefined);
});

test('role authorization is enforced on the server', { skip }, async () => {
  for (const [m, p, b] of [['POST', '/jobs', { title: 'x', department: 'y' }], ['GET', '/users'], ['GET', '/jobs'], ['POST', '/applications/bulk', { action: 'advance', ids: [1] }],
    ['GET', '/applications/export.csv'], ['GET', '/alerts'], ['GET', '/dashboard']]) {
    assert.equal((await call(m, p, sam, b)).status, 403, `${m} ${p} should be forbidden to interviewers`);
  }
  assert.equal((await call('GET', '/dashboard/interviewer', recruiter)).status, 403);
});

test('interviewers only see applications they are assigned to', { skip }, async () => {
  const mine = await call('GET', '/applications?page_size=50', sam);
  assert.ok(mine.json.total > 0);
  assert.ok(mine.json.items.every((a) => a.panel.some((p) => p.name === 'Sam Okafor')));

  const all = await call('GET', '/applications?page_size=50', recruiter);
  assert.ok(all.json.total > mine.json.total, 'recruiter sees more than one interviewer');
  const foreign = all.json.items.find((a) => !a.panel.some((p) => p.name === 'Sam Okafor'));
  assert.equal((await call('GET', `/applications/${foreign.id}`, sam)).status, 404);
  assert.equal((await call('GET', `/applications/${foreign.id}/history`, sam)).status, 404);
  assert.equal((await call('POST', `/applications/${foreign.id}/feedback`, sam, { rating: 4, recommendation: 'yes', comments: 'x' })).status, 404);
  // Even a recruiter-only filter cannot be used to widen the view.
  const sneaky = await call('GET', `/applications?page_size=50&interviewer_id=${await interviewerId('lena@acme.test')}`, sam);
  assert.ok(sneaky.json.items.every((a) => a.panel.some((p) => p.name === 'Sam Okafor')));
  // Interviewers cannot change stages.
  const own = mine.json.items[0];
  for (const action of ['advance', 'reject', 'reinstate']) assert.equal((await call('POST', `/applications/${own.id}/${action}`, sam, {})).status, 403);
});

test('creating applications: validation, stage, history, duplicates, closed jobs', { skip }, async () => {
  const job = await newJob();
  const bad = await call('POST', '/applications', recruiter, { job_id: job.id, candidate_name: 'A', email: 'not-an-email', source: 'linkedin' });
  assert.equal(bad.status, 422);
  const a = await newApp(job.id, 'Ada Lovelace');
  assert.equal(a.stage, 'applied');
  assert.equal(a.display_stage, 'applied');
  const dup = await call('POST', '/applications', recruiter, { job_id: job.id, candidate_name: 'Ada', email: a.email, source: 'other' });
  assert.equal(dup.status, 409);
  const hist = await call('GET', `/applications/${a.id}/history`, recruiter);
  assert.equal(hist.json.items.length, 1);
  assert.equal(hist.json.items[0].event_type, 'created');
  const closed = await newJob('closed');
  assert.equal((await call('POST', '/applications', recruiter, { job_id: closed.id, candidate_name: 'B', email: 'b@example.com', source: 'other' })).status, 409);
  const edit = await call('PATCH', `/applications/${a.id}`, recruiter, { notes: 'Great portfolio', source: 'referral' });
  assert.equal(edit.json.application.notes, 'Great portfolio');
});

test('stage transitions: valid, skipping, rejection, reinstatement to exact previous stage', { skip }, async () => {
  const job = await newJob();
  const a = await newApp(job.id);
  let r = await call('POST', `/applications/${a.id}/advance`, recruiter, { to_stage: 'screening' });
  assert.equal(r.status, 200);
  assert.equal(r.json.application.stage, 'screening');

  r = await call('POST', `/applications/${a.id}/advance`, recruiter, { to_stage: 'offer' });
  assert.equal(r.status, 422);
  assert.match(r.json.error, /Cannot skip from Screening to Offer/);

  await call('POST', `/applications/${a.id}/advance`, recruiter, {}); // -> interview
  r = await call('POST', `/applications/${a.id}/reject`, recruiter, { reason: 'Not a fit' });
  assert.equal(r.json.application.display_stage, 'rejected');
  assert.equal(r.json.application.stage, 'interview', 'stage is preserved while rejected');

  r = await call('POST', `/applications/${a.id}/advance`, recruiter, {});
  assert.equal(r.status, 409);
  assert.match(r.json.error, /rejected/);
  assert.equal((await call('POST', `/applications/${a.id}/reject`, recruiter, {})).status, 409);

  r = await call('POST', `/applications/${a.id}/reinstate`, recruiter, {});
  assert.equal(r.json.application.stage, 'interview', 'reinstated to the exact previous stage, not Applied');
  assert.equal(r.json.application.display_stage, 'interview');
  assert.equal((await call('POST', `/applications/${a.id}/reinstate`, recruiter, {})).status, 409);

  for (let i = 0; i < 2; i++) await call('POST', `/applications/${a.id}/advance`, recruiter, {}); // offer, hired
  assert.equal((await call('POST', `/applications/${a.id}/advance`, recruiter, {})).status, 409);

  const types = (await call('GET', `/applications/${a.id}/history`, recruiter)).json.items.map((h) => h.event_type);
  assert.deepEqual(types.reverse(), ['created', 'stage_changed', 'stage_changed', 'rejected', 'reinstated', 'stage_changed', 'stage_changed']);
});

test('bulk operations report success and failure per candidate', { skip }, async () => {
  const job = await newJob();
  const fresh = await newApp(job.id, 'Fresh');
  const rejected = await newApp(job.id, 'Rejected');
  await call('POST', `/applications/${rejected.id}/reject`, recruiter, {});
  const hired = await newApp(job.id, 'Hired');
  for (let i = 0; i < 4; i++) await call('POST', `/applications/${hired.id}/advance`, recruiter, {});

  const r = await call('POST', '/applications/bulk', recruiter, { action: 'advance', ids: [fresh.id, rejected.id, hired.id, 99999999] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.summary, { requested: 4, succeeded: 1, failed: 3 });
  const by = Object.fromEntries(r.json.results.map((x) => [x.id, x]));
  assert.equal(by[fresh.id].ok, true);
  assert.match(by[rejected.id].message, /Reinstate/);
  assert.match(by[hired.id].message, /final stage/);
  assert.match(by[99999999].message, /not found/i);
  assert.equal((await call('GET', `/applications/${fresh.id}`, recruiter)).json.application.stage, 'screening');

  const rej = await call('POST', '/applications/bulk', recruiter, { action: 'reject', ids: [fresh.id, rejected.id], reason: 'Position filled' });
  assert.deepEqual(rej.json.summary, { requested: 2, succeeded: 1, failed: 1 });
  assert.equal((await call('POST', '/applications/bulk', recruiter, { action: 'advance', ids: [] })).status, 422);
});

test('history and feedback are immutable at the database level', { skip }, async () => {
  const job = await newJob();
  const a = await newApp(job.id);
  await assert.rejects(pool.query('UPDATE application_history SET note = $1 WHERE application_id = $2', ['tampered', a.id]), /append-only/);
  await assert.rejects(pool.query('DELETE FROM application_history WHERE application_id = $1', [a.id]), /append-only/);
  await assert.rejects(pool.query('TRUNCATE application_history'), /append-only/);
  await assert.rejects(pool.query('UPDATE interview_feedback SET rating = 1'), /append-only/);
  await assert.rejects(pool.query('DELETE FROM interview_feedback'), /append-only/);
  // Deleting an application that has history is refused too (ON DELETE RESTRICT).
  await assert.rejects(pool.query('DELETE FROM applications WHERE id = $1', [a.id]));
  const hist = await call('GET', `/applications/${a.id}/history`, recruiter);
  assert.equal(hist.json.items.length, 1);
  // No API route exists to edit or delete history.
  assert.equal((await call('DELETE', `/applications/${a.id}/history`, recruiter)).status, 404);
  assert.equal((await call('PATCH', `/applications/${a.id}/history`, recruiter, {})).status, 404);
});

test('interviewer panel and feedback', { skip }, async () => {
  const job = await newJob();
  const a = await newApp(job.id);
  const samId = await interviewerId('sam@acme.test');
  const lenaId = await interviewerId('lena@acme.test');
  const recId = await interviewerId('recruiter@acme.test');

  const notInterviewer = await call('POST', `/applications/${a.id}/interviewers`, recruiter, { interviewer_id: recId });
  assert.equal(notInterviewer.status, 422);
  assert.match(notInterviewer.json.error, /interviewer role/);
  // The database enforces it too, bypassing the API.
  await assert.rejects(pool.query('INSERT INTO application_interviewers (application_id, interviewer_id, assigned_by) VALUES ($1,$2,$2)', [a.id, recId]), /interviewer role/);

  assert.equal((await call('POST', `/applications/${a.id}/interviewers`, recruiter, { interviewer_id: samId })).status, 201);
  assert.equal((await call('POST', `/applications/${a.id}/interviewers`, recruiter, { interviewer_id: samId })).status, 409);
  assert.equal((await call('POST', `/applications/${a.id}/interviewers`, recruiter, { interviewer_id: lenaId })).status, 201);

  assert.equal((await call('POST', `/applications/${a.id}/feedback`, recruiter, { rating: 4, recommendation: 'yes', comments: 'x' })).status, 403);
  assert.equal((await call('POST', `/applications/${a.id}/feedback`, sam, { rating: 9, recommendation: 'yes', comments: 'x' })).status, 422);
  assert.equal((await call('POST', `/applications/${a.id}/feedback`, sam, { rating: 4, recommendation: 'yes', comments: 'Thoughtful answers' })).status, 201);

  const recView = (await call('GET', `/applications/${a.id}/history`, recruiter)).json.items.filter((h) => h.event_type === 'feedback_submitted');
  assert.equal(recView.length, 1);
  assert.equal(recView[0].comments, 'Thoughtful answers');
  // Lena (on the panel) does not see Sam's feedback; Sam does.
  assert.equal((await call('GET', `/applications/${a.id}/history`, lena)).json.items.filter((h) => h.event_type === 'feedback_submitted').length, 0);
  assert.equal((await call('GET', `/applications/${a.id}/history`, sam)).json.items.filter((h) => h.event_type === 'feedback_submitted').length, 1);
});

test('search, filters, sorting and pagination happen on the server', { skip }, async () => {
  const page1 = await call('GET', '/applications?page_size=5&page=1&sort=applied&order=asc', recruiter);
  assert.equal(page1.json.items.length, 5);
  assert.ok(page1.json.total > 5);
  assert.equal(page1.json.total_pages, Math.ceil(page1.json.total / 5));
  const dates = page1.json.items.map((a) => new Date(a.created_at).getTime());
  assert.deepEqual([...dates].sort((x, y) => x - y), dates);
  const page2 = await call('GET', '/applications?page_size=5&page=2&sort=applied&order=asc', recruiter);
  assert.ok(!page2.json.items.some((a) => page1.json.items.find((b) => b.id === a.id)));

  const q = await call('GET', '/applications?q=MAYA', recruiter);
  assert.equal(q.json.total, 1);
  assert.equal(q.json.items[0].candidate_name, 'Maya Chen');
  assert.equal((await call('GET', '/applications?q=okafor%25', recruiter)).json.total, 0, 'wildcards are escaped');
  assert.equal((await call('GET', '/applications?q=example.com', recruiter)).json.total > 5, true, 'email search works');

  const offer = await call('GET', '/applications?stage=offer&page_size=50', recruiter);
  assert.ok(offer.json.total > 0 && offer.json.items.every((a) => a.display_stage === 'offer'));
  const rej = await call('GET', '/applications?stage=rejected&page_size=50', recruiter);
  assert.ok(rej.json.total > 0 && rej.json.items.every((a) => a.rejected_at));
  const src = await call('GET', '/applications?source=referral&page_size=50', recruiter);
  assert.ok(src.json.items.every((a) => a.source === 'referral'));
  const sorted = await call('GET', '/applications?sort=stage&order=asc&stage=active&page_size=50', recruiter);
  const rank = ['applied', 'screening', 'interview', 'offer'];
  const ranks = sorted.json.items.map((a) => rank.indexOf(a.stage));
  assert.deepEqual([...ranks].sort((x, y) => x - y), ranks);
});

test('archiving a job hides it but preserves applications; archived jobs are read-only', { skip }, async () => {
  const job = await newJob();
  const a = await newApp(job.id);
  assert.equal((await call('POST', `/jobs/${job.id}/archive`, recruiter)).status, 200);
  assert.equal((await call('GET', '/jobs', recruiter)).json.items.some((j) => j.id === job.id), false);
  assert.equal((await call('GET', '/jobs?archived=true', recruiter)).json.items.some((j) => j.id === job.id), true);
  assert.equal((await call('GET', `/applications?job_id=${job.id}`, recruiter)).json.total, 0, 'hidden from default view');
  assert.equal((await call('GET', `/applications?job_id=${job.id}&include_archived=true`, recruiter)).json.total, 1, 'but not destroyed');
  assert.equal((await call('POST', `/applications/${a.id}/advance`, recruiter, {})).status, 409);
  await call('POST', `/jobs/${job.id}/restore`, recruiter);
  assert.equal((await call('POST', `/applications/${a.id}/advance`, recruiter, {})).status, 200);
  assert.equal((await call('PATCH', `/jobs/${job.id}`, recruiter, { status: 'closed' })).json.job.status, 'closed');
});

test('stalled alerts: appear after 10 days, dismiss, and reappear after advancing and stalling again', { skip }, async () => {
  const job = await newJob();
  const a = await newApp(job.id);
  const inAlerts = async () => (await call('GET', '/alerts', recruiter)).json.items.some((x) => x.application_id === a.id);
  const backdate = (days) => pool.query(`UPDATE applications SET stage_entered_at = now() - make_interval(days => $2) WHERE id = $1`, [a.id, days]);

  assert.equal(await inAlerts(), false);
  await backdate(10); // exactly 10 days is not "more than ten"
  await pool.query(`UPDATE applications SET stage_entered_at = now() - interval '10 days' + interval '1 minute' WHERE id = $1`, [a.id]);
  assert.equal(await inAlerts(), false);
  await backdate(11);
  assert.equal(await inAlerts(), true);
  const before = (await call('GET', '/alerts/count', recruiter)).json.count;

  assert.equal((await call('POST', `/alerts/${a.id}/dismiss`, sam)).status, 403);
  assert.equal((await call('POST', `/alerts/${a.id}/dismiss`, recruiter)).status, 200);
  assert.equal(await inAlerts(), false);
  assert.equal((await call('GET', '/alerts/count', recruiter)).json.count, before - 1);
  assert.equal((await call('POST', `/alerts/${a.id}/dismiss`, recruiter)).status, 409, 'already dismissed');

  await call('POST', `/applications/${a.id}/advance`, recruiter, {});
  assert.equal(await inAlerts(), false, 'fresh stage, no alert yet');
  await backdate(12);
  assert.equal(await inAlerts(), true, 'dismissal of the old stage must not suppress the new one');
  assert.equal((await call('POST', '/alerts/99999999/dismiss', recruiter)).status, 404);
});

test('dashboard numbers come from the database and interviews are counted', { skip }, async () => {
  const d1 = (await call('GET', '/dashboard', recruiter)).json;
  assert.ok(d1.cards.open_positions >= 5);
  assert.equal(d1.by_stage.length, 6);
  assert.equal(d1.weekly.length, 13);
  assert.ok(d1.by_job.length >= 5);

  const job = await newJob();
  const a = await newApp(job.id);
  const samId = await interviewerId('sam@acme.test');
  await call('POST', `/applications/${a.id}/interviewers`, recruiter, { interviewer_id: samId });
  const lenaId = await interviewerId('lena@acme.test');
  assert.equal((await call('POST', `/applications/${a.id}/interviews`, recruiter, { interviewer_id: lenaId, scheduled_at: new Date().toISOString() })).status, 422, 'must be on the panel');
  const s = await call('POST', `/applications/${a.id}/interviews`, recruiter, { interviewer_id: samId, scheduled_at: new Date().toISOString(), location: 'Zoom' });
  assert.equal(s.status, 201);
  const d2 = (await call('GET', '/dashboard', recruiter)).json;
  assert.equal(d2.cards.interviews_this_week, d1.cards.interviews_this_week + 1);
  assert.equal(d2.cards.active_applications, d1.cards.active_applications + 1);
  const iv = s.json.interviews[0];
  await call('PATCH', `/interviews/${iv.id}`, recruiter, { status: 'cancelled' });
  assert.equal((await call('GET', '/dashboard', recruiter)).json.cards.interviews_this_week, d1.cards.interviews_this_week);
  assert.equal((await call('GET', '/dashboard/interviewer', sam)).status, 200);
});

test('CSV export contains open applications only', { skip }, async () => {
  const r = await call('GET', '/applications/export.csv', recruiter);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/csv/);
  assert.match(r.text, /Current stage/);
  assert.match(r.text, /Maya Chen/);
  assert.doesNotMatch(r.text, /Rohan Mehta/, 'rejected candidates are not open');
  assert.doesNotMatch(r.text, /Grace Liu/, 'hired candidates are not open');
});
