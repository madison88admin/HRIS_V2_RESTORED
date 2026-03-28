# Backend Development Guide

## System Integrity Status (v3.2.0 - March 2026)

**Complete end-to-end verification:** All critical data flow validations implemented and verified.

## Recent Changes (March 2026)

- ✅ Onboarding checklist now enforces a hard pre-employment gate for `document-requirements`.
  - Rule: `document-requirements` can be marked completed only when `PreEmployment.overallStatus === 'approved'`.
- ✅ Onboarding checklist completion is now phase-locked.
  - Rule: admin/HR cannot complete a step that belongs to a future phase.
- ✅ Onboarding overview API now returns phase-aware progress fields per employee:
  - `currentPhase`
  - `phaseChecklistTotal`
  - `phaseChecklistCompleted`
  - `phaseCompletionPercent`
- ✅ Admin onboarding table now prioritizes phase progress display with safe fallback to global progress.
  - Example: pre-onboarding displays `2/6` instead of global `2/32`.
- ✅ Pre-employment review now blocks approval for items without uploaded files.
  - Backend guard: approval returns 400 when `documentUrl` is missing.
- ✅ Admin pre-employment UI now always shows file state:
  - `View File` when uploaded
  - `No File` badge when not uploaded
  - `Approve` disabled when no file is present

## Release Snapshot (March 24, 2026)

- ✅ Phase 2.3 released to `main`: centralized safe error responses (`{ error: 'string' }`).
- ✅ Phase 2.4 released to `main`: JWT JTI blacklist session invalidation with fail-safe logout.
- ✅ Phase 2.6 released to `main`: company email auto-assign, explicit PE rejection email wording, training expiry admin/HR email alerts.
- ✅ Production release merged to `main` with release title:
  - `release: Phase 2.3 + 2.4 + 2.6 - production release for Madison 88`

## Continue Next

- ✅ Priority 1 (Item 2): **Employee Settings rollout completed**
  - Employee settings page is wired and persists notification preferences to user profile.

- ✅ Priority 2 (Item 3): **Onboarding workflow rollout completed (full Item 1 scope)**
  - Employee onboarding self-service status is wired (`pending` -> `in-progress` -> `completed`).
  - On hire, default onboarding checklist milestones are auto-created.
  - Admin/HR onboarding visibility API and summary endpoints are available.
  - Admin onboarding board is wired with checklist progress updates.
  - Onboarding checklist updates are activity-logged and integration-tested.

- 🔄 Next build track: **Phase 2.5 - Input Validation Hardening**
  - Part 1: auth + applications validators
  - Part 2: interviews + reports validators
  - Part 3: remaining modules + full regression

### Delivered Scope — Item 1 (Onboarding Depth)

1. ✅ Backend data model expansion
  - Onboarding checklist fields added to user profile with milestone metadata.
  - Auto-create onboarding checklist at hire trigger (`updateStage(..., 'hired')`).
2. ✅ Admin/HR onboarding visibility API
  - List endpoint with filters and summary counts is implemented.
3. ✅ Milestone update endpoints
  - Secure update route for admin/hr milestone status updates is implemented.
  - HR orientation now auto-completes when both `business-introduction` and `employee-handbook` are completed; sub-item request order no longer blocks completion.
4. ✅ Admin UI rollout
  - Admin onboarding board and per-employee checklist modal are implemented.
5. ✅ Audit and activity logging
  - Onboarding milestone updates are logged with actor context.
6. ✅ Tests and release gate
  - Integration tests for onboarding visibility and milestone updates are added and passing.

### Definition Of Done — Item 1

- Admin/HR can view onboarding progress for all employees.
- Admin/HR can update onboarding checklist milestones.
- Employee can view own onboarding state without elevated access.
- All onboarding actions are audited.
- Tests pass and changes merge through feature -> develop PR -> main PR.

- 🔄 Then continue with **Phase 2.5: Input Validation Hardening**
  - Part 1: auth + applications validators
  - Part 2: interviews + reports validators
  - Part 3: remaining modules + full regression

