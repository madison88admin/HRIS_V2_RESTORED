# Madison 88 — Hire Pipeline

Canonical reference for the applicant-to-employee hire flow. All stages, gates, and automation are documented here.

---

## Pipeline Stages

| # | Stage | Status | Description |
|---|-------|--------|-------------|
| 1 | **Applied** | ✅ Done | Applicant submits application via job board. Resume uploaded to Supabase. |
| 2 | **Screening** | ✅ Done | Admin reviews application, moves to screening stage in ATS pipeline. |
| 3 | **Interview** | ✅ Done | Interview scheduled via MS Teams. Admin adds scorecard notes after interview. |
| 4 | **Pre-Employment** | ✅ Done | All required documents must be submitted AND approved by admin before moving to Offer stage. |
| 5 | **Offer** | ✅ Done | Admin extends offer. Applicant must be at this stage for hire to succeed. Offer letter generated here. |
| 6 | **Hired** | ✅ Done | Applicant becomes employee. User account is activated and welcome email is sent via Brevo. |
| 7 | **Onboarding** | ✅ Done | Post-hire employee workflow (not an applicant stage). Employee onboarding status tracking, admin/HR visibility, checklist milestones, and audit logging are implemented. |

---

## Stage Progression Rules

- Stage transitions follow a strict transition map (backend source of truth).
- Allowed transitions:
	- `applied -> screening | rejected`
	- `screening -> interview | rejected`
	- `interview -> offer | rejected`
	- `offer -> hired | rejected`
	- `hired -> (terminal, no transitions)`
	- `rejected -> (terminal, no transitions)`
- **Skipping stages is blocked** — e.g. `applied -> hired` returns 400
- **Moving backwards is blocked** — e.g. `offer -> screening` returns 400
- **Terminal stages are enforced** — once hired/rejected, no further stage moves are allowed

---

## Pre-Employment Gate (Stage 4)

Required documents before moving to Offer:

- Updated resume
- Government IDs
- Medical exam results
- NBI clearance
- Police clearance

**Gate enforcement:** Before `PATCH /:id/hire` OR `PATCH /:id/stage` with `newStage: hired` is allowed, the system verifies:

1. A `PreEmployment` record exists for the linked user
2. All required items have `status === 'approved'`
3. `overallStatus === 'approved'`

If any item is pending or rejected → HTTP 400 listing the specific missing items.

### Onboarding Dependency Gate (Post-Hire)

After hire, onboarding step `document-requirements` is now hard-gated by pre-employment approval:

1. `document-requirements` can only be marked completed if `PreEmployment.overallStatus === 'approved'`.
2. If not approved, checklist update is blocked with HTTP 400.
3. This prevents premature completion when pre-employment is only partially approved (e.g., `4/15`).

---

## Hire Flow (Stage 6)

Primary path: `PATCH /api/applications/:id/stage` with `{ newStage: 'hired' }`.

Legacy endpoint: `PATCH /api/applications/:id/hire` is now a compatibility wrapper that delegates to `updateStage(..., 'hired', ...)`.

What runs on hire:

1. Transition validation (`offer -> hired` only)
2. Pre-employment gate check (blocks if not fully approved)
3. User activation/create flow (`role: employee`, `isActive: true`, `isVerified: true`, `status: active`)
4. Applicant updated to employee state (`isEmployee: true`, `stage: hired`, TTL removed)
5. Profile enrichment from application/job data (phone, resume document, employment info)
6. Company email auto-assigned on hire using generated unique format (domain-configurable)
7. Job slot decremented atomically and auto-close applied when slots reach zero
8. Welcome email attempted via Brevo using `sendWelcomeEmail()` in a guarded try/catch (non-blocking)

Current implementation note:

- Job slot decrement/auto-close is executed inside the hired stage path.
- Company email is auto-generated and stored in user `contactInfo.companyEmail` on hire.

Onboarding note:

- `hired` is terminal in applicant stage flow.
- Onboarding is tracked in employee workflows after hire, not as an additional applicant stage transition.
- Current implementation includes employee self-service onboarding status tracking (`pending`, `in-progress`, `completed`).
- Admin/HR checklist management and completion visibility are implemented (`/api/onboarding`, `/api/onboarding/summary`, checklist milestone update route).
- On successful hire, onboarding checklist milestones are auto-created for the employee.
- HR orientation completion is order-safe: once `business-introduction` and `employee-handbook` are completed, `hr-orientation` auto-completes regardless of sub-item call sequence.
- `officeSystems` is a controller-level sub-item signal and is not stored as a standalone checklist milestone.

### Item 1 Delivery Summary — Onboarding Depth

1. Checklist scope
	- Equipment issuance
	- Access provisioning
	- Policy orientation
	- HR document completion
2. Roles and ownership
	- Admin/HR can create and update checklist milestones.
	- Employee can view own onboarding status and milestone progress.
3. Required system outputs
	- Admin onboarding board with status filters.
	- Employee-level progress detail with completed timestamps.
	- Activity logs for every onboarding checklist change.
4. Release gate
	- Integration tests for onboarding list and checklist updates.
	- No bypass of auth/role rules.
	- Merge path: feature -> develop (PR) -> main (PR).

5. Auto-assignment trigger
	- On successful hire stage transition, onboarding checklist is auto-created for the employee.

### Acceptance Criteria

- ✅ New hires appear in an admin onboarding queue.
- ✅ Checklist progress moves employee state from `pending` to `in-progress` to `completed`.
- ✅ Admin/HR can report onboarding completion by period and department.
- ✅ All onboarding updates are traceable in activity logs.

### Additional Onboarding Behavior (March 2026)

- ✅ Checklist completion is phase-locked:
	- A step can be completed only if it belongs to the employee's current derived phase.
- ✅ Overview list exposes phase progress metrics:
	- `currentPhase`, `phaseChecklistTotal`, `phaseChecklistCompleted`, `phaseCompletionPercent`.
- ✅ Admin onboarding table shows phase progress first (safe fallback to global totals if phase fields are absent).

---

## Automated Tests

Location: `server/src/modules/applications/__tests__/`

| File | Coverage | Result |
|------|----------|--------|
| `updateStage.bugCondition.test.js` | Pre-employment gate missing in `updateStage()` — 3 cases | ✅ 3/3 pass |
| `updateStage.preservation.test.js` | Non-hired transitions, interview lifecycle, approved hire path, `hireApplicant()` gate | ✅ 8/8 pass |
| `src/tests/integration/onboarding.test.js` | Admin onboarding overview/summary, milestone updates, role gating | ✅ 4/4 pass |
| `Full suite baseline` | Current repository-wide automated coverage snapshot | ✅ 22 test files, 140 tests passing |

**Current suite status:** ✅ Green — 22 test files, 140 tests passing.

Run:
```bash
cd server
npx vitest run --reporter=verbose src/modules/applications/__tests__/
```

---

## Implementation Notes

- `updateStage()` — canonical flow for stage transitions and hire activation logic
- `hireApplicant()` — compatibility wrapper for `PATCH /:id/hire` that delegates to `updateStage(..., 'hired', ...)`
- Pre-employment gate uses `linkedUser` lookup before hire side effects run
- `PreEmployment` and email utilities are imported at module scope in `applications.service.js`

**Production readiness note:** The hire pipeline is operating within a platform that is **98% production ready** as of March 28, 2026.

---

*Last updated: March 28, 2026 — Hire flow complete and verified; full suite status is 22 test files / 140 tests passing*

