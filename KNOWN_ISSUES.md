# Known Issues

**Status Date:** March 28, 2026

## Current Status

- Open known issues: `1`
- Critical known issues: `0`
- Blocking known issues: `0`

## Active Issues

### Low Priority Cleanup

1. `ActivityLog` enum mismatch in test/runtime logs
   - Symptom: repeated `ActivityLog validation failed` noise for actions such as `VIEW`, `EXPORT`, `GENERATE`, `HIRE`, and `STATUS_CHANGE`
   - Cause: these action values are being logged by application flows but are not currently allowed by the `ActivityLog` schema enum
   - Impact: non-blocking log noise during test runs and runtime operations
   - Scope: cleanup only; do not fix as part of current UI patch sequence

## Design Notes — Intentional Items

### Onboarding Checklist: 29 visible vs 32 total
- **Status:** Intentional design, not a bug
- **Details:** Employee UI shows 29 checklist items. The onboarding template defines 32 total, including 3 IT/Admin-owned steps that are intentionally hidden from employees.
- **Hidden items:**
  - `m88-email-it-request` (IT-owned, pre-onboarding)
  - `company-email-auto-assign` (IT-owned, pre-onboarding)
  - `workspace-arrangement` (Admin-owned, pre-onboarding)
- **Rationale:** These steps are not actionable by employees and should not appear in the employee-facing onboarding checklist. The backend filters them out before delivery to the frontend. The 32-item count is the full architectural scope across all roles; the 29-item count is the correct employee-scoped subset.

## Notes

- This issue is tracked for future cleanup and is not part of the current approved fix order.
- Remaining work is otherwise limited to non-blocking backlog or patch items documented elsewhere.

## Archive Reference

See `KNOWN_ISSUES_ARCHIVE_2026-03-27.md` for the pre-resolution issue log.
