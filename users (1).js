const express = require('express');
const db = require('../db');
const { asyncHandler, requireRole } = require('../middleware/auth');

const router = express.Router();

// Recruiters need this list to choose who to put on an interview panel.
router.get('/interviewers', requireRole('recruiter'), asyncHandler(async (req, res) => {
  const result = await db.query(
    "SELECT id, name, email FROM users WHERE role = 'interviewer' ORDER BY name"
  );
  res.json({ users: result.rows });
}));

module.exports = router;
