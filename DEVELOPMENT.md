# Madison 88 HRIS/ATS — Development Guide

**Version:** v3.3.0 | **Last Updated:** March 28, 2026  
**Status:** ✅ Production-Ready | Cross-Module Signals Complete (Sprints 0-5)

---

## 📚 Documentation Navigation

**For complete system overview:**
→ See `SYSTEM_REFERENCE.md` (sprints status, flows, notification matrix)

**For hiring flow details:**
→ See `HIRE_PIPELINE.md` (applicant stages, pre-employment gate, hire automation)

**For onboarding workflow:**
→ See `ONBOARDING_FLOW.md` (phases, PE cycle, PIP/regularization, checklist gates)

**For current system behavior:**
→ See `SYSTEM_NOW_WORKS.md` (enforcement rules, API snapshots, module status)

**For audit baseline:**
→ See `SYSTEM_AUDIT_REPORT.md` (March 25 snapshot, integrity checks)

---

## ✅ System Integrity Status (v3.2.0)

All critical data flow validations implemented and verified:

- ✅ Interview scheduling gated by applicant stage
- ✅ Pre-Employment approval required before hire
- ✅ Offboarding completion cascades to employee termination
- ✅ PE duplicate prevention by type per employee
- ✅ PE classification rules enforced (Probationary vs Regular)
- ✅ Training assignment blocked for inactive/terminated employees
- ✅ Onboarding document-requirements gated by PE approval
- ✅ Onboarding phase-locked (future phases cannot be completed early)
- ✅ Cross-module notification signals (Sprints 0-5 complete)
- ✅ JTI-based JWT blacklist with fail-safe logout

---

## 🚀 Quick Setup

```bash
cd server
npm install
cp .env.example .env
# Edit .env with your credentials
npm run dev
```

**Backend runs on:** `http://localhost:5000`  
**Frontend runs on:** `http://localhost:5173` (Vite dev server)

---

## 🏗️ Module Structure Template

Each module should follow this standard structure:

```
modules/feature/
  ├── feature.model.js          # Mongoose schema + validation
  ├── feature.controller.js      # Request handlers + input validation
  ├── feature.service.js         # Business logic (gates, notifications, integrations)
  ├── feature.routes.js          # Route definitions + middleware
  └── feature.test.js (optional) # Unit/integration tests
```

---

## 💾 Source of Truth Policy

**User Model is canonical:**
- Single source of truth for identity, profile, government IDs, payroll data
- All runtime services query User with role filters
- Employee model is legacy/extension-only (seed scripts only)

**Canonical Field Names (exact case-sensitive):**
- `governmentIds.philhealth`
- `emergencyContact.contact`

**Do not introduce alternate spellings.**

---

## 🔐 Encryption & Data Protection

**Status:** ✅ Active  
**Method:** AES-256-CBC (Node.js crypto module)  
**Implementation:** Model-level hooks in `user.model.js`

**Migration History:**
- One-time backfill completed and archived: `src/scripts/archive/backfillEncryption.done.js`
- Do not re-run unless explicitly planned

---

## 📧 Notification Standards

### Non-Blocking Pattern (Fire-and-Forget)

All cross-module notifications must be non-blocking:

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
  logger.error(`Notification error: ${err.message}`); // Log but don't block
}
```

### EventKey Deduplication

Use `eventKey` format: `<type>_<id>_<suffix>`

Example:
- `pe_due_soon_<peId>`
- `survey_due_soon_<userId>_<surveyKey>`
- `training_expiry_warning_<recordId>_<days>`

Prevents duplicate notifications in same window via unique index on `(userId, eventKey)`.

---

## 🔄 Cross-Module Integration Points

### Performance Evaluation → Onboarding Sync
**File:** `server/src/modules/performance/performance.service.js` → `acknowledgePE()`

On PE acknowledgement:
1. Corresponding PE checklist item auto-marks completed
2. Next PE scheduled (if applicable)
3. If 5th-month PE pass → regularization triggered
4. If any PE fail → PIP triggered

**Implementation:** Dynamic import prevents circular dependency:
```javascript
const { markStepComplete } = await import('../onboarding/onboarding.service.js');
await markStepComplete(employeeId, `pe-${peType}-acknowledgement`, userId);
```

### Pre-Employment → Onboarding Gate
**File:** `server/src/modules/preEmployment/preEmployment.service.js` → on approval transition

Gate enforces:
- `document-requirements` checklist step cannot be completed until `PreEmployment.overallStatus === 'approved'`
- Backend returns HTTP 400 if attempted early

---

## 🕐 Scheduler Jobs (Daily at 7 AM)

**File:** `server/src/modules/onboarding/onboardingPEScheduler.js`

Runs every day at 7:00 AM:
1. **Schedule PEs:** Check all probationary employees for due PE thresholds
2. **PE Due-Soon:** Notify employees with PE due in T-3 days
3. **Survey Reminders:** Notify employees with survey due in T-3 days

**Cron Expression:** `0 7 * * *`

---

## ✉️ Email Standards

### Brevo Integration (Non-Blocking)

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
  logger.error(`Email failed to ${user.email}: ${err.message}`); // Log only
}
```

### Test Mode
In test environments, email sends are mocked automatic:
- Detection: `process.env.NODE_ENV === 'test'` or `process.env.VITEST === 'true'`
- Behavior: Logs to logger.info instead of calling Brevo API
- No quota impact

---

## 🧪 Testing Standards