### Handoff Note (Continue Tomorrow)

- Employee Settings and Onboarding pages are now wired for employee self-service.
- Next check: add coverage for onboarding status + notification preferences update paths.
- Optional cleanup next run: isolate expected integration-test logs from true failures in CI output filters.

✅ **CheckStatusATS → Hire Lifecycle** — Applications stage transitions gate interview scheduling correctly  
✅ **Interview Stage Gate** — No interview scheduling before 'interview'/'offer'/'hired' stages  
✅ **Active vs Terminated Cascade** — Login blocks inactive employees; employee list filters correctly  
✅ **Duplicate PE Prevention** — Blocks multiple active PEs of same type per employee  
✅ **PE Classification Validation** — Probationary→1st/3rd/5th-month only; Regular→annual only  
✅ **Training Active Status Filter** — Prevents training assignment to inactive/terminated employees  
✅ **Offboarding Auto-Terminate** — User.isActive=false, terminatedAt set on offboarding completion  

---

## Phase 0 Stabilization Rules (Must Follow)

### Source of Truth Policy

- User is the single source of truth for identity, profile, government IDs, and payroll account data.
- Runtime service files must query User with role filters.
- Employee model is legacy/extension-only and must not be imported in runtime services.
- Employee model may be referenced in seed scripts for compatibility only.

### Canonical Field Names

Use these exact keys across backend modules:

- governmentIds.philhealth
- emergencyContact.contact

Do not introduce alternate spellings (for example, philHealth or emergencyContact.phone).

### Encryption Migration Status

- Model-level encryption hooks are active in user.model.js.
- One-time backfill has been executed and archived at:
  - src/scripts/archive/backfillEncryption.done.js
- Do not re-run backfill unless a new migration window is explicitly planned.

## Quick Setup

```bash
cd server
npm install
cp .env.example .env
# Edit .env with your credentials
npm run dev
```

Backend runs on `http://localhost:5000`

---

## Current Module Flow and Progress (March 2026)

This section reflects the currently implemented runtime behavior and is intended as the canonical progress snapshot.

### Flow Summary by Module

| Module | Status | Key Prerequisites/Gates | Key Side Effects |
|---|---|---|---|
| `auth` | ✅ Implemented | Valid email, password rules, JWT | Token issuance, role-based access |
| `applications` | ✅ Implemented | Strict transition map; `offer -> hired` only; pre-employment approval required | Stage history, interview lifecycle, hire activation, rejection/welcome emails (non-blocking) |
| `jobs` | ✅ Implemented | Job status enum (`draft/active/paused/closed`) | CRUD + slot decrement on hire now implemented and active |
| `interviews` | ✅ Implemented | Admin-driven schedule/status | Interview scheduling flow complete with timezone picker UI and outbound applicant email on create/schedule (non-blocking) |
| `preEmployment` | ✅ Implemented | Required item approvals and `overallStatus === approved` before hire | Gate for hire path; no applicant email on review result |
| `employees` | ✅ Implemented | Auth + role checks | Profile/doc updates, status updates |
| Employee Portal (self-svc) | ✅ DONE | EmployeeDocuments.jsx complete with payroll read-only view. EmployeeProfile.jsx all fields wired and saving correctly. |
| `performance` | ✅ Implemented | Workflow status progression (`self-rating -> supervisor-rating -> acknowledged`) | Full PE notifications: in-app + non-blocking emails (create, self-rating submit, supervisor completion, acknowledgement) with threshold/disposition enforcement |
| `training` | ✅ Implemented | Admin CRUD + expiry metadata | Cron reminders (admin-facing email); no employee-facing expiry email yet |
| `offboarding` | 🟡 Partial | Admin-only process steps | Offboarding records + in-app notifications; no full system-access automation |
| `onboarding` | ✅ Implemented | Admin/HR role-gated access + employee status visibility | Auto-checklist on hire, admin overview/summary API, checklist milestone update + audit logging, admin onboarding board |
| `requests` | ✅ Implemented | Employee submit + admin review | Email automation complete — employee notified on approval and denial. |
| `inquiries` | ✅ DONE | Public submit + admin review flow | Backend + frontend complete. Admin inbox, public form, routes wired. In-app notifications to admin/HR on new submission (non-blocking). |
| `announcements` | ✅ Implemented | Auth required for reads; audience, priority, active-state filters | Admin CRUD + search/filter/pagination, employee published feed, read tracking (`readBy` + `markAsRead`), in-app notification fan-out |
| `notifications` | ✅ Implemented | User-scoped reads/writes | In-app notifications with bell UI wired in Navbar |
| `reports` | ✅ Implemented | Date/department filters | Dashboard and exports (CSV/PDF), no scheduled email delivery |
| `logs` | ✅ Implemented | Admin/HR access | Activity audit retrieval/export |
| `upload` | ✅ Implemented | Multer validation + Supabase config | File persistence and URL handling |
| `admins` | ✅ Implemented | Super-admin for management routes | Admin account management; evaluator list for PE |

