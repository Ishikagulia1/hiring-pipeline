# Architecture

> Draft written alongside the generated code. Edit it in your own words once you have run the system; the facts below describe the code as written.

## Moving pieces and how they talk

- **Browser SPA** (React + Vite, served as static files). Holds no business data; every list, filter, page and number comes from the API.
- **API server** (Node + Express). JSON over HTTPS, `Authorization: Bearer <JWT>`. Layers: `routes` (URL + role) → `controllers` (parse/validate, shape responses) → `services` (transactions, rules, history) → `config/db` (pg pool).
- **PostgreSQL** (Supabase). The source of truth, and the last line of defence: foreign keys, CHECK constraints, a role trigger on panel membership, and append-only triggers on history and feedback.

The pipeline rules live in one pure module (`utils/pipeline.js`) so they can be unit-tested without a database.

## Where each piece runs

| Piece | Local | Production |
|-------|-------|------------|
| SPA | Vite dev server :5173 (proxies `/api`) | Vercel static hosting |
| API | `node src/server.js` :4000 | Render web service (free tier sleeps when idle) |
| DB | any Postgres | Supabase (use the pooler URI; Render's free tier has no IPv6) |

CORS: the API only answers browsers from origins in `CORS_ORIGIN`. Auth uses a bearer header, not cookies, so no CSRF surface.

## Request path: "Advance candidate to the next stage"

1. User clicks *Advance to Interview* on the candidate page and confirms. The SPA sends `POST /api/applications/42/advance {to_stage:"interview"}` via Axios, which attaches the JWT.
2. `authenticate` verifies the token signature/expiry, then reloads the user row (so a deactivated user or changed role takes effect immediately).
3. `requireRole('recruiter')` rejects interviewers with 403 before any controller runs.
4. `applicationService.advance` opens a transaction and `SELECT … FOR UPDATE` locks the application row (two recruiters, or a bulk action racing a manual click, cannot both advance it).
5. `pipeline.checkAdvance` decides: rejected → 409, already Hired → 409, `to_stage` not the next stage → 422 with "Cannot skip from Screening to Offer…". Archived opening → 409.
6. On success: `UPDATE applications SET stage, stage_entered_at = now(), updated_at = now()` and `INSERT INTO application_history (stage_changed, from, to, actor)` in the same transaction; COMMIT.
7. The controller re-reads the application and returns it; the SPA reloads the history timeline and shows a toast. A failure in any step rolls everything back and the API returns the message that the toast displays.

Bulk actions run the same `advance`/`reject` functions once per id, each in its own transaction, and return a per-id result list (success or the exact refusal reason).

## Decided not to build

- Refresh tokens, password-reset email, SSO: sessions are one 8-hour JWT; recruiters reset passwords on the Users page.
- Login rate limiting and account lockout (listed as a known gap).
- Server-side sessions or cookies: a bearer token kept in `localStorage` is simpler to host across two domains, at the cost of XSS exposure.
- Background jobs / email digests: stalled alerts are computed at query time from `stage_entered_at`, so there is nothing to schedule or get out of sync.
- Websockets: the badge refreshes on navigation and after actions.
- Stretch features from the brief (careers page, scorecards, portals, etc.).
