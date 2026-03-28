   # Madison 88 — Onboarding Flow

Canonical reference for post-hire employee onboarding, performance evaluations, and employment progression. All phases, gates, and automation are documented here.

---

## Overview

The onboarding flow begins immediately after an applicant is **hired** (transitions to employee status). The flow spans approximately 6 months through three distinct phases, with performance evaluations (PE), surveys, and gated checklist items.

**Total checklist items:** 32  
**Duration:** ~180 days (6 months from hire to potential regularization)  
**Phases:** Pre-Onboarding (6d) → Onboarding (15 steps, ~30d) → Post-Onboarding (11 steps, ~150d)

---

## Onboarding Phases

| Phase | Name | Duration | Items | Status | Description |
|-------|------|----------|-------|--------|-------------|
| 1 | **Pre-Onboarding** | 1–6 days | 6 items | ✅ Done | Document verification, email setup, workspace prep, employee confirmation |
| 2 | **Onboarding** | ~30 days | 15 items | ✅ Done | Team intro, new hire kit, biometrics, contracts, HR orientation, 1st survey |
| 3 | **Post-Onboarding** | ~150 days | 11 items | ✅ Done | Performance evaluations, surveys, PIP/regularization triggers, benefits enrollment |

---

## Phase 1: Pre-Onboarding (Days 1–6)

**Objective:** Verify employee eligibility and establish baseline infrastructure.

| # | Step | Owner | Due | Gate | Description |
|---|------|-------|-----|------|-------------|
| 1 | Document Requirements Checklist | HR | Day 1 | ⚠️ PE-gated | All pre-employment documents verified and approved. **GATE:** Blocks until `PreEmployment.overallStatus === 'approved'` |
| 2 | Gov Benefits Registration | HR | Day 2 | — | Employee registers for PhilHealth, BIR, SSS benefits |
| 3 | M88 Email + IT Request | IT | Day 1 | — | IT receives formal request for email, laptop, access |
| 4 | Company Email Auto-Assign | IT | Day 1 | — | Auto-generated company email (format: firstname.lastname@madison88.com) |
| 5 | Workspace Arrangement | Admin | Day 2 | — | Desk/office allocated, ID badge ordered, access keys provided |
| 6 | Attendance Confirmation | Employee | Day 1 | — | Employee confirms ready to start; admin marks complete |

**Gate Rules:**
- `document-requirements` cannot be completed until pre-employment is fully approved
- If completion is attempted early: HTTP 400 "Pre-employment not yet approved"
- Other pre-onboarding steps proceed independently

---

## Phase 2: Onboarding (~Days 7–30)

**Objective:** Integrate employee into company, provide foundational training and documentation.

| # | Step | Owner | Due (days) | Gate | Description |
|---|------|-------|------------|------|-------------|
| 7 | Employee Intro Email | HR | Day 1 | — | Welcome email with onboarding schedule |
| 8 | Onsite Team Introduction | HR | Day 2 | — | In-person or virtual team introduction |
| 9 | New Hire Kit Issuance | HR | Day 2 | — | ID, planner, company merchandise |
| 10 | Biometrics Registration | HR | Day 2 | — | Fingerprint/facial recognition for timekeeping system |
| 11 | Employment Contract | HR | Day 1 | — | Employee signs permanent/probationary contract |
| 12 | NDA Issuance | HR | Day 1 | — | Non-disclosure agreement signed |
| 13 | ATM Application | HR | Day 3 | — | Bank ATM card enrollment for salary deposits |
| 14 | 201 File Update | HR | Day 5 | — | Personnel file completed with all required documentation |
| 15 | HR Orientation | HR | Day 3 | — | Company policies, benefits overview, compliance training |
| 16 | Business Introduction | HR | Day 3 | — | Company mission, structure, key contacts |
| 17 | Employee Handbook | HR | Day 3 | — | Handbook review and acknowledgement |
| 18 | Departmental Training | Admin | Day 10 | — | Role-specific training tracked and recorded |
| 19 | Pre-Joining Feedback | Employee | Day 14 | — | Employee feedback on pre-hire experience |
| 20 | Week-1 Survey | Employee | Day 7 | — | First-week onboarding feedback |
| 21 | Monthly Check-in | HR | Day 30 | — | 1-on-1 check-in with HR/manager |

**No Gates:** Phase 2 items can be completed in sequence; tenure gates unlock survey/PE pairs.

---

## Phase 3: Post-Onboarding (Days 30–180+)

**Objective:** Evaluate performance, gather employee feedback, and determine employment classification (probationary → regular or termination).

### Performance Evaluation Cycle

The PE cycle operates on a **scheduled basis** tied to hire date milestones:

