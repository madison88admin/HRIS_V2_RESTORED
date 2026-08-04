# Madison 88 — Onboarding Flow

Canonical reference for post-hire employee onboarding, performance evaluations, and employment progression.

**Last Audited:** July 27, 2026 | **Audit Source:** Actual source code (updated for Apr 13-16 PE restructure + Apr 28-29 privacy/consent review + May 1-14 bulk import/PE enhancements/onboarding survey gates + June-July 2026 multi-evaluator PE system, deliberation phase, threshold enforcement, new classifications + July 2026 code organization, performance enhancements (draft persistence, acknowledgment workflow, PDF improvements), performance UI fixes, data standardization (leadership factor, name standardization), grade scale enhancement, SLA system)
**Architecture Note:** Currently in monolith. Target split: Onboarding remains in monolith until P1-P4 stable + Gate 7 review (see `HRIS_V2_SECURE_SPLIT_HANDOFF.md`)

---

## Overview

The onboarding flow begins immediately after an applicant is **hired**. The flow spans approximately 6 months through three distinct phases, with performance evaluations (PE), surveys, and gated checklist items.

**Total checklist items:** 32 (template includes 3 IT/Admin-owned steps; current employee page renders all checklist items)
**Duration:** ~180 days (6 months from hire to potential regularization)
**Phases:** Pre-Onboarding (6 items) → Onboarding (15 items) → Post-Onboarding (11 items)

**Key files:**
- `server/src/modules/onboarding/onboardingTemplate.js` — 32-item checklist definitions
- `server/src/modules/onboarding/onboarding.service.js` — all gates, phase logic, PIP/regularization
- `server/src/modules/onboarding/onboardingPEScheduler.js` — daily 7AM cron
- `client/src/pages/admin/AdminOnboarding.jsx` — admin board
- `client/src/pages/employee/EmployeeOnboarding.jsx` — employee self-service

---

## Onboarding Phases

| Phase | Name | Items | Status | Description |
|-------|------|-------|--------|-------------|
| 1 | **Pre-Onboarding** | 6 items | ✅ Done | Document verification, email setup, workspace prep |
| 2 | **Onboarding** | 15 items | ✅ Done | Team intro, new hire kit, biometrics, contracts, HR orientation, surveys |
| 3 | **Post-Onboarding** | 11 items | ✅ Done | Performance evaluations, surveys, PIP/regularization triggers |

---

## Phase 1: Pre-Onboarding (Days 1–6)

| # | Step Key | Owner | Gate | Description |
|---|----------|-------|------|-------------|
| 1 | `document-requirements` | HR | ⚠️ Pre-employment gated | All pre-employment documents verified. **GATE:** Blocks until `PreEmployment.overallStatus === 'approved'` |
| 2 | `gov-benefits-registration` | HR | — | PhilHealth, BIR, SSS registration |
| 3 | `m88-email-it-request` | IT | — | **Hidden from employee UI** — IT email/laptop/access request |
| 4 | `company-email-auto-assign` | IT | — | **Hidden from employee UI** — Auto-generated company email on hire |
| 5 | `workspace-arrangement` | Admin | — | **Hidden from employee UI** — Desk, ID badge, access keys |
| 6 | `attendance-confirmation` | Employee | — | Employee confirms ready to start |

**Gate Rules:**
- `document-requirements` blocked until `PreEmployment.overallStatus === 'approved'`
- Enforced in `onboarding.service.js` → `assertChecklistCompletionAllowed()`
- HTTP 400 "Pre-employment not yet approved" if attempted early
- If a previously approved pre-employment record is later rejected, dependent onboarding items are reset back to `pending` so the checklist does not stay stale.

---

## Phase 2: Onboarding (~Days 7–30)

