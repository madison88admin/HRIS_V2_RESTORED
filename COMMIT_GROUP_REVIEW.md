# Commit Group Review

**Last Updated:** April 29, 2026 (Apr 13-16 Implementations + Auth Fixes + Apr 27-29 Compliance/Privacy/Resources/Auth Updates)

Repo-grounded grouping for UI/system audit follow-up work. Groups commits so they stay scoped, reviewable, and aligned with `MASTER_FLOW_MAP.md`, `ONBOARDING_FLOW.md`, `HIRE_PIPELINE.md`, and `DEVELOPMENT.md`.
Includes workflow and system-flow updates from April 27-29, 2026 where compliance backend split, privacy consent gating, resources layout, and signup/auth persistence changes affect the end-to-end flow.

---

## Completed Items (April 13-16, 2026)

| Commit | Item | Status | Notes |
|--------|------|--------|-------|
| `62564d1` | Performance Evaluation Restructure | ✅ SHIPPED | Refactored PE model with KPI factors, enhanced classification logic, required comments validation |
| `66040a4` | Applicants Enhancement | ✅ SHIPPED | Full name pre-population, cover letter display, new migration script |
| `17a0430` | Employment Info Migration | ✅ SHIPPED | Script to migrate legacy fields to canonical structure |
| `d37e592` + `e7e6e22` | Asset & Code Organization | ✅ SHIPPED | Logo assets consolidated, file structure optimized |
| **Apr 17** | Auth Session Race Condition | ✅ SHIPPED | `authReady` flag added to prevent logout-on-refresh |
| **Apr 17** | Token Expiry Handling (401/403) | ✅ SHIPPED | Interceptor catches both status codes |

---

## Completed Items (April 27-29, 2026)

| Commit | Item | Status | Notes |
|--------|------|--------|-------|
| `5f23da2`, `539e695`, `a666a9c`, `ecd0c90` | Compliance backend split and admin/dashboard UI consistency | ✅ SHIPPED | Added compliance backend split support, fixed duplicate admin table column, and unified admin dashboard/layout spacing. |
| `9831c92`, `3756c98` | Resources pages + UI layout unification | ✅ SHIPPED | Added admin and employee resources pages, backend integration, and consistent page layout styling across core pages. |
| `765b0fc`, `f1d1f79` | Git workflow docs and pre-commit approval guidance | ✅ SHIPPED | Expanded checklist and branch verification steps to match current repo workflow. |
| `09547a6`, `e8839cb` | Privacy policy history, restore, and consent gate | ✅ SHIPPED | Added full admin privacy history UI, restore-as-new action, applicant/employee policy consent flows, and protected-route gating based on accepted privacy policy. |
| `bf00521` | Reusable `StatCard` UI refactor | ✅ SHIPPED | Standardized KPI summary cards across AdminCompliance, AdminReports, and AdminResources. |
| `ccc8bb6` | Signup auth persistence and role redirect | ✅ SHIPPED | Persisted signup token/user state and redirected newly registered users based on role. |

## Completed Items (from Previous Audit)

These items from the prior handoff have been verified as complete in the codebase:

| Item | Status | Notes |
|------|--------|-------|
| Add `/employee/documents` to employee sidebar | ✅ DONE | `EmployeeLayout.jsx` now includes Documents nav item |
| Fix certificate encoding bug in `EmployeeTraining.jsx` | ✅ DONE | `decodeURIComponent(record.certUrl)` applied |
| Fix duplicate payroll section in `EmployeeProfile.jsx` | ✅ DONE | Verified in source |
| Fix missing onboarding checklist items | ✅ DONE | 32-item template confirmed in `onboardingTemplate.js` |
| Fix Unknown badge on employee dashboard | ✅ DONE | `getStatusLabel()` returns `'—'` for unknown status |
| Update `DEVELOPMENT.md` route naming drift | ✅ DONE | `/signup` confirmed; `/register` removed from docs |
| Delete `ApplyForm.jsx` as cleanup | ✅ CONFIRMED NON-ISSUE | File does not exist in codebase; only a comment reference in controller |
| Admin notifications decision | ⏳ PENDING | No `AdminNotifications.jsx` exists; decision still open |

---

## Remaining Work

### Group 1: Dead Code Cleanup
**Purpose:** Remove unused UI that conflicts with the live application flow.

Includes:
- Delete `ApplyForm.jsx` (unrouted, superseded by `ApplyModal.jsx`)

Assessment:
- Safe to delete — not imported anywhere in `AppRouter.jsx` or any layout
- `ApplyModal.jsx` is the active and more complete apply flow
- Verify no remaining router import, link, or docs dependency before deleting

Recommended commit type:
- `refactor(ui): remove unused ApplyForm page`