### Unit Tests
- File location: `server/src/tests/unit/`
- Framework: Vitest
- Scope: Service functions, utility functions

### Integration Tests
- File location: `server/src/tests/integration/`
- Framework: Vitest + Supertest
- Scope: Full API routes, cross-module flows
- Current suite status: 22 test files, 140 tests passing
**Run All Tests:**
```bash
cd server
npx vitest run
```

**Run Specific Suite:**
```bash
npx vitest run src/tests/integration/onboarding.test.js
```

---

## 📋 Recent Releases

**Phase 2.6 (March 2026):**  
✅ Company email auto-assign | Email notifications | Training expiry cron | Offboarding fixes

**Phase 2.4 (March 2026):**  
✅ JWT JTI blacklist | Token revocation on logout | Fail-safe session logic

**Phase 2.3 (March 2026):**  
✅ Centralized error responses | Safe error message handling

**Earlier Phases (2.0-2.2):**  
✅ Core HRIS/ATS | Hire pipeline | Pre-employment | Performance | Onboarding | Requests

---

## Module Implementation Status

| Module | Status | Notes |
|--------|--------|-------|
| auth | ✅ Complete | JWT + JTI blacklist, Supabase Auth integration |
| applications | ✅ Complete | Stage transitions, pre-employment gate, hire activation |
| jobs | ✅ Complete | CRUD + slot management |
| interviews | ✅ Complete | Scheduling, stage gates, email notifications |
| preEmployment | ✅ Complete | Item approval, override guard (no file → no approve) |
| employees | ✅ Complete | Profile updates, status management |
| performance | ✅ Complete | PE workflow, acknowledgement, threshold enforcement, PIP/regularization |
| training | ✅ Complete | CRUD + expiry cron notifications |
| onboarding | ✅ Complete | Checklist gates, phase logic, PE/survey integration, 32-item template |
| offboarding | ✅ Complete | Admin-driven, auto-terminates on completion |
| requests | ✅ Complete | Submit + review workflow |
| inquiries | ✅ Complete | Public submission + admin review |
| announcements | ✅ Complete | Admin CRUD + employee feed + read tracking |
| notifications | ✅ Complete | In-app notifications + bell UI |
| reports | ✅ Complete | Filtering, exports (CSV/PDF) |
| logs | ✅ Complete | Activity audit + export |
| upload | ✅ Complete | Multer + Supabase Storage |
| admins | ✅ Complete | Admin account management |

---

## Frontend Page Structure

**Public Routes:**
- `/` → Job listing
- `/apply/:jobId` → Application form
- `/contact-us` → Inquiry form

**Auth Routes:**
- `/login` → Login page
- `/register` → Applicant registration

**Applicant Routes:**
- `/applicant/dashboard` → Applicant dashboard
- `/applicant/applications` → My applications
- `/applicant/interviews` → My interviews
- `/applicant/pre-employment` → Pre-employment checklist

**Employee Routes:**
- `/employee/dashboard` → Employee dashboard
- `/employee/profile` → Profile & settings
- `/employee/onboarding` → Onboarding checklist
- `/employee/performance` → PE feedback
- `/employee/requests` → Requests
- `/employee/announcements` → Announcements

**Admin Routes:**
- `/admin/dashboard` → Admin dashboard
- `/admin/applicants` → ATS board
- `/admin/jobs` → Job management
- `/admin/interviews` → Interview scheduling
- `/admin/pre-employment` → Pre-employment review
- `/admin/employees` → Employee list
- `/admin/onboarding` → Onboarding board
- `/admin/performance` → PE management + PIP control
- `/admin/training` → Training records
- `/admin/requests` → Request review
- `/admin/announcements` → Announcement management
- `/admin/reports` → Dashboards
- `/admin/logs` → Activity audit

---

## Critical Enforcement Points (Coding)

### 1. Error Responses Must Be Strings
```javascript
// ✅ CORRECT
res.status(400).json({ error: 'Employee not found' });

// ❌ WRONG
res.status(400).json({ error: new Error('Employee not found') });
```

### 2. No Console.log (Backend)
```javascript
// ✅ CORRECT
logger.info('Event occurred');
logger.error('Error message');

// ❌ WRONG
console.log('Event occurred');
```

### 3. All API Calls via api.js (Frontend)
```javascript
// ✅ CORRECT
const { data } = await api.get('/api/employees');

// ❌ WRONG
const data = await fetch('/api/employees').then(r => r.json());
const data = await axios.get('/api/employees');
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
export const MyComponent = () => { ... };

// ❌ MISSING
export const MyComponent = () => { ... };  // React not imported
```

---

## Git Workflow

See `GIT_WORKFLOW.md` for:
- Branch naming conventions
- PR process
- Commit message standards
- Code review checkpoints

---

## Next Priority Tasks

1. 🔄 Phase 3: Advanced analytics + reporting dashboards (optional backlog)
2. 🔄 Phase 4: Mobile app extension (optional backlog)
3. 🔄 Continued hardening: Additional module tests, edge case coverage

---

**Questions?** Review the relevant document:
- System flow → `SYSTEM_REFERENCE.md` or `HIRE_PIPELINE.md` or `ONBOARDING_FLOW.md`
- Coding standards → This file  
- Release/branch workflow → `GIT_WORKFLOW.md`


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
| `offboarding` | ✅ Complete | Admin-only process steps | Offboarding records, in-app notifications, and auto-termination flow complete |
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


