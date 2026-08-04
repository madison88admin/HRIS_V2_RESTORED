# Known Issues

**Status Date:** July 27, 2026 (Apr 13-16 Implementations + Apr 17 Auth Fixes + Apr 22-23 Surveys/Notifications + Apr 27-29 Privacy/Resources/Auth/Compliance Updates + June-July 2026 Multi-Evaluator PE System, Deliberation Phase, Threshold Enforcement, New Classifications, Authentication Enhancements + July 2026 Code Organization, Performance Enhancements, UI Fixes, Data Standardization, Grade Scale Enhancement, SLA System)
**Audited Against:** Actual source code in client/ and server/

---

## Current Status

- Open known issues: `0`
- Critical known issues: `0`
- Blocking known issues: `0`

---

## June-July 2026 Implementations — Status Verified

### Multi-Evaluator PE System (June 18-20)
- **Status:** ✅ STABLE
- **Backend:** `server/src/modules/evaluators/` with controller, service, routes; performance module updated with multi-evaluator logic
- **Frontend:** `Evaluator2RatingPanel.jsx`, `Evaluator3RatingPanel.jsx`, `DeliberationSection.jsx`, `ScoreComparisonTable.jsx`, `EvaluatorDropdown.jsx`, `AdminEvaluatorAssignments.jsx`
- **Integration:** 3-tier evaluator workflow with hierarchical score override; sequential slot filling enforcement; automated reminder cron job
- **Known patterns:** Evaluator count validation (1-3), sequential slot filling, override comment validation (10+ char minimum), deliberation phase gate

### Threshold Enforcement & PDF Improvements (June 30)
- **Status:** ✅ STABLE
- **Features:** Automatic threshold calculation on PE acknowledgment; PIP auto-trigger for fail; regularization auto-trigger for regularize; updated scoring thresholds (S grade >=100, A+ 95-99)
- **PDF Enhancements:** Employee acknowledgment comment displayed; signature layout based on evaluatorCount; discussion attendees includes Evaluator 2/3
- **Known pattern:** Threshold auto-calculated on acknowledgment with disposition auto-triggered

### New Classifications (June 3, 22)
- **Status:** ✅ STABLE
- **Features:** Fixed Term classification added; Intern classification added; User promotion system for admin/hr roles; isFormerEmployee flag for promoted users
- **Integration:** PE criteria updated for Fixed Term and Intern classifications
- **Known pattern:** Classification enum extended in user.model.js with corresponding PE criteria updates

### Authentication Enhancements (June 4, 18)
- **Status:** ✅ STABLE
- **Features:** Forgot password flow with email-based reset; Outlook alias support for company email login; Email normalization helper
- **Integration:** Login.jsx, ForgotPassword.jsx, auth.service.js updated
- **Known pattern:** Token-based password reset with email validation

### PE Enhancements (June 1-5, 29, July 1)
- **Status:** ✅ STABLE
- **Features:** PE urgency tracking in dashboard; PE creation tracking and summary; Admin notification scoping; Missing evaluator/employee notifications; Score calculation fixes; Deliberation display issues fix
- **Known pattern:** Dashboard metrics for overdue and due-soon PEs; admin notification scoping to relevant admins only

### Infrastructure & Security (June 1, 9)
- **Status:** ✅ STABLE
- **Features:** WebSocket polyfill for Supabase real-time; Phone decryption error handling; Date parsing enhancements; CORS origin validation; Inactivity timeout protection; Bulk import race condition fixes
- **Known pattern:** useInactivityTimer.js for auto-logout; enhanced error handling for phone field decryption

---

## April 22-23 Implementations — Status Verified

### OnboardingSurveys Module (Apr 22-23)
- **Status:** ✅ STABLE
- **Backend:** `server/src/modules/onboardingSurveys/` with CRUD, assignment, reminders
- **Frontend:** `AdminOnboardingSurveys.jsx` (admin panel), `EmployeeOnboardingSurveys.jsx` (employee page)
- **Integration:** Survey submissions auto-complete related onboarding checklist items
- **Notifications:** Fire-and-forget email + in-app patterns implemented with error logging
- **Known patterns:** Sequencing gate enforces tenure-based survey windows (day 7, 30, 90, 120)

### Unified Notifications Center (Apr 22)
- **Status:** ✅ STABLE
- **Component:** `NotificationsCenter.jsx` for centralized admin + employee notifications
- **Integration:** NotificationBell in AdminLayout and EmployeeLayout
- **Pattern:** Fire-and-forget email + in-app notifications across all modules (admins, applications, employees, jobs, offboarding, performance)
- **Known pattern:** Non-blocking with improved error logging in service layer

