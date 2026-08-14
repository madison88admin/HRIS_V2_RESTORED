# Commit Audit — 2026-08-13 (81 files, all uncommitted)

Branch: `feature/pe-and-bulk-import` · **0 files deleted** · 57 modified · 24 new
4 commits from earlier sessions are already on this branch; everything below is NEW work in the working tree.

> Validated 2026-08-13 against the actual code: every group's claims were spot-checked
> (saveDraft ownership guard, middleware title-from-DB, notification types, leadership
> PATCH route, shared window constant, LRU cache, survey job disabled, terminal-gated
> classifier). All confirmed present and correct.

---

## Group 1 — PE data-integrity: cross-PE draft leak fix + draft ownership (12 files) ⚠️ CRITICAL — deploy this first

**Commit message:**
```
fix(pe): stop cross-PE supervisor-draft leak and enforce draft ownership

The employee PE modal kept the shared supervisor form in memory and flushed
it on close, so a draft typed while rating one employee could be written into
another PE (April rating Earl → her own PE received Earl's supervisor draft).
saveDraft also accepted any authenticated user, so contaminated payloads
persisted server-side. Fixes:

- Reset shared supervisor/evaluator form state on open whenever the current
  user does not own the form for that PE (no render, no flush).
- Flush drafts on close only when the current user owns the form for that PE;
  otherwise close cleanly.
- Reset the shared acknowledgment comment on open so it can never pre-fill
  another PE's acknowledgment modal.
- saveDraft now enforces form ownership (employee for self-rating, Evaluator 1
  for supervisor scores, HR only for HR-only factors, E2/E3 for their own
  review, HR/assigned evaluators for deliberation) mirroring submit guards.
- requireDiscussionRole loads positionTitle from the DB (the JWT only carries
  id/role/email).
- New notification types for evaluator-2 completion and deliberation events.
- New READ-ONLY audit scripts (draft-leak + submitted-contamination scans) and
  a dry-run-first cleanup script that clears only flagged draftSupervisor*
  fields on classic leak targets; submitted ratings are never touched.

Tests: 2 new client cross-PE regression tests + 9 new server saveDraft
ownership tests; supervisor-rating submit 403 guards verified.
```

| File | Change | Purpose |
|---|---|---|
| `client/src/pages/employee/EmployeePerformance.jsx` | Open-time reset of shared supervisor form; ownership-gated flush; ackComment reset; close-loading state | The actual leak fix. ⚠️ Also carries Group 2 (self-total/role counts) and Group 3 (header strip) hunks in the SAME file — split with `git add -p` if you want them in separate commits, otherwise it rides here |
| `server/src/modules/performance/performance.service.js` | `saveDraft` ownership guard per formType | Server-side backstop: only the owner may save a draft |
| `server/src/modules/performance/performance.controller.js` | Pass `userRole` into `saveDraft`; versioned cache key | Supports the guard |
| `server/src/modules/performance/performance.middleware.js` | `requireDiscussionRole` loads title from DB | Fixes a real bug: JWT has no positionTitle, so the check always failed for non-admin titles |
| `server/src/modules/notifications/notification.model.js` | New type strings (`pe_evaluator2_completed_evaluator1`, `pe_deliberation_started`, `pe_deliberation_score_changed`) | Lets those notifications save without enum validation errors |
| `server/src/tests/integration/draftSaveResponse.integration.test.js` | 9 ownership-guard tests | Proves employee/E1/E2/E3/HR draft ownership rules |
| `server/src/tests/integration/peRoutes.integration.test.js` | Supervisor-submit 403 ownership tests + E2/E3 title acceptance | ⚠️ Also contains the E2/E3 rank-&-file acceptance change (belongs with Group 4) |
| `client/src/test/components/EmployeePerformanceAckReset.test.jsx` (new) | Acknowledgment comment cannot leak across PEs | Regression proof |
| `client/src/test/components/EmployeePerformanceCrossPELeak.test.jsx` (new) | No form state survives a PE switch | Regression proof |
| `server/src/scripts/audit-pe-draft-leaks.mjs` (new) | Read-only leak scan (takes any URI) | Run against prod before/after deploy |
| `server/src/scripts/audit-pe-submitted-contamination.mjs` (new) | Read-only submitted-contamination scan | Proves submitted data was never contaminated (0 HIGH on real DB) |
| `server/src/scripts/cleanup-pe-draft-leaks.mjs` (new) | Dry-run-first cleanup of only flagged `draftSupervisor*` fields | Safe to keep; already proven clean on real DB (0 targets) |

**Validation logic:** open any PE as a non-E1 → form must be empty; rate Earl as April → open April's own PE → no Earl content; ack-comment on one PE → open another → empty. Server: non-owner draft save → 403.

---

