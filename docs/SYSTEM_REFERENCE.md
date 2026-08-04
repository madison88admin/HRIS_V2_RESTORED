# Madison 88 HRIS/ATS - System Reference

**Last Updated:** July 27, 2026
**Version:** v3.5.2 (Monolith) → v4.0.0 (Split Architecture Target)
**Status:** Production-ready (current monolith) | Split roadmap in progress
**Architecture:** Currently one integrated system. Target: P1-P4 microservices split (see `HRIS_V2_SECURE_SPLIT_HANDOFF.md`)

---

## Quick Navigation

| Document | Purpose | Best Use |
|----------|---------|----------|
| `HRIS_V2_SECURE_SPLIT_HANDOFF.md` | **Microservices split roadmap & implementation plan** | **Architecture transformation (P1-P4 split)** |
| `MASTER_FLOW_MAP.md` | End-to-end workflows, validation gates, integrations | Full system walkthrough (current monolith) |
| `VALIDATION_AND_GAPS.md` | Validation status, readiness scoring, remaining backlog | Delivery and risk review |
| `SYSTEM_REFERENCE.md` | High-level current-state reference | Executive summary |
| `HIRE_PIPELINE.md` | Applicant-to-employee lifecycle | Hiring deep dive |
| `ONBOARDING_FLOW.md` | Onboarding, PE, regularization, PIP flow | Onboarding deep dive |
| `DEVELOPMENT.md` | Tech stack, coding standards, module status, route map | Developer reference |
| `KNOWN_ISSUES.md` | Active issues and design notes | Issue tracking |
| `README.md` | Product overview and setup | Project introduction |

---

## Section 1: Current System State

### Core status

- All major HRIS/ATS workflows are implemented and operating (frontend + backend) **in single monolith**.
- All five critical validation gaps are fixed and covered by tests.
- Notification enum coverage is complete for all system event types.
- Training expiry email is now confirmed implemented in `trainingExpiryJob.js` (30/14/7 day intervals).
- Company email auto-assign confirmed working on hire.
- Admin employee views now resolve hire dates from multiple source fields and show day-level service duration for recent hires.
- Privacy policy consent gating is now enforced before protected routes can be accessed.
- Admin and employee resources pages were added and layout consistency improved across the app.
- Signup/auth persistence after registration was fixed, including role-based redirect flow.
- Current production readiness: **100% Production Ready (monolith)** - All medium-priority API/route alignment gaps resolved

### Architecture Transformation (April 23, 2026)

- **Target split:** P1 (Core/Identity), P2 (Performance), P3 (L&D), P4 (Talent Acquisition)
- **Frontend Reality Check:** Single React SPA with all pages/routes already implemented
- **Final Decision Lock:** `requests` → P1 | `announcements` → deferred | `hireSaga` → P4
- **Module ownership validated:** See `HRIS_V2_SECURE_SPLIT_HANDOFF.md` Section "Canonical Ownership Matrix"

### Test status

- Test suite is complete and green.
- Current test count: `22` test files, `140` tests passing.
- Run: `cd server && npx vitest run`

### New Implementations (Apr 22-23, 2026 — Previously) through May 14, 2026

- **Bulk Import Module (May 1):** New admin page and backend support for XLSX/CSV employee record imports with validation and batch processing.
- **Performance Evaluation Enhancements (May 8-13):** CR&R (Conduct & Responsibility) factor now HR-only; Team KPI renamed to "Teamwork / Team KPI"; kpi2/kpi3 marked futureOnly; quality factor supervisorOnly; client/server validations aligned; HR scoring UI for CR&R.
- **Onboarding Survey Gates (May 13):** Survey submission validation prevents early completion; checklist items blocked until corresponding survey submitted; unified endpoint supports all survey types; due date metadata and action buttons in checklist view; HMO enrollment due date extended to 180 days.
- **Admin UI Enhancements (May 4-6):** Loading skeletons in data-fetching pages; refresh buttons across admin dashboard; standardized pagination; search icon and fixed-width inputs; employee layout icon updates and profile display improvements.
- **Infrastructure Improvements (May 13):** MongoDB connection retry logic with exponential backoff; production proxy trust configuration; build script and deployment file fixes.
- **Infrastructure Improvements (May 13):** MongoDB connection retry logic with exponential backoff in `server/src/config/db.js`; production proxy trust configuration; build script and deployment file fixes.
- **OnboardingSurveys Module:** New dedicated backend module with survey CRUD, assignment, reminders. Frontend: `AdminOnboardingSurveys.jsx` (admin panel), `EmployeeOnboardingSurveys.jsx` (employee page). Survey submissions auto-complete related onboarding checklist items.
- **Unified Notifications Center:** `NotificationsCenter.jsx` for both admin and employee with centralized UI. NotificationBell integrated into AdminLayout and EmployeeLayout.
- **Dashboard Enhancements:** \"Needs Scheduling\" interviews, \"New Hires Last 6 Months\" stats cards on AdminDashboard. New report metric: `GET /api/reports/new-hires-6-months`.
- **Privacy & Resources + Auth (Apr 28-29):** Admin privacy policy history with restore-as-new flow, applicant/employee consent gating on protected routes, admin/employee resources pages added, and signup auth persistence + role redirect fixes.
- **Backend Notification Triggers:** Fire-and-forget email + in-app notifications across all major modules (admins, applications, employees, jobs, offboarding, performance) with improved error logging.
- **Performance Evaluation:** Previous evaluation checks, duplicate active PE prevention per type, reminder tracking enhancements.