### Frontend Flow Areas to Backend Mapping

- `client/src/pages/public/*` -> `jobs`, `applications`, `upload`, `interviews` (availability)
- `client/src/pages/auth/*` -> `auth`
- `client/src/pages/applicant/*` -> `applications`, `preEmployment`, `interviews`, `notifications`
- `client/src/pages/admin/*` -> `applications`, `jobs`, `interviews`, `employees`, `onboarding`, `preEmployment`, `performance`, `reports`, `logs`, `training`, `offboarding`, `requests`, `announcements`, `admins`
- `client/src/pages/employee/*` -> `employees`, `onboarding`, `performance`, `requests`, `training`, `announcements`, `notifications`

### Priority Completion Status

| Priority | Task | Status | Notes |
|---|---|---|---|
| #3 | Contact routing refactor (Inquiry → Contact Us) | ✅ CLOSED | Route `/contact-us` wired, InquiryForm.jsx → ContactUs.jsx |
| #4 | Employee Portal Phase 1 | ✅ CLOSED | EmployeeDocuments & EmployeeProfile fully wired |
| #5 | Training module: certificate upload + expiry notifications | ✅ CLOSED | AdminTraining.jsx UI + training.service.js notify helper |
| #6 | Reports: byDepartment aggregation fix + filter refetch | ✅ CLOSED | Aggregation fixed with $ifNull fallback; filter changes now retrigger fetch; Chart.js wired |
| #7 Part 1 | Settings backend: singleton module scaffold | ✅ CLOSED | Model, service, controller, routes created + server.js wired |
| #7 Part 2 | Settings frontend: AdminSettings.jsx | ✅ CLOSED | GET/PATCH /api/settings wired; admin password change section added with validation/toast/loading |
| #8 | Settings: Wire public pages to settings data | ✅ CLOSED | GET /api/settings is public; ContactUs.jsx fetches settings and replaces hardcoded values with loading + fallback |
| #9 | Interviews: outbound email + timezone picker completion | ✅ CLOSED | Applicant email notifications on interview create/schedule are active; schedule modal timezone dropdown implemented |
| #10 | Performance: complete workflow notifications + threshold enforcement | ✅ CLOSED | Added non-blocking step emails (self-rating submit, supervisor completion, acknowledgement) and acknowledged-stage pass/fail disposition enforcement |
| #11 | System Integrity: Interview stage gate | ✅ CLOSED | Stage gate added to createInterview() — blocks scheduling for applicants not at 'interview'/'offer'/'hired' stages |
| #12 | System Integrity: Offboarding auto-terminate | ✅ CLOSED | Auto-termination added to offboarding.service.js — sets isActive=false, terminatedAt on completion (non-blocking) |
| #13 | System Integrity: Duplicate PE prevention | ✅ CLOSED | Duplicate check added to createPerformanceEvaluation() — prevents multiple active PEs of same type per employee |
| #14 | System Integrity: PE classification validation | ✅ CLOSED | Classification validation added — Probationary→1st/3rd/5th-month; Regular→annual enforcement |
| #15 | System Integrity: Training active status filter | ✅ CLOSED | Active status check added to createTraining() — blocks assignment to inactive/terminated employees |

