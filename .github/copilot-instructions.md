# Madison 88 HRIS/ATS — Copilot Instructions
> Stack: React 18 + Vite | Node/Express | MongoDB | JWT+AES-256 | Brevo | Supabase
> Version: v3.5.2 (Monolith) → v4.0.0 (Split Target) | HEAD: 6f4d8a4 | System Integrity: ✅ COMPLETE (Apr 22-23 surveys + notifications + Apr 27-29 compliance + resources + privacy + split architecture)

---

## GROUND RULES
- Do NOT rewrite existing code. Add or patch only what is explicitly described.
- Work only on files I name. Do not touch adjacent modules.
- State changed files + why before I review anything.
- ES Modules only — import/export everywhere. Never require().

---

## SYSTEM OVERVIEW
Madison 88 is a full HRIS/ATS. Users move through: applicant → hired → employee.

### User Roles
super-admin | admin | hr | employee | applicant

- super-admin: full system access, manages other admins
- admin: core HR operations, hiring, reports
- hr: HR-specific functions, training, benefits
- employee: internal dashboard and profile
- applicant: job application portal only, no employee access

---

## ARCHITECTURE

### Backend
- Auth: JWT-based, stored in req.user after verifyToken middleware
- userId: always from req.user.id — never from request body
- Errors: always return { error: 'string' } — never expose stack traces
- Logging: Winston only — logger.info / logger.error / logger.warn — no console.log
- Models: Mongoose schemas with validation and pre-save hooks
- User model: modules/auth/user.model.js — single source of truth, filter by role
- Field names (case-sensitive): governmentIds.philhealth | emergencyContact.contact
- Pagination: import { paginate } from utils/paginate.js — never inline math
- Response shape: { success: true, data, total, page, totalPages }
- Email: non-blocking, always try/catch, logger.error() on failure
- logActivity: after success, before res.json(), fire-and-forget, never blocking
- Route protection: verifyToken first, then employee routes, then requireRole
- JSDoc on every route and model field
- Onboarding gate: `document-requirements` checklist item is allowed only when `PreEmployment.overallStatus === 'approved'`
- Onboarding phase lock: checklist completion must match employee `currentPhase` (no future-phase completion)
- Pre-employment approval guard: checklist item cannot be approved if no `documentUrl` exists

### Frontend
- State: Zustand for auth store — React hooks for component state
- API: import api from 'lib/api.js' only — no direct axios or fetch
- Routes: protected routes redirect unauthorized users based on role
- import React from "react" at top of every JSX file
- Button props: isLoading={bool} isDisabled={bool} — never disabled= or loading=
- Rendering: ternary conditionals only — never && short-circuit rendering
- Error extraction:
	const extractErrorMessage = (err, fb) => {
		const m = err?.response?.data?.error;
		if (typeof m === "string") return m;
		return fb;
	}
- Response guard: res.data?.data || res.data || [] with Array.isArray() check
- Tailwind only — inline style only for brand hex: #223B5B #2596BE #162840
- Badges: inline spans only — no Badge component
- Debounce: 500ms setTimeout/clearTimeout, reset page to 1 on search change
- Admin onboarding table progress: prefer phase metrics (`phaseChecklistCompleted/phaseChecklistTotal`) before global totals
- Admin pre-employment review UI: always show file state (`View File` or `No File`) and disable approve when file is missing

---


---

## NOTIFICATION PATTERN (new modules)

When a new module needs to notify admin/HR on submission:

```javascript
// In service file — after main save succeeds:
import { createNotification } from '../notifications/notification.service.js';
import User from '../auth/user.model.js';

// Query all admins/HR, create notification per user
User.find({
  role: { $in: ['admin', 'super-admin', 'hr'] }
}).select('_id').lean()
  .then(admins =>
    Promise.allSettled(
      admins.map(admin =>
        createNotification(
          admin._id,
          'new_[module]',          // Type: new_inquiry, new_request, etc.
          '[Title]',               // e.g. 'New Inquiry Received'
          '[message content]',     // Usually entity subject/title
          '/admin/[module]'        // Link to admin inbox
        )
      )
    )
  )
  .catch(err => logger.error(`[Module] notification error: ${err.message}`));
```

**Key patterns:**
- Never await — use `.then().catch()` only (non-blocking, fire-and-forget)
- Always wrap in try/catch in calling code — never block main API response
- Type naming: `new_[module]` (e.g. `new_inquiry`, `new_request`)
- Role filter: `['admin', 'super-admin', 'hr']`
- Link always points to admin review page

## NEW MODULES — April 22-23, 2026

### OnboardingSurveys Module
- **Location:** `server/src/modules/onboardingSurveys/` (backend) | `AdminOnboardingSurveys.jsx` + `EmployeeOnboardingSurveys.jsx` (frontend)
- **Routes:** `POST /api/onboarding/surveys/submit` (employee submit) | `GET /api/admin/onboarding-surveys` (admin list)
- **Key behavior:**
  - Admin assigns surveys with `dueDate` to employees
  - Employee submits with `rating`, `responses`, `submittedAt` timestamp
  - Submission auto-completes related onboarding checklist items (`survey-week-1`, `survey-30-day`, `survey-90-day`, `survey-120-day`)
  - Fire-and-forget notifications on assignment + pre-due reminder emails (24h before)
