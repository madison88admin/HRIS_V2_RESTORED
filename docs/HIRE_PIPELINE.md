# Madison 88 — Hire Pipeline

Canonical reference for the applicant-to-employee hire flow. All stages, gates, and automation are documented here.

**Last Audited:** July 27, 2026 | **Audit Source:** Actual source code (updated for Apr 14 applicant enhancement + Apr 28-29 privacy/consent review + May 1-14 bulk import and performance evaluation enhancements + June-July 2026 new classifications, authentication enhancements + July 2026 code organization, performance enhancements, UI fixes, data standardization, grade scale enhancement, SLA system)

**Note:** Includes April 28-29 review of privacy policy consent enforcement, signup auth persistence, and resources page layout updates. Includes June-July 2026 updates: Fixed Term and Intern classifications, forgot password flow, Outlook alias login support.
**Architecture Note:** Currently in monolith. Target split: Jobs, applications, interviews, pre-employment → P4 (hris-ta); hire saga implemented in P4 during extraction. User activation → P1. (See `HRIS_V2_SECURE_SPLIT_HANDOFF.md`)

---

## Pipeline Stages

| # | Stage | Status | Description |
|---|-------|--------|-------------|
| 1 | **Applied** | ✅ Done | Applicant submits application via job board (`JobBoard.jsx` + `ApplyModal.jsx`). Full name pre-populated from resume. Cover letter collected. Resume uploaded to Supabase Storage. (Apr 14 enhancement: pre-population + display) |
| 2 | **Screening** | ✅ Done | Admin reviews application in ATS pipeline (`AdminATS.jsx`, `AdminApplicants.jsx`). Stage moved via `PATCH /api/applications/:id/stage`. |
| 3 | **Interview** | ✅ Done | Interview scheduled via `AdminInterviews.jsx`. Applicant email notification sent via Brevo (non-blocking). Timezone picker UI implemented. |
| 4 | **Pre-Employment** | ✅ Done | Applicant uploads documents via `ApplicantPreEmployment.jsx`. Admin reviews in `AdminPreEmployment.jsx`. All items must be approved before hire. |
| 5 | **Offer** | ✅ Done | Admin moves applicant to offer stage. Applicant must be at `offer` stage for hire to succeed. |
| 6 | **Hired** | ✅ Done | `PATCH /api/applications/:id/stage` with `{ newStage: 'hired' }`. User account activated, company email auto-assigned, welcome email sent. |
| 7 | **Onboarding** | ✅ Done | Post-hire employee workflow. 32-item checklist auto-created on hire. Admin board in `AdminOnboarding.jsx`, employee self-service in `EmployeeOnboarding.jsx`. |

---

## Stage Progression Rules

Enforced in `server/src/modules/applications/applications.service.js` → `updateStage()`.

Allowed transitions:
- `applied → screening | rejected`
- `screening → interview | rejected`
- `interview → offer | rejected`
- `offer → hired | rejected`
- `hired → (terminal)`
- `rejected → (terminal)`

- **Skipping stages is blocked** — returns HTTP 400
- **Moving backwards is blocked** — returns HTTP 400
- **Terminal stages are enforced** — once hired/rejected, no further transitions

---

## Pre-Employment Gate (Stage 4)

Required documents before hire:
- Updated resume
- Government IDs (Unified ID or SSS/Pag-IBIG/PhilHealth)
- Medical exam results
- NBI clearance
- Police clearance

**Gate enforcement** in `applications.service.js` → `updateStage()`:
1. A `PreEmployment` record exists for the linked user
2. All required items have `status === 'approved'`
3. `overallStatus === 'approved'`

If any item is pending or rejected → HTTP 400 listing the specific missing items.

**Applicant-side UI:** `ApplicantPreEmployment.jsx` — conditionally shown in sidebar only when applicant is at `offer` or `hired` stage (controlled in `ApplicantLayout.jsx`).

### Onboarding Dependency Gate (Post-Hire)

After hire, onboarding step `document-requirements` is hard-gated by pre-employment approval:
1. `document-requirements` can only be marked completed if `PreEmployment.overallStatus === 'approved'`
2. If not approved → HTTP 400 "Pre-employment not yet approved"
3. Enforced in `onboarding.service.js` → `assertChecklistCompletionAllowed()`
4. When pre-employment is approved, `preEmployment.service.js` auto-completes `document-requirements` and notifies admin/HR plus the employee; if approval is later revoked, dependent onboarding items are reset to `pending`.

---

## Hire Flow (Stage 6)

Primary path: `PATCH /api/applications/:id/stage` with `{ newStage: 'hired' }`

Legacy endpoint: `PATCH /api/applications/:id/hire` delegates to `updateStage(..., 'hired', ...)`