### Current Known Gaps & Notes to Fix

1. **Employee Settings and Onboarding initial rollout completed** — Employee routes/pages are now wired and persist data to user profile.
2. **Email coverage expansion** — Add employee-facing training expiry reminders and optional feedback workflow emails.
3. **Onboarding workflow depth (future enhancement)** — Core admin/HR visibility and checklist automation are complete; optional depth can extend to equipment/system-access sub-checklists and SLA analytics.
  - Note: `officeSystems` is treated as a controller-level sub-item signal and is not persisted as a separate checklist milestone.
4. **Offboarding automation depth** — Complete system-access revocation checklist with explicit ownership and completion logs.

**SYSTEM INTEGRITY COMPLETE** — All critical data flow validations implemented:
  - Interview scheduling gated by applicant stage
  - Offboarding completion cascades to employee termination
  - PE duplicate prevention by type per employee
  - PE classification rules enforced (Probationary vs Regular)
  - Training assignment blocked for inactive/terminated employees
  - Login and employee list filtering consistent with isActive/terminatedAt

---

## Module Template

Each module should follow this structure:

```
modules/feature/
  ├── feature.model.js          # Mongoose schema
  ├── feature.controller.js      # Request handlers
  ├── feature.service.js         # Business logic
  ├── feature.routes.js          # Route definitions
  └── feature.test.js            # Tests
```

### Example: Job Module

**job.model.js** — Define schema with validation
```javascript
const jobSchema = new mongoose.Schema({ ... });
export default mongoose.model('Job', jobSchema);
```

**job.service.js** — Business logic layer
```javascript
export const getJobs = async (filters) => {
  return Job.find(filters).populate('postedBy');
};
```

**job.controller.js** — Handle HTTP requests
```javascript
export const listJobs = async (req, res, next) => {
  try {
    const jobs = await getJobs({ status: 'active' });
    res.json(jobs);
  } catch (error) {
    next(error);
  }
};
```

**job.routes.js** — Define endpoints
```javascript
router.get('/', listJobs);
router.post('/', verifyToken, requireRole('admin'), createJob);
```

---

## API Patterns

### Protected Route
```javascript
router.patch(
  '/:id/stage',
  verifyToken,          // JWT required
  requireRole('admin'), // Role check
  updateApplicationStage
);
```

### Pagination
```javascript
const { page = 1, limit = 10 } = req.query;
const skip = (page - 1) * limit;
const items = await Model.find().skip(skip).limit(limit);
```

### Error Handling
```javascript
export const errorHandler = (err, req, res, next) => {
  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }
  res.status(err.status || 500).json({ error: err.message });
};
```

### Response Contract Pattern

Keep API contracts stable and frontend-safe.

```javascript
return res.status(200).json({
  success: true,
  data,
});
```

For failures, return string errors or pass to next(error) from controllers.

### Frontend Routes

The React client defines routes in `client/src/router/AppRouter.jsx` using react-router-v6 with role-based private route guards.

#### Auth Routes (Public)
- `/login` — Login page
- `/signup` — User signup/registration
- `/pending` — Pending approval page (after signup)

#### Public Routes (Unauthenticated)
All routes protected by `PublicOnlyRoute` redirect authenticated users to their role dashboard.

- `/` — Home page
- `/jobs` — Job board (public job listing)
- `/careers` — Careers page
- `/about-us` — About us page
- `/contact-us` — Contact us form
- `/meeting-calendar` — Meeting calendar (public)

#### Applicant Routes (`/applicant/*`)
Protected by `PrivateRoute roles={['applicant']}`. Applicants can only view their own applications and interview status.

