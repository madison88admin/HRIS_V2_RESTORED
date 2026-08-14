# AGENTS.md

Terse learnings that cannot be recovered by reading the code. npm-workspaces monorepo: root, `client/` (Vite + React), `server/` (Express + Mongoose).

## Commands & environment
- Server tests: `cd server && npx vitest run`. Client tests: `cd client && npx vitest run`. Client build: `cd client && npx vite build`. There is no separate integration script; one command runs everything.
- The full server suite has a known failing baseline (roughly 30 files / 120+ tests, mostly stale PE fixtures) — compare regressions against that count, not zero.
- Integration tests connect to a Mongo test DB — a local MongoDB must be running. They create real docs; clean up temp data and verify `countDocuments` returns to baseline.
- Dev: client on :5173; server via nodemon `npm run dev` in `server/` (watches `src` + `../shared`). `BREVO_API_KEY` is set in dev `.env` — live email paths can send real emails during tests.

## Performance Evaluations
- `acknowledgePE` branches on classification: Regular/Rank & File requires `deliberation` status + `deliberationConfirmedAt` and ends at `completed`; Probationary requires `under-review` + `scores.adherenceCRR.hr` and ends at `acknowledged`. The onboarding checklist gate (`pe-1st-month`, `pe-3rd-month`, `pe-5th-month`) matches `status: 'acknowledged'` only — Regular/Rank & File PEs can never satisfy it.
- Current score keys: `kpi1, teamKpi, qualityOfWork, accuracy, customerSatisfaction, mvvEmbrace, adherenceCRR, humanRelations` (+`leadership` when `isLeadershipRole`). Legacy keys `productivity/quality/initiative/attendance` still validate at create but fail any score-resolving flow — the #1 stale-fixture trap.
- `evaluator1Id` and `evaluatorCount` are required on the PE model; tests creating PEs directly must include them (`evaluatorId` is legacy).
- `adherenceCRR` is HR-only; self-rating must exclude it plus the supervisor-only factors (`qualityOfWork`, `accuracy`, `customerSatisfaction`), but A2 (quality) factors ARE persisted in self-rating drafts.
- "Restored unsaved draft" requires meaningful draft values, not just a `draftSavedAt` timestamp. HR's adherence draft lives in the shared supervisor draft fields — there is no separate HR draft namespace.
- `isEvaluator` ≠ leadership: the Leadership KPI comes from `isLeadershipRole`, and evaluators can be rank & file. The user wants an admin toggle eventually, not data migrations.

## Dashboard
- Performance Summary PASS/FAIL is terminal-gated and disposition-driven; in-flight PEs (self-rating → deliberation) with provisional dispositions must stay PENDING and can never be PASS.
- Urgent banner and Pending Actions count employees (cases), never line items (e.g. 23 employees vs 592 checklist items is intentional).
- `??` does not fall back on `0`: the onboarding overview aggregate reads the raw stored checklist array, so employees with an empty stored array show 0-of-0 totals while the visible list is the merged 32-item template.
- Dashboard summary endpoints cache 60s — live verification must wait ~65s or mutate data to invalidate; mutating modules blanket-`clearCache()`.

## Cache
- All dashboard-fed modules blanket-`clearCache()` after mutations (jobs/interviews were the historical gaps). Cache keys must go through `buildCacheKey` — it versions the key and strips `_t` refresh busters, which otherwise create unbounded unique entries.

## Onboarding surveys
- Dashboard survey counts come from `/onboarding/summary` (`surveys.overdue`/`surveys.dueSoon`), not from the `/onboarding/surveys` list endpoint.
- Survey due dates: pre-joining = hire−1, week-1 = +7, 30/90/120-day = +N. Assignments are not submittable until the due date (400 "not yet available").
- The auto-assign job covers only hires from the last 72h; existing employees were never backfilled, and deleted assignments are never resurrected.

## Shared module
- Root-level shared modules must be `.mjs` — the root `package.json` has no `"type": "module"`, so Node 20 treats `.js` there as CommonJS. Client imports them via the `@shared` Vite alias; the server nodemon watch includes `../shared`.

## User preferences
- Never auto-commit: the user commits manually, by group, and wants full detailed messages reviewed before committing.
- Live testing should use the designated Test Employee / test accounts only; never mutate other employees' PEs or data.
- Project docs live in `docs/`.
