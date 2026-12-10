# Hiring Pipeline

A shared hiring pipeline for a small recruiting team. Recruiters open positions, move candidates through
**Applied → Screening → Interview → Offer → Hired**, assign interview panels and watch for stalled candidates.
Interviewers see only the applications they are assigned to and leave feedback. The assignment brief is kept in
[`docs/assignment-brief.md`](docs/assignment-brief.md).

**Stack:** React + Vite + Tailwind + Recharts · Node + Express · PostgreSQL (Supabase) · JWT + bcrypt.

```
hiring-pipeline/
├── database/   schema.sql, seed.sql
├── backend/    Express API (src/{config,controllers,middleware,routes,services,utils,db}) + tests/
├── frontend/   React app (src/{components,pages,layouts,services,hooks,context,utils})
├── docs/       architecture, schema, plan, decisions, ai-prompts, assignment-brief
├── README.md · SUBMISSION.md · .gitignore
```

## Demo credentials (seed data only)

| Role | Email | Password |
|------|-------|----------|
| Recruiter | `recruiter@acme.test` | `Recruiter#2026` |
| Interviewer | `sam@acme.test` | `Interviewer#2026` |
| Interviewer | `lena@acme.test` | `Interviewer#2026` |
| Interviewer | `marco@acme.test` | `Interviewer#2026` |
| Interviewer | `aisha@acme.test` | `Interviewer#2026` |

These exist only because `database/seed.sql` creates them (stored bcrypt-hashed). Change or deactivate them on any real deployment.

## Run it locally (Windows PowerShell)

Prerequisites: Node.js 18+ and a PostgreSQL database. Easiest: a free Supabase project (see Deployment), or local Postgres 13+.

```powershell
# 1. Backend
cd backend
npm install
Copy-Item .env.example .env
# Edit .env: set DATABASE_URL, JWT_SECRET (generate one below), DATABASE_SSL=false for local Postgres
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
npm run db:reset        # creates tables and loads demo data (DESTROYS existing app tables in that database)
npm run dev             # API on http://localhost:4000  (check /api/health)

# 2. Frontend (new terminal)
cd frontend
npm install
npm run dev             # http://localhost:5173  (Vite proxies /api to :4000, so no .env needed locally)
```

`npm run db:migrate` creates tables only; `npm run db:seed` runs migrate + demo data (fails if demo users already exist).
If seeding on Supabase complains that `crypt` or `gen_salt` does not exist, run `CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;` first.

## Tests

```powershell
cd backend
npm run test:unit       # pure pipeline-rule and CSV tests, no database needed
```

Integration tests (login, role checks, interviewer isolation, transitions, bulk results, history immutability, alerts,
dashboard, CSV) need a **throwaway** Postgres database, because they drop and re-seed it:

```powershell
$env:TEST_DATABASE_URL = "postgresql://user:pass@localhost:5432/hiring_test"
npm test
```

Without `TEST_DATABASE_URL` the integration tests are reported as skipped, not passed.

## How the ten goals map to the code

| Goal | Where |
|------|-------|
| 1 Accounts and roles | `middleware/auth.js` (JWT + live user lookup), `routes/index.js` (role per route), `applicationService.assertCanView` |
| 2 Job openings | `controllers/jobController.js`, `pages/Jobs.jsx` |
| 3 Applications | `services/applicationService.js`, `pages/JobDetail.jsx`, `ApplicationFormModal.jsx` |
| 4 Pipeline rules | `utils/pipeline.js` (pure rules) + `applicationService.advance/reject/reinstate` |
| 5 Interview panel | `application_interviewers` table + role trigger, `addInterviewer`, `pages/Assignments.jsx` |
| 6 Search/filter/sort/paginate | `applicationService.listApplications` (all SQL) |
| 7 Bulk + CSV | `applicationService.bulk`, `applicationController.exportCsv`, `utils/csv.js` |
| 8 Dashboard | `controllers/dashboardController.js`, `pages/Dashboard.jsx`, `interview_schedules` table |
| 9 Immutable history | `application_history` + `interview_feedback` with `forbid_modification()` triggers |
| 10 Stalled alerts | `controllers/alertController.js`, `alert_dismissals` keyed by `stage_entered_at` |

## Deployment (Supabase + Render + Vercel, all free tiers)

Deploy in this order. Never commit connection strings or secrets; enter them only in each host's environment-variable settings.

**1. Database (Supabase)**
1. Create a project; note the database password you choose.
2. Open *SQL Editor*, run `database/schema.sql`, then `database/seed.sql`.
3. *Project Settings → Database → Connection string*: copy the **pooler** URI (Render's free tier is IPv4-only and Supabase's direct host is IPv6-only). Replace `[YOUR-PASSWORD]`.

**2. Backend (Render, Web Service)**
- Root directory `backend` · Build command `npm install` · Start command `npm start` · Health check path `/api/health`
- Environment variables: `DATABASE_URL` (pooler URI), `DATABASE_SSL=true`, `JWT_SECRET` (long random string), `CORS_ORIGIN` (your Vercel URL, no trailing slash; comma-separate multiple), `NODE_VERSION=20`
- The free tier sleeps after ~15 idle minutes; the first request can take about a minute.

**3. Frontend (Vercel)**
- Root directory `frontend` · Framework preset Vite · Build `npm run build` · Output `dist`
- Environment variable: `VITE_API_URL=https://<your-render-service>.onrender.com/api`
- `frontend/vercel.json` rewrites all paths to `index.html` so refreshing deep links works.
- After the first deploy, put the Vercel URL into Render's `CORS_ORIGIN` and redeploy the backend.

**4. Test the live site**
Open `https://<render>/api/health` (expect `{"status":"ok"}`), then the Vercel URL. Sign in as the recruiter and check the dashboard
numbers and the alerts badge; sign in as `sam@acme.test` in a private window and confirm only his assignments appear.

## Git and GitHub (PowerShell)

```powershell
cd hiring-pipeline
git init -b main
git add .
git status                      # confirm no .env files or node_modules are listed
git commit -m "Import generated baseline: schema, API, UI, docs (AI-generated in one session; untested end to end)"
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

Then keep the history honest: from here on, commit only work you actually do, when you do it, one concern per commit:

```powershell
git add backend/src/services/applicationService.js
git commit -m "Fix: <what you actually found while testing>"
git push
```

Do not backdate commits (`--date`) or split the baseline into fake daily commits; the brief reads history as evidence of how you worked, and
a reviewer will ask what a commit was fixing. Good real commits come from running the app, finding something broken, fixing it, and
recording it in `docs/plan.md` and `docs/decisions.md` at the time.
