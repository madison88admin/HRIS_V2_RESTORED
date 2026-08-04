# Madison 88 HRIS/ATS — Development Guide

**Version:** v3.5.2 (Monolith) | **Last Updated:** July 27, 2026
**Status:** ✅ 100% Production-Ready (Current) | 📋 Split Architecture Planned (see `HRIS_V2_SECURE_SPLIT_HANDOFF.md`)

---

## Quick Setup

```bash
# Backend
cd server
npm install
cp .env.example .env
# Edit .env with your credentials
npm run dev
```

**Backend runs on:** `http://localhost:5000`
**Frontend runs on:** `http://localhost:5173` (Vite dev server)

---

## Documentation Navigation

| Document | Purpose |
|----------|---------|
| `HRIS_V2_SECURE_SPLIT_HANDOFF.md` | **Microservices split roadmap: P1-P4 architecture, implementation order, gates, rollback** |
| `HIRE_PIPELINE.md` | Applicant stages, pre-employment gate, hire automation |
| `ONBOARDING_FLOW.md` | Phases, PE cycle, PIP/regularization, checklist gates |
| `MASTER_FLOW_MAP.md` | Complete system flow, validation gates, integration points |
| `SYSTEM_REFERENCE.md` | High-level current-state reference and sprint status |
| `VALIDATION_AND_GAPS.md` | Validation status, readiness scoring, remaining backlog |
| `KNOWN_ISSUES.md` | Active issues and design notes |
| `GIT_WORKFLOW.md` | Branch naming, PR process, commit standards |

---

## System Integrity Status (Current Monolith)

All critical data flow validations implemented and verified:

- ✅ Interview scheduling gated by applicant stage
- ✅ Pre-Employment approval required before hire
- ✅ Offboarding completion cascades to employee termination
- ✅ PE duplicate prevention by type per employee
- ✅ PE classification rules enforced (Probationary vs Regular)
- ✅ Training assignment blocked for inactive/terminated employees
- ✅ Onboarding document-requirements gated by PE approval
- ✅ Onboarding phase-locked (future phases cannot be completed early)
- ✅ Cross-module notification signals complete
- ✅ JTI-based JWT blacklist with fail-safe logout

### Architecture Transformation Readiness

**For P1-P4 split readiness, see `HRIS_V2_SECURE_SPLIT_HANDOFF.md`:**
- ✅ Frontend Reality Check: Single SPA with all pages implemented
- ✅ Final Decision Lock: requests→P1, announcements→deferred, hireSaga→P4
- ✅ Module ownership clarified per target service
- 📋 Gateway/BFF design in progress
- 📋 Shared contracts package in progress

---

## Recent Implementation Updates

### July 2026 (Latest)

#### Code Organization & Infrastructure (July 2-3)
- **Test Consolidation:** Consolidated server tests into `server/src/tests` and client tests into `client/src/test` with component/unit subfolders
- **Script Consolidation:** Consolidated server maintenance scripts into `server/src/scripts`
- **Frontend Updates:** Frontend page, layout, component, and route updates
- **Server Updates:** Server notifications model, startup, and package metadata updates
- **Performance Fix:** Evaluator count fix and employee query enhancement
- **Files Changed:** Multiple test files, scripts, performance.service.js, notification.model.js

#### Performance Evaluation Enhancements (July 8-9)
- **Draft Persistence System:** Added auto-save functionality (2000ms debounce), draft restoration logic, and draft persistence routes
- **Acknowledgment Workflow:** Enhanced acknowledgment workflow with Employee & Acknowledgment Comment sections
- **PDF Export Improvements:** Reorganized sections, simplified overall comment label, added dynamic section numbering for evaluator comments
- **UI Components:** Updated DeliberationPanel, Evaluator2RatingPanel, Evaluator3RatingPanel, FactorScoreOverrideForm, Modal, NotificationBell, StatusBadge, StepperProgress
- **New Utilities:** Added debounce.js, peDraftUtils.js for draft management
- **Testing:** Added tests for authStore, peDraftUtils, performance export, and performance service
- **Bug Fixes:** Fixed acknowledgment comments for Contractual employees, modal section ordering, auto-save conflicts, evaluator comments in PDF
- **Infrastructure:** Adjusted Node.js and npm engine requirements for deployment compatibility
- **Files Changed:** performance.service.js, performance.controller.js, performance.routes.js, performanceEvaluation.model.js, multiple UI components, test files