| PE Type | Due | Threshold | Pass Criteria | On Pass | On Fail |
|---------|-----|-----------|---------------|---------|---------|
| **1st-Month PE** | Day 30 | Rank & File ≥80 | Self + Supervisor rated ≥80 | Next PE scheduled | PIP triggered |
| **3rd-Month PE** | Day 90 | Rank & File ≥80 | Self + Supervisor rated ≥80 | Next PE scheduled | PIP triggered |
| **5th-Month PE** | Day 150 | Rank & File ≥80 | Self + Supervisor rated ≥80 | **Regularization** | **Termination** |

**PE Supervisor Threshold:** Managers/Supervisors must score ≥90 to pass.

### Checklist Items (Post-Onboarding)

| # | Step | Owner | Due (days) | Gate | Description |
|---|------|-------|------------|------|-------------|
| 22 | 30-Day Survey | Employee | Day 30 | Tenure | Employee feedback at 30-day mark |
| 23 | 1st-Month PE | HR | Day 30 | Auto-scheduled | Performance evaluation (1st month) |
| 24 | 90-Day Survey | Employee | Day 90 | Tenure | Employee feedback at 90-day mark |
| 25 | 3rd-Month PE | HR | Day 90 | Auto-scheduled | Performance evaluation (3rd month) |
| 26 | 120-Day Survey | Employee | Day 120 | Tenure | Employee feedback at 120-day mark |
| 27 | 5th-Month PE | HR | Day 150 | Auto-scheduled | Performance evaluation (5th month) — **Decisive** |
| 28 | PIP Flow | HR | Day 150 | Triggered on PE fail | Performance Improvement Plan (30-day window) |
| 29 | Regularization Trigger | HR | Day 180 | Triggered on 5th-PE pass | Convert to regular employment, issue NOPA |
| 30 | HMO Enrollment | HR | Day 30 | — | Health insurance enrollment |
| 31 | IDP Creation | HR | Day 180 | — | Individual Development Plan (optional) |
| 32 | Payroll + Benefits Update | HR | Day 180 | — | Regularization benefits enrollment |

**Tenure Gates:**
- Survey items cannot be completed before their due date (e.g., cannot complete 30-day survey on day 20)
- Blocked with HTTP 400 "Survey not yet due"
- CEO/Admin can override gates if needed (future feature)

---

## Performance Improvement Plan (PIP) Flow

**Trigger:** PE fail (score < threshold)  
**Duration:** 30 days  
**Outcome:** Pass → continue regular schedule | Fail → terminate

### PIP Process

1. **Triggered on PE Fail**
   - Employee receives notification: "You've entered PIP after PE failure"
   - Admin/HR receives notification: "Employee in PIP"
   - `user.pip = { active: true, triggeredAt: now, peId: <failedPE>, outcome: null }`

2. **PIP Monitoring (30 days)**
   - Employee works with manager to improve performance
   - Weekly check-ins recorded in `LogActivity`
   - No additional PE scheduled during PIP window

3. **PIP Resolution**
   - HR/Admin decides: `PATCH /api/onboarding/:employeeId/pip/resolve` with `{ outcome: 'pass' | 'fail' }`
   - **On Pass:** PIP marked resolved, PE schedule resumes, employee continues
   - **On Fail:** Employment terminated (`employmentStatus: 'terminated'`, `isActive: false`)
   - Notifications sent to employee + admin with outcome

---

## Regularization / Termination Trigger

**Trigger:** 5th-Month PE completion  
**Decision Point:** Automatic on pass, automatic on fail

### On 5th-Month PE Pass
1. Employee status transitions: `probationary` → `regular`
2. Classification updated: `Classification: 'Regular'`
3. NOPA (Notice of Probation Approval) issued: `user.nopa = { issuedAt: now, peId, regularizationDate: now }`
4. Benefits re-enrolled for regular status
5. Employee receives notification: "Congratulations! You've been regularized"
6. Admin receives notification: "Employee regularized"
7. Checklist items 31-32 (IDP, payroll) auto-marked available for completion

### On 5th-Month PE Fail
1. PIP triggered (see above)
2. If PIP also fails → **Termination**

---

## Notification Signals

### Pre-Onboarding Notifications
- `onboarding_step_complete`: When any item marked completed

### Onboarding Phase Notifications
- `onboarding_step_complete`: When any item marked completed
- `survey_due_soon`: T-3 days before survey due (cron 7AM daily)
- `survey_submitted`: When employee submits survey

### Post-Onboarding / PE Notifications
- `pe_created`: When PE is auto-scheduled (sent to employee + supervisor)
- `pe_submitted`: When employee submits self-rating
- `pe_rated`: When supervisor completes rating
- `pe_acknowledged`: When admin acknowledges (sent to employee + admin)
- `pe_due_soon`: T-3 days before PE due (cron 7AM daily)
- `pip_triggered`: When PE fail triggers PIP
- `pip_resolved`: When PIP resolved (pass/fail) sent to employee + admin
- `employee_regularized`: When 5th-month PE pass → regularization
- `onboarding_phase_advanced`: When phase transitions (pre → onboarding or onboarding → post)