## Group 2 — PE scoring correctness: HR-inclusive self total, role-aware counts, reference panel (3 files)

**Commit message:**
```
fix(pe): make self totals include HR's rating and reference panel match reality

- computeSelfRatingTotal now adds HR's submitted adherenceCRR score when
  available (never the supervisor's provisional score); summary shows
  "100/100 incl. HR 10/10" vs "90/100 — HR not yet available".
- Role-aware denominators and factor counts ("Self-rated X of 8/9",
  "Supervisor-rated 7 of 8") derived from the visible factor set, not the
  hardcoded 9.
- Reference panel: HR-only factor shows the real HR rating instead of
  "HR will rate this" once rated; grade computed on the measured scale only.
- New terminal-gated, disposition-driven Performance Summary classifier so
  in-flight PEs can never show PASS prematurely.
```

| File | Change | Purpose |
|---|---|---|
| `client/src/utils/performanceSummary.js` (new) | `classifyPerformanceSummary` — terminal statuses + disposition only | Dashboard donut truthfulness (used by AdminDashboard, Group 5) |
| `client/src/test/unit/performanceSummary.test.js` (new) | 15 classifier tests | Regression-proof |
| `client/src/components/ui/EvaluationReferencePanel.jsx` | Comment prominent, score chip, HR rating shown, scale-correct grade | Reference panel matches what's actually on the form |

**Note:** the self-total / role-count hunks live inside `EmployeePerformance.jsx` (Group 1 file).

---

## Group 3 — PE modal UI: compact header strip + responsive density (9 files)

**Commit message:**
```
feat(pe): redesign PE modal into a slim header strip with density that fits any screen

- New EvaluationHeaderStrip merges SLA status, stage progress, period/status/
  type into one fixed compact row; full 7-stage timeline behind "View stages"
  (vertical list <1280px, circles ≥1280px, no duplicated status text).
- Modal shell is height-adaptive (flex-based, no fixed h-[78vh]) and the close
  button shows a saving spinner while the final draft flush is in flight.
- Scoped density media query (640px–wide, ≤1050px tall) compresses type and
  padding inside the evaluation workspace only; side-by-side breakpoint
  lowered to lg with relaxed panel minimums.
- AdminPerformance gains Role (Managerial/Rank & File) and Classification
  (Regular/Non-Regular) filters and a pin-aware Level column.
  ⚠️ AdminPerformance also carries evaluator-leadership touches (Group 4).
```

| File | Change |
|---|---|
| `client/src/components/ui/EvaluationHeaderStrip.jsx` (new) | The strip component |
| `client/src/components/ui/StepperProgress.jsx` | `dense` prop; compact variant thresholds |
| `client/src/components/ui/SLABanner.jsx` | `dense` prop |
| `client/src/components/ui/Modal.jsx` | `closing` prop (spinner + Escape lock), height-adaptive body |
| `client/src/components/ui/SideBySideEvaluationLayout.jsx` | lg breakpoint / relaxed minimums |
| `client/src/components/ui/index.js` | Export the strip |
| `client/src/index.css` | Density media query; 1024px workspace breakpoint |
| `client/src/pages/admin/AdminPerformance.jsx` | Strip + closing modal + Role/Classification filters + Level column |
| `client/src/utils/formatDate.js` | NaN-date guard (renders '' instead of "Invalid Date") |

---

## Group 4 — Evaluator assignments & Leadership KPI control (11 files)

**Commit message:**
```
feat(evaluators): leadership KPI control in the pool + redesigned assignments UI

- Add/remove evaluator with full-effect confirmations (leadership pin reset,
  slots cleared elsewhere, own slots kept so the removed evaluator's next PE
  still auto-populates); affected-employees list clickable to jump to the
  slot editor or the "Needs fix" view.
- New AssignSlotsView with grouped/name views and drawer; "Needs fix" now
  surfaces employees with a missing primary evaluator, and 0-evaluator
  employees count under "Needs assignment" (not fix).
- Leadership KPI control: Auto/Yes/No pin per evaluator (PATCH
  /evaluators/:id/leadership, true/false/null), word-level Position Level
  column (Managerial / Rank & File), preview-before-approve confirm, and
  keyword list centralized in positionUtils (supervisor/manager/vice
  president/director/chief/president/head/lead/executive).
- EvaluatorDropdown searches department too and keeps the search input
  mounted based on the raw pool size.
- Server selects isLeadershipRole in employee/evaluator lists.
```