### Dashboard Enhancements (Apr 22)
- **Status:** ✅ STABLE
- **AdminDashboard:** \"Needs Scheduling\" interviews, \"New Hires Last 6 Months\" stats cards
- **Reports:** New endpoint `GET /api/reports/new-hires-6-months` with 6-month rolling window
- **Known pattern:** Cache invalidation on write paths (reports.service.js)

### Privacy & Resources + Signup Auth (Apr 28-29)
- **Status:** ✅ STABLE
- **Features:** Admin privacy policy history, restore-as-new-version policy flow, applicant/employee consent gate, resources page backend integration, and signup auth persistence with role redirect
- **Known pattern:** Protected-route enforcement now checks latest accepted privacy policy before allowing access
- **Known risk:** Ensure policy versioning and consent records remain in sync when policies are restored or updated

### Performance Evaluation Enhancements (Apr 21)
- **Status:** ✅ STABLE
- **Features:** Previous evaluation checks, duplicate active PE prevention per type, reminder tracking
- **Known pattern:** Classification prioritizes `employmentStatus` over `employmentType`

---

## Post-Ship Watch Items (non-blocking, data verification)

## Error Handling Audit — April 2026 (this session)

### GET /api/onboarding/pips/active
- **Controller:** `getActivePIPsController` — uses `try/catch → next(error)`. Consistent with existing pattern.
- **Empty result:** `getActivePIPs()` calls `User.find(...)` which always returns `[]` when no matches. Response is `{ success: true, data: [] }`. Correct.
- **DB error:** Propagates via `next(error)` to Express error handler. Correct.
- **Input validation:** No query params accepted — nothing to validate. Correct.
- **Verdict:** No changes needed.

### GET /api/employees?employmentStatus=regular
- **Issue found:** `employmentStatus` query param was passed directly to MongoDB with no validation. An invalid value like `?employmentStatus=garbage` would silently pass through to the DB query.
- **Fix applied:** Added enum validation in `getEmployees()` — only `['probationary', 'regular', 'terminated', 'fixed-term']` are accepted. Invalid values are silently ignored (returns all employees without the filter), consistent with how other optional filters behave.
- **Enum sync:** Valid values are now imported from `EMPLOYMENT_STATUS_VALUES` exported by `user.model.js`. The schema enum and the filter guard reference the same constant — adding a new status to the model automatically updates the filter guard.
- **Conflict check:** Passing both `status=terminated` and `employmentStatus=regular` simultaneously builds contradictory filters — returns empty array. Acceptable behavior for a list endpoint; no error needed.
- **Files changed:** `server/src/modules/employees/employees.service.js`, `server/src/modules/auth/user.model.js`

### nopa.regularizationDate population
- **Code path verified:** `triggerRegularization()` in `onboarding.service.js` sets `user.nopa = { issuedAt, peId, regularizationDate }` and `user.employmentStatus = 'regular'` in the same `user.save()` call. Atomically coupled — no code path sets `employmentStatus = 'regular'` without also setting `nopa`.
- **Gap risk:** Only possible if `employmentStatus` was set to `'regular'` via a direct DB write or legacy migration that bypassed `triggerRegularization()`.
- **Action required:** Run this query against production once: `db.users.find({ employmentStatus: 'regular', 'nopa.regularizationDate': { $exists: false } })`. If any records surface, backfill `nopa` manually. If zero records, no action needed.
- **Blocking:** No — `AdminRegularization.jsx` renders `'—'` for null `nopa.regularizationDate`. Data integrity only.

### Notification coverage metric caveat
- **Context:** Coverage is now 20/20 — all defined enum types in `notification.model.js` have at least one emit path.
- **Caveat:** This metric only confirms existing enum types are wired. It does not catch a missing emit on a new flow added in the future. When adding new PE types, request types, or workflow stages, both the enum entry and the emit site must be added together.
- **Action:** When adding new notification types, update `notification.model.js` enum AND add the `createNotification` call in the relevant service in the same commit.

---

## Active Issues

No active issues.

---

## Recently Resolved Issues (this pass)

- **Was:** Listed as "enum mismatch" with free-text action field
- **Finding:** `log.model.js` has a proper enum with all standard action values. `activityLogger.js` middleware maps all inputs to valid enum values. No mismatch exists in current code.

