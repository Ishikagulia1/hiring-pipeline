// Realistic demo data: 5 openings, 24 applications across every stage, interviewer panels,
// feedback, scheduled interviews and a back-dated timeline (some applications are stalled > 10 days).
// Idempotent: does nothing if applications already exist. Run AFTER migrate and seed-users.
require('dotenv/config');
const { pool } = require('../src/db');
const { STAGES } = require('../src/pipeline');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const now = Date.now();
const ago = (days) => new Date(now - days * DAY);

const JOBS = [
  { title: 'Backend Engineer', department: 'Engineering', description: 'Build and maintain Node.js services and APIs.' },
  { title: 'Frontend Engineer', department: 'Engineering', description: 'Own the React web app and design system.' },
  { title: 'Sales Executive', department: 'Sales', description: 'Own outbound pipeline for mid-market customers.' },
  { title: 'Customer Support Associate', department: 'Support', description: 'Handle customer tickets and escalations.' },
  { title: 'Product Designer', department: 'Design', description: 'Design flows and prototypes for the core product.' },
];

// stage: final stage. daysInStage: how long ago it entered that stage. created: days since applied.
// rejectedFrom: for rejected ones. reinstated: rejected then reinstated back to `stage`.
const C = (name, job, source, stage, daysInStage, created, extra = {}) =>
  ({ name, job, source, stage, daysInStage, created, ...extra });
const CANDIDATES = [
  C('Aarav Mehta', 0, 'LinkedIn', 'applied', 2, 2),
  C('Diya Sharma', 0, 'Referral', 'applied', 13, 13),            // stalled
  C('Rohan Iyer', 0, 'Careers page', 'screening', 4, 9),
  C('Sneha Kapoor', 0, 'Job board', 'screening', 12, 25),        // stalled
  C('Vikram Nair', 0, 'LinkedIn', 'interview', 3, 20),
  C('Ishita Rao', 0, 'Referral', 'offer', 6, 34),
  C('Karan Malhotra', 0, 'Agency', 'hired', 0.04, 41),           // hired today
  C('Neha Joshi', 1, 'LinkedIn', 'applied', 1, 1),
  C('Aditya Verma', 1, 'Careers page', 'screening', 5, 11),
  C('Pooja Reddy', 1, 'Referral', 'interview', 11, 30),          // stalled
  C('Rahul Bansal', 1, 'Job board', 'interview', 2, 16),
  C('Ananya Das', 1, 'LinkedIn', 'offer', 14, 45),               // stalled
  C('Manish Gupta', 1, 'Agency', 'rejected', 20, 52, { rejectedFrom: 'screening', reason: 'Skills did not match the role.' }),
  C('Tanvi Chawla', 2, 'Referral', 'applied', 15, 15),           // stalled
  C('Arnav Singh', 2, 'LinkedIn', 'screening', 6, 14),
  C('Meghna Bose', 2, 'Careers page', 'interview', 4, 24),
  C('Yash Patel', 2, 'Job board', 'hired', 3, 58),
  C('Simran Kaur', 2, 'Other', 'rejected', 9, 33, { rejectedFrom: 'interview', reason: 'Salary expectations too high.' }),
  C('Dev Khanna', 3, 'Careers page', 'applied', 3, 3),
  C('Lakshmi Menon', 3, 'LinkedIn', 'screening', 18, 40),        // stalled
  C('Harsh Vora', 3, 'Referral', 'offer', 5, 29),
  C('Zoya Ali', 4, 'LinkedIn', 'applied', 4, 4),
  C('Nikhil Saxena', 4, 'Agency', 'interview', 8, 36),
  C('Kavya Pillai', 4, 'Job board', 'screening', 7, 19, { reinstated: true, reason: 'Withdrew, then re-engaged.' }),
];

// Interviewers (by email) assigned to candidates from Screening onwards.
const PANELS = [['arjun@demo.com', 'meera@demo.com'], ['meera@demo.com', 'kabir@demo.com'], ['arjun@demo.com'], ['kabir@demo.com', 'arjun@demo.com', 'meera@demo.com']];
const FEEDBACK = [
  'Strong fundamentals and clear communication. Recommend moving forward.',
  'Good problem-solving, but needs more depth on system design. Borderline.',
  'Excellent culture fit and relevant experience. Strong hire.',
  'Candidate was well prepared and asked thoughtful questions about the team.',
];