#### Performance UI Fixes (July 19-20)
- **Evaluator Names Fix:** Fixed assigned evaluators names display
- **Performance Bug Fix:** Fixed performance bug deployment
- **Supervisor Rating Preview:** Added supervisor rating preview with employee self-assessment details
- **Files Changed:** AdminPerformance.jsx, EmployeePerformance.jsx

#### Performance & Data Standardization (July 21-22)
- **Leadership Factor:** Added leadership factor to performance evaluation
- **Name Standardization:** Standardized name fields (givenName → firstName) across test files
- **HR Review Workflow:** Enhanced HR review workflow
- **Evaluator Reassignment:** Implemented evaluator reassignment with password confirmation
- **Bulk Import Validation:** Bulk import validation improvements
- **Files Changed:** performanceEvaluation.model.js, multiple test files, AdminPerformance.jsx, bulk-import.controller.js

#### Grade Scale Enhancement (July 27)
- **Descriptive Grade Labels:** Replaced PASS/FAIL with descriptive grade labels in Standard field
- **Grade Descriptions:** Added complete descriptions for each grade (S, A+, A-, B+, B-, C, D, E)
- **Layout Improvements:** Fixed layout consistency across score cards with min-height and flexbox
- **Evaluator View Fix:** Fixed evaluator seeing self-rating summary when viewing assigned PE
- **Files Changed:** peCriteria.js, EmployeePerformance.jsx, AdminPerformance.jsx

#### SLA System (July 27)
- **SLA Monitoring Job:** Added hourly cron job for SLA compliance monitoring
- **SLA Timeframes:** Self-rating (24h), Supervisor rating (72h), Evaluator 2 (48h), Evaluator 3 (48h)
- **SLA Utilities:** Added sla.js with SLA calculation, status tracking, warning/breach detection
- **Notification System:** In-app and email notifications for SLA warnings (75% of timeframe) and breaches
- **Weekend Handling:** SLA calculations skip weekends
- **Files Changed:** slaMonitoringJob.js, sla.js, server.js

### June - July 2026 (Previous)

#### Multi-Evaluator PE System (June 18-20)
- **New Backend Module:** `server/src/modules/evaluators/` — dedicated evaluator management with controller, routes, service
- **New Frontend Components:**
  - `Evaluator2RatingPanel.jsx` — Evaluator 2 rating UI with override support
  - `Evaluator3RatingPanel.jsx` — Evaluator 3 rating UI with override support
  - `DeliberationSection.jsx` — HR deliberation panel for score review and override
  - `ScoreComparisonTable.jsx` — Side-by-side score comparison across evaluators
  - `EvaluatorDropdown.jsx` — Evaluator selection dropdown with filtering