| # | Step Key | Owner | Description |
|---|----------|-------|-------------|
| 7 | `employee-intro-email` | HR | Welcome email with onboarding schedule |
| 8 | `onsite-team-intro` | HR | In-person or virtual team introduction |
| 9 | `new-hire-kit` | HR | ID, planner, company merchandise |
| 10 | `biometrics-registration` | HR | Fingerprint/facial recognition for timekeeping |
| 11 | `employment-contract` | HR | Employee signs probationary/permanent contract |
| 12 | `nda-issuance` | HR | Non-disclosure agreement signed |
| 13 | `atm-application` | HR | Bank ATM card enrollment for salary deposits |
| 14 | `file-201-update` | HR | Personnel file completed |
| 15 | `hr-orientation` | HR | Company policies, benefits, compliance training |
| 16 | `business-introduction` | HR | Company mission, structure, key contacts |
| 17 | `employee-handbook` | HR | Handbook review and acknowledgement |
| 18 | `dept-training-tracking` | Admin | Role-specific training tracked and recorded |
| 19 | `pre-joining-feedback` | Employee | Employee feedback on pre-hire experience |
| 20 | `survey-week-1` | Employee | Tenure (Day 7) | First-week onboarding feedback (tenure-gated: Day 7) | ✅ (Apr 22-23: auto-completes on survey submission) | **May 13: Submission validation enforced** |
| 21 | `monthly-checkin` | HR | — | 1-on-1 check-in with HR/manager |

**Survey Submission Gates (May 13, 2026):** Survey checklist items now block completion until the corresponding survey is submitted. Each survey has a due date gate — submission is disabled until the due date. Non-blocking `setImmediate` auto-complete prevents race conditions after submission for pre-joining, week-1, 30-day, 90-day, and 120-day surveys. Unified endpoint supports all survey types.

**HR Orientation auto-complete:** Once `business-introduction` and `employee-handbook` are both completed, `hr-orientation` auto-completes regardless of sub-item call sequence.

---

## Phase 3: Post-Onboarding (Days 30–180+)

| # | Step Key | Owner | Gate | Description | Status |
|---|----------|-------|------|-------------|--------|
| 22 | `survey-30-day` | Employee | Tenure (Day 30) | Employee feedback at 30-day mark | ✅ (Apr 22-23: auto-completes on survey submission; May 13: submission gates enforced) |
| 23 | `pe-1st-month` | HR | Auto-scheduled | 1st-Month PE checklist item |
| 24 | `survey-90-day` | Employee | Tenure (Day 90) | Employee feedback at 90-day mark | ✅ (Apr 22-23: auto-completes on survey submission; May 13: submission gates enforced) |
| 25 | `pe-3rd-month` | HR | Auto-scheduled | 3rd-Month PE checklist item |
| 26 | `survey-120-day` | Employee | Tenure (Day 120) | Employee feedback at 120-day mark | ✅ (Apr 22-23: auto-completes on survey submission; May 13: submission gates enforced) |
| 27 | `pe-5th-month` | HR | Auto-scheduled | 5th-Month PE — **Decisive** |
| 28 | `pip-flow` | HR | Triggered on PE fail | Performance Improvement Plan (30-day window) |
| 29 | `regularization-trigger` | HR | Triggered on 5th-PE pass | Convert to regular employment, issue NOPA |
| 30 | `hmo-enrollment` | HR | — | Health insurance enrollment | May 13: Due date extended to 180 days |
| 31 | `idp-creation` | HR | — | Individual Development Plan |
| 32 | `payroll-benefits-update` | HR | — | Regularization benefits enrollment |

---

## Performance Evaluation Cycle

Managed by `onboardingPEScheduler.js` (cron: daily at 7AM) and `performance.service.js`.

| PE Type | Due | Threshold | On Pass | On Fail |
|---------|-----|-----------|---------|---------|
| **1st-Month PE** | Day 30 | Rank & File ≥80, Supervisor ≥90 | Next PE scheduled | PIP triggered |
| **3rd-Month PE** | Day 90 | Rank & File ≥80, Supervisor ≥90 | Next PE scheduled | PIP triggered |
| **5th-Month PE** | Day 150 | Rank & File ≥80, Supervisor ≥90 | **Regularization** | **PIP → Termination** |

**PE Workflow:**
1. Created (auto by cron or manually by admin)
2. Evaluator count configured (1-3 evaluators)
3. Employee submits self-rating (includes KPI factors: `kpi1`, `kpi2`, `teamKpi`)
4. Evaluator 1 submits rating with required comments (`supervisorFactorComments` field mandatory)
5. [Optional] Evaluator 2 submits rating with override comments (if evaluatorCount >= 2)
6. [Optional] Evaluator 3 submits rating with override comments (if evaluatorCount >= 3)
7. PE enters `under-review` and admin schedules the discussion meeting
8. Discussion is marked done, HR remarks are saved, and disposition is prepared
9. **NEW (June 2026):** HR deliberation — HR may agree (no change) or override score (set deliberationScore)
10. **NEW (June 2026):** If override: Employee can request discussion
11. **NEW (June 2026):** HR marks deliberation discussion done
12. **NEW (June 2026):** Employee acknowledges with required comment
13. **NEW (June 2026):** Threshold auto-calculated on acknowledgment
14. **NEW (June 2026):** Disposition auto-triggered (PIP/regularization)
15. On acknowledgement: checklist item auto-marked, next PE scheduled or outcome triggered