- **Fix:** New endpoint `GET /api/onboarding/pips/active` filters `User.pip.active === true`. Frontend columns rewritten to use User `pip` object fields.
- **Files changed:** `server/src/modules/onboarding/onboarding.service.js`, `onboarding.controller.js`, `onboarding.routes.js`, `client/src/pages/admin/AdminPIPs.jsx`

- **Fix:** Queries `GET /api/employees?employmentStatus=regular`. Backend `getEmployees()` now supports `employmentStatus` filter. Frontend columns rewritten to use User fields (`nopa.regularizationDate`, `classification`).
- **Files changed:** `server/src/modules/employees/employees.service.js`, `client/src/pages/admin/AdminRegularization.jsx`

### App.jsx console.log — Fixed
- **Was:** Two `console.log` calls in `useEffect` hooks leaked auth state to browser console
- **Fix:** Both calls removed. Debug-only `useEffect` for auth state logging removed entirely.
- **File changed:** `client/src/App.jsx`

### JobBoard.jsx console.log — Fixed
- **Was:** Two `console.log` debug statements (`RAW APPLIED DATA`, `APPLIED JOB IDS`) leaked applied job data to browser console on every page load
- **Fix:** Both calls removed.
- **File changed:** `client/src/pages/public/JobBoard.jsx`

### Offboarding init — terminated employee guard — Fixed
- **Was:** `initiateOffboarding()` fetched `isActive` on the employee but never checked it before creating the offboarding record. A terminated employee could be offboarded again.
- **Fix:** Added guard — throws HTTP 400 if `!employee.isActive || employee.terminatedAt`.
- **File changed:** `server/src/modules/offboarding/offboarding.service.js`

### Performance reminder logging + error shape — Fixed
- **Was:** Reminder flow used `console.log`/`console.error` in both frontend and backend paths, and backend used inconsistent `{ message }` error payload.
- **Fix:** Removed console debug logging from `AdminPerformance.jsx`; backend `remindPEController` now logs via Winston and returns `{ error: 'string' }`.
- **Files changed:** `client/src/pages/admin/AdminPerformance.jsx`, `server/src/modules/performance/performance.controller.js`

### Settings route JSDoc access label — Fixed
- **Was:** `settings.routes.js` GET route comment showed `@access Public` while route required `verifyToken`.
- **Fix:** Updated route JSDoc to `@access Authenticated`.
- **File changed:** `server/src/modules/settings/settings.routes.js`

### Interview create route role gate — Fixed
- **Was:** `POST /api/interviews` accepted any authenticated role, while operational flow is admin/HR-managed.
- **Fix:** Added role guard (`admin`, `super-admin`, `hr`) on interview creation route.
- **File changed:** `server/src/modules/interviews/interviews.routes.js`

### Employee hire date + years-of-service display — Fixed
- **Was:** Admin employee views could show missing hire dates (`—` / `-`) and misleading `0 years, 0 months` output for recent hires.
- **Fix:** Added fallback-safe hire-date resolution, safe date parsing, and day-level service duration (`years, months, days`). Unknown/invalid/future dates now display `-`.
- **Files changed:** `client/src/pages/admin/AdminEmployees.jsx`, `client/src/pages/admin/AdminRegularization.jsx`

### Performance discussion scheduling and completion — Fixed
- **Was:** PE flow moved directly from supervisor rating to acknowledgment, which skipped the discussion step used by HR for review and remarks.
- **Fix:** Added `under-review` status, discussion scheduling/completion endpoints, HR remarks gate, and notification types for the discussion flow.
- **Rollback:** If pre-employment is later rejected after approval, dependent onboarding checklist items are reset to `pending` so stale completed items do not remain visible.
- **Files changed:** `client/src/pages/admin/AdminPerformance.jsx`, `server/src/modules/performance/performance.service.js`, `server/src/modules/performance/performance.controller.js`, `server/src/modules/performance/performance.routes.js`, `server/src/modules/performance/performanceEvaluation.model.js`, `server/src/modules/notifications/notification.model.js`

### JSX && pattern violations — Fixed
- **Was:** `MeetingCalendar.jsx` and `Signup.jsx` used `{condition && <Component />}` patterns in violation of the ternary-only JSX standard.
- **Fix:** All `&&` patterns converted to ternary (`condition ? <Component /> : null`).
- **Files changed:** `client/src/pages/public/MeetingCalendar.jsx`, `client/src/pages/auth/Signup.jsx`

