const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const authRoutes = require('./routes/auth');
const jobRoutes = require('./routes/jobs');
const applicationRoutes = require('./routes/applications');
const userRoutes = require('./routes/users');
const alertRoutes = require('./routes/alerts');
const dashboardRoutes = require('./routes/dashboard');
const assignmentRoutes = require('./routes/assignments');
const { requireLogin } = require('./middleware/auth');

const app = express();
app.set('trust proxy', 1); // Render sits behind a proxy; needed for secure cookies

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api/auth', authRoutes);
app.use('/api/jobs', requireLogin, jobRoutes);
app.use('/api/applications', requireLogin, applicationRoutes);
app.use('/api/users', requireLogin, userRoutes);
app.use('/api/alerts', requireLogin, alertRoutes);
app.use('/api/dashboard', requireLogin, dashboardRoutes);
app.use('/api/assignments', requireLogin, assignmentRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Bad JSON bodies get a 400 instead of a 500.
// Last-resort error handler: log details, send a safe message.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON in request body.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

module.exports = app;