**PE Enhancements (May 8-13, 2026):**
- **CR&R Factor (Conduct & Responsibility):** Now HR-only factor; supervisor score/comment hidden for this factor
- **PE Criteria Updates:** `kpi2` and `kpi3` marked `futureOnly` (visible but disabled); Team KPI renamed to "Teamwork / Team KPI"; `quality` factor max set to 30 with supervisorOnly flag; Attendance factor removed (folded into CR&R)
- **HR Scoring UI:** HR Rating and HR Comment fields display for CR&R factor only
- **Discussion Scheduling:** `scheduleDiscussion()` now requires `adherenceCRR.hr` (CR&R HR score) check before proceeding

**PE Gates (all enforced in `performance.service.js`):**
- Classification evaluated via `employmentStatus` priority
- KPI factors (`kpi1`, `kpi2`, `teamKpi`) rated separately from main score
- Supervisor comments required for non-HR-only factors only (after May 8 alignment)
- No duplicate active PEs of same type per employee
- Employee must be active (`isActive: true`)
- No fiscal year duplicate for annual PEs
- No overlapping PE periods
- Discussion scheduling only allowed while PE is `under-review`
- HR remarks must be present before employee acknowledgment
- **NEW (June 2026):** Evaluator count validation (1-3 evaluators)
- **NEW (June 2026):** Sequential slot filling enforced for multi-evaluator assignments
- **NEW (June 2026):** Higher-tier evaluators can override with mandatory 10+ char comments
- **NEW (June 2026):** Deliberation phase required before acknowledgment (HR confirms or overrides)
- **NEW (June 2026):** Employee can request discussion only after HR sets deliberationScore
- **NEW (June 2026):** Acknowledgment comment is required
- **NEW (June 2026):** Threshold auto-calculated on acknowledgment (PIP/regularization auto-triggered)

---

## PIP Flow

**Trigger:** Any PE fails (score < threshold)
**Duration:** 30 days
**Managed by:** `onboarding.service.js` → `triggerPIP()` and `resolvePIP()`

1. `user.pip = { active: true, triggeredAt: now, peId, outcome: null }`
2. Employee + admin notified (in-app)
3. HR/Admin resolves: `PATCH /api/onboarding/:employeeId/pip/resolve` with `{ outcome: 'pass' | 'fail' }`
4. **On Pass:** PIP resolved, PE schedule resumes
5. **On Fail:** Employment terminated (`isActive: false`, `terminatedAt: now`)

---

## Regularization Flow

**Trigger:** 5th-Month PE pass (score ≥ threshold)
**Managed by:** `onboarding.service.js` → `triggerRegularization()`

1. `user.employmentStatus = 'regular'`
2. `user.classification = 'Regular'`
3. `user.nopa = { issuedAt: now, peId, regularizationDate: now }`
4. Employee + admin notified
5. Checklist items 31-32 (IDP, payroll) unlocked

---

## Cron Jobs

| Job | Schedule | File | Actions |
|-----|----------|------|---------|
| PE Scheduler | Daily 7AM | `onboardingPEScheduler.js` | Create PEs for probationary employees at threshold dates |
| PE Due-Soon | Daily 7AM | `onboardingPEScheduler.js` | Notify employees with PE due in T-3 days |
| Survey Reminders | Daily 7AM | `onboardingPEScheduler.js` | Notify employees with survey due in T-3 days |
| Training Expiry | Daily 8AM | `trainingExpiryJob.js` | Notify employees + admins at 30/14/7 day intervals |

---

## Admin / Employee UI

### Admin Onboarding Dashboard (`AdminOnboarding.jsx`)
- View all employees by onboarding status (pending → in-progress → completed)
- Filter by phase (pre / onboarding / post)
- Phase progress metrics: `currentPhase`, `phaseChecklistTotal`, `phaseChecklistCompleted`, `phaseCompletionPercent`
- Click employee → modal with phase-grouped checklist
- Mark items complete (tenure gates enforced backend)