### New Implementations (June - July 2026)

- **Multi-Evaluator PE System (June 18-20):** 3-tier evaluator workflow with hierarchical score override; Deliberation phase for management review; Evaluator Assignments module (new backend module); New statuses: evaluator2-review, evaluator3-review, deliberation; Schema changes: evaluator1Id, evaluator2Id, evaluator3Id, evaluatorCount; Automated reminder cron job: performanceReminderJob.js.
- **Threshold Enforcement & PDF Improvements (June 30):** Automatic threshold calculation on PE acknowledgment; PIP auto-trigger for fail disposition; Regularization auto-trigger for regularize disposition; S grade threshold: >=100 (was >=98); A+ range: 95-99 (was 95-97); PDF signature layout based on evaluatorCount; Employee acknowledgment comment in PDF.
- **New Classifications (June 3, 22):** Fixed Term employment classification; Intern classification support; User promotion system for admin/hr roles; isFormerEmployee flag for promoted users.
- **Authentication Enhancements (June 4, 18):** Forgot password flow with email-based reset; Outlook alias support for company email login; Email normalization helper.
- **PE Enhancements (June 1-5, 29, July 1):** PE urgency tracking in dashboard; PE creation tracking and summary; Admin notification scoping for PE; Missing evaluator/employee notifications; Score calculation fixes; Deliberation display issues fix.
- **Infrastructure & Security (June 1, 9):** WebSocket polyfill for Supabase real-time; Phone decryption error handling; Date parsing enhancements; CORS origin validation; Inactivity timeout protection; Bulk import race condition fixes.

---

## Section 2: Canonical Workflows

### Hiring pipeline

Flow: `Applied → Screening → Interview → Offer → Pre-Employment → Hired → Employee`

Key enforcements:
- Stage transitions validated (strict transition map)
- Interview scheduling gated by applicant stage
- Pre-employment approval required before hire
- User account activation on hire
- Job slot atomic decrement with race-condition coverage
- Onboarding checklist auto-created on hire (32 items)

### Onboarding pipeline

Flow: `Pre-Onboarding → Onboarding → Post-Onboarding → Complete`

Key enforcements:
- Phase-based onboarding with phase-lock (future phases cannot be completed early)
- Pre-employment approval gates `document-requirements` step
- Pre-employment rejection after approval resets dependent onboarding items back to `pending`
- PE acknowledgement syncs with onboarding checklist completion
- PIP and regularization branch from PE outcomes
- Tenure gates on surveys (cannot complete before due date)

### Performance evaluation pipeline

Key enforcements:
- Duplicate active PE prevention
- Active employee check
- Fiscal year validation (annual PEs)
- Period overlap validation
- Classification and threshold enforcement (Probationary vs Regular)
- Supervisor rating transitions the PE into `under-review` until discussion scheduling and completion are done
- HR remarks are required before employee acknowledgment
- **NEW (June 2026):** Evaluator count validation (1-3 evaluators)
- **NEW (June 2026):** Sequential slot filling enforced for multi-evaluator assignments
- **NEW (June 2026):** Higher-tier evaluators can override with mandatory 10+ char comments
- **NEW (June 2026):** Deliberation phase required before acknowledgment (HR confirms or overrides)
- **NEW (June 2026):** Employee can request discussion only after HR sets deliberationScore
- **NEW (June 2026):** Acknowledgment comment is required
- **NEW (June 2026):** Threshold auto-calculated on acknowledgment (PIP/regularization auto-triggered)

### Requests pipeline

Key enforcements:
- Employee status filter (inactive/terminated employees cannot submit)
- Approver active check
- Email notifications on approval/denial

---

## Section 3: Notification Signal Matrix

All notification types exist in `notification.model.js` enum and are supported end to end.

Confirmed working (20/20):
- `stage_changed`, `interview_scheduled`, `pe_self_rated`, `pe_completed`, `pe_failed`
- `request_submitted`, `request_updated`, `announcement_posted`, `new_inquiry`
- `training_expiry_warning`, `training_assigned`
- `pe_created`, `pe_submitted`, `pe_rated`, `pe_acknowledged`, `pe_due_soon`
- `pe_under_review`, `pe_discussion_scheduled`, `pe_discussion_done`, `pe_disposition`
- `pip_triggered`, `pip_resolved`, `employee_regularized`
- `survey_due_soon`, `onboarding_step_complete`, `onboarding_phase_advanced`
- `offboarding_initiated`, `offboarding_completed`
- `request_approved`, `request_denied`
- `preemployment_approved`, `preemployment_reviewed`
- `pe_rejected` ✅ now emitted in `sendFailDispositionNotifications()`
- **NEW (June 2026):** Multi-evaluator notifications (evaluator2_assigned, evaluator3_assigned, evaluator_override)
- **NEW (June 2026):** Deliberation notifications (deliberation_confirmed, discussion_requested, deliberation_discussion_done)