### PE rejection in-app notification — Fixed (20/20 signals now complete)
- **Was:** `pe_rejected` enum existed in `notification.model.js` but was never emitted
- **Fix:** `sendFailDispositionNotifications()` in `performance.service.js` now calls `createNotificationSafe` with type `pe_rejected` for the employee when disposition is `fail`. Covers both `updateDisposition()` and `acknowledgePE()` paths.
- **File changed:** `server/src/modules/performance/performance.service.js`

### Performance Evaluation Structure Refactor — Implemented (April 13, 2026)
- **What:** Complete refactor of PE model and flow
- **Changes:**
  - Added KPI factor structure (`kpi1`, `kpi2`, `teamKpi`) to replace flat structure
  - Enhanced classification logic to prioritize `employmentStatus` over `employmentType`
  - Introduced required comments validation for self-rating and supervisor rating
  - Added `supervisorFactorComments` field to model
  - Updated admin and employee PE forms to reflect new structure
- **Files changed:** 
  - `server/src/modules/performance/performanceEvaluation.model.js` (schema refactor)
  - `server/src/modules/performance/performance.controller.js` (948 lines restructured)
  - `server/src/modules/performance/performance.service.js` (64 lines updated)
  - `client/src/constants/peCriteria.js` (PE criteria redesigned)
  - `client/src/pages/admin/AdminPerformance.jsx`, `client/src/pages/employee/EmployeePerformance.jsx` (forms updated)

### Applicant Enhancement — Implemented (April 14, 2026)
- **What:** Improved applicant experience with pre-population and visibility
- **Changes:**
  - Full name pre-population in ApplyModal during job application
  - Cover letter display in admin ATS and applicant views
  - New migration script `migrateApplicantNames.js` to backfill applicant names from legacy data
- **Files changed:**
  - `client/src/components/ui/ApplyModal.jsx` (name pre-fill logic)
  - `server/src/modules/applications/applications.service.js` (cover letter retrieval)
  - `server/src/scripts/migrateApplicantNames.js` (NEW: migration script)
  - Admin pages updated: `AdminATS.jsx`, `AdminApplicants.jsx`, `AdminEmployees.jsx`, `AdminJobs.jsx`

### Employment Info Migration Script — Added (April 16, 2026)
- **What:** Migration to canonical employment field structure
- **Changes:**
  - Added `server/src/scripts/migrateEmploymentInfo.js` to migrate legacy employment fields to canonical structure
  - Aligns with User model source-of-truth policy for employment metadata
- **Files changed:** `server/src/scripts/migrateEmploymentInfo.js` (NEW: 59 lines)

### Auth Session — Race Condition + Token Expiry Handling — Fixed (April 17, 2026)
- **Was:** User logged out immediately on page refresh even with valid token in localStorage. Two root causes:
  1. PrivateRoute checked `!user` before `initAuth()` finished restoring from localStorage (race condition)
  2. Backend returns 403 for expired/invalid tokens, but interceptor only caught 401
- **Additionally:** Missing state declarations in `EmployeeContactHR.jsx` (40+ calls to unused `setToastMessage()` and `setToastType()`)
- **Fixes applied:**
  1. Added `authReady: false` field to auth store; set to `true` at end of `initAuth()`
  2. Updated `PrivateRoute` to check `if (!authReady) return null;` before routing decisions
  3. Expanded interceptor to catch both 401 and 403 status codes for logout + redirect
  4. Added missing state declarations to `EmployeeContactHR.jsx`
- **Files changed:** 
  - `client/src/store/authStore.js` (added authReady flag)
  - `client/src/router/AppRouter.jsx` (PrivateRoute now waits for authReady)
  - `client/src/lib/api.js` (401 OR 403 check)
  - `client/src/pages/employee/EmployeeContactHR.jsx` (state declarations)

### ApplyForm.jsx — Confirmed non-issue
- **Was:** Listed as dead code cleanup candidate
- **Finding:** File does not exist in the codebase. Only reference is a comment in `applications.controller.js`. No action needed.

### trainingExpiryJob.js interval direction — Confirmed correct
- **Was:** Flagged as possible off-by-one (notifications firing after expiry)
- **Finding:** `getDayRange(daysFromNow)` uses `start.getDate() + daysFromNow` — fires before expiry. No action needed.

---

## Backlog Items (Confirmed Gaps — Not Blocking)

### Duplicate training assignment check
- **Status:** Confirmed gap — no code change approved yet
- **Finding:** `createTraining()` in `training.service.js` does not check for an existing record with the same `employeeId` + `courseName` before creating. A second assignment of the same course to the same employee will succeed silently.
- **Impact:** Non-blocking — creates duplicate records but does not break any flow
- **Scope:** Nice-to-have improvement; hold for separate decision before implementing