- `/applicant/dashboard` — Applicant dashboard (index redirects here)
- `/applicant/applications` — My applications list
- `/applicant/saved-jobs` — Saved jobs list
- `/applicant/interview` — Interview schedule and status
- `/applicant/pre-employment` — Pre-employment documents and status
- `/applicant/browse-jobs` — Browse public job listings

#### Admin Routes (`/admin/*`)
Protected by `PrivateRoute roles={['admin', 'super-admin', 'hr']}`. Admins and HR have full system access. Employees are redirected if they attempt to access.

- `/admin/dashboard` — Admin dashboard (index redirects here)
- `/admin/jobs` — Job management (CRUD)
- `/admin/applicants` — Applicant management
- `/admin/ats` — ATS board (applicant pipeline)
- `/admin/employees` — Employee management
- `/admin/interviews` — Interview scheduling
- `/admin/training` — Training assignment and management
- `/admin/performance` — Performance evaluation module
- `/admin/offboarding` — Offboarding process management
- `/admin/onboarding` — Onboarding checklist administration
- `/admin/onboarding-surveys` — Onboarding survey administration
- `/admin/pips` — Performance Improvement Plans (PIPs)
- `/admin/regularization` — Employee regularization tracking
- `/admin/reports` — Reports and analytics (dashboard + CSV/PDF exports)
- `/admin/announcements` — Announcement management (create, edit, publish, statistics)
- `/admin/admins` — Admin account management (super-admin only)
- `/admin/requests` — Employee requests (leave, benefits, etc.) review
- `/admin/inquiries` — Public inquiries inbox and management
- `/admin/pre-employment` — Pre-employment review and approval
- `/admin/logs` — Activity logs retrieval and export
- `/admin/settings` — System settings (brand, email, etc.)

#### Employee Routes (`/employee/*`)
Protected by `PrivateRoute roles={['employee']}`. Employees can only view their own profile, documents, and status.

- `/employee/dashboard` — Employee dashboard (index redirects here)
- `/employee/profile` — Employee profile (view and edit personal/govt IDs)
- `/employee/documents` — Employee documents (payroll view, training certificates, etc.)
- `/employee/announcements` — Company announcements feed (read tracking)
- `/employee/contact-hr` — Contact HR form (inquiry submission)
- `/employee/training` — Training assignments and certificates
- `/employee/performance` — Performance evaluation submissions
- `/employee/settings` — Employee notification preferences
- `/employee/onboarding` — Onboarding status and checklist (self-service view)

#### Route Guard Strategy

1. **PublicOnlyRoute** — Redirects authenticated users away from public auth pages
   - Applicants → `/applicant/browse-jobs`
   - Employees → `/employee/dashboard`
   - Admin/super-admin/HR → `/admin/dashboard`
   - Pending (no role) → `/pending`

2. **PrivateRoute** — Checks auth, role, and state
   - Extracts `user` from `authStore`
   - If no user → redirect to `/login`
   - If user exists but no role → redirect to `/pending`
   - If roles specified and user role not included → redirect based on user role
   - Special case: admins cannot access pure employee routes; employees cannot access admin routes

---

## Testing

Run tests:
```bash
npm test
npm run test:coverage
```

### Unit Test Example
```javascript
import { describe, it, expect } from 'vitest';
import { getJobs } from '../job.service.js';

describe('Job Service', () => {
  it('should return active jobs', async () => {
    const jobs = await getJobs({ status: 'active' });
    expect(jobs).toBeInstanceOf(Array);
  });
});
```

### Integration Test (with Supertest)
```javascript
import request from 'supertest';
import app from '../../server.js';

describe('GET /api/jobs', () => {
  it('should return list of jobs', async () => {
    const res = await request(app).get('/api/jobs');
    expect(res.status).toBe(200);
    expect(res.body).toBeInstanceOf(Array);
  });
});
```

---

## Encryption & Security

