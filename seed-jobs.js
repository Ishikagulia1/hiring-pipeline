require('dotenv/config');
const { pool } = require('../src/db');

const jobs = [
  { title: 'Backend Engineer', department: 'Engineering', description: 'Build and maintain Node.js services and APIs.' },
  { title: 'Sales Executive', department: 'Sales', description: 'Own outbound pipeline for mid-market customers.' },
  { title: 'Customer Support Associate', department: 'Support', description: 'Handle customer tickets and escalations.' },
];

async function seed() {
  const existing = await pool.query('SELECT count(*)::int AS n FROM job_openings');
  if (existing.rows[0].n > 0) {
    console.log('Jobs already exist, skipping.');
    return pool.end();
  }
  const recruiter = await pool.query("SELECT id FROM users WHERE role = 'recruiter' ORDER BY id LIMIT 1");
  for (const j of jobs) {
    await pool.query(
      'INSERT INTO job_openings (title, department, description, created_by) VALUES ($1, $2, $3, $4)',
      [j.title, j.department, j.description, recruiter.rows[0].id]
    );
  }
  console.log('Demo job openings ready.');
  await pool.end();
}

seed();