Still missing: none — notification signal coverage is now **20/20 + 3 new = 23/23**

---

## Section 4: Database Health

- Notification dedupe indexing in place and aligned with current schema
- Token blacklist TTL indexing verified and healthy
- Notification documents validate cleanly against current schema

---

## Section 5: Implementation Checkpoint

### Completed

- Core HRIS/ATS modules (all 20 modules - including new evaluators module)
- Cross-module notification signals
- Validation hardening for PE, requests, and hire-slot handling
- Training expiry email (employee + admin, 30/14/7 day intervals)
- Automated test suite (22 files, 140 tests)
- Employee sidebar navigation (Documents page added)
- Dashboard/report cache-first reads with mutation-triggered cache invalidation
- Reports hiring velocity endpoint and trend metrics
- Job lifecycle hardening: closingDate, slotsFilled sync, capacity auto-close, and public full-slot filtering
- Admin dashboard pending-actions urgency tiers and two-phase refresh flow
- **NEW (June 2026):** Multi-evaluator PE system with 3-tier workflow
- **NEW (June 2026):** Evaluator Assignments module (new backend module)
- **NEW (June 2026):** Deliberation phase for management review
- **NEW (June 2026):** Threshold enforcement with auto PIP/regularization triggers
- **NEW (June 2026):** New classifications (Fixed Term, Intern)
- **NEW (June 2026):** Forgot password flow and Outlook alias login support

### Remaining backlog (non-blocking)

- Database error mapping improvements + load testing evidence capture

---

## Section 6: Operational Summary

### What changed since March 28, 2026

- Training expiry email confirmed implemented (was previously listed as missing)
- Notification coverage updated to 20/20 (was 18/20)
- Issues identified and subsequently fixed: AdminPIPs proxy filter, AdminRegularization proxy filter, App.jsx console.log, offboarding init guard, JobBoard.jsx console.log, JSX && pattern violations
- Week of April 4-7: cache layer rollout across read-heavy controllers, clearCache on mutating endpoints, and dashboard/report performance optimization
- Week of April 4-7: `GET /api/reports/hiring-velocity` added with 5-minute cache and monthly trend math
- Week of April 4-7: jobs capacity behavior normalized (slotsFilled synchronization + auto-close + public listing excludes full jobs)
- Week of April 4-7: admin workflow improvements (Pending Actions urgency tiers, richer applicant list/detail UI, standardized admin action controls)
- Documentation is mostly aligned with code; minor drift is tracked in KNOWN_ISSUES.md
- April 8: performance evaluation now uses an under-review discussion step before acknowledgment/regularization.

---

## Section 7: Change Timeline (Since Day 1)

This timeline is based on full repository history from the first commit (`cd98acb`, March 9, 2026) to current HEAD.

### Foundation Phase (March 9 to March 22)

- Monorepo and client/server structure were initialized, then reorganized into modular domain architecture.
- Core platform foundations were delivered: auth, jobs, applications, interviews, requests, notifications, training, reports, and role portals.
- Applicant and employee portals were completed and integrated with admin console workflows.
- Early hire-flow constraints were introduced and refined (stage order + pre-employment gate behavior).
- Employee management grew to include status controls, document management, filtering/sorting/pagination, and reporting integrations.
- Performance evaluation and training CRUD workflows were completed and connected to activity logging/notifications.

### Hardening Phase (March 23 to March 31)

- Integrity guards were reinforced across core flows (stage gating, offboarding cascade, PE duplicate/classification checks, training active filter).
- Hire flow enforcement and race-condition protections were hardened around slot updates and transition controls.
- Onboarding sprint rollout deepened phase logic, PE-linked checklist behavior, tenure gates, and PIP/regularization orchestration.
- Cross-module notification eventKey dedupe and enum coverage were expanded.

### Stabilization Phase (March 28 to early April)

- Critical validations were closed and test suite stabilized at 22 files / 140 tests.
- Admin pages for onboarding surveys, PIPs, and regularization were fully wired.
- Route and module docs were normalized after UI/flow cleanup merges.

### April 4 to April 7 (operational optimization wave)

- Cache-first controller reads and mutation-triggered cache invalidation were introduced across multiple modules.
- Admin dashboard moved to two-phase loading and timed silent refresh, improving responsiveness under larger data sets.
- Pending Actions urgency tiers were added for triage-first admin operations.
- Reports added `GET /api/reports/hiring-velocity` with monthly trend math and caching.
- Jobs lifecycle was normalized with `closingDate`, `slotsFilled` synchronization, capacity auto-close, and public full-slot filtering.
- Applicant/admin UX received consistency upgrades (controls, icon mapping, richer details/sorting).

### Coverage note

- Historical audit scope now spans day-1 to current (`200+` total commits in repository history).
- June-July 2026: Multi-evaluator PE system, deliberation phase, threshold enforcement, new classifications, authentication enhancements added.

---

## Version Notes

This file reflects the current production state of the Madison 88 HRIS/ATS system as of July 2026.

