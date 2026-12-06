const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { asyncHandler, requireLogin } = require('../middleware/auth');

const router = express.Router();

router.post('/login', asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const result = await db.query(
    'SELECT id, name, email, role, password_hash FROM users WHERE lower(email) = $1',
    [email]
  );
  const user = result.rows[0];
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  // Same message for "no such user" and "wrong password" on purpose.
  if (!ok) return res.status(401).json({ error: 'Invalid email or password.' });

  const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.cookie('token', token, {
    httpOnly: true,                                   // JavaScript cannot read it
    sameSite: 'lax',                                  // basic CSRF protection
    secure: process.env.NODE_ENV === 'production',    // HTTPS only when deployed
    maxAge: 8 * 60 * 60 * 1000,
  });
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get('/me', requireLogin, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
