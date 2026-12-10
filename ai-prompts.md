# AI prompts

> The brief requires the prompts *you* actually used, in order. I have recorded the one prompt that produced this baseline (abridged) and the
> problems found afterwards. Add every later prompt you use (debugging, fixing, deploying) in the same format, and paste the full original
> prompt if you want it verbatim. Add your own corrections as you find them; do not remove the ones below unless you can show they did not happen.

## Generating the baseline project

### Prompt 1 (abridged)

"Act as an expert full-stack engineer... I have uploaded my Assignment 03 - Hiring Pipeline brief... BUILD THE ENTIRE PROJECT AT ONCE...
React + Vite + Tailwind, Node/Express, PostgreSQL on Supabase, JWT + hashed passwords, Recharts, Axios. Implement all ten goals (auth/roles,
jobs, candidates, one-stage-at-a-time pipeline with reject/reinstate, interviewer panel, server-side search/filter/sort/pagination, bulk
operations + CSV, dashboard with interview schedules, immutable history, stalled alerts). Provide schema + seed, tests, docs, deployment
steps and git commands. Do not claim tests passed unless they were run. Do not fabricate development history."

### What you got

A complete repository: `database/` (schema, trigger-protected history, seed), an Express API with service layer and tests, a React SPA with ten pages,
and draft docs. Verified in the build environment: JS syntax checks on all backend files, 12 pure-logic unit tests passing, and an esbuild
parse-and-bundle check of the whole frontend. **Not** verified: any run against PostgreSQL (the 13 integration tests are skipped without a database),
`npm install`, the Vite/Tailwind build, or any browser rendering. There was no database or network access.

### What was corrected (issues found by reviewing/running the generated code)

1. **Wrong SQL parameter handling in the search filter.** The first version built the text-search clause with a helper that replaced only the first `?` placeholder while the clause contained two. Caught on re-reading, replaced with one explicit parameter used twice. Wildcard escaping (`%`, `_`, `\`) was checked separately with a quick Node snippet.
2. **Test command that did not work.** `"test": "node --test tests/"` failed on Node 22 (it treated `tests/` as a module path). Changed to `node --test`, which auto-discovers `*.test.js` and works on Windows without shell globbing.
3. **Missing capability found while wiring the UI.** The job filter dropdown needed a list of openings, but `/jobs` is recruiter-only, which would have broken the interviewer's filter. Added `GET /api/jobs/options`, scoped by role.
4. **Over-claiming risk.** The generated docs initially read as if the system had been exercised end to end. They were edited to state what was and was not run.

### Your prompts (fill in)

| # | What you were trying to do | Prompt | What came back | What you changed |
|---|----------------------------|--------|----------------|------------------|
| 2 | | | | |