### Group 2: Product Scope Decision
**Purpose:** Resolve whether admin notifications is a real module or dead-end surface.

Current state:
- No `AdminNotifications.jsx` file exists
- No `/admin/notifications` route in `AppRouter.jsx`
- No admin notifications entry in `AdminLayout.jsx` sidebar
- `NotificationBell.jsx` is shared and works for both admin and employee

Two valid paths:
- Build a dedicated admin notifications center page
- Leave as-is (bell-driven, no dedicated page)

**Decision owner required:** This cannot be self-resolved by an engineer. A product/stakeholder decision is needed before any code is written. If left unresolved, this will be rediscovered as a "missing feature" by someone unaware the deferral was intentional.

**Status:** Deferred — awaiting product decision. Do not implement until a path is chosen.

Recommended commit type if built:
- `feat(admin): implement admin notifications center`

---

## Newly Identified Issues (from April 2026 Audit)

### Group 3: AdminPIPs Data Accuracy Fix
**Status: ✅ SHIPPED**

- Added `GET /api/onboarding/pips/active` endpoint (`onboarding.service.js`, `onboarding.controller.js`, `onboarding.routes.js`)
- Rewrote `AdminPIPs.jsx` to call new endpoint and use User `pip` object fields (no PE field references remain)

### Group 4: AdminRegularization Data Accuracy Fix
**Status: ✅ SHIPPED**

- Added `employmentStatus` query param support to `getEmployees()` in `employees.service.js`
- Rewrote `AdminRegularization.jsx` to call `/employees?employmentStatus=regular` and use User fields (`nopa.regularizationDate`, `classification`)

### Group 5: App.jsx Console.log Cleanup
**Status: ✅ SHIPPED**

- Removed both `console.log` calls from `App.jsx`
- Removed the debug-only `useEffect` that existed solely for auth state logging
- Removed unused `user` and `token` destructures from `useAuthStore()`

### Group 6: PE Rejection In-App Notification
**Status: ✅ SHIPPED**

- Added `createNotificationSafe` call with type `pe_rejected` inside `sendFailDispositionNotifications()` in `performance.service.js`
- Notification signal coverage is now **20/20**

### Employee hire-date and tenure display fix
**Status: ✅ SHIPPED**

- Admin employee list and profile views now resolve hire dates from multiple source fields before falling back to `createdAt`
- Years of service now includes day precision for recent hires instead of stopping at months
- Unknown, invalid, or future hire dates now render `-` to avoid misleading zero-duration output
- Files changed: `client/src/pages/admin/AdminEmployees.jsx`, `client/src/pages/admin/AdminRegularization.jsx`

### Performance evaluation discussion scheduling
**Status: ✅ SHIPPED**

- PE flow now moves from supervisor rating into `under-review` before acknowledgment
- Admin can schedule a discussion, mark it done, and require HR remarks before employee acknowledgment
- New PE notification types were added for under-review, discussion scheduled, discussion done, and disposition updates
- Files changed: `client/src/pages/admin/AdminPerformance.jsx`, `server/src/modules/performance/performance.service.js`, `server/src/modules/performance/performance.controller.js`, `server/src/modules/performance/performance.routes.js`, `server/src/modules/performance/performanceEvaluation.model.js`, `server/src/modules/notifications/notification.model.js`

---

## Sequence Review

All items from this audit pass are shipped. Remaining open item:
- Admin notifications page — product scope decision still pending

### Group 7: Performance Logging Policy Cleanup
**Status: ✅ SHIPPED**

- Remove `console.log` / `console.error` from `AdminPerformance.jsx` reminder path
- Replace `console.log` / `console.error` in `performance.controller.js` (`remindPEController`) with Winston logger and keep `{ error: 'string' }` response shape
- Align `settings.routes.js` GET route JSDoc access label with authenticated behavior

## Next Audit Candidate

Error handling audit completed this session. Both endpoints verified:

- `GET /api/onboarding/pips/active` — confirmed clean, no changes needed
- `GET /api/employees?employmentStatus=regular` — `employmentStatus` enum validation added

One production data check still pending (cannot be run from code):
```
db.users.find({ employmentStatus: 'regular', 'nopa.regularizationDate': { $exists: false } })
```
Run once against production. Expected result: 0 documents. If any surface, backfill `nopa` manually.

## Test Policy

Per stated rule, run full suite after each fix:
```bash
cd server
npx vitest run
```

Review requirement after each fix:
- Test count remains stable unless explicitly approved
- No test changes used to hide regressions
- Stop if a fix breaks unrelated flow and reassess before continuing

---

## Scope Guardrails

Keep in current patch scope:
- Dead code removal (ApplyForm.jsx)
- Console.log cleanup
- Data accuracy fixes for PIPs and Regularization pages

Needs explicit decision before implementation:
- Admin notifications page (new scope)
