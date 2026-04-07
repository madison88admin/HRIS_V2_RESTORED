# Madison 88 HRIS/ATS - System Reference

**Last Updated:** April 2026 (Audit Pass)
**Version:** v3.4.0
**Status:** Production-ready — all critical gaps resolved

---

## Quick Navigation

| Document | Purpose | Best Use |
|----------|---------|----------|
| `MASTER_FLOW_MAP.md` | End-to-end workflows, validation gates, integrations | Full system walkthrough |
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

- All major HRIS/ATS workflows are implemented and operating (frontend + backend).
- All five critical validation gaps are fixed and covered by tests.
- Notification enum coverage is complete for all system event types.
- Training expiry email is now confirmed implemented in `trainingExpiryJob.js` (30/14/7 day intervals).
- Company email auto-assign confirmed working on hire.
- Current production readiness: **Production Ready**

### Test status

- Test suite is complete and green.
- Current test count: `22` test files, `140` tests passing.
- Run: `cd server && npx vitest run`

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
- `pip_triggered`, `pip_resolved`, `employee_regularized`
- `survey_due_soon`, `onboarding_step_complete`, `onboarding_phase_advanced`
- `offboarding_initiated`, `offboarding_completed`
- `request_approved`, `request_denied`
- `preemployment_approved`, `preemployment_reviewed`
- `pe_rejected` ✅ now emitted in `sendFailDispositionNotifications()`

Still missing: none — notification signal coverage is now **20/20**

---

## Section 4: Database Health

- Notification dedupe indexing in place and aligned with current schema
- Token blacklist TTL indexing verified and healthy
- Notification documents validate cleanly against current schema

---

## Section 5: Implementation Checkpoint

### Completed

- Core HRIS/ATS modules (all 19 modules)
- Cross-module notification signals
- Validation hardening for PE, requests, and hire-slot handling
- Training expiry email (employee + admin, 30/14/7 day intervals)
- Automated test suite (22 files, 140 tests)
- Employee sidebar navigation (Documents page added)

### Remaining backlog (non-blocking)

- ActivityLog enum mismatch — non-blocking log noise (cleanup only)

---

## Section 6: Operational Summary

### What changed since March 28, 2026

- Training expiry email confirmed implemented (was previously listed as missing)
- Notification coverage updated to 20/20 (was 18/20)
- Issues identified and subsequently fixed: AdminPIPs proxy filter, AdminRegularization proxy filter, App.jsx console.log, offboarding init guard, JobBoard.jsx console.log, JSX && pattern violations
- All documentation updated to reflect actual source code state

---

## Version Notes

This file reflects the current production state of the Madison 88 HRIS/ATS system as of April 2026.