What runs on hire (in `applications.service.js` → `updateStage()`):
1. Transition validation (`offer → hired` only) ✅
2. Pre-employment gate check (blocks if not fully approved) ✅
3. User activation: `role: 'employee'`, `isActive: true`, `isVerified: true`
4. Applicant updated: `isEmployee: true`, `stage: 'hired'`, TTL removed
5. Profile enrichment from application/job data
6. Company email auto-assigned: `firstname.lastname@madison88.com` (unique, collision-safe)
7. Job capacity synchronized via hired-count/`slotsFilled` recompute; auto-close when slots reach zero ✅
8. Welcome email via Brevo (non-blocking, fire-and-forget)
9. Onboarding checklist auto-created (32 items across 3 phases)
10. Activity log recorded

---

## Automated Tests

Location: `server/src/modules/applications/__tests__/`

| File | Coverage | Result |
|------|----------|--------|
| `updateStage.bugCondition.test.js` | Pre-employment gate missing in `updateStage()` — 3 cases | ✅ 3/3 pass |
| `updateStage.preservation.test.js` | Non-hired transitions, interview lifecycle, approved hire path, `hireApplicant()` gate | ✅ 8/8 pass |
| `src/tests/integration/onboarding.test.js` | Admin onboarding overview/summary, milestone updates, role gating | ✅ 4/4 pass |
| Full suite baseline | Repository-wide automated coverage | ✅ 22 test files, 140 tests passing |

Run:
```bash
cd server
npx vitest run --reporter=verbose src/modules/applications/__tests__/
```

---

## Implementation Notes

- `updateStage()` — canonical flow for all stage transitions and hire activation logic (`applications.service.js`)
- `hireApplicant()` — compatibility wrapper for `PATCH /:id/hire` that delegates to `updateStage(..., 'hired', ...)`
- Pre-employment gate uses `linkedUser` lookup before hire side effects run
- `PreEmployment` and email utilities are imported at module scope in `applications.service.js`
- `ApplyModal.jsx` is the active apply flow; `ApplyForm.jsx` is unrouted dead code (cleanup candidate)

---

## Change Log Since Day 1

### Foundation phase (March 9 to March 22)

- Initial applicant/admin hiring paths were established with ATS progression and interview workflow wiring.
- Hire activation reliability was improved (userId-first activation with email fallback and guest-user creation safeguards).
- Early gate hardening enforced stage order and pre-employment constraints before hire completion.

### Flow-affecting backend updates

- Hire transition and slot synchronization were hardened to reduce race-condition risk and keep capacity state aligned with hired records.
- Job lifecycle support expanded with `closingDate`, `slotsFilled`, and automatic close behavior when capacity is reached.
- Public job listing behavior now excludes jobs that are already at full slot capacity.

### Procedure deltas (admin operations)

1. Admin moves candidate through strict stage progression (no skip/backtrack/terminal edits).
2. On hire, service validates pre-employment approval before any activation side effects.
3. User activation/profile enrichment runs, then job capacity synchronization executes.
4. Capacity state can now close job records automatically when slots are fully consumed.

### UI/operations updates

- Admin applicant details and sorting were enhanced to support faster ATS review workflows.
- Admin dashboard urgency classification now better surfaces hire-related workload signals.
- Admin employee views now resolve hire-date values from multiple fields and show day-level service duration for recent hires.

### Performance evaluation and regularization notes

- Supervisor rating now transitions probationary PE records into `under-review` before the discussion is scheduled and marked complete.
- HR remarks are required before employee acknowledgment, so regularization only resolves after the discussion flow finishes.
- **NEW (June 2026):** Multi-evaluator PE system with 3-tier workflow and deliberation phase.
- **NEW (June 2026):** Threshold enforcement with auto PIP/regularization triggers on acknowledgment.
- **NEW (June 2026):** New classifications (Fixed Term, Intern) with appropriate PE criteria.

### June-July 2026 updates

- **New Classifications:** Fixed Term and Intern classifications added to user.model.js enum; PE criteria updated accordingly.
- **Authentication Enhancements:** Forgot password flow with email-based reset; Outlook alias support for company email login.
- **Bulk Import Improvements:** Race condition fixes in bulk import processing.

---

## Frontend Route Map (Hire Pipeline)

| Route | Component | Role | Status |
|-------|-----------|------|--------|
| `/jobs` | `JobBoard.jsx` | Public | ✅ Live |
| `/applicant/browse-jobs` | `JobBoard.jsx` | Applicant | ✅ Live |
| `/applicant/applications` | `MyApplications.jsx` | Applicant | ✅ Live |
| `/applicant/interview` | `ApplicantInterviews.jsx` | Applicant | ✅ Live |
| `/applicant/pre-employment` | `ApplicantPreEmployment.jsx` | Applicant | ✅ Live (conditional nav) |
| `/admin/applicants` | `AdminApplicants.jsx` | Admin/HR | ✅ Live |
| `/admin/ats` | `AdminATS.jsx` | Admin/HR | ✅ Live |
| `/admin/interviews` | `AdminInterviews.jsx` | Admin/HR | ✅ Live |
| `/admin/pre-employment` | `AdminPreEmployment.jsx` | Admin/HR | ✅ Live |
| `/admin/jobs` | `AdminJobs.jsx` | Admin/HR | ✅ Live |

---

*Last updated: July 2, 2026 — Audited against actual source code*