- **New Statuses:** evaluator2-review, evaluator3-review, deliberation
- **Schema Changes:** evaluator1Id, evaluator2Id, evaluator3Id, evaluatorCount, evaluator2Scores, evaluator3Scores, deliberationScore, deliberationConfirmedAt
- **Override Logic:** Higher-tier evaluators can override lower-tier scores with mandatory 10+ char comments
- **Automated Reminders:** `performanceReminderJob.js` cron job for evaluator2/3 reminders
- **Files Changed:** performance.service.js, performance.model.js, performance.controller.js, performance.middleware.js, evaluators/*, multiple UI components

#### Evaluator Assignments Module (June 25)
- **New Admin Page:** `AdminEvaluatorAssignments.jsx` — slot-based evaluator assignment management
- **Slot-Based System:** Slot 1, Slot 2, Slot 3 with sequential filling enforcement
- **Evaluator Pool Management:** Add/remove employees from evaluator pool with automatic assignment cleanup
- **Validation:** Prevent PE creation with inactive/stale evaluators; enforce sequential slot filling
- **Dashboard Stats:** Real-time metrics for assignment completion, stale assignments, completion rates
- **Files Changed:** evaluator.service.js, evaluator.controller.js, evaluator.routes.js, AdminPerformance.jsx, AdminLayout.jsx

#### Threshold Enforcement & PDF Improvements (June 30)
- **Automatic Threshold Calculation:** Triggered on PE acknowledgment
- **Disposition Logic:**
  - Pass → Next PE scheduled (or regularization if 5th-month)
  - Fail → PIP automatically triggered
  - Regularize → Employee regularized automatically
- **Updated Scoring Thresholds:**
  - S grade: >=100 (exact 100 points, was >=98)
  - A+ grade: 95-99 points (was 95-97)
- **PDF Enhancements:**
  - Employee acknowledgment comment displayed in PDF
  - Signature layout based on evaluatorCount
  - Discussion attendees includes Evaluator 2/3
  - Section A maintains 3-cell layout
- **Files Changed:** performance.service.js, performance.controller.js, performanceEvaluation.model.js, PDF generation

#### New Classifications (June 3, 22)
- **Fixed Term Classification:** Added to user.model.js enum; PE criteria updated for Fixed Term employees (1st-5th month evaluations)
- **Intern Classification:** Added to user.model.js enum; Contractual evaluation types extended to include all 5 monthly evaluations
- **User Promotion System:** System for elevating employees to admin/hr roles
- **isFormerEmployee Flag:** Added to track promoted users
- **Files Changed:** user.model.js, peCriteria.js, admins.service.js, employees.service.js, migrate-legacy-employees.js

#### Authentication Enhancements (June 4, 18)
- **Forgot Password Flow:** Email-based password reset with token-based validation
- **Outlook Alias Support:** Company email login now supports Outlook aliases
- **Email Normalization Helper:** Helper function for email standardization
- **Files Changed:** Login.jsx, ForgotPassword.jsx, auth.service.js, admins.controller.js, user.model.js

#### PE Enhancements (June 1-5, 29, July 1)
- **PE Urgency Tracking:** Dashboard metrics for overdue and due-soon PEs
- **PE Creation Tracking:** Summary of PE creation counts in Admin Dashboard
- **Admin Notification Scoping:** PE notifications scoped to relevant admins only
- **Missing Evaluator/Employee Notifications:** Notifications for missing evaluator assignments
- **Score Calculation Fixes:** Fixed admin table score calculation using evaluatorCount-based logic
- **Deliberation Display Issues:** Fixed canViewScore logic, PDF download button visibility, admin render error
- **Files Changed:** AdminPerformance.jsx, EmployeePerformance.jsx, performance.service.js, notification.service.js

#### Infrastructure & Security (June 1, 9)
- **WebSocket Support:** Polyfill for Supabase real-time features
- **Phone Decryption Error Handling:** Improved error handling for phone field decryption
- **Date Parsing Enhancements:** Enhanced date format support
- **CORS Origin Validation:** Improved origin validation for Netlify
- **Inactivity Timeout Protection:** Auto-logout on inactivity with useInactivityTimer.js
- **Bulk Import Race Condition Fixes:** Fixed race conditions in bulk import processing
- **Files Changed:** supabase.js, formatDate.js, employees.service.js, bulk-import.controller.js, useInactivityTimer.js, InactivityWarningModal.jsx

### May 1-14, 2026 (Previous)

#### Bulk Import Module (Apr 30 - May 1)
- **New Admin Page:** `AdminBulkImport.jsx` — XLSX/CSV file upload and employee record import
- **Backend Endpoints:** `POST /api/bulk-import/upload` (file processing), `POST /api/bulk-import/import` (bulk insert)
- **Supported Format:** XLSX files converted to CSV on backend for data validation and import
- **Integration:** Bulk-import module with dedicated controller and routes

#### Performance Evaluation Enhancements (May 8, 13)
- **CR&R Factor (Conduct & Responsibility):** Now HR-only factor; supervisor score/comment hidden
- **PE Criteria Updates:**
  - `kpi2` and `kpi3` marked `futureOnly` (visible but disabled; shown with "Next Evaluation Period" badge)
  - `quality` factor max set to 30 with `supervisorOnly` flag
  - Standalone Attendance factor removed (folded into CR&R)
  - Team KPI renamed to "Teamwork / Team KPI" across all client and server UIs
- **HR Scoring Logic:** HR Rating and HR Comment fields now display for CR&R factor; client/server validations aligned
- **Discussion Scheduling:** `scheduleDiscussion()` now requires `adherenceCRR.hr` check before proceeding
- **Files Changed:** `peCriteria.js`, `AdminPerformance.jsx`, `EmployeePerformance.jsx`, `performance.service.js`, `performanceEvaluation.model.js`

#### Onboarding Survey Gates Enforcement (May 13)
- **Survey Submission Validation:** Prevents early completion before due date; blocks checklist item completion until corresponding survey submitted
- **Unified Endpoint:** Survey submission endpoint now supports pre-joining survey in addition to week-1, 30-day, 90-day, 120-day surveys
- **Checklist UX Improvements:**
  - Due date and due label metadata added to checklist items in employee onboarding view
  - Action buttons ("View Survey", "Open Survey", "View Evaluation") displayed on checklist items
  - Submission button disabled with availability message when survey not yet due
  - Non-blocking survey auto-complete with `setImmediate()` to prevent race conditions
- **Template Update:** HMO enrollment due date adjusted from 30 to 180 days
- **Files Changed:** `EmployeeOnboarding.jsx`, `EmployeeOnboardingSurveys.jsx`, `onboarding.service.js`, `onboarding.controller.js`, `onboardingTemplate.js`, `onboarding.test.js`

#### Admin Page UI Enhancements (May 4-6)
- **Loading States:** Added loading skeletons to AdminOnboarding, AdminResources for better UX during data fetching
- **Refresh Functionality:** Added data refresh buttons to admin dashboard pages
- **Pagination Refactor:** Standardized pagination handling across multiple admin views
- **Search UI Improvements:** Added search icons to FiltersBar; standardized fixed-width search inputs across admin pages
- **Employee Layout:** Updated navigation icons in EmployeeLayout; improved EmployeeProfile display and formatting
- **StatCard Enhancements:** Loading skeleton support for better visual feedback during data loading
- **Files Changed:** AdminLayout, AdminOnboarding, AdminResources, AdminPIPs, AdminRegularization, EmployeeLayout, EmployeeProfile, AdminDashboard, EmployeeDashboard, FiltersBar

#### Infrastructure & Deployment Improvements (May 13)
- **MongoDB Resilience:** Implemented exponential backoff retry logic for connection failures (up to 60s max delay); prevents process exit on connection failure
- **Build Configuration:** Updated build script to only build client workspace; fixed Netlify publish directory path
- **Proxy Trust:** Configured `app.set('trust proxy', true)` in production for correct X-Forwarded-For header handling
- **Module Deployment:** Ensured logs module files included in production build
- **Files Changed:** `server/src/config/db.js`, `server/src/server.js`, `package.json`, `netlify.toml`, `vite.config.js`

#### Documentation Cleanup (May 5)
- Archived historical issue logs and TODO files; removed resolved items from active tracking
- Updated performance evaluation logic documentation to reflect May enhancements

### April 27-29, 2026 (Previous)

#### Privacy Policy + Resources + Signup Auth (Apr 28-29)
- Added admin privacy policy history with restore-as-new-version and applicant/employee consent gate enforcement.
- Added privacy workflow gating so applicants/employees must accept the latest policy before accessing protected flows.
- Added resources page layout unification for admin and employee experiences, improving navigation consistency across role-based flows.
- Fixed signup auth persistence and role-based redirect after registration.
- These updates changed actual system flow behavior: protected route access now depends on policy acceptance, and user onboarding/navigation flow is more consistent across roles.

#### Compliance Backend + Admin UI Consistency (Apr 27)
- Added compliance backend split support with assignment/submission models and new routes.
- Fixed duplicate description columns in admin compliance tables.
- Unified admin dashboard layout, page spacing, and modal consistency.
- These updates improved compliance workflow integrity and admin UI consistency across the monolith.

### April 22-23, 2026 (Latest)

#### Onboarding Surveys Management Module (Apr 22-23)
- **New Backend Module:** `server/src/modules/onboardingSurveys/` — dedicated survey CRUD, assignment, reminders
- **Survey Model:** onboardingSurveys schema with rating, responses, submitted status, due date tracking
- **Frontend Pages:**
  - `AdminOnboardingSurveys.jsx` — Admin survey assignment, stats, sequencing gate, drawer UI
  - `EmployeeOnboardingSurveys.jsx` — Employee-facing survey submission page
- **Integration:** Survey submissions mark related onboarding checklist steps complete (week 1, 30-day, 90-day, 120-day)
- **Notifications:** Email + in-app assignment and reminder triggers via fire-and-forget pattern
- **Routes:** `/api/onboardingSurveys` (admin list/assign/remind) and `/api/onboardingSurveys/submit` (employee submit)

#### Unified Notifications Center (Apr 22)
- **New Component:** `NotificationsCenter.jsx` — centralized notification UI for both admin and employee
- **NotificationBell Integration:** Added to AdminLayout and EmployeeLayout
- **Backend Enhancements:** Notification/email triggers across admins, employees, jobs, applications, offboarding, performance modules
- **Fire-and-Forget Pattern:** All email notifications non-blocking with improved error logging

#### Dashboard & Reports Enhancements (Apr 22)
- **AdminDashboard.jsx:** Added "Needs Scheduling" interviews, "New Hires Last 6 Months" card, stats improvements
- **PendingActionsWidget.jsx:** Enhanced urgency tiers and stats cards
- **Reports:** New metric `GET /api/reports/new-hires-6-months` with 6-month rolling window
- **AdminSettings.jsx:** Layout and summary updates

#### Performance Evaluation Enhancements (Apr 21)
- **Previous Evaluation Checks:** PE creation now verifies no duplicate active PE for same type per employee
- **Reminder Tracking:** Added previous evaluation reference and comparison logic
- **Service Layer:** Enhanced `performance.service.js` with comprehensive validation and reminder paths

### April 13-16, 2026
- **Performance Evaluation Restructure:** Refactored PE model with `kpi1`, `kpi2`, `teamKpi` factors; enhanced classification logic to prioritize `employmentStatus`; introduced required comments validation for self/supervisor ratings; added `supervisorFactorComments` to model.
- **Applicant Enhancement:** Full name pre-population in apply flow; cover letter display in admin views; new migration script `migrateApplicantNames.js` for legacy data.
- **Employment Info Migration:** Added `migrateEmploymentInfo.js` script to migrate legacy employment fields to canonical structure.
- **Asset/Code Organization:** Consolidated logo assets; restructured file paths for improved maintainability.

### April 4-7, 2026
- Added cache utility and cache-first controller reads with invalidation on write paths (`getCache`, `setCache`, `clearCache`).
- Added `GET /api/reports/hiring-velocity` with monthly trend metrics and 5-minute cache TTL.
- Hardened job lifecycle handling with `closingDate`, `slotsFilled` synchronization, auto-close on capacity, and public filtering for full jobs.
- Upgraded Admin Dashboard to two-phase fetch and 15-second silent refresh.
- Added Pending Actions urgency tiers to support operational prioritization (`immediate`, `due-soon`, informational all-clear chips).
- Improved applicant/admin UX consistency (standardized admin action controls, richer applicant details and sorting).
- Improved admin employee and regularization date rendering so hire dates resolve from multiple source fields and tenure shows day precision for recent hires.

## Recent Auth & Session Fixes (April 17, 2026)

- **Auth race condition fixed:** Added `authReady` flag to store; `PrivateRoute` now waits for `initAuth()` to restore user from localStorage before routing decisions. Prevents immediate logout on page refresh.
- **Token expiry handling improved:** Interceptor now catches both 401 and 403 status codes for proper logout on expired/invalid tokens.
- **State declarations added:** Fixed missing `toastMessage` and `toastType` state in `EmployeeContactHR.jsx` (40+ calls to unused setters).

---

## Module Structure Template

```
modules/feature/
  ├── feature.model.js          # Mongoose schema + validation
  ├── feature.controller.js     # Request handlers + input validation
  ├── feature.service.js        # Business logic (gates, notifications, integrations)
  ├── feature.routes.js         # Route definitions + middleware
  └── feature.test.js (optional)
```

---

## Source of Truth Policy

**User Model is canonical** (`server/src/modules/auth/user.model.js`):
- Single source of truth for identity, profile, government IDs, payroll data
- All runtime services query User with role filters
- Employee model (`employee.model.js`) is legacy/extension-only (seed scripts only)

**Canonical Field Names (exact case-sensitive):**
- `governmentIds.philhealth`
- `emergencyContact.contact`

Do not introduce alternate spellings.

---

## Encryption & Data Protection

**Status:** ✅ Active
**Method:** AES-256-CBC (Node.js crypto module)
**Implementation:** Model-level hooks in `user.model.js`

Encrypted fields:
- `personalInfo.dateOfBirth`
- `contactInfo.mainContactNo`
- `contactInfo.emergencyContactNo`
- `emergencyContact.contact`
- `governmentIds.ssn`, `.tin`, `.sss`, `.pagIbig`, `.philhealth`
- `payrollInfo.accountNumber`, `.basicSalary`

---

## Notification Standards

### Non-Blocking Pattern (Fire-and-Forget)

```javascript
// CORRECT: Non-blocking, fire-and-forget
try {
  const admins = await User.find({ role: { $in: ['admin', 'super-admin', 'hr'] } })
    .select('_id').lean();
  
  await Promise.allSettled(
    admins.map(admin => 
      createNotification(admin._id, 'event_type', 'Title', 'Message', '/link', eventKey)
    )
  );
} catch (err) {
  logger.error(`Notification error: ${err.message}`);
}
```

### EventKey Deduplication

Format: `<type>_<id>_<suffix>`

Examples:
- `pe_due_soon_<peId>`
- `survey_due_soon_<userId>_<surveyKey>`
- `training_expiry_warning_<recordId>_<days>`

Prevents duplicate notifications via unique index on `(userId, eventKey)`.

---

## Cross-Module Integration Points

### Performance Evaluation → Onboarding Sync
**File:** `performance.service.js` → `acknowledgePE()`

On PE acknowledgement:
1. Supervisor rating first moves the PE into `under-review`
2. Admin schedules and completes the PE discussion
3. HR remarks are saved before employee acknowledgment is allowed
4. Corresponding PE checklist item auto-marks completed on acknowledgment
5. Next PE scheduled (if applicable)
6. If 5th-month PE pass → regularization triggered
7. If any PE fail → PIP triggered

Uses dynamic import to prevent circular dependency:
```javascript
const { markStepComplete } = await import('../onboarding/onboarding.service.js');
```

### Pre-Employment → Onboarding Gate
**File:** `preEmployment.service.js` → on approval transition

Gate enforces:
- `document-requirements` checklist step cannot be completed until `PreEmployment.overallStatus === 'approved'`
- Backend returns HTTP 400 if attempted early
- If a previously approved pre-employment record is later rejected, dependent onboarding steps are reset to `pending` to keep the checklist state consistent.

---

## Scheduler Jobs

| Job | Schedule | File |
|-----|----------|------|
| PE scheduling + due-soon + survey reminders | Daily 7AM | `onboarding/onboardingPEScheduler.js` |
| Training expiry warnings (30/14/7 days) | Daily 8AM | `jobs/trainingExpiryJob.js` |

---

## Email Standards (Brevo)

```javascript
import { sendEmail } from '../../utils/email.js';

// Always guard with try/catch; never block main flow
try {
  await sendEmail({
    to: user.email,
    subject: 'Subject Line',
    html: '<h1>Email HTML</h1>'
  });
} catch (err) {
  logger.error(`Email failed to ${user.email}: ${err.message}`);
}
```

In test environments (`NODE_ENV === 'test'` or `VITEST === 'true'`), email sends are mocked.

---

## Testing Standards

**Framework:** Vitest + Supertest
**Run all tests:**
```bash
cd server
npx vitest run
```

**Run specific suite:**
```bash
npx vitest run src/tests/integration/onboarding.test.js
```

**Current suite status:** ✅ 22 test files, 140 tests passing

---

## Module Implementation Status

| Module | Backend | Frontend | Notes |
|--------|---------|----------|-------|
| auth | ✅ Complete | ✅ Complete | JWT + JTI blacklist, Supabase Auth, forgot password, Outlook alias |
| applications | ✅ Complete | ✅ Complete | Stage transitions, pre-employment gate, hire automation |
| jobs | ✅ Complete | ✅ Complete | CRUD + slot management + auto-close |
| interviews | ✅ Complete | ✅ Complete | Scheduling, stage gates, email notifications, timezone picker |
| preEmployment | ✅ Complete | ✅ Complete | Item approval, override guard, applicant upload UI |
| employees | ✅ Complete | ✅ Complete | Profile updates, status management |
| performance | ✅ Complete | ✅ Complete | PE workflow, multi-evaluator, deliberation, threshold enforcement, PIP/regularization |
| evaluators | ✅ Complete | ✅ Complete | Slot-based assignments, pool management (NEW - June 2026) |
| training | ✅ Complete | ✅ Complete | CRUD + expiry cron + employee-facing email notifications |
| onboarding | ✅ Complete | ✅ Complete | Checklist gates, phase logic, PE/survey integration, 32-item template |
| onboardingSurveys | ✅ Complete | ✅ Complete | Survey CRUD, assignment, reminders; syncs to checklist; email + in-app notifications (Apr 22-23) |
| offboarding | ✅ Complete | ✅ Complete | Admin-driven, auto-terminates on completion |
| requests | ✅ Complete | ✅ Complete | Submit + review workflow + email automation |
| inquiries | ✅ Complete | ✅ Complete | Public submission + admin review + in-app notifications |
| announcements | ✅ Complete | ✅ Complete | Admin CRUD + employee feed + read tracking + notification fan-out |
| notifications | ✅ Complete | ✅ Complete | In-app notifications + bell UI in Navbar |
| reports | ✅ Complete | ✅ Complete | Filtering, exports (CSV/PDF), Chart.js |
| logs | ✅ Complete | ✅ Complete | Activity audit + export |
| upload | ✅ Complete | ✅ Complete | Multer + Supabase Storage |
| admins | ✅ Complete | ✅ Complete | Admin account management, user promotion system |
| settings | ✅ Complete | ✅ Complete | Singleton settings model, authenticated GET, admin PATCH |

---

## Target P1-P4 Module Ownership (Split Architecture)

**Final Decision Lock** (from `HRIS_V2_SECURE_SPLIT_HANDOFF.md` Apr 23, 2026):

### P1 Core (hris-core)
- auth, employees, admins, requests, settings, notifications, logs, upload
- **Owns:** JWT issuance/revocation, user identity, company email assignment
- **Authority:** Identity source for all other services

### P2 Performance (hris-performance)
- performance module, PE scheduler, PIP, regularization
- **Owns:** Performance evaluations, dispositions, engagement lifecycle
- **Consumes:** Onboarding events from P1/P4 (planned)

### P3 L&D (hris-ld)
- training module, trainingExpiryJob
- **Owns:** Training records, expiry triggers
- **Emits:** Training expiry events

### P4 Talent Acquisition (hris-ta)
- jobs, applications, interviews, preEmployment, **hire saga** (new)
- **Owns:** Applicant lifecycle, interview scheduling, pre-employment approval
- **Emits:** Hire events, pre-employment approval events

### Deferred to Post-Gate-7 (Monolith until stable)
- onboarding (until P1-P4 stable + event contracts proven)
- reports (until integration patterns mature)
- offboarding (until integration patterns mature)
- inquiries (business logic review needed)
- announcements (cross-system feature)

---

## Frontend Route Map (Actual — from AppRouter.jsx)

**Public Routes (rendered in PublicLayout; not wrapped in PublicOnlyRoute):**
- `/` → `Home.jsx`
- `/jobs` → `JobBoard.jsx`
- `/careers` → `Careers.jsx`
- `/about-us` → `AboutUs.jsx`
- `/contact-us` → `ContactUs.jsx`
- `/meeting-calendar` → `MeetingCalendar.jsx`

**Auth Routes:**
- `/login` → `Login.jsx`
- `/signup` → `Signup.jsx` ← **Note: `/register` is NOT a valid route**
- `/pending` → `PendingApproval.jsx`

**Applicant Routes (role: applicant):**
- `/applicant/dashboard` → `ApplicantDashboard.jsx`
- `/applicant/applications` → `MyApplications.jsx`
- `/applicant/saved-jobs` → `ApplicantSavedJobs.jsx`
- `/applicant/interview` → `ApplicantInterviews.jsx`
- `/applicant/pre-employment` → `ApplicantPreEmployment.jsx` (conditional nav)
- `/applicant/browse-jobs` → `JobBoard.jsx`

**Employee Routes (role: employee):**
- `/employee/dashboard` → `EmployeeDashboard.jsx`
- `/employee/profile` → `EmployeeProfile.jsx`
- `/employee/announcements` → `EmployeeAnnouncements.jsx`
- `/employee/contact-hr` → `EmployeeContactHR.jsx`
- `/employee/documents` → `EmployeeDocuments.jsx` ✅ (in sidebar)
- `/employee/training` → `EmployeeTraining.jsx`
- `/employee/performance` → `EmployeePerformance.jsx`
- `/employee/settings` → `EmployeeSettings.jsx`
- `/employee/onboarding` → `EmployeeOnboarding.jsx`
- `/employee/onboarding-surveys` → `EmployeeOnboardingSurveys.jsx` ✅ (Apr 22)
- `/employee/notifications` → `NotificationsCenter.jsx` ✅ (Apr 22)

**Admin Routes (role: admin/super-admin):**
- `/admin/notifications` → `NotificationsCenter.jsx` ✅ (Apr 22)
- `/admin/onboarding-surveys` → `AdminOnboardingSurveys.jsx` (enhanced Apr 22)

**Admin Routes (roles: admin, super-admin, hr):**
- `/admin/dashboard` → `AdminDashboard.jsx`
- `/admin/jobs` → `AdminJobs.jsx`
- `/admin/applicants` → `AdminApplicants.jsx`
- `/admin/ats` → `AdminATS.jsx`
- `/admin/employees` → `AdminEmployees.jsx`
- `/admin/interviews` → `AdminInterviews.jsx`
- `/admin/training` → `AdminTraining.jsx`
- `/admin/performance` → `AdminPerformance.jsx`
- `/admin/offboarding` → `AdminOffboarding.jsx`
- `/admin/onboarding` → `AdminOnboarding.jsx`
- `/admin/pips` → `AdminPIPs.jsx`
- `/admin/regularization` → `AdminRegularization.jsx`
- `/admin/reports` → `AdminReports.jsx`
- `/admin/announcements` → `AdminAnnouncements.jsx`
- `/admin/admins` → `AdminList.jsx`
- `/admin/requests` → `AdminRequests.jsx`
- `/admin/inquiries` → `AdminInquiries.jsx`
- `/admin/pre-employment` → `AdminPreEmployment.jsx`
- `/admin/logs` → `AdminActivityLogs.jsx`
- `/admin/onboarding-surveys` → `AdminOnboardingSurveys.jsx`
- `/admin/evaluator-assignments` → `AdminEvaluatorAssignments.jsx` ✅ (NEW - June 2026)
- `/admin/settings` → `AdminSettings.jsx`

---

## Admin Sidebar Navigation (Actual — from AdminLayout.jsx)

**Recruitment section:**
- Jobs, Applicants, Pre-Employment, ATS Pipeline, Interviews

**Workforce section:**
- Employees, Onboarding, Training, Performance, Onboarding Surveys, Evaluator Assignments, Active PIPs, Regularization

**Admin section:**
- Admin List, Requests, Inquiries, Offboarding, Activity Logs, Announcements, Reports, Settings

---

## Employee Sidebar Navigation (Actual — from EmployeeLayout.jsx)

Dashboard, My Profile, Announcements, Contact HR, Training, Performance, Onboarding, Settings, Documents

---

## Coding Standards

### 1. Error Responses Must Be Strings
```javascript
// ✅ CORRECT
res.status(400).json({ error: 'Employee not found' });
// ❌ WRONG
res.status(400).json({ error: new Error('Employee not found') });
```

### 2. No Console.log (Backend or Frontend)
```javascript
// ✅ CORRECT (backend)
logger.info('Event occurred');
// ❌ WRONG
console.log('Event occurred');
```

### 3. All API Calls via api.js (Frontend)
```javascript
// ✅ CORRECT
const { data } = await api.get('/api/employees');
// ❌ WRONG
const data = await fetch('/api/employees').then(r => r.json());
```

### 4. Ternary Only (No && in JSX)
```javascript
// ✅ CORRECT
{isLoading ? <LoadingSpinner /> : <Content />}
// ❌ WRONG
{isLoading && <LoadingSpinner />}
```

### 5. Import React in Every JSX File
```javascript
// ✅ MUST HAVE
import React from 'react';
```

---

## Pre-Merge Checklist

1. Changed files list reviewed and matches declared task scope
2. Canonical field-name scan run; no bad forms present
3. API response shape matches `{ success: true, data, total, page, totalPages }` for paginated endpoints
4. No `console.log` in production paths; Winston logger used
5. Email calls are non-blocking and wrapped in try/catch
6. `npm audit` findings reviewed
7. Commit message follows Conventional Commits

---

## Environment Variables

```
NODE_ENV=development
MONGO_URI=mongodb+srv://...
JWT_SECRET=...
ENCRYPTION_KEY=...
SUPABASE_URL=...
SUPABASE_SERVICE_KEY=...
FRONTEND_URL=http://localhost:5173
```

---

## Known Gaps (Non-Blocking Backlog)

1. Mongoose error mapping — better client-facing error messages for DB errors (medium priority)
2. Load testing — no formal load test results yet
3. Startup warnings for missing LOG_LEVEL / COMPANY_EMAIL_DOMAIN — future improvement (nice-to-have)
4. Phase 3: Advanced analytics + reporting dashboards (optional backlog)
5. Phase 4: Mobile app extension (optional backlog)

---

*Sprint 1+ Development Guide for Madison 88 HRIS/ATS*
