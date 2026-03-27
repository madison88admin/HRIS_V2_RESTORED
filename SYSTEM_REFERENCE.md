# Madison 88 HRIS/ATS — System Reference (Canonical Single Source)

**Last Updated:** March 27, 2026 | **Version:** v3.2.0 | **Status:** ✅ Production-Ready + Notification Signals Complete

---

## QUICK NAVIGATION

| Document | Purpose | Status | When to Use |
|----------|---------|--------|------------|
| **MASTER_FLOW_MAP.md** | ⭐⭐⭐ **START HERE** — Complete end-to-end flows, validation gates, integrations, all visual maps | COMPLETE SYSTEM MAP | First time learning system |
| **VALIDATION_AND_GAPS.md** | ⭐⭐ — Validation status, completion checklist, critical gaps, module scorecards | GAP ANALYSIS | Planning fixes, what's not done |
| **This File** | Master reference — sprints status, notification matrix, high-level overview | SUMMARY | Reference high-level status |
| **HIRE_PIPELINE.md** | Applicant → Employee hire flow, stage gates, pre-employment | DETAILED FLOW | Deep dive on hiring |
| **ONBOARDING_FLOW.md** | Post-hire employee phases, checklist gates, PE integration | DETAILED FLOW | Deep dive on onboarding |
| **DEVELOPMENT.md** | Tech stack, coding rules, module structure | DEVELOPER GUIDE | Code style & architecture |
| **GIT_WORKFLOW.md** | Branch naming, PR process, commit standards | DEV PROCESS | Contributing code |
| **README.md** | Project overview, features, setup | OVERVIEW | Project introduction |

> **Start Here:** Read MASTER_FLOW_MAP.md first to see the complete system. Then use VALIDATION_AND_GAPS.md to see what needs fixing. Then refer to specific docs as needed.

---

## SECTION 1: SPRINTS STATUS (All Complete)

### Sprint 0: Notification Reliability Baseline ✅
**Objective:** Fix notification infrastructure for cross-module signals.

**Deliverables:**
- [x] Expanded notification type enum in `notification.model.js`
- [x] Fixed offboarding notification call signature
- [x] Added eventKey deduplication support
- [x] All notification types persist without errors

**Files Changed:**
- `server/src/modules/notifications/notification.model.js`
- `server/src/modules/notifications/notification.service.js`

---

### Sprint 1: PE Acknowledged → Onboarding Checklist Sync ✅
**Objective:** Auto-complete onboarding checklist when PE is acknowledged.

**Deliverables:**
- [x] Dynamic import in `performance.service.js` calls `markStepComplete()`
- [x] Checklist step `pe-<type>-acknowledgement` auto-completes
- [x] No circular imports, no crashes

**Files Changed:**
- `server/src/modules/performance/performance.service.js`
- `server/src/modules/onboarding/onboarding.service.js`

---

### Sprint 2: Pre-Employment Approved → Onboarding/Admin Signals ✅
**Objective:** Notify admin/HR when pre-employment transitions to approved.

**Deliverables:**
- [x] Transition detection in `preEmployment.service.js`
- [x] Employee notification on approval
- [x] Admin/HR notifications on approval
- [x] Activity log entry created
- [x] Prevents duplicate notifications via eventKey
- [x] Onboarding `document-requirements` gated by pre-employment approval

**Files Changed:**
- `server/src/modules/preEmployment/preEmployment.service.js`
- `server/src/modules/preEmployment/preEmployment.controller.js`
- `server/src/modules/onboarding/onboarding.service.js`

---

### Sprint 3: T-3 PE Due-Soon + Survey Reminder Signals ✅
**Objective:** Add 7AM daily cron for PE and survey reminders 3 days before due.

**Deliverables:**
- [x] PE due-soon notifications (T-3 days before periodTo)
- [x] Survey reminder notifications (T-3 days per survey key)
- [x] Deduplication via eventKey (one alert per window)
- [x] Non-blocking, fire-and-forget
- [x] Scheduler runs at 7:00 AM daily

**Files Changed:**
- `server/src/modules/onboarding/onboardingPEScheduler.js`

---

### Sprint 4: Onboarding Overview Indicator + Notification UI Mapping ✅
**Objective:** Add PE status to admin overviews and map notification types in UI.