---

## Cross-Module Integration

### Performance Evaluation → Onboarding Sync
**On PE Acknowledgement:**
1. Corresponding PE checklist item (`pe-<type>-acknowledgement`) auto-marked completed
2. Next PE in sequence is scheduled by cron (if applicable)
3. If 5th-month PE and pass: regularization flow triggered
4. If any PE and fail: PIP flow triggered

**Files Involved:**
- `server/src/modules/performance/performance.service.js` (acknowledgePE method)
- `server/src/modules/onboarding/onboarding.service.js` (markStepComplete method)

### Pre-Employment → Onboarding Gate
**On Pre-Employment Approval:**
1. `document-requirements` checklist item becomes completable
2. Employee can proceed with phase 1→2 transition
3. DRI (Designated Responsible Individual) is notified

**Files Involved:**
- `server/src/modules/preEmployment/preEmployment.service.js` (approval transition)
- `server/src/modules/onboarding/onboarding.service.js` (gate check)

### Cron Jobs (Daily at 7 AM)
**File:** `server/src/modules/onboarding/onboardingPEScheduler.js`

1. **Schedule PEs:** For all probationary employees, check if any PE thresholds are due
2. **PE Due-Soon:** Send to employees with PE due in T-3 days
3. **Survey Reminders:** Send to employees with survey due in T-3 days

---

## Admin / Employee UI Workflows

### Admin Onboarding Dashboard
- View all employees by onboarding status (pending → in-progress → completed)
- Filter by phase (pre / onboarding / post)
- Phase progress: "2/6 (Pre-Onboarding)", "10/15 (Onboarding)", etc.
- Click employee → modal with phase-grouped checklist
- Mark items complete directly (tenure gates enforced backend)
- View PE expectations for each employee (when due, type)

### Employee Onboarding Self-Service
- View own checklist by phase
- Submit own items (surveys, attendance confirmation, feedback)
- View PE schedule and scores
- View notifications (due-soon, step-complete, PE results)
- Cannot edit completed items

### Scheduler Automation (Cron 7 AM)
- Create PE records for probationary employees on schedule
- Send due-soon notifications (T-3 days)
- Send survey reminders (T-3 days)
- Audit all changes via `LogActivity`

---

## Enforcement Rules Summary

| Rule | Enforcement Level | Consequence |
|------|-------------------|-------------|
| PE checklist item requires PE exists + acknowledged | ✅ Backend enforced | Cannot mark PE checklist item complete without PE record |
| PE due date based on hire date + threshold days | ✅ Backend enforced | PE scheduled automatically by cron |
| Survey items tenure-gated to due date | ✅ Backend enforced | HTTP 400 if attempted early |
| Document-requirements gated by PE approval | ✅ Backend enforced | HTTP 400 if PE not approved |
| Future-phase items cannot be completed early | ✅ Backend enforced | HTTP 400 if phase does not match employee current phase |
| PIP triggered automatically on PE fail < threshold | ✅ Backend enforced | User.pip.active set to true, notifications sent |
| Regularization automatic on 5th-month PE pass ≥80 | ✅ Backend enforced | user.employmentStatus = 'regular', NOPA issued |
| Phase transitions logged as activity | ✅ Backend enforced | All transitions appear in admin activity log |

---

## File References

| File | Role |
|------|------|
| `server/src/modules/onboarding/onboardingTemplate.js` | Checklist item definitions (32 items) |
| `server/src/modules/onboarding/onboarding.service.js` | Checklist updates, phase logic, gates |
| `server/src/modules/onboarding/onboarding.controller.js` | API endpoints for checklist/surveys |
| `server/src/modules/onboarding/onboardingPEScheduler.js` | 7 AM cron for PE/survey scheduling |
| `server/src/modules/performance/performance.service.js` | PE creation, acknowledgement, sync to onboarding |
| `client/src/pages/admin/AdminOnboarding.jsx` | Admin dashboard, phase view, progress |
| `client/src/pages/employee/EmployeeOnboarding.jsx` | Employee self-service checklist |

---

## Quick Navigation

**For Admins:** View `AdminOnboarding.jsx` → filter by phase → mark items complete  
**For Employees:** View `EmployeeOnboarding.jsx` → complete own items (surveys, confirmation)  
**For HR:** Check PE schedule via cron logs + `LogActivity` table  
**For Developers:** See `onboarding.service.js` for all gates and logic  

**Production readiness note:** The onboarding and PE progression system is part of a platform that is **98% production ready** as of March 28, 2026.  

---

**Last Updated:** March 28, 2026 | **Status:** ✅ Production Ready