async function seed() {
  const existing = await pool.query('SELECT count(*)::int AS n FROM applications');
  if (existing.rows[0].n > 0) { console.log('Applications already exist, skipping demo data.'); return pool.end(); }

  const rec = await pool.query("SELECT id FROM users WHERE email = 'recruiter@demo.com'");
  if (rec.rowCount === 0) throw new Error('Run seed-users first (npm run seed does both).');
  const recruiterId = rec.rows[0].id;
  const interviewers = {};
  for (const r of (await pool.query("SELECT id, email FROM users WHERE role = 'interviewer'")).rows) interviewers[r.email] = r.id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const jobIds = [];
    for (const j of JOBS) {
      const found = await client.query('SELECT id FROM job_openings WHERE title = $1', [j.title]);
      if (found.rowCount) { jobIds.push(found.rows[0].id); continue; }
      const r = await client.query(
        'INSERT INTO job_openings (title, department, description, created_by, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [j.title, j.department, j.description, recruiterId, ago(70)]
      );
      jobIds.push(r.rows[0].id);
    }

    let n = 0;
    for (const c of CANDIDATES) {
      n += 1;
      const createdAt = ago(c.created);
      const finalEntry = ago(c.daysInStage);
      const rejected = c.stage === 'rejected';
      const pathEnd = rejected ? c.rejectedFrom : c.stage; // last pipeline stage reached
      const steps = STAGES.indexOf(pathEnd);               // number of stage_changed events

      // Time we ENTER pathEnd: for plain candidates = finalEntry; for rejected/reinstated, earlier.
      let reachedAt = finalEntry;
      if (c.reinstated) reachedAt = ago(c.daysInStage + 4);
      if (rejected) reachedAt = ago(c.daysInStage + 2);
      const stageEnteredAt = finalEntry; // arrival / rejection / reinstatement time

      const email = c.name.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.com';
      const app = await client.query(
        `INSERT INTO applications
           (job_opening_id, candidate_name, email, source, notes, stage, rejected_from_stage,
            stage_entered_at, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [jobIds[c.job], c.name, email, c.source, c.reason && !rejected ? c.reason : '',
         c.stage, rejected ? c.rejectedFrom : null, stageEnteredAt, recruiterId, createdAt, stageEnteredAt]
      );
      const id = app.rows[0].id;

      const event = (type, from, to, actorId, comment, at) => client.query(
        `INSERT INTO application_events (application_id, event_type, from_stage, to_stage, actor_id, comment, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, type, from, to, actorId, comment, at]);

      await event('created', null, 'applied', recruiterId, null, createdAt);
      for (let i = 1; i <= steps; i++) {
        // spread stage changes between creation and the time pathEnd was reached
        const at = new Date(createdAt.getTime() + ((reachedAt.getTime() - createdAt.getTime()) * i) / steps);
        await event('stage_changed', STAGES[i - 1], STAGES[i], recruiterId, null, at);
      }
      if (rejected) await event('rejected', pathEnd, 'rejected', recruiterId, c.reason, finalEntry);
      if (c.reinstated) {
        await event('rejected', pathEnd, 'rejected', recruiterId, c.reason, ago(c.daysInStage + 2));
        await event('reinstated', 'rejected', pathEnd, recruiterId, null, finalEntry);
      }

      // Panel + feedback for anyone who reached Screening or beyond.
      if (steps >= 1) {
        const panel = PANELS[n % PANELS.length];
        for (const email2 of panel) {
          await client.query(
            'INSERT INTO application_interviewers (application_id, user_id, assigned_by, assigned_at) VALUES ($1,$2,$3,$4)',
            [id, interviewers[email2], recruiterId, reachedAt]);
        }
        if (steps >= 2) { // reached Interview or later: leave feedback
          const reviewers = panel.slice(0, 2);
          for (let k = 0; k < reviewers.length; k++) {
            const at = new Date(Math.min(now, reachedAt.getTime() + (k + 1) * 3 * HOUR));
            await client.query(
              `INSERT INTO application_events (application_id, event_type, actor_id, comment, created_at)
               VALUES ($1,'feedback',$2,$3,$4)`, [id, interviewers[reviewers[k]], FEEDBACK[(n + k) % FEEDBACK.length], at]);
          }
        }
      }

      // Scheduled interviews for people currently in the Interview stage (some this week, some next).
      if (c.stage === 'interview') {
        const when = n % 3 === 0 ? new Date(now + 9 * DAY) : new Date(now + (n % 2 ? 2 : -2) * HOUR);
        await client.query('INSERT INTO interviews (application_id, scheduled_at, created_by) VALUES ($1,$2,$3)', [id, when, recruiterId]);
      }
    }

    await client.query('COMMIT');
    console.log(`Demo data ready: ${JOBS.length} openings, ${CANDIDATES.length} applications.`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