**Deliverables:**
- [x] `getOnboardingOverview()` returns PE stage expectation
- [x] Admin Onboarding table shows PE badge
- [x] UI uses phase-based progress (example: 2/6) with phase grouping
- [x] NotificationBell maps new notification types with colors + icons
- [x] Badge states: `pending`, `in-progress`, `to-be-scheduled`

**Files Changed:**
- `server/src/modules/onboarding/onboarding.service.js`
- `client/src/pages/admin/AdminOnboarding.jsx`
- `client/src/components/ui/NotificationBell.jsx`

---

### Sprint 5: Audit/Completeness Hardening ✅
**Objective:** Fill remaining notification/log gaps and finalize cross-module signals.

**Deliverables:**
- [x] PIP resolution notifications (pass/fail) for employee + admin
- [x] Training expiry warning notifications with eventKey dedupe
- [x] Admin in-app notifications for training expiry (not just email)
- [x] New notification types mapped in UI (pip_resolved, training_expiry_warning)
- [x] Integration tests validating all paths
- [x] Sprint documentation updated and consolidated

**Files Changed:**
- `server/src/modules/onboarding/onboarding.service.js`
- `server/src/jobs/trainingExpiryJob.js`
- `client/src/components/ui/NotificationBell.jsx`
- `server/src/tests/integration/onboarding.test.js`

**Test Results:**
```
✅ All 6 onboarding integration tests passing
✅ Full suite stable (no regressions from changes)
```

---

## SECTION 2: SYSTEM FLOWS (Canonical)

### 2.1 Hiring Pipeline
**Reference:** `HIRE_PIPELINE.md`

Flow: `Applied → Screening → Interview → Pre-Employment → Offer → Hired → Employee`

**Key enforcements:**
- Stage transitions strictly validated (no skipping, no backwards)
- Pre-employment approval required before hire
- User account activated on hire
- Company email auto-assigned
- Job slots decremented atomically
- Welcome email sent (non-blocking)

---

### 2.2 Onboarding Pipeline
**Reference:** `ONBOARDING_FLOW.md` (NEW)

Flow: `Probationary (6wks) → Onboarding (3mos) → Post-Onboarding (6mos) → Complete`

**Key enforcements:**
- Phase-based progression with tenure gates
- PE creation/acknowledgement triggers checklist completion
- PIP flow on PE failure
- Regularization on 5th-month PE pass
- Survey reminders at 7-30-90-120 days

**Checklist items:** 32 total across all phases

---

### 2.3 Performance Evaluation Pipeline
**Thresholds:**
- 1st-month (entry), 3rd-month (80 days), 5th-month (150 days)
- Rank & File: ≥80 pass
- Supervisor/Manager: ≥90 pass
- Acknowledgement triggers next PE in schedule or PIP/regularization path

**Notification Path:**
- PE created → notify employee + supervisor
- Self-rating submitted → notify supervisor
- Supervisor completed → notify employee + admin
- Acknowledged → notify admin with disposition

---

### 2.4 Pre-Employment Gate
**Documents Required:**
- Resume, Government IDs, Medical exam, NBI, Police clearance

**Gate Enforcement:**
- `PreEmployment.overallStatus === 'approved'` required for hire
- `document-requirements` checklist step blocked until approved
- Admin cannot approve items without uploaded file

---

## SECTION 3: NOTIFICATION SIGNAL MATRIX

| Event | Type | Employee | Admin/HR | Dedupe Key | When |
|-------|------|----------|----------|-----------|------|
| PE created | `pe_created` | ✅ | ✅ | pe_id | trigger |
| PE submitted | `pe_submitted` | | ✅ | pe_id | on status change |
| PE due soon | `pe_due_soon` | ✅ | | pe_id_T-3 | 7AM scheduler (T-3) |
| PE acknowledged | `pe_acknowledged` | ✅ | ✅ | pe_id | on ack |
| PIP triggered | `pip_triggered` | ✅ | ✅ | pip_id | on fail |
| PIP resolved | `pip_resolved` | ✅ | ✅ | pip_id_outcome | on resolve |
| Employee regularized | `employee_regularized` | ✅ | ✅ | reg_id | on 5m-PE pass |
| Survey due soon | `survey_due_soon` | ✅ | | survey_key_T-3 | 7AM scheduler (T-3) |
| Training expiry | `training_expiry_warning` | ✅ | ✅ | training_id_days | 8AM scheduler (T-7/14/30) |
| Onboarding step done | `onboarding_step_complete` | ✅ | ✅ | step_key | on complete |
| Pre-employment approved | `preemployment_approved` | ✅ | ✅ | pe_id | on transition |

