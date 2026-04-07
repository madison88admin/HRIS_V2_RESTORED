# Commit Group Review

**Last Updated:** April 2026 (Post-Audit)

Repo-grounded grouping for UI/system audit follow-up work. Groups commits so they stay scoped, reviewable, and aligned with `MASTER_FLOW_MAP.md`, `ONBOARDING_FLOW.md`, `HIRE_PIPELINE.md`, and `DEVELOPMENT.md`.

---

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

---

## Sequence Review

All items from this audit pass are shipped. Remaining open item:
- Admin notifications page — product scope decision still pending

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
