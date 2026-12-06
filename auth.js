const jwt = require('jsonwebtoken');
const db = require('../db');

// Wraps async route handlers so errors reach the error handler in server.js.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Runs before protected routes. Reads the cookie, verifies the token, and
// loads the user FROM THE DATABASE, so role changes apply immediately.
const requireLogin = asyncHandler(async (req, res, next) => {
  const token = req.cookies.token;
  if (!token) return res.status(401).json({ error: 'Please log in.' });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }

  const result = await db.query('SELECT id, name, email, role FROM users WHERE id = $1', [payload.userId]);
  if (result.rowCount === 0) return res.status(401).json({ error: 'Account not found.' });

  req.user = result.rows[0];
  next();
});

// Use after requireLogin: requireRole('recruiter')
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'You do not have permission to do this.' });
  }
  next();
};

module.exports = { asyncHandler, requireLogin, requireRole };