---

## SECTION 4: TECH STACK & RULES

**Frontend:** React 18 + Vite + Tailwind CSS + React Router v6 (pure SPA)  
**Backend:** Node.js + Express + MongoDB + Mongoose  
**Auth:** Supabase Auth + JWT (stateless API)  
**Storage:** Supabase Storage (resumes, photos, documents)  
**Email:** Brevo (Sendinblue)  
**Encryption:** AES-256-CBC  
**Logging:** Winston (backend only)

**Absolute Rules:**
1. ES Modules only (`import/export`)
2. No `require()`, no `Next.js` patterns
3. `import React from 'react'` at top of every `.jsx`
4. Tailwind CSS only (no inline styles)
5. All API calls via `client/src/lib/api.js`
6. Auth state from `useAuthStore()` only
7. No Supabase calls in frontend (all via API)
8. Error messages as strings (never render Error objects)
9. Conditional rendering: ternary only (no `&&` in JSX)
10. No `console.log` (Winston logger on backend)

---

## SECTION 5: IMPLEMENTATION CHECKPOINT

### What's Done
- ✅ Phase 1-2.6: Core HRIS/ATS (hire, requests, employee, performance)
- ✅ Sprint 0-5: Cross-module notification signals (complete)
- ✅ Audit & enforcement: Gates, state machines, integrity checks
- ✅ Testing: 62+ integration tests, regression suite passing

### What's Remaining
- 🔄 Phase 3 (optional): Advanced analytics, reporting dashboards
- 🔄 Phase 4 (optional): Mobile app extension
- 🔄 Continued hardening: Additional module tests, edge case coverage

---

## SECTION 6: FILE CONSOLIDATION SUMMARY

**Files to Keep (Core Docs):**
- ✅ `DEVELOPMENT.md` (revise)
- ✅ `HIRE_PIPELINE.md` (keep)
- ✅ `ONBOARDING_FLOW.md` (new, create)
- ✅ `GIT_WORKFLOW.md` (keep)
- ✅ `README.md` (keep)
- ✅ `SYSTEM_NOW_WORKS.md` (keep)
- ✅ `SYSTEM_AUDIT_REPORT.md` (archive reference)

**Files to Remove (Consolidation):**
- ❌ `SPRINT_CROSS_MODULE_PLAN.md` (consolidated here)
- ❌ `SPRINT_CROSS_MODULE_CHANGELOG.md` (consolidated here)
- ❌ `PHASE_2.5_PLAN.md` (if exists)
- ❌ Other `*_PLAN.md` or `*_CHANGELOG.md` files

**New Files:**
- ✅ `SYSTEM_REFERENCE.md` (this file)
- ✅ `ONBOARDING_FLOW.md` (to be created)

---

## NEXT STEPS

1. ✅ Review `SYSTEM_REFERENCE.md` (this file)
2. ⏭️ Create `ONBOARDING_FLOW.md` (detailed flow with phases, gates, notifications)
3. ⏭️ Revise `DEVELOPMENT.md` (consolidate rules, remove duplication)
4. ⏭️ Remove old `*PLAN*.md` and `*CHANGELOG*.md` files
5. ⏭️ Begin Phase 3 or continue hardening per priority

---

## Quick Links by Role

**For PMs/Stakeholders:**
→ Read: `README.md` + `HIRE_PIPELINE.md` + `ONBOARDING_FLOW.md`

**For Developers:**
→ Read: `DEVELOPMENT.md` + `SYSTEM_NOW_WORKS.md` + relevant module files

**For DevOps/Release:**
→ Read: `GIT_WORKFLOW.md` + `.github/copilot-instructions.md` + server's `railway.json`

**For Auditors:**
→ Read: `SYSTEM_AUDIT_REPORT.md` + `SYSTEM_REFERENCE.md` (Sections 2, 3, 4)

---

**Version Control:** This file is the single source of truth for sprint status and system overview as of March 27, 2026.
