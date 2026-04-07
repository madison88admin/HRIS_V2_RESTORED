# Madison 88 — Onboarding Flow

Canonical reference for post-hire employee onboarding, performance evaluations, and employment progression.

**Last Audited:** April 2026 | **Audit Source:** Actual source code

---

## Overview

The onboarding flow begins immediately after an applicant is **hired**. The flow spans approximately 6 months through three distinct phases, with performance evaluations (PE), surveys, and gated checklist items.

**Total checklist items:** 32 (29 employee-visible, 3 IT/Admin-only hidden)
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
| 1 | `document-requirements` | HR | ⚠️ PE-gated | All pre-employment documents verified. **GATE:** Blocks until `PreEmployment.overallStatus === 'approved'` |
| 2 | `gov-benefits-registration` | HR | — | PhilHealth, BIR, SSS registration |
| 3 | `m88-email-it-request` | IT | — | **Hidden from employee UI** — IT email/laptop/access request |
| 4 | `company-email-auto-assign` | IT | — | **Hidden from employee UI** — Auto-generated company email on hire |
| 5 | `workspace-arrangement` | Admin | — | **Hidden from employee UI** — Desk, ID badge, access keys |
| 6 | `attendance-confirmation` | Employee | — | Employee confirms ready to start |

**Gate Rules:**
- `document-requirements` blocked until `PreEmployment.overallStatus === 'approved'`
- Enforced in `onboarding.service.js` → `assertChecklistCompletionAllowed()`
- HTTP 400 "Pre-employment not yet approved" if attempted early

---

## Phase 2: Onboarding (~Days 7–30)

| # | Step Key | Owner | Description |
|---|----------|-------|-------------|
| 7 | `employee-intro-email` | HR | Welcome email with onboarding schedule |
| 8 | `onsite-team-introduction` | HR | In-person or virtual team introduction |
| 9 | `new-hire-kit-issuance` | HR | ID, planner, company merchandise |
| 10 | `biometrics-registration` | HR | Fingerprint/facial recognition for timekeeping |
| 11 | `employment-contract` | HR | Employee signs probationary/permanent contract |
| 12 | `nda-issuance` | HR | Non-disclosure agreement signed |
| 13 | `atm-application` | HR | Bank ATM card enrollment for salary deposits |
| 14 | `201-file-update` | HR | Personnel file completed |
| 15 | `hr-orientation` | HR | Company policies, benefits, compliance training |
| 16 | `business-introduction` | HR | Company mission, structure, key contacts |
| 17 | `employee-handbook` | HR | Handbook review and acknowledgement |
| 18 | `departmental-training` | Admin | Role-specific training tracked and recorded |
| 19 | `pre-joining-feedback` | Employee | Employee feedback on pre-hire experience |
| 20 | `survey-week-1` | Employee | First-week onboarding feedback (tenure-gated: Day 7) |
| 21 | `monthly-checkin` | HR | 1-on-1 check-in with HR/manager |

**HR Orientation auto-complete:** Once `business-introduction` and `employee-handbook` are both completed, `hr-orientation` auto-completes regardless of sub-item call sequence.

---

## Phase 3: Post-Onboarding (Days 30–180+)

| # | Step Key | Owner | Gate | Description |
|---|----------|-------|------|-------------|
| 22 | `survey-30-day` | Employee | Tenure (Day 30) | Employee feedback at 30-day mark |
| 23 | `pe-1st-month-acknowledgement` | HR | Auto-scheduled | 1st-Month PE checklist item |
| 24 | `survey-90-day` | Employee | Tenure (Day 90) | Employee feedback at 90-day mark |
| 25 | `pe-3rd-month-acknowledgement` | HR | Auto-scheduled | 3rd-Month PE checklist item |
| 26 | `survey-120-day` | Employee | Tenure (Day 120) | Employee feedback at 120-day mark |
| 27 | `pe-5th-month-acknowledgement` | HR | Auto-scheduled | 5th-Month PE — **Decisive** |
| 28 | `pip-flow` | HR | Triggered on PE fail | Performance Improvement Plan (30-day window) |
| 29 | `regularization-trigger` | HR | Triggered on 5th-PE pass | Convert to regular employment, issue NOPA |
| 30 | `hmo-enrollment` | HR | — | Health insurance enrollment |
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
2. Employee submits self-rating
3. Supervisor submits rating
4. Admin acknowledges with disposition
5. On acknowledgement: checklist item auto-marked, next PE scheduled or outcome triggered

**PE Gates (all enforced in `performance.service.js`):**
- Classification must match PE type (Probationary → 1st/3rd/5th-month; Regular → annual)
- No duplicate active PEs of same type per employee
- Employee must be active (`isActive: true`)
- No fiscal year duplicate for annual PEs
- No overlapping PE periods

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

### Employee Onboarding Self-Service (`EmployeeOnboarding.jsx`)
- View own checklist by phase (29 items visible; 3 IT/Admin items hidden)
- Submit own items (surveys, attendance confirmation, feedback)
- View PE schedule and scores
- Cannot edit completed items

---

## Enforcement Rules Summary

| Rule | Enforcement | Consequence |
|------|-------------|-------------|
| PE checklist item requires PE acknowledged | ✅ Backend | Cannot mark PE checklist item complete without PE record |
| Survey items tenure-gated to due date | ✅ Backend | HTTP 400 if attempted early |
| Document-requirements gated by PE approval | ✅ Backend | HTTP 400 if PE not approved |
| Future-phase items cannot be completed early | ✅ Backend | HTTP 400 if phase does not match |
| PIP triggered automatically on PE fail | ✅ Backend | `user.pip.active = true`, notifications sent |
| Regularization automatic on 5th-month PE pass | ✅ Backend | `user.employmentStatus = 'regular'`, NOPA issued |
| Phase transitions logged as activity | ✅ Backend | All transitions in admin activity log |

---

*Last updated: April 2026 — Audited against actual source code*