| File | Change |
|---|---|
| `client/src/pages/admin/AdminEvaluatorAssignments.jsx` | Full redesign (Add evaluator modal, leadership preview, remove-effects dialog, tabs, stats) |
| `client/src/pages/admin/AssignSlotsView.jsx` (new) | Extracted slot editor (drawer, groups, status pills) |
| `client/src/utils/positionUtils.js` | Keyword list, `getPositionLevel`, `getPositionLevelForEmployee`, `resolveLeadershipKPI` |
| `client/src/components/ui/EvaluatorDropdown.jsx` | Department search; stable search input |
| `client/src/test/components/EvaluatorDropdown.test.jsx` | Matches new name format/search |
| `server/src/modules/evaluators/evaluator.controller.js` + `evaluator.routes.js` | `PATCH /:userId/leadership` (admin/HR only) |
| `server/src/modules/evaluators/evaluator.service.js` | `updateEvaluatorLeadership`; `removeEvaluator` keeps own slots + resets pin |
| `server/src/modules/employees/employees.service.js` | Select `isLeadershipRole` |
| `server/src/tests/integration/admins.evaluators.test.js` | Updated remove/leadership behavior |
| `server/src/tests/integration/evaluatorLeadership.integration.test.js` (new) | End-to-end pin → PE Leadership KPI flow |

**Note:** E2/E3 rank-&-file acceptance (title no longer required) is in `peRoutes.integration.test.js` (Group 1 file) — extract with `git add -p` if you want it here.

---

## Group 5 — Admin dashboard truthfulness + cache hygiene (15 files)

**Commit message:**
```
feat(dashboard): real data everywhere, shared due-soon window, bounded cache

- Pending actions / urgent banner now use real sources: PE needs-create
  backlog, onboarding overview (pip + checklist), real survey assignments,
  and employee-affected (case) counts — no fabricated survey windows, no
  "Leave Requests" chip (no such flow exists), +N more expander on the
  banner.
- KPI captions truthful ("active", "hired total", "All future scheduled")
  and deltas computed server-side month-over-month; Performance Summary is
  terminal-gated + disposition-driven.
- Server dashboard endpoint adds onLeave, real MoM deltas, pendingLeaves
  removal, regularization upcoming, interviewsCompleted.
- Cache: bounded LRU (100 entries), versioned keys via buildCacheKey that
  strip _t busters, lazy expiry sweep; jobs/interviews/announcements/
  applications/requests now clear or key cache consistently.
- Shared DUE_SOON_WINDOW_DAYS=3 constant (client via @shared alias + server
  nodemon watch ../shared) so every module's window can't drift.
```

| File | Change |
|---|---|
| `client/src/pages/admin/AdminDashboard.jsx` | All of the above client-side (banner, KPIs, summary, needs-create fetch, silent refresh without _t) |
| `client/src/components/ui/PendingActionsWidget.jsx` | Removed fake Leave Requests; employee-case subtitles; deep links (`?overdue=1`, `?status=overdue\|due-soon`); shared window text |
| `client/src/test/components/PendingActionsWidget.test.jsx` | Matches new chip set |
| `server/src/modules/reports/reports.service.js` | onLeave, MoM deltas, regularization, interviewsCompleted |
| `server/src/modules/reports/reports.controller.js` | Versioned cache key |
| `server/src/utils/cache.js` | LRU bound, CACHE_VERSION, `buildCacheKey`, expiry sweep |
| `server/src/tests/unit/cache.unit.test.js` (new) | LRU/version/sweep coverage |
| `shared/dashboardWindows.mjs` (new) | Single source of truth for the 3-day window |
| `client/vite.config.js` | `@shared` alias |
| `server/package.json` | nodemon watches `../shared` |
| `server/src/modules/{jobs,jobs→interviews}.controller.js` | `clearCache()` after mutations (was missing) |
| `server/src/modules/{announcements,applications,requests}.controller.js` | `buildCacheKey` |

---

## Group 6 — Onboarding surveys, scheduler & PIP termination contract (11 files)

**Commit message:**
```
feat(onboarding): real survey windows in summaries, auto-assign job (disabled), PIP termination contract

- getOnboardingSummary counts only REAL pending survey assignments (distinct
  employees overdue / due-soon), not "everyone owes all 5 surveys".
- autoAssignHiredEmployeeSurveys idempotently creates the 5 windows for a
  hire; the daily surveyAssignmentJob exists but is NOT started (disabled in
  server.js until the survey process is finalized).
- All "due soon" windows now use the shared DUE_SOON_WINDOW_DAYS constant
  (scheduler, reminders, employee/admin survey pages).
- AdminOnboarding adds an employee-level overdue-checklist drill-down
  (?overdue=1) mirroring the dashboard's case counts; surveys pages accept
  ?status=overdue|due-soon deep links and show due-soon filter.
- PIP fail now terminates with the canonical contract (status + isActive +
  terminatedAt) so login/training/PE creation block consistently.
```

