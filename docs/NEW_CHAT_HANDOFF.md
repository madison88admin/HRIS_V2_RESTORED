# New Chat Handoff

**Project:** Madison 88 HRIS/ATS
**Last Updated:** July 27, 2026 (Apr 13-16 Implementations + Apr 17 Auth Fixes + Apr 22-23 Surveys/Notifications + Apr 27-29 Privacy/Resources/Auth/Compliance Updates + May 1-14 Bulk Import/Performance/Onboarding Enhancements/UI Improvements + July 2026 Code Organization, Performance Enhancements, UI Fixes, Data Standardization, Grade Scale Enhancement, SLA System)
**Architecture:** Monolith currently 100% production-ready. Split roadmap active (P1-P4 microservices). See `HRIS_V2_SECURE_SPLIT_HANDOFF.md`.

---

## Current System State

-**Monolith Status:** ✅ 100% Production-ready. All core HRIS modules implemented (frontend + backend).
**Split Architecture Status:** 📋 In planning/design phase.
- ✅ Frontend Reality Check: Single React SPA with all pages/routes already built
- ✅ Final Decision Lock: `requests`→P1, `announcements`→deferred, `hireSaga`→P4
- ✅ Module ownership validated
- 📋 P1-P4 repo scaffolding next

**Authority rule:** Current repo files and docs override older pasted AI notes when they conflict. See `HRIS_V2_SECURE_SPLIT_HANDOFF.md` for split implementation details.

---

## Current Stack (Monolith)

| Layer | Technology |
|-------|----------|
| Frontend | React 18, Vite, Tailwind CSS, React Router |
| Backend | Node.js, Express, MongoDB, Mongoose |
| Storage | Supabase Storage (file uploads) |
| Auth | JWT (JTI blacklist), Supabase Auth |
| Email | Brevo (non-blocking, fire-and-forget) |
| Tests | Vitest + Supertest (22 files, 140 tests) |

## Target Stack (P1-P4 Split)

| Component | Technology | Repo |
|-----------|-----------|------|
| Frontend (unchanged) | React 18, Vite, Tailwind CSS, React Router | `hris-client` |
| Gateway/BFF | Node.js, Express (routing + auth) | `hris-gateway` |
| P1 Core | Node.js, Express, MongoDB, JWT authority | `hris-core` |
| P2 Performance | Node.js, Express, MongoDB | `hris-performance` |
| P3 L&D | Node.js, Express, MongoDB | `hris-ld` |
| P4 Talent Acq | Node.js, Express, MongoDB, Hire Saga | `hris-ta` |
| Contracts | OpenAPI + Event Schemas | `hris-contracts` |
| Transport | BullMQ + Redis | Shared infrastructure |

---

## Recent Implementations (April 22-23, 2026 — Latest through May 14, 2026)

### Bulk Import Module (May 1, 2026)
- **New Frontend Page:** `AdminBulkImport.jsx` — XLSX/CSV file upload interface
- **Backend Endpoints:** `POST /api/bulk-import/upload` (process), `POST /api/bulk-import/import` (execute)
- **Features:** File format conversion, validation, batch employee record import
- **Route:** `/admin/bulk-import` in AppRouter and AdminLayout sidebar

### Performance Evaluation Enhancements (May 8-13, 2026)
- **CR&R Factor (Conduct & Responsibility):** Converted to HR-only factor; supervisor score/comment hidden
- **PE Criteria Updates:** kpi2/kpi3 marked futureOnly; quality max=30 supervisorOnly; Team KPI renamed to "Teamwork / Team KPI"
- **HR Scoring UI:** HR Rating + HR Comment fields display for CR&R factor
- **Validation:** scheduleDiscussion now requires adherenceCRR.hr check before proceeding

### Onboarding Survey Gates & Checklist Enhancements (May 13, 2026)
- **Survey Submission Blocking:** Prevents checklist completion until survey submitted; enforces due date checks
- **Unified Survey Endpoint:** Supports pre-joining, week-1, 30-day, 90-day, 120-day surveys
- **Checklist UX:** Added due date metadata, action buttons (View Survey, Open Evaluation), disabled submission until due
- **Template Update:** HMO enrollment due date → 180 days

### Admin Page UI Enhancements (May 4-6, 2026)
- **Loading States:** StatCard loading skeletons in AdminOnboarding, AdminResources
- **Refresh Buttons:** Data refresh functionality across admin pages
- **Search Improvements:** Fixed-width inputs, search icons in FiltersBar
- **Pagination Refactor:** Standardized pagination across admin views
- **Employee Layout:** Icon updates in EmployeeLayout; improved EmployeeProfile display

