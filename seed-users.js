require('dotenv/config');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

const users = [
  { name: 'Riya Recruiter', email: 'recruiter@demo.com', password: 'Recruiter@123', role: 'recruiter' },
  { name: 'Arjun Interviewer', email: 'arjun@demo.com', password: 'Interviewer@123', role: 'interviewer' },
  { name: 'Meera Interviewer', email: 'meera@demo.com', password: 'Interviewer@123', role: 'interviewer' },
];

async function seed() {
  for (const u of users) {
    const hash = await bcrypt.hash(u.password, 10);
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT ((lower(email))) DO NOTHING`,
      [u.name, u.email.toLowerCase(), hash, u.role]
    );
  }
  console.log('Demo users ready.');
  await pool.end();
}

seed();
