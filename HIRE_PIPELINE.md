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
| 7 | **Onboarding** | 🔲 S9 sprint | Post-hire employee workflow (not an applicant stage). New employee completes onboarding checklist. Equipment assigned. System access granted. |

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

---

## Automated Tests

Location: `server/src/modules/applications/__tests__/`

| File | Coverage | Result |
|------|----------|--------|
| `updateStage.bugCondition.test.js` | Pre-employment gate missing in `updateStage()` — 3 cases | ✅ 3/3 pass |
| `updateStage.preservation.test.js` | Non-hired transitions, interview lifecycle, approved hire path, `hireApplicant()` gate | ✅ 8/8 pass |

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

---

*Last updated: March 2026 — Hire flow complete and verified*
