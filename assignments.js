const express = require('express');
const db = require('../db');
const { asyncHandler, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('recruiter'));

// Every interviewer with the applications they are on the panel for.
router.get('/', asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT u.id AS user_id, u.name, u.email,
            a.id AS application_id, a.candidate_name, a.stage, j.title AS job_title
     FROM users u
     LEFT JOIN application_interviewers ai ON ai.user_id = u.id
     LEFT JOIN applications a ON a.id = ai.application_id
     LEFT JOIN job_openings j ON j.id = a.job_opening_id
     WHERE u.role = 'interviewer'
     ORDER BY u.name, j.title, a.candidate_name`
  );
  const byUser = new Map();
  for (const row of result.rows) {
    if (!byUser.has(row.user_id)) {
      byUser.set(row.user_id, { id: row.user_id, name: row.name, email: row.email, applications: [] });
    }
    if (row.application_id) {
      byUser.get(row.user_id).applications.push({
        id: row.application_id, candidate_name: row.candidate_name, stage: row.stage, job_title: row.job_title,
      });
    }
  }
  res.json({ interviewers: [...byUser.values()] });
}));

module.exports = router;