---

## Design Notes — Intentional Items

### Onboarding Checklist: 29 visible vs 32 total
- **Status:** Intentional design, not a bug
- **Details:** Employee UI shows 29 checklist items. The onboarding template defines 32 total, including 3 IT/Admin-owned steps that are intentionally hidden from employees.
- **Hidden items:**
  - `m88-email-it-request` (IT-owned, pre-onboarding)
  - `company-email-auto-assign` (IT-owned, pre-onboarding)
  - `workspace-arrangement` (Admin-owned, pre-onboarding)
- **Rationale:** These steps are not actionable by employees and should not appear in the employee-facing onboarding checklist. The backend filters them out before delivery to the frontend.

### Pre-Employment sidebar visibility (Applicant Portal)
- **Status:** Intentional design
- **Details:** The Pre-Employment nav item in `ApplicantLayout.jsx` is conditionally shown only when the applicant has an application at `offer` or `hired` stage. This is correct behavior — applicants at earlier stages should not see the pre-employment checklist.

### Training expiry email — now implemented
- **Status:** RESOLVED — previously listed as missing
- **Details:** `trainingExpiryJob.js` sends employee-facing expiry emails at 30/14/7 day intervals. `training.service.js` also sends an email on record creation. Both are non-blocking.

---

## Resolved Issues (from Archive)

All 10 issues from `KNOWN_ISSUES_ARCHIVE_2026-03-27.md` were resolved in the March 28, 2026 cleanup pass:
1. Notification type enum missing (`stage_changed`, `interview_scheduled`, etc.) — ✅ Fixed in `notification.model.js`
2. Pre-employment approval triggers onboarding sync before employee exists — ✅ Fixed
3. PE notification enum missing (`pe_self_rated`, `pe_completed`, `pe_failed`) — ✅ Fixed
4. Activity log validation error during PIP resolution — ✅ Fixed
5. Notification enum missing (`request_submitted`, `request_updated`) — ✅ Fixed
6. Offboarding service references undefined `createNotificationSafe` — ✅ Fixed
7. Offboarding `exitInterview.reason` optional in API but invalid in schema — ✅ Fixed
8. PE → onboarding sync fails when employee record is missing — ✅ Fixed
9. Notification enum missing (`announcement_posted`) — ✅ Fixed
10. Notification enum missing (`new_inquiry`) — ✅ Fixed

## Archive Reference

See `KNOWN_ISSUES_ARCHIVE_2026-03-27.md` for the pre-resolution issue log.

---

## UI/UX Redesign — Badge Color Fix (April 2026)

### Problem
Tailwind JIT purges arbitrary color classes (e.g. `bg-purple-50`, `bg-teal-50`, `bg-cyan-50`) when they only appear inside JavaScript objects/maps — Tailwind cannot detect them at build time, so they render as unstyled/colorless badges.

### Affected Components
- `AdminActivityLogs.jsx` — Action badges, Resource badges, User role badges
- `AdminList.jsx` — Role column badges
- `StatusBadge.jsx` — Any status key not in the map falls back to gray

### Fix Applied
Switched all badge color maps in `AdminActivityLogs.jsx` and `AdminList.jsx` to use **inline `style` objects with hardcoded hex values** instead of Tailwind class strings. This guarantees colors always render regardless of purge.

### Rule Going Forward
**Never put Tailwind color classes inside JS objects/maps that are conditionally applied.** Use one of:
1. `style={{ background: '#hex', color: '#hex', borderColor: '#hex' }}` inline
2. Full static class strings directly in JSX (Tailwind can scan these)
3. `safelist` entries in `tailwind.config.js` for dynamic classes

### Complete Resource → Color Map (AdminActivityLogs)
| Resource | Color |
|---|---|
| auth | Gray |
| employees | Blue |
| admin | Purple |
| applicant | Cyan |
| job | Green |
| interview | Indigo |
| pre-employment | Orange |
| onboarding | Teal |
| offboarding | Red |
| performance | Violet |
| training | Yellow |
| request | Amber |
| announcement | Pink |
| inquiry | Pink |
| report | Slate |
| settings | Gray |
| upload | Purple |

### StatusBadge Keys Added
`acknowledged`, `in-progress`, `self-rating`, `supervisor-rating`, `regularize`, `regularize-pending`, `fail`, `next-pe`, `admin`, `super-admin`, `hr`, `employee`, `applicant`