### Encrypt Sensitive Fields
```javascript
import { encrypt } from '../../utils/encrypt.js';

const isEncrypted = (value) => typeof value === 'string' && value.includes(':');

if (this.isModified('governmentIds.sss') && this.governmentIds?.sss && !isEncrypted(this.governmentIds.sss)) {
  this.governmentIds.sss = encrypt(this.governmentIds.sss);
}
```

Always guard against double-encryption when updating existing rows.

### JWT Token
```javascript
import { signToken, verifyTokenUtil } from '../../utils/jwt.js';

const token = signToken({ id: user._id, role: user.role });
const decoded = verifyTokenUtil(token);
```

### Rate Limiting
```javascript
import { apiLimiter, loginLimiter } from '../../middleware/rateLimiter.js';

router.post('/login', loginLimiter, handleLogin);
router.use(apiLimiter);
```

---

## MongoDB & TTL Indexes

### View Indexes
```bash
# In MongoDB Compass or Atlas Shell
db.applicants.getIndexes()
```

### Promote Applicant to Employee
```javascript
await Applicant.findByIdAndUpdate(
  applicantId,
  {
    isEmployee: true,
    $unset: { deletedAt: '' }
  }
);
```

The TTL index will no longer apply after this.

---

## Logging

```javascript
import { logger } from '../../utils/logger.js';

logger.info('User logged in');
logger.error('Database connection failed');
logger.warn('Deprecated API endpoint');
logger.debug('Trace information');
```

Logs are written to `logs/` directory.

---

## Environment Variables

All secrets go in `.env` — NEVER commit this file.

```
NODE_ENV=development
MONGO_URI=mongodb+srv://...
JWT_SECRET=...
ENCRYPTION_KEY=...
```

Validate on startup with a config file:

```javascript
const requiredVars = ['MONGO_URI', 'JWT_SECRET'];
requiredVars.forEach(v => {
  if (!process.env[v]) throw new Error(`Missing ${v}`);
});
```

---

## Common Tasks

### Add a New Module

1. Create folder `modules/feature/`
2. Create `feature.model.js` (schema)
3. Create `feature.service.js` (logic)
4. Create `feature.controller.js` (handlers)
5. Create `feature.routes.js` (endpoints)
6. Import routes in `server.js`

### Add Service Query Safely (User-first)

1. Import User model from modules/auth/user.model.js
2. Add role filter to every query when targeting employees/admins/applicants
3. Preserve canonical field names for sensitive paths
4. Ensure responses follow `{ success, data }` pattern

Example:

```javascript
const employees = await User.find({ role: 'employee', isActive: true })
  .select('-password')
  .lean();
```

### Debug a Route

1. Add breakpoint in controller
2. Run `npm run dev` (with nodemon)
3. VS Code debugger will pause
4. Inspect variables in Debug pane

### Test Database Locally

Use MongoDB Compass — connect to your local MongoDB:
```
mongodb://localhost:27017/hris_v2_dev
```

### Verify Canonical Sensitive Keys

Use case-sensitive search before merging model changes:

```powershell
Get-ChildItem -Path server/src -Recurse -File |
  Select-String -Pattern "philHealth|governmentIds\.philhealth|emergencyContact\.phone|emergencyContact\.contact" -CaseSensitive
```

Interpretation guide:

- Any hit on `philHealth` or `emergencyContact.phone` must be fixed before merge.
- If backend-sensitive files changed and you see no hit for `governmentIds.philhealth` or `emergencyContact.contact`, investigate for missing canonical paths.

### Pre-Merge Checklist

Run this checklist before every merge:

1. Changed files list is reviewed and matches the declared task scope.
2. Canonical field-name scan is run; no bad forms are present, and correct forms are present where relevant.
3. API response shape matches `{ success: true, data, total, page, totalPages }` for paginated endpoints.
4. No `console.log` remains in production paths; Winston logger is used.
5. Email calls are non-blocking and wrapped in try/catch.
6. `npm audit` findings are reviewed.
7. Commit message follows Conventional Commits.

---

*Sprint 1+ Development Guide for Madison 88 HRIS/ATS*
