# New Chat Handoff

**Project:** Madison 88 HRIS/ATS
**Last Updated:** April 2026 (Post-Audit)

---

## Current System State

The system is production-ready. All core HRIS modules are implemented (frontend + backend). The codebase has been audited against actual source files.

**Authority rule:** Current repo files and docs override older pasted AI notes when they conflict.

---

## Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, Vite, Tailwind CSS, React Router |
| Backend | Node.js, Express, MongoDB, Mongoose |
| Storage | Supabase Storage (file uploads) |
| Auth | JWT (JTI blacklist), Supabase Auth |
| Email | Brevo (non-blocking, fire-and-forget) |
| Tests | Vitest + Supertest (22 files, 140 tests) |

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
- `/admin/settings`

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