### Infrastructure Improvements (May 13, 2026)
- **MongoDB Retry Logic:** Exponential backoff connection retry (up to 60s); no process exit on failure
- **Production Proxy Trust:** Configured for correct X-Forwarded-For header handling
- **Build Fixes:** Client-only build, Netlify directory path correction, logs module deployment

### Earlier: Onboarding Surveys Management (Apr 22-23)
- **New Backend Module:** `onboardingSurveys` mounted at `/api/onboardingSurveys` with `/submit`, `/admin`, `/assign`, and `/:id/remind`
- **Frontend:** `AdminOnboardingSurveys.jsx` (admin panel) + `EmployeeOnboardingSurveys.jsx` (employee page)
- **Integration:** Survey submissions mark onboarding checklist items complete
- **Notifications:** Email + in-app notifications for assignment and reminders

### Unified Notifications Center (Apr 22)
- **NotificationsCenter.jsx:** Centralized notification UI for admin and employee roles
- **NotificationBell:** Integrated into layout navbars
- **Backend:** Notification/email triggers added across all major modules (fire-and-forget pattern)

### Dashboard & Reports (Apr 22)
- **AdminDashboard:** "Needs Scheduling" interviews, "New Hires Last 6 Months" card
- **Reports:** New endpoint `GET /api/reports/new-hires-6-months`

### Privacy, Resources, and Signup Auth (Apr 28-29)
- **Privacy:** Admin privacy policy history, policy restore-as-new version, and applicant/employee consent gating
- **Resources:** Added admin and employee resources pages with backend integration and unified page layout
- **Auth:** Fixed signup auth persistence and role-based redirect after registration
- **Workflow impact:** Protected-route access now depends on accepted privacy policies and resources navigation is consistent across roles

### Performance Evaluation (Apr 21)
- **Previous Evaluation Checks:** Duplicate active PE prevention per type
- **Reminder Tracking:** Enhanced validation and comparison logic

## Earlier Implementations (April 13-16, 2026)

### Performance Evaluation Restructure (Apr 13)
- Refactored PE model with KPI factor structure (`kpi1`, `kpi2`, `teamKpi`)
- Classification logic now prioritizes `employmentStatus` over `employmentType`
- Required comments validation for self/supervisor ratings
- Added `supervisorFactorComments` field to PE model
- Admin and employee forms updated

### Applicant Enhancement (Apr 14)
- Full name pre-population in application modal
- Cover letter display in admin ATS/applicant views
- New migration script for legacy applicant names

### Employment Migration (Apr 16)
- Migration script for legacy employment fields to canonical structure

### Auth Session Fixes (Apr 17)
- Fixed race condition logout on refresh with `authReady` flag
- Interceptor now catches 401 AND 403 for proper token expiry handling
- Added missing state declarations in `EmployeeContactHR.jsx`

## Current Router State (Updated May 14, 2026)

### New Routes Added (May 2026)
- `/admin/bulk-import` → AdminBulkImport.jsx (employee record bulk import)

### New Routes Added (April 22-23, 2026)
- `/employee/onboarding-surveys` → EmployeeOnboardingSurveys.jsx (survey submission)
- `/employee/notifications` → NotificationsCenter.jsx (employee notifications)
- `/admin/notifications` → NotificationsCenter.jsx (admin notifications)
- `/admin/onboarding-surveys` → AdminOnboardingSurveys.jsx (admin survey management)

---

## Confirmed Route Map (from AppRouter.jsx)

### Public Routes
- `/` → Home
- `/jobs` → JobBoard
- `/careers` → Careers
- `/about-us` → AboutUs
- `/contact-us` → ContactUs
- `/meeting-calendar` → MeetingCalendar
- `/login` → Login
- `/signup` → Signup ← **NOT `/register`**
- `/pending` → PendingApproval

### Applicant Routes
- `/applicant/dashboard`
- `/applicant/applications`
- `/applicant/saved-jobs`
- `/applicant/interview`
- `/applicant/pre-employment` (conditional nav — shown only at offer/hired stage)
- `/applicant/browse-jobs`

### Employee Routes
- `/employee/dashboard`
- `/employee/profile`
- `/employee/announcements`
- `/employee/contact-hr`
- `/employee/documents` ✅ (in sidebar — was previously missing)
- `/employee/training`
- `/employee/performance`
- `/employee/settings`
- `/employee/onboarding`
- `/employee/onboarding-surveys` ✅ (survey submission)
- `/employee/notifications` ✅ (notifications center)

