# Madison 88 HRIS/ATS - System Reference

**Last Updated:** March 28, 2026  
**Version:** v3.3.0  
**Status:** 98% production-ready core system with passing DB health check

---

## Quick Navigation

| Document | Purpose | Best Use |
|----------|---------|----------|
| `MASTER_FLOW_MAP.md` | End-to-end workflows, validation gates, integrations | Full system walkthrough |
| `VALIDATION_AND_GAPS.md` | Validation status, readiness scoring, remaining backlog | Delivery and risk review |
| `SYSTEM_REFERENCE.md` | High-level current-state reference | Executive summary |
| `HIRE_PIPELINE.md` | Applicant-to-employee lifecycle | Hiring deep dive |
| `ONBOARDING_FLOW.md` | Onboarding, PE, regularization, PIP flow | Onboarding deep dive |
| `README.md` | Product overview and setup | Project introduction |

---

## Section 1: Current System State

### Core status

- All major HRIS/ATS workflows are implemented and operating.
- The previously identified five critical validation gaps are fixed and covered by tests.
- Notification enum coverage is complete for the currently used system event types.
- Real database health verification now passes with `npm run health:db` returning `Result: PASSED` and `0` errors.
- Current production readiness: **98%**

### Test status

- Test suite is complete and green.
- Current test count: `22` test files, `140` tests passing.
- Update from prior documentation baseline: `62` tests -> `140` tests.

---

## Section 2: Canonical Workflows

### Hiring pipeline

Flow:
`Applied -> Screening -> Interview -> Offer -> Pre-Employment -> Hired -> Employee`

Key enforcements:

- Stage transitions are validated.
- Interview scheduling is gated by applicant stage.
- Pre-employment approval is required before hire.
- User account activation happens on hire.
- Job slot handling has been hardened and tested, including race-condition coverage.
- Onboarding checklist creation happens after hire.

### Onboarding pipeline

Flow:
`Pre-Onboarding -> Onboarding -> Post-Onboarding -> Complete`

Key enforcements:

- Phase-based onboarding remains intact.
- Pre-employment approval gates required onboarding progress.
- PE acknowledgement syncs with onboarding checklist completion.
- PIP and regularization continue to branch from PE outcomes.

### Performance evaluation pipeline

Key enforcements:

- Duplicate active PE prevention.
- Active employee check.
- Fiscal year validation.
- Period overlap validation.
- Classification and threshold enforcement.

### Requests pipeline

Key enforcements:

- Request creation and approval paths enforce employee status filtering.
- Approval and denial notification flows remain active.

---

## Section 3: Notification Signal Matrix

All notification types referenced by active flows now exist in the enum and are supported end to end.

Confirmed notification types include:

- `stage_changed`
- `interview_scheduled`
- `pe_self_rated`
- `pe_completed`
- `pe_failed`
- `request_submitted`
- `request_updated`
- `announcement_posted`
- `new_inquiry`
- `training_expiry_warning`

Other established operational types remain in place for PE, onboarding, pre-employment, requests, offboarding, inquiries, and training reminders.

---

## Section 4: Database Health

### Health check status

- `npm run health:db` now returns `Result: PASSED`
- Error count: `0`
- Remaining health-check output contains only non-blocking environment warnings

### Notes

- Notification dedupe indexing is in place and aligned with current schema expectations.
- Token blacklist TTL indexing is verified and healthy.
- Notification documents validate cleanly against the current schema.

---

## Section 5: Implementation Checkpoint

### Completed

- Core HRIS/ATS modules
- Cross-module notification signals
- Validation hardening for PE, requests, and hire-slot handling
- Database health verification
- Automated test suite expansion and stabilization

### Remaining backlog

- Training expiry email
- PE rejection email
- Non-blocking environment warnings:
  `LOG_LEVEL`
  `COMPANY_EMAIL_DOMAIN`

**Production readiness note:** The platform is **98% production ready**, with only the backlog items above remaining.

---

## Section 6: Operational Summary

### What changed since the previous doc set

- Test count increased from `62` to `140`.
- The five critical validation gaps are fixed.
- Notification enum gaps are fixed.
- Real DB health verification now passes.
- Known issues list has been cleared and archived.

---

## Version Notes

This file reflects the current production state of the Madison 88 HRIS/ATS system as of March 28, 2026.

