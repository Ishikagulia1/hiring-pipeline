const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { query } = require('../config/db');
const { HttpError } = require('../utils/errors');
const { asyncHandler } = require('../utils/http');

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

exports.login = asyncHandler(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) throw new HttpError(422, 'Email and password are required');
  const { rows } = await query('SELECT id, email, name, role, is_active, password_hash FROM users WHERE email = $1', [email]);
  const user = rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok || !user.is_active) throw new HttpError(401, 'Incorrect email or password');
  const token = jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  res.json({ token, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

exports.me = (req, res) => {
  const { id, email, name, role } = req.user;
  res.json({ user: { id, email, name, role } });
};