### Admin Routes
- `/admin/dashboard`
- `/admin/jobs`
- `/admin/applicants`
- `/admin/ats`
- `/admin/employees`
- `/admin/interviews`
- `/admin/training`
- `/admin/performance`
- `/admin/offboarding`
- `/admin/onboarding`
- `/admin/pips` ✅ (in sidebar)
- `/admin/regularization` ✅ (in sidebar)
- `/admin/reports`
- `/admin/announcements`
- `/admin/admins`
- `/admin/requests`
- `/admin/inquiries`
- `/admin/pre-employment`
- `/admin/logs`
- `/admin/onboarding-surveys` ✅ (in sidebar)
- `/admin/bulk-import` ✅ (in sidebar, May 2026)
- `/admin/notifications` ✅ (notifications center)
- `/admin/settings`

---

## Authentication & Session Management (Updated April 17, 2026)

### Auth Flow
- **Login:** `/login` → issues JWT with 8-hour expiry
- **Restore on refresh:** `App.jsx` calls `initAuth()` → restores user + token from localStorage
- **Race condition fix:** `authReady` flag prevents `PrivateRoute` from redirecting before restoration completes
- **Token validation:** Interceptor catches both **401** (missing/blacklisted) and **403** (expired/invalid) → logs out + redirects to `/login`

### Key Files
- `client/src/store/authStore.js` — auth state with `authReady` gate
- `client/src/lib/api.js` — request/response interceptors for JWT + logout handling
- `client/src/router/AppRouter.jsx` — `PrivateRoute` waits for `authReady === true`

### Common Issue
If user is logged out immediately on refresh after 8+ hours, token is genuinely expired. Browser `console > Application > Storage` shows `hris_token` in localStorage but backend rejects it as expired. Fix: User must re-login to get a fresh token.

---

## Apply Flow

- **Active flow:** `ApplyModal.jsx` inside `JobBoard.jsx` — this is the live, complete apply UX
- **Dead code:** `ApplyForm.jsx` — unrouted, not imported anywhere, cleanup candidate

---

## Known Open Items

See `KNOWN_ISSUES.md` for full details. Summary:

- No active blocking issues
- Duplicate training assignment check — confirmed gap, non-blocking, held for separate decision
- Admin notifications page — deferred product decision (see below)

---

## Training Expiry Email — RESOLVED

Previously listed as missing. Now confirmed implemented:
- `trainingExpiryJob.js` sends employee-facing expiry emails at 30/14/7 day intervals (daily 8AM cron)
- `training.service.js` also sends email on record creation
- Both are non-blocking

---

## Admin Notifications

`AdminNotifications.jsx` does NOT exist in the codebase. There is no admin notifications page or route. The notification bell in `AdminLayout.jsx` uses `NotificationBell.jsx` (shared component). If a dedicated admin notifications page is desired, it would be new scope.

**This is a deferred product decision, not an engineering gap.** A stakeholder needs to choose between building a dedicated page or leaving the bell-driven UX as-is. Do not implement either path until that decision is made and documented. See `COMMIT_GROUP_REVIEW.md` Group 2 for full context.

---

## Guardrails for Next Session

- Analysis before mutation
- One fix at a time
- Full suite after each fix: `cd server && npx vitest run`
- No unauthorized new tests
- No reverting unrelated user changes
- No scope creep hidden inside patch work
- Keep repo/docs as source of truth over stale external notes

---

## Documentation Map

| File | Purpose |
|------|---------|
| `MASTER_FLOW_MAP.md` | Complete system flows, validation gates, integration points |
| `HIRE_PIPELINE.md` | Hiring workflow details, stage gates, test coverage |
| `ONBOARDING_FLOW.md` | Onboarding workflow, PE cycle, PIP/regularization |
| `DEVELOPMENT.md` | Tech stack, coding standards, module status, route map |
| `GIT_WORKFLOW.md` | Branch strategy, commit standards, test policy |
| `KNOWN_ISSUES.md` | Active issues and design notes |
| `KNOWN_ISSUES_ARCHIVE_2026-03-27.md` | Pre-resolution issue log (historical) |
| `COMMIT_GROUP_REVIEW.md` | Commit grouping strategy for UI/patch work |
| `CONSOLIDATION_VERIFICATION.md` | Proof that deleted docs were consolidated |