| File | Change |
|---|---|
| `server/src/modules/onboarding/onboarding.service.js` | Real survey summary; `pip` in overview; PIP termination contract |
| `server/src/modules/onboarding/onboarding.controller.js` | Versioned cache key |
| `server/src/modules/onboarding/onboardingPEScheduler.js` | Shared window constant |
| `server/src/modules/onboardingSurveys/onboardingSurveys.service.js` | `autoAssignHiredEmployeeSurveys` + `AUTO_ASSIGN_SURVEY_TYPES` |
| `server/src/jobs/surveyAssignmentJob.js` (new) | Daily 6:30 AM job — **disabled by default** |
| `server/src/server.js` | Job commented out with re-enable note |
| `client/src/pages/admin/AdminOnboarding.jsx` | Overdue drill-down view |
| `client/src/pages/admin/AdminOnboardingSurveys.jsx` | Status deep-link filter, due-soon |
| `client/src/pages/employee/EmployeeOnboardingSurveys.jsx` | Shared window in due-soon badge |
| `server/src/tests/integration/onboarding.test.js` | Fixtures updated (evaluator1Id/evaluatorCount, probationary under-review path) |
| `server/src/tests/integration/e2e.pip-termination.test.js` | PIP → termination 201 flow with new contract |

---

## Group 7 — Server test suite hygiene: stale PE fixtures (9 files)

**Commit message:**
```
test(pe): fix stale PE fixtures so the integration/unit suite is green

Replaces legacy score keys (productivity/quality/initiative/attendance) with
current keys, adds required evaluator1Id/evaluatorCount, corrects status
paths (probationary under-review → acknowledged; deliberation confirmation),
and fixes client test import paths. No production behavior change.
```

Files: `server/src/tests/integration/confirmDeliberation.integration.test.js`, `integrity-fixes.test.js`, `submitEvaluator2And3Rating.integration.test.js`, `server/src/tests/unit/acknowledgePE.unit.test.js`, `performanceStatusFlow.unit.test.js`, `recalculatePEScores.unit.test.js`, `client/src/test/components/DeliberationSection.test.jsx`, `client/src/test/unit/buildPESteps.test.js`, `client/src/test/unit/formatDate.test.js`

---

## Group 8 — Data migrations & one-off ops scripts (6 files) — review carefully

**Commit message:**
```
chore(migrations): one-off data fixes for leadership pins, disposition, and test cleanup

Record of one-time data scripts run against dev (and needed on prod before
deploy): leadership overrides for non-leader evaluators (april + the five),
Carmela leadership fix + reopen of her supervisor rating, premature
disposition cleanup, and a dry-run-first delete-PEs-by-employee-names helper.
```
⚠️ **What to know:**
- All were already applied to the real DB (`hris_v2_dev`). Committing them is for the deploy record + reproducibility — **do not re-run** unless a fresh prod environment needs them.
- `deletePEsByEmployeeNames.js` is destructive by design (dry-run default). Commit only if you want it in the repo; it is a test/cleanup utility.
- If you prefer to keep the repo free of one-off data scripts, skip this group entirely — nothing in the app depends on them.

Files: `server/src/migrations/clearPrematureDisposition.js`, `fixLeadershipRoleForCarmela.js`, `fixLeadershipRoleForTheFive.js`, `reopenCarmelaSupervisorRating.js`, `setLeadershipOverridesForNonLeaderEvaluators.js`, `server/src/scripts/deletePEsByEmployeeNames.js`

---

## Group 9 — Docs (5 files) — optional, for your documentation

**Commit message:**
```
docs: session audit, commit audit, smoke checklist, and AGENTS.md learnings
```
Files: `docs/SESSION_AUDIT_2026-08-12.md`, `docs/COMMIT_AUDIT_2026-08-13.md` (this file), `docs/PRE_COMMIT_CHECKLIST.md`, `docs/DASHBOARD_SMOKE_TEST_CHECKLIST.md`, `AGENTS.md`
Note: AGENTS.md only takes effect for future AI sessions when the AGENTS.md option is enabled in composer settings.

---

## Files that span two groups (decide how to stage)

| File | Groups | Suggestion |
|---|---|---|
| `client/src/pages/employee/EmployeePerformance.jsx` | G1 + G2 + G3 | Whole file → G1 (most important), or `git add -p` to split |
| `client/src/pages/admin/AdminPerformance.jsx` | G3 + G4 | Whole file → G3 |
| `server/src/tests/integration/peRoutes.integration.test.js` | G1 + G4 | Whole file → G1 |

## Deploy order recommendation

1. **G1** (leak fix) + G7 (tests) — the safety fix
2. G4 (evaluator/leadership) + G8 migrations (run prod DB migrations before/with deploy)
3. G2, G3 (PE UX/scoring)
4. G5, G6 (dashboard + surveys)
5. G9 (docs) — any time