### Admin Onboarding Surveys (`AdminOnboardingSurveys.jsx`)
- View all submitted survey responses per employee
- Filter by survey type (pre-joining, week-1, 30-day, 90-day, 120-day)
- Shows rating + response details per survey

### Admin PIPs (`AdminPIPs.jsx`)
- Queries `GET /api/onboarding/pips/active` — filters directly on `user.pip.active === true`. Shows only employees with an active PIP.

### Admin Regularization (`AdminRegularization.jsx`)
- Queries `GET /api/employees?employmentStatus=regular` — filters directly on `user.employmentStatus === 'regular'`. Shows only regularized employees.

### Employee profile date handling
- Admin employee profile and regularization views now resolve hire dates from multiple fields and show day-level service duration for recent hires.

### Performance evaluation discussion flow
- Admin performance views now support discussion scheduling and completion while a PE is `under-review`
- HR remarks are required before employee acknowledgment can be completed

### Employee Onboarding Self-Service (`EmployeeOnboarding.jsx`)
- View own checklist by phase (current UI renders all template checklist items, including IT/Admin-owned steps)
- Current UI allows onboarding status updates (pending/in-progress/completed); checklist completion gates remain backend-enforced
- View PE schedule and scores

---

## Enforcement Rules Summary

| Rule | Enforcement | Consequence |
|------|-------------|-------------|
| PE checklist item requires PE acknowledged | ✅ Backend | Cannot mark PE checklist item complete without PE record |
| Survey items tenure-gated to due date | ✅ Backend | HTTP 400 if attempted early |
| Document-requirements gated by pre-employment approval | ✅ Backend | HTTP 400 if pre-employment is not approved |
| Future-phase items cannot be completed early | ✅ Backend | HTTP 400 if phase does not match |
| PIP triggered automatically on PE fail | ✅ Backend | `user.pip.active = true`, notifications sent |
| Regularization automatic on 5th-month PE pass | ✅ Backend | `user.employmentStatus = 'regular'`, NOPA issued |
| Phase transitions logged as activity | ✅ Backend | All transitions in admin activity log |
| **NEW (June 2026):** Multi-evaluator validation | ✅ Backend | Evaluator count, sequential slot filling, override comments enforced |
| **NEW (June 2026):** Deliberation phase required | ✅ Backend | HR must confirm or override before acknowledgment |
| **NEW (June 2026):** Threshold enforcement | ✅ Backend | PIP/regularization auto-triggered on acknowledgment |

---

## Change Log Since Day 1

### Foundation and sprint rollout (March 9 to March 22)

- Onboarding was introduced through staged sprint delivery (schema baseline, pre-onboarding routes, surveys/check-ins/training hooks, post-onboarding PE orchestration).
- Checklist integration and phase derivation logic were iteratively stabilized through bug-fix passes.
- PE acknowledgement linkage and onboarding side-effects were tightened to keep checklist and evaluation states synchronized.

### Onboarding flow evolution

- Onboarding sprint sequence deepened phase orchestration and checklist integration, including phase caching and PE-linked progression.
- Phase lock and pre-employment dependency enforcement were hardened to prevent out-of-order completion.
- PE acknowledgement side effects were tightened so onboarding checklist sync and downstream PE/PIP branches remain consistent.

### Admin operations changes

- Admin PIP board now sources directly from `GET /api/onboarding/pips/active` (`user.pip.active === true`).
- Admin Regularization board now sources directly from `GET /api/employees?employmentStatus=regular`.
- Dashboard pending actions now classify onboarding and PE workloads by urgency tiers (overdue vs due-soon).

### Procedure deltas (current)

1. Checklist completion request enters `assertChecklistCompletionAllowed()` gate.
2. Gate validates: phase-lock, pre-employment approval dependency, tenure due-day windows, PE acknowledgement prerequisite where applicable.
3. On success, step completion metadata (`completedAt`, `completedBy`, `completionNote`) is stamped.
4. Onboarding phase cache recalculates and syncs to user record.
5. PIP/regularization branches remain disposition-driven from PE lifecycle.

---

*Last updated: July 2, 2026 — Audited against actual source code*