- **Idempotency:** Survey submission is idempotent — multiple POSTs for same survey update submission, not duplicate

### NotificationsCenter Component
- **Location:** `client/src/pages/common/NotificationsCenter.jsx`
- **Routes:** `/admin/notifications` (admin) | `/employee/notifications` (employee)
- **Pattern:** Centralized in-app notification UI (replacing per-page notification lists)
- **Backend trigger:** All modules emit notifications via `createNotification()` (fire-and-forget)
- **NotificationBell UI:** Integrated in AdminLayout and EmployeeLayout navbars
- **Unread tracking:** Notifications marked read on view; unread count persists in component state

## NEW MODULES — April 27-29, 2026

### Compliance Module
- **Location:** `server/src/modules/compliance/` (backend) | `AdminCompliance.jsx` + `EmployeeCompliance.jsx` (frontend)
- **Routes:** `GET /api/compliance` (list) | `POST /api/compliance/submit` (employee submit) | `PATCH /api/compliance/:id/approve` (admin approve)
- **Key behavior:**
  - Admin assigns compliance tasks with `dueDate` to employees
  - Employee submits compliance documents with file uploads
  - Admin reviews and approves submissions
  - Fire-and-forget notifications on assignment, submission, and approval
- **Gates:** Compliance completion may be required for certain HR processes

### Resources Module
- **Location:** `server/src/modules/resources/` (backend) | `AdminResources.jsx` + `EmployeeResources.jsx` (frontend)
- **Routes:** `GET /api/resources` (list files) | `POST /api/resources/upload` (admin upload) | `GET /api/resources/download/:id` (download)
- **Key behavior:**
  - Admin uploads resource files (policies, forms, guides) to Supabase Storage
  - Files are categorized and made available to employees
  - Employee portal provides download access to relevant resources
  - File metadata includes title, description, category, upload date

### Privacy Policy Module
- **Location:** `server/src/modules/privacy/` (backend) | `AdminPrivacyPolicy.jsx` + `EmployeePrivacyPolicy.jsx` + `ApplicantPrivacyPolicy.jsx` (frontend)
- **Routes:** `GET /api/privacy/policies` (list) | `POST /api/privacy/policies` (admin create) | `POST /api/privacy/accept` (user accept)
- **Key behavior:**
  - Admin manages privacy policy versions with full history
  - Users must accept latest policy before accessing protected routes
  - PrivacyGate component enforces consent requirement
  - Policy acceptance tracked per user with timestamp
- **Gates:** Privacy consent required for signup completion and continued access

## FIRE-AND-FORGET PATTERN — Detailed Rules (Apr 22-23)

### Email Notifications
```javascript
// Pattern: Non-blocking in service layer
try {
  // Main API logic first
  const result = await saveMainEntity(data);
  
  // AFTER success, send email/notification (never block response)
  sendEmail({ to, subject, html })
    .catch(err => logger.error(`Email failed: ${err.message}`)); // Log, never throw
  
  // Return response immediately (don't await email)
  res.json({ success: true, data: result });
} catch (err) {
  next(err);
}
```

### In-App Notifications
```javascript
// Pattern: Use createNotification() in service layer
User.find({ role: { $in: ['admin', 'super-admin'] } })
  .select('_id').lean()
  .then(admins =>
    Promise.allSettled(
      admins.map(admin =>
        createNotification(admin._id, 'event_type', 'Title', 'Message', '/admin/link')
      )
    )
  )
  .catch(err => logger.error(`Notification error: ${err.message}`));
```

### Key Rules
- **Never await** in API response path — use `.then().catch()` only
- **Always wrap in try/catch** at call site — never let fire-and-forget fail the main request
- **Log errors**, don't throw — `logger.error()` with message
- **Idempotent keys:** Use `eventKey` deduplication in notification.service to prevent duplicate alerts
- **No response blocking:** Main API response resolves before notification completes

## P1-P4 SPLIT ARCHITECTURE REFERENCE

See `HRIS_V2_SECURE_SPLIT_HANDOFF.md` for complete split roadmap. Key points:

### Current Module Ownership (Split Target)
- **P1 Core (hris-core):** auth, employees, admins, requests, settings, notifications, logs, upload
- **P2 Performance (hris-performance):** performance module, PE scheduler, PIP, regularization
- **P3 L&D (hris-ld):** training module, trainingExpiryJob
- **P4 Talent Acquisition (hris-ta):** jobs, applications, interviews, preEmployment, **hire saga** (new)

### Current Status (Monolith)
- OnboardingSurveys and NotificationsCenter remain in monolith until P1-P4 extraction complete
- Onboarding, reports, offboarding, inquiries, announcements deferred until Gate 7 review
- All modules will route through `hris-gateway` once split begins

## BACKLOG — DO NOT TOUCH WITHOUT EXPLICIT INSTRUCTION
- Offer letter PDF generation
- Token blacklist / JTI
- P1-P4 service extraction (planned — see HRIS_V2_SECURE_SPLIT_HANDOFF.md)
