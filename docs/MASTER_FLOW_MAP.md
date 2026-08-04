# Madison 88 HRIS/ATS — Master Flow Map
**Date:** July 27, 2026 (Current Monolith) | **Version:** v3.5.2 | **Purpose:** Single source for understanding how all system flows work, validate, and integrate
**Last Audited:** July 27, 2026 against actual source code in client/ and server/
**Note:** This document describes the current integrated monolith flows. See `HRIS_V2_SECURE_SPLIT_HANDOFF.md` for target P1-P4 microservices architecture.
**Context:** Includes workflow and system-flow updates from April 27-29, 2026: compliance backend split and admin/UI consistency, privacy policy consent gating, admin privacy policy history, resources page unification, and signup/auth persistence changes. Includes June-July 2026 updates: multi-evaluator PE system, deliberation phase, threshold enforcement, new classifications (Fixed Term, Intern), authentication enhancements (forgot password, Outlook alias), infrastructure improvements, draft persistence system, leadership factor, name standardization, evaluator reassignment, and grade scale descriptive labels.

---

## QUICK START

**New to the system?** Start here → **SECTION 1: End-to-End System Flow**  
**Need to understand validations?** Read → **SECTION 3: Validation Gates**  
**Looking for integration points?** Check → **SECTION 5: Cross-Module Integration**  
**Need error handling rules?** See → **SECTION 6: Error Handling & Response Patterns**  

---

## SECTION 1: END-TO-END SYSTEM FLOW

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     MADISON 88 HRIS/ATS COMPLETE FLOW                       │
└─────────────────────────────────────────────────────────────────────────────┘

PHASE 1: HIRING (PUBLIC APPLICANT → EMPLOYEE)
═════════════════════════════════════════════════════════════════════════════

  [1] PUBLIC APPLIES
      ↓
      📝 Submit resume + personal info via job board (no auth required)
      ↓ Gate: None
      ↓
      
  [2] APPLICANT CREATED
      ├─ Stage: "applied"
      ├─ Email: applicant@email.com
      ├─ Resume: uploaded to Supabase
      └─ TTL: 90-day auto-delete (if not hired)
      ↓ Gate: None
      ↓
      
  [3] ADMIN SCREENS
      ├─ Review resume
      ├─ Move to: stage = "screening"
      ├─ Notification: applicant email (optional)
      └─ Activity log: created
      ↓ Gate: None
      ↓
      
  [4] ADMIN INTERVIEWS
      ├─ Create interview record
      ├─ Gate ✅: Stage must be "interview" or later (ENFORCED)
      ├─ Timezone validation
      ├─ Interview details: date, time, link
      ├─ Email: invite to applicant + interviewers (non-blocking)
      ├─ Notification: applicant (in-app + email)
      └─ Activity log: created
      ↓ Gate: ✅ Stage validation
      ↓
      
  [5] ADMIN RATES & MOVES TO OFFER
      ├─ Scorecard: notes/rating
      ├─ Stage move: interview → offer
      ├─ Email: offer details to applicant
      └─ Activity log: created
      ↓ Gate: None
      ↓
      
  [6] PRE-EMPLOYMENT CHECKLIST (ASYNC PARALLEL)
      ├─ Applicant submits:
      │  ├─ Resume
      │  ├─ Government IDs (Philhealth, BIR, etc.)
      │  ├─ Medical exam results (scanned PDF)
      │  ├─ NBI clearance
      │  └─ Police clearance
      │
      ├─ Admin reviews & approves each item
      ├─ Gate ✅: All items must be "approved" (ENFORCED)
      ├─ Overall status: computed from items (all approved → overall approved)
      └─ Notification: employee on approval (event key deduped)
      │
      ↓ Gate: ✅ Pre-employment.overallStatus === 'approved'
      ↓
      
  [7] ADMIN MARKS HIRED
      ├─ Hire action: PATCH /api/applications/:id/hire
      │  │
      │  ├─ Validation 1: Stage check (offer → hired only) ✅
    │  ├─ Validation 2: Pre-employment gate (overallStatus === 'approved') ✅
      │  │
    │  ├─ IF FAILS: Return 400 (e.g., "Pre-employment requirements not fully approved")
      │  │
      │  ├─ IF PASSES:
      │  │  ├─ Create User account (if not exists)
      │  │  ├─ Set: role='employee', isActive=true, isVerified=true
      │  │  ├─ Assign: Company email (auto-generated: firstname.lastname@madison88.com)
    │  │  ├─ Sync job capacity via hired-count + slotsFilled recompute (✅ FIXED — race-condition coverage verified)
      │  │  ├─ Status 'closed' if slots reach 0
      │  │  ├─ Mark applicant: isEmployee=true (removes TTL)
      │  │  ├─ Send: Welcome email (non-blocking, fire-and-forget)
      │  │  ├─ Activity log: hire recorded
      │  │  └─ Notification: admin/HR on hire (event key deduped)
      │  │
      │  └─ Auto-create onboarding checklist (32 items across 3 phases)
      │
      ├─ Response: 200 with updated applicant/user data
      └─ Result: Applicant now EMPLOYEE
      
    ↓ Gate: ✅ Stage + pre-employment approval (CRITICAL)
      ↓


PHASE 2: ONBOARDING (EMPLOYEE BECOMES PRODUCTIVE)
═════════════════════════════════════════════════════════════════════════════

  [8] PRE-ONBOARDING PHASE (Days 1–6)
      ├─ Checklist items: 6
      ├─ Key items:
    │  ├─ Document Requirements ⚠️ GATED by pre-employment approval
      │  ├─ Gov Benefits Registration
      │  ├─ Email + IT Request
      │  ├─ Company Email Auto-Assign ✅ (completed on hire)
      │  ├─ Workspace Arrangement
      │  └─ Attendance Confirmation
      │
      ├─ Employee actions: Confirm ready, complete self-service items
      ├─ Admin actions: Mark complete, assign workspace
    ├─ Gate ✅: document-requirements blocked until pre-employment approved (ENFORCED)
      ├─ Notifications: Step completion alerts to admin/HR
      └─ Status: pending → in-progress → completed
      
    ↓ Gate: ✅ pre-employment-gated step (document-requirements)
      ↓
      
  [9] ONBOARDING PHASE (Days 7–30)
      ├─ Checklist items: 15
      ├─ Key items:
      │  ├─ Team Introduction
      │  ├─ New Hire Kit
      │  ├─ Biometrics
      │  ├─ Employment Contract
      │  ├─ HR Orientation
      │  ├─ Business Intro
      │  ├─ Employee Handbook
      │  ├─ Departmental Training
      │  ├─ Week-1 Survey
      │  └─ Monthly Check-in
      │
      ├─ Employee actions: Attend sessions, complete callbacks, submit survey
      ├─ Admin actions: Schedule, mark complete, collect feedback
      ├─ Surveys: Triggered at day 7 (tenure-gated)
      ├─ Surveys Module (Apr 22-23): New dedicated `onboardingSurveys` module mounted at `/api/onboardingSurveys` with admin list/assign/remind routes plus unified employee submission at `/submit`. Admin assigns surveys via `AdminOnboardingSurveys.jsx`. Employee submits via `EmployeeOnboardingSurveys.jsx`. Submissions auto-complete related checklist items. Fire-and-forget notifications on assignment + reminders.
      ├─ Notifications: Survey due-soon (T-3 days, cron 7AM daily)
      └─ Status: pending → in-progress → completed
      
      ↓ No critical gates (tenure gates on surveys only)
      ↓
      
  [10] POST-ONBOARDING PHASE (Days 30–180+)
      ├─ Checklist items: 11
      ├─ Key items:
      │  ├─ Performance Evaluations (1st-month, 3rd-month, 5th-month)
      │  ├─ Employee surveys (30-day, 90-day, 120-day)
      │  ├─ PIP flow (if PE fails)
      │  ├─ Regularization (if 5th-month PE passes)
      │  ├─ HMO Enrollment
      │  └─ IDP Creation
      │
      ├─ Employee actions: Complete PE, respond to surveys
      ├─ Admin actions: Schedule PE, monitor progress, trigger PIP/regularization
      ├─ Tenure gates: Surveys/PEs cannot be marked before due date ⚠️
      ├─ Notifications: PE due-soon (T-3), survey due-soon (T-3)
      └─ Status: pending → in-progress → completed → triggers outcome (PIP/regularize)
      
      ↓ Gate: ✅ PE pass/fail determines regularization or PIP
      ↓


PHASE 3: PERFORMANCE EVALUATION & EMPLOYMENT CLASSIFICATION
═════════════════════════════════════════════════════════════════════════════

  [11] 1ST-MONTH PE (Day 30)
      ├─ Classification: Probationary only
      ├─ Type: 1st-month (auto-scheduled on hire)
      ├─ Threshold: Rank & File ≥80, Supervisor ≥90
      ├─ Workflow:
      │  ├─ Created: Employee + supervisor notified
      │  ├─ Self-rate: Employee submits self-assessment
      │  ├─ Supervisor rates: Supervisor completes evaluation
      │  ├─ Admin acknowledges: Reviews & acknowledges with disposition
      │  └─ Acknowledged: Marks complete, triggers checklist sync ✅
      │
      ├─ Gates ✅:
      │  ├─ Only for probationary class employees
      │  ├─ No duplicate active PEs of same type (ENFORCED)
      │  ├─ Employee must be active (✅ FIXED — CRITICAL GAP CLOSED)
      │  ├─ No fiscal year duplicate (✅ FIXED — annual validation enforced)
      │  └─ No overlapping PE periods (✅ FIXED — overlap validation enforced)
      │
      └─ Outcome: Pass → next PE scheduled | Fail → PIP triggered
      
      ↓ Gate: ✅ Classification, ✅ Active status, ✅ Fiscal year, ✅ Period overlap
      ↓
      
  [12] 3RD-MONTH PE (Day 90)
      ├─ Classification: Probationary only
      ├─ Type: 3rd-month (auto-scheduled after 1st-month acknowledgement)
      ├─ Threshold: Rank & File ≥80, Supervisor ≥90
      ├─ Workflow: (Same as 1st-month)
      ├─ Gates: (Same as 1st-month)
      └─ Outcome: Pass → 5th-month PE scheduled | Fail → PIP triggered
      
      ↓
      ↓
      
  [13] 5TH-MONTH PE (Day 150) ⭐ DECISIVE
      ├─ Classification: Probationary (for classification decision)
      ├─ Type: 5th-month (auto-scheduled after 3rd-month acknowledgement)
      ├─ Threshold: Rank & File ≥80, Supervisor ≥90
      ├─ Workflow: (Same as 1st/3rd-month)
      │
      ├─ Outcome:
      │  ├─ PASS:
      │  │  ├─ Employee regularized: class 'Probationary' → 'Regular'
      │  │  ├─ NOPA issued: Notice of Probation Approval
      │  │  ├─ Notification: "Congratulations! You've been regularized"
      │  │  ├─ Checklist: IDP + payroll items unlocked
      │  │  └─ Benefits: Re-enrolled for regular status
      │  │
      │  └─ FAIL:
      │     └─ PIP triggered (see [14] below)
      │
      └─ Result: Employment classification finalized
      
      ↓ Gate: ✅ Classification, ✅ Active status, ✅ Fiscal year, ✅ Period overlap
      ↓


PHASE 3.5: MULTI-EVALUATOR PERFORMANCE EVALUATION (June 18-20, 2026)
═════════════════════════════════════════════════════════════════════════════

  [11.5] MULTI-EVALUATOR WORKFLOW
      ├─ Evaluator Count: 1-3 evaluators (configurable during PE creation)
      ├─ Workflow:
      │  ├─ Self-rating → Evaluator 1 Rating → (Optional) Evaluator 2 Rating → (Optional) Evaluator 3 Rating
      │  ├─ Higher-tier evaluators can override lower-tier scores with mandatory 10+ char comments
      │  ├─ Score calculation uses hierarchical fallback (E3 → E2 → E1)
      │  └─ Status flow: self-rating → evaluator1-rating → evaluator2-review → evaluator3-review → under-review
      │
      ├─ New Statuses:
      │  ├─ evaluator2-review: Evaluator 2 reviewing
      │  ├─ evaluator3-review: Evaluator 3 reviewing
      │  └─ deliberation: Management review phase
      │
      ├─ Evaluator Assignments:
      │  ├─ Slot-based system (Slot 1, Slot 2, Slot 3)
      │  ├─ Sequential filling required (Slot 1 before Slot 2, etc.)
      │  ├─ Inactive evaluators blocked from assignment
      │  └─ Admin UI: AdminEvaluatorAssignments.jsx
      │
      └─ Gates ✅:
         ├─ No duplicate evaluator assignments
         ├─ Evaluator position must be Supervisor/Manager/Admin
         ├─ Sequential slot filling enforced
         ├─ Inactive evaluator validation
         └─ 10+ char comments required for score overrides

  [11.6] DELIBERATION PHASE (June 18-20, 2026)
      ├─ Trigger: After all evaluators complete, HR/Admin enters deliberation
      ├─ Workflow:
      │  ├─ HR/Admin can agree (no change) or override score (set deliberationScore)
      │  ├─ Employee can request discussion if deliberationScore set
      │  ├─ HR marks deliberation discussion done
      │  ├─ Employee acknowledges with required comment
      │  └─ Status moves to acknowledged
      │
      ├─ Visibility Rules:
      │  ├─ Employee can view scores when deliberationScore != null
      │  ├─ PDF download enabled when deliberationScore != null
      │  └─ Section A shows 2-column layout (Self | Deliberation Score)
      │
      └─ Gates:
         ├─ Discussion request only shows after HR confirms (deliberationScore set)
         ├─ Acknowledgment comment is required
         └─ filterPEForEmployee preserves deliberationScore for employee view

  [11.7] THRESHOLD ENFORCEMENT (June 30, 2026)
      ├─ Automatic threshold calculation on PE acknowledgment
      ├─ Disposition Logic:
      │  ├─ Pass → Next PE scheduled (or regularization if 5th-month)
      │  ├─ Fail → PIP automatically triggered
      │  └─ Regularize → Employee regularized automatically
      │
      ├─ Updated Scoring Thresholds:
      │  ├─ S grade: >=100 (exact 100 points, was >=98)
      │  ├─ A+ grade: 95-99 points (was 95-97)
      │  └─ Other grades unchanged
      │
      └─ PDF Enhancements:
         ├─ Employee acknowledgment comment displayed
         ├─ Signature layout based on evaluatorCount
         ├─ Discussion attendees includes Evaluator 2/3
         └─ Section A maintains 3-cell layout

      ↓ Gate: ✅ Multi-evaluator validation, ✅ Deliberation confirmation, ✅ Threshold enforcement
      ↓

  [11.8] DRAFT PERSISTENCE SYSTEM (July 8-9, 2026)
      ├─ Auto-save functionality (2000ms debounce)
      ├─ Draft restoration logic for unsaved work
      ├─ Draft persistence routes (PATCH /api/performance/:id/draft)
      ├─ Workflow:
      │  ├─ Self-rating drafts persist during self-rating status
      │  ├─ Supervisor drafts persist through self-rating, supervisor-rating, under-review, evaluator2-review, evaluator3-review
      │  ├─ Evaluator2 drafts persist during evaluator2-review
      │  ├─ Evaluator3 drafts persist during evaluator3-review
      │  ├─ Deliberation drafts persist during deliberation status
      │  └─ Drafts cleared after successful submission
      │
      ├─ New Utilities:
      │  ├─ debounce.js - Debounce utility for auto-save throttling
      │  └─ peDraftUtils.js - Draft field management and restoration logic
      │
      └─ Gates ✅:
         ├─ Draft restoration only allowed in specific statuses per form type
         ├─ Draft only restored if newer than final submission
         ├─ Auto-save cancelled on modal close
         ├─ Draft flush before submission
         └─ Concurrent saves prevented with isSavingRef guard

  [11.9] ACKNOWLEDGMENT WORKFLOW ENHANCEMENTS (July 8-9, 2026)
      ├─ Employee & Acknowledgment Comment sections added
      ├─ Workflow:
      │  ├─ Employee acknowledgment comment required for completion
      │  ├─ Section H: "Acknowledge Your Evaluation? — Your Comments" in modal
      │  ├─ Acknowledgment comment persists for Contractual/Fixed Term employees
      │  ├─ Acknowledgment comment displayed in PDF export
      │  └─ Non-regular employees need explicit acknowledgment to complete workflow
      │
      ├─ PDF Export Improvements:
      │  ├─ Reorganized sections with improved labeling
      │  ├─ Dynamic section numbering for evaluator overall comments
      │  ├─ Section F: Evaluator 2 Overall Comment (if present)
      │  ├─ Section G: Evaluator 3 Overall Comment (if present)
      │  └─ Section H: Acknowledgment comments displayed when present
      │
      └─ UI Component Updates:
         ├─ DeliberationPanel.jsx enhanced
         ├─ Evaluator2RatingPanel.jsx with overall comment input
         ├─ Evaluator3RatingPanel.jsx with overall comment input
         ├─ FactorScoreOverrideForm.jsx updated
         ├─ Modal.jsx improvements
         ├─ NotificationBell.jsx enhancements
         ├─ StatusBadge.jsx updates
         └─ StepperProgress.jsx improvements

  [11.10] LEADHIP FACTOR & DATA STANDARDIZATION (July 21-22, 2026)
      ├─ Leadership factor added to performance evaluation
      ├─ Name standardization (givenName → firstName) across test files
      ├─ HR review workflow enhancements
      ├─ Evaluator reassignment with password confirmation
      ├─ Bulk import validation improvements
      │
      └─ New Factor in PE:
         ├─ leadership: Added to scores schema (kpi1, kpi2, kpi3, teamKpi, leadership, qualityOfWork, accuracy, customerSatisfaction)
         ├─ isLeadershipRole: Boolean field in PE model
         └─ Leadership factor included in all evaluator score sections

  [11.11] GRADE SCALE ENHANCEMENT (July 27, 2026)
      ├─ Descriptive grade labels replace PASS/FAIL in Standard field
      ├─ Grade Descriptions:
      │  ├─ S: Excellent (Exceeds Role Requirements)
      │  ├─ A+: Very Strong Performance
      │  ├─ A-: Strong Performance
      │  ├─ B+: Fully Meets Expectations
      │  ├─ B-: Developing (Partially Meets Expectations)
      │  ├─ C: Below Expectations (PIP Recommended)
      │  ├─ D: Needs Improvement (PIP Required)
      │  └─ E: Unsatisfactory (For Employment Review)
      │
      ├─ Layout Improvements:
      │  ├─ Fixed layout consistency across score cards
      │  ├─ min-h-[80px] flex flex-col justify-center for all cards
      │  └─ Font size 12px with leading-tight for Standard field
      │
      └─ Bug Fix:
         ├─ Evaluator no longer sees self-rating summary when viewing assigned PE
         └─ Added isOwnEvaluation check in EmployeePerformance.jsx

  [11.12] SLA SYSTEM (July 27, 2026)
      ├─ SLA Monitoring Job: Hourly cron job for SLA compliance monitoring
      ├─ SLA Timeframes:
      │  ├─ Self-rating: 24 hours
      │  ├─ Supervisor rating: 72 hours
      │  ├─ Evaluator 2: 48 hours
      │  └─ Evaluator 3: 48 hours
      │
      ├─ SLA Utilities (sla.js):
      │  ├─ SLA calculation with weekend skipping
      │  ├─ Status tracking (pending, on-track, warning, breached, completed)
      │  ├─ Warning detection at 75% of timeframe
      │  ├─ Breach detection when timeframe exceeded
      │  └─ Remaining/overdue hours calculation
      │
      ├─ Notification System:
      │  ├─ In-app notifications for SLA warnings and breaches
      │  ├─ Email notifications for SLA warnings and breaches
      │  ├─ Warning sent at 75% of SLA timeframe
      │  └─ Breach sent when SLA exceeded
      │
      └─ SLA Fields in PE Model:
         ├─ slaStartSelfRating, slaDueSelfRating, slaStatusSelfRating
         ├─ slaStartSupervisorRating, slaDueSupervisorRating, slaStatusSupervisorRating
         ├─ slaStartEvaluator2, slaDueEvaluator2, slaStatusEvaluator2
         ├─ slaStartEvaluator3, slaDueEvaluator3, slaStatusEvaluator3
         ├─ slaReminderSent* flags for each stage
         └─ slaBreachNotified* flags for each stage

      ↓ Gate: ✅ Draft persistence, ✅ Acknowledgment workflow, ✅ Leadership factor, ✅ Grade scale enhancement, ✅ SLA system
      ↓


PHASE 4: PIP & EMPLOYMENT TERMINATION (CONDITIONAL)
═════════════════════════════════════════════════════════════════════════════

  [14] PERFORMANCE IMPROVEMENT PLAN (PIP)
      ├─ Trigger: Any PE fails (score < threshold)
      ├─ Duration: 30 days (from fail date)
      ├─ Status: user.pip = { active: true, triggeredAt, peId, outcome: null }
      │
      ├─ Workflow:
      │  ├─ Notified: Employee + admin both notified of PIP entry
      │  ├─ Monitoring: Weekly check-ins with manager
      │  ├─ Documentation: Activity logs record all check-ins
      │  ├─ No additional PE: Regular PE schedule paused
      │  └─ Day 30: HR/Admin resolves with outcome
      │
      ├─ Resolution:
      │  ├─ Admin calls: PATCH /api/onboarding/:employeeId/pip/resolve
      │  ├─ Payload: { outcome: 'pass' | 'fail' }
      │  │
      │  ├─ On outcome='PASS':
      │  │  ├─ PIP marked resolved
      │  │  ├─ Regular PE schedule resumes
      │  │  ├─ Notification: "PIP passed, employment continues"
      │  │  └─ Employee continues working (if not 5th-month fail)
      │  │
      │  └─ On outcome='FAIL':
      │     ├─ PIP marked resolved with failure
      │     ├─ Employment terminated (see [15] below)
      │     ├─ Notification: "Employment terminated"
      │     └─ Status: user.isActive = false, terminatedAt = now
      │
      └─ Result: PIP resolved with pass or fail outcome
      
      ↓ Gate: ✅ Admin-only resolution
      ↓
      
  [15] EMPLOYMENT TERMINATION (ON PIP FAIL)
      ├─ Trigger: PIP resolved with outcome='fail'
      ├─ Actions:
      │  ├─ User status: isActive=false, terminatedAt=now()
      │  ├─ Role: Unchanged (still 'employee')
      │  ├─ Access: Immediately blocked on next login attempt
      │  ├─ Training: Blocked for any new assignments
      │  ├─ Requests: Cannot submit new requests (✅ FIXED CHECK)
      │  └─ Activity log: Termination recorded
      │
      ├─ Notifications:
      │  ├─ Employee: "Employment has been terminated"
      │  └─ Admin: "Employee terminated"
      │
      └─ Result: Employee exits system (isActive=false blocks login forever)
      
      ↓
      ↓


PHASE 5: OFFBOARDING (EMPLOYEE DEPARTURE)
═════════════════════════════════════════════════════════════════════════════

  [16] OFFBOARDING INITIATED
      ├─ Trigger: Admin initiates offboarding manually
      ├─ Checklist items: 4 independent steps
      │  ├─ Exit interview
      │  ├─ Asset return (equipment, access cards, etc.)
      │  ├─ Clearance approval (manager sign-off)
      │  └─ System access removal
      │
      ├─ Notifications:
      │  ├─ Admin/HR: "Offboarding checklist created"
      │  └─ Employee: (optional) "Your offboarding has begun"
      │
      └─ Status: pending → in-progress
      
      ↓
      ↓
      
  [17] OFFBOARDING STEPS COMPLETED
      ├─ Admin/HR mark each step complete as it's done
      ├─ Each completion:
      │  ├─ Activity log: Step logged with timestamp
      │  ├─ Notification: (in-app to admin)
      │  └─ Status: progresses toward "completed"
      │
      └─ No strict ordering required (all 4 must eventually complete)
      
      ↓
      ↓
      
  [18] OFFBOARDING COMPLETED
      ├─ Trigger: All 4 steps marked complete
      ├─ Computed status: automatic "completed"
      ├─ Auto-termination:
      │  ├─ Calls terminateEmployee() in background (non-blocking)
      │  ├─ Sets: user.isActive=false, terminatedAt=now()
      │  ├─ Never blocks offboarding save (fail-safe pattern)
      │  └─ Logs: Termination recorded in activity log
      │
      ├─ Notifications:
      │  ├─ Admin/HR: "Employee has been terminated"
      │  └─ Employee: (optional) "Your employment has ended"
      │
      └─ Result: Employee marked terminated, access revoked
      
      ↓
      ↓


PHASE 6: EMPLOYEE SELF-SERVICE & REQUESTS (ONGOING)
═════════════════════════════════════════════════════════════════════════════

  [19] REQUEST SUBMISSION (Leave, Salary, etc.)
      ├─ Gate ✅: Employee must be active (isActive=true)
      ├─ Gate ✅ FIXED: Terminated/inactive employees are blocked (CRITICAL GAP CLOSED)
      │
      ├─ RequestTypes: leave, salary, special
      ├─ Workflow:
      │  ├─ Employee creates: type + details + attachments
      │  ├─ Notification: Admin/HR notified (in-app + email)
      │  ├─ Admin reviews: details, attachments, context
      │  └─ Admin decides: approve or deny with reason
      │
      ├─ Outcomes:
      │  ├─ Approved:
      │  │  ├─ Status: "approved"
      │  │  ├─ Email: Sent to employee (non-blocking)
      │  │  └─ Activity log: Recorded
      │  │
      │  └─ Denied:
      │     ├─ Status: "denied"
      │     ├─ Email: Sent with reason (non-blocking)
      │     └─ Activity log: Recorded
      │
      └─ Result: Request closed with approval/denial
      
      ↓ Gate: Active employee check (✅ FIXED for terminated/inactive)
      ↓


PHASE 7: COMPLIANCE MANAGEMENT (ONGOING)
═════════════════════════════════════════════════════════════════════════════

  [20] COMPLIANCE REQUIREMENT CREATION
      ├─ Admin creates: requirement templates (one-time or recurring)
      ├─ Types: Document submissions, certifications, training completions
      ├─ Recurring: Auto-renewal with configurable intervals (months)
      └─ Status: Active/inactive management
      ↓
      ↓
      
  [21] COMPLIANCE ASSIGNMENT
      ├─ Admin assigns: requirements to individual employees or groups
      ├─ Due dates: Default or employee-specific overrides
      ├─ Notifications: Assignment emails + in-app alerts to employees
      ├─ Reminders: Automated T-3 day warnings (cron job)
      └─ Tracking: Assignment status (pending → submitted → reviewed)
      ↓ Gate: ✅ Active employee check
      ↓
      
  [22] EMPLOYEE COMPLIANCE SUBMISSION
      ├─ Employee uploads: Required documents via employee compliance page
      ├─ Validation: File format, size limits
      ├─ Status: pending → submitted
      ├─ Notifications: Admin/HR notified of new submissions
      └─ Activity log: Submission recorded
      ↓
      ↓
      
  [23] ADMIN COMPLIANCE REVIEW
      ├─ Admin reviews: Document submissions in admin compliance dashboard
      ├─ Decisions: Approve (compliant) or Reject (with reason)
      ├─ Recurring logic: Approved recurring items auto-schedule next due date
      ├─ Notifications: Employee notified of approval/rejection
      └─ Status: compliant / rejected
      ↓ Gate: ✅ Admin/HR role access
      ↓
      
  [24] COMPLIANCE EXPIRY & RENEWAL
      ├─ Cron job: Daily checks for expired requirements
      ├─ Auto-status: expired items marked, notifications sent
      ├─ Renewal: Recurring items auto-create new assignments
      └─ Reporting: Compliance rates by requirement/employee
      ↓
      ↓


PHASE 8: RESOURCE MANAGEMENT (ONGOING)
═════════════════════════════════════════════════════════════════════════════

  [25] RESOURCE UPLOAD & MANAGEMENT
      ├─ Admin uploads: Files, documents, policies, forms
      ├─ Categories: HR policies, forms, training materials, company resources
      ├─ Visibility: Role-based (all, employee, admin) + custom categories
      ├─ Expiration: Auto-expiry dates with status management
      └─ Status: active → expired → archived
      ↓ Gate: ✅ Admin role access
      ↓
      
  [26] EMPLOYEE RESOURCE ACCESS
      ├─ Employee views: Available resources based on role/visibility
      ├─ Filtering: By category, status, search terms
      ├─ Downloads: Direct file access with activity logging (⚠️ DOWNLOAD ENDPOINT PENDING)
      ├─ Auto-expiry: Resources auto-hide when expired
      └─ Notifications: New resource alerts (optional)
      ↓ Gate: ✅ Active employee + privacy consent
      ↓
      
  [27] RESOURCE LIFECYCLE MANAGEMENT
      ├─ Admin updates: File replacements, metadata changes
      ├─ Archival: Manual archive of outdated resources
      ├─ Analytics: Download counts, access patterns
      └─ Cleanup: Auto-expiry processing (daily cron)
      ↓
      ↓


PHASE 9: PRIVACY POLICY COMPLIANCE (ONGOING)
═════════════════════════════════════════════════════════════════════════════

  [28] PRIVACY POLICY MANAGEMENT
      ├─ Admin creates: New policy versions with effective dates
      ├─ Versioning: Full history with restore-as-new capability
      ├─ Activation: Only one active policy at a time
      └─ Content: Comprehensive privacy policy text
      ↓ Gate: ✅ Admin role access
      ↓
      
  [29] USER CONSENT COLLECTION
      ├─ Gate ✅: Privacy consent required for protected routes
      ├─ Flow: Login → Check consent → Redirect to consent page if missing
      ├─ Consent types: login, signup, policy update
      ├─ Tracking: IP address, timestamp, policy version
      └─ Storage: Consent records with user/policy linking
      ↓ Gate: ✅ Consent verification (ENFORCED on protected routes)
      ↓
      
  [30] CONSENT HISTORY & AUDIT
      ├─ Admin views: All user consents with filtering
      ├─ History: Per-user consent timeline
      ├─ Audit: Consent dates, IP addresses, policy versions
      └─ Compliance: GDPR/privacy regulation tracking
      ↓
      ↓


PHASE 10: TRAINING & SKILL DEVELOPMENT (ONGOING)
═════════════════════════════════════════════════════════════════════════════

  [31] TRAINING ASSIGNMENT
      ├─ Gate ✅: Employee must be active (isActive=true)
      ├─ Gate ✅: Employee must not be terminated (terminatedAt=null) — ENFORCED
      │
      ├─ Training scope: internal courses, external certifications
      ├─ Workflow:
      │  ├─ Admin assigns: course + target completion date
      │  ├─ Email: Training details to employee (non-blocking)
      │  ├─ Notification: (in-app to employee)
      │  └─ Status: pending
      │
      └─ Tracking: expiry date calculated, reminders queued
      
      ↓ Gate: ✅ Active + not terminated (ENFORCED)
      ↓
      
  [32] TRAINING EXPIRY WARNINGS (Cron Job, 8AM Daily)
      ├─ Scheduler: runs daily at 8:00 AM
      ├─ Check: All active trainings approaching expiry
    ├─ Alerts: 30-day, 14-day, 7-day reminders (event key deduped)
      │
      ├─ Notifications:
      │  ├─ Employee: In-app + Email (✅ implemented in `trainingExpiryJob.js`)
      │  ├─ Admin: In-app notification
      │  └─ Deduplication: eventKey prevents duplicate alerts same window
      │
      └─ Result: Reminders sent to employee + admin
      
      ↓
      ↓


PHASE 11: ADMIN REPORTS & INSIGHTS (ONGOING)
═════════════════════════════════════════════════════════════════════════════

  [33] HIRE PIPELINE REPORT
      ├─ Data: Applicant counts by stage
      ├─ Metrics: Applied, Screening, Interview, Offer, Hired, Rejected
      └─ Use: Track hiring funnel and conversion rates
      
  [34] ONBOARDING OVERVIEW
      ├─ Data: Employee counts by onboarding phase
      ├─ Metrics: Pre-onboarding, Onboarding, Post-onboarding (% completion)
      └─ Use: Track new hire integration progress
      
  [35] PERFORMANCE TRENDS
      ├─ Data: PE scores by period, pass/fail rates
      ├─ Metrics: Avg score, pass rate, PIP rate
      └─ Use: Identify performance trends and risk areas
      
  [36] TRAINING STATUS
      ├─ Data: Trainings by expiry status
      ├─ Metrics: Active, upcoming expiry, expired
      └─ Use: Ensure compliance and skill development
      
  [37] COMPLIANCE REPORTS
      ├─ Data: Compliance rates by requirement/employee
      ├─ Metrics: Compliant, pending, rejected, expired
      └─ Use: Track regulatory compliance status
      
  [38] RESOURCE USAGE
      ├─ Data: Resource downloads, access patterns
      ├─ Metrics: Most accessed, expiry rates, category usage
      └─ Use: Optimize resource management
      
  [39] PRIVACY AUDIT
      ├─ Data: Consent rates, policy versions, user agreements
      ├─ Metrics: Consent completion, audit trails
      └─ Use: Ensure privacy compliance
      
  [40] ACTIVITY LOGS
      ├─ Data: All actions (hire, PE, training, requests, offboarding, compliance, resources, privacy, etc.)
      ├─ Filter: By user, role, date range, action type
      └─ Use: Audit trail and compliance reporting
```

---

## SECTION 2: QUICK REFERENCE BY WORKFLOW

### Hiring Workflow (Public → Employee)
```
Applied → Screening → Interview → Offer → Pre-Employment → Hired → Onboarding
   ✅       ✅         ✅ GATED   ✅      ✅ GATED          ✅ GATED   ✅
```

**Gates:**
- Interview: Stage must be ≥ 'interview'
- Hire: Pre-employment must be fully approved

---

### Performance Evaluation Workflow
```
1st-Month PE → 3rd-Month PE → 5th-Month PE → Regularize / PIP
   (Day 30)      (Day 90)        (Day 150)
   Probationary  Probationary    DECISIVE
      ✅ PASS      ✅ PASS         ✅ PASS → Regularized
      ❌ FAIL      ❌ FAIL         ❌ FAIL → PIP
```

**Multi-Evaluator Workflow (NEW - June 2026):**
```
Self-Rating → Evaluator 1 → [Optional] Evaluator 2 → [Optional] Evaluator 3 → Under-Review → Deliberation → Acknowledged
   ✅              ✅                 ✅                     ✅                      ✅              ✅              ✅
```

**Deliberation Phase (NEW - June 2026):**
```
All Evaluators Complete → HR Deliberation (Agree/Override) → [Optional] Employee Discussion Request → HR Discussion Done → Employee Acknowledgment
           ✅                         ✅                              ✅                              ✅                          ✅
```

**Gates:**
- Classification must match PE type
- No duplicate active PE same type
- No concurrent PEs (✅ FIXED — period overlap validation enforced)
- Employee must be active (✅ FIXED)
- No multiple annual PEs same fiscal year (✅ FIXED)
- Supervisor rating now transitions the PE into `under-review` until discussion scheduling and completion are done
- HR remarks must be saved before employee acknowledgment can complete the PE
- **NEW (June 2026):** Evaluator count configured during PE creation (1-3 evaluators)
- **NEW (June 2026):** Sequential slot filling enforced for multi-evaluator assignments
- **NEW (June 2026):** Higher-tier evaluators can override with mandatory 10+ char comments
- **NEW (June 2026):** Deliberation phase required before acknowledgment (HR confirms or overrides)
- **NEW (June 2026):** Employee can request discussion only after HR sets deliberationScore
- **NEW (June 2026):** Acknowledgment comment is required
- **NEW (June 2026):** Threshold auto-calculated on acknowledgment (PIP/regularization auto-triggered)
- **NEW (July 2026):** Draft persistence system with auto-save (2000ms debounce) and restoration logic
- **NEW (July 2026):** Draft restoration only allowed in specific statuses per form type
- **NEW (July 2026):** Auto-save cancelled on modal close, draft flush before submission
- **NEW (July 2026):** Employee acknowledgment comment required for completion (Section H in modal)
- **NEW (July 2026):** Acknowledgment comment persists for Contractual/Fixed Term employees
- **NEW (July 2026):** Leadership factor added to PE evaluation scores
- **NEW (July 2026):** isLeadershipRole field in PE model for leadership tracking
- **NEW (July 2026):** Evaluator reassignment with password confirmation
- **NEW (July 2026):** Descriptive grade labels replace PASS/FAIL in Standard field
- **NEW (July 2026):** Grade descriptions for S, A+, A-, B+, B-, C, D, E
- **NEW (July 2026):** SLA monitoring system with hourly cron job
- **NEW (July 2026):** SLA timeframes (Self-rating 24h, Supervisor 72h, Evaluator 2/3 48h)
- **NEW (July 2026):** SLA warnings at 75% of timeframe, breach notifications when exceeded
- **NEW (July 2026):** Weekend-aware SLA calculations
- **NEW (July 2026):** In-app and email notifications for SLA compliance

---

### Onboarding Workflow
```
Pre-Onboarding (6d) → Onboarding (30d) → Post-Onboarding (150d)
    ⚠️ Pre-employment-gated  Regular          PE-driven
   6 items           15 items             11 items + PIP/Regularize
```

**Gates:**
- document-requirements: blocked until pre-employment approved (🔐 ENFORCED)
- Tenure gates: surveys/PEs cannot complete before due date
- If pre-employment is later rejected after approval, dependent pre-onboarding checklist items are reset back to `pending` so onboarding does not retain stale completion state.

---

### Training Workflow
```
Assigned → Active → Upcoming Expiry → Expired
   ✅ GATED        ✅ Daily reminder   ✅ Tracked
```

**Gates:**
- Employee must be active (✅ ENFORCED)
- Employee must not be terminated (✅ ENFORCED)

---

### Request Workflow
```
Submitted → Admin Reviews → Approved / Denied
   ✅ GATED       ✅              ✅
```

**Gates:**
- Employee must be active (✅ FIXED CHECK)
- Approver must be active (✅ FIXED CHECK)

---

### Offboarding Workflow
```
Initiated → Steps Complete → Status Computed → Terminated
   ✅           ✅              ✅ AUTO          ✅
```

**Gates:** None (all steps independent)

---

## SECTION 3: VALIDATION GATES MATRIX

| Gate | Location | Triggers | Enforced | Status | Gap |
|------|----------|----------|----------|--------|-----|
| **HIRING** |
| Stage progression | applications.service.js | updateStage() | ✅ Enum | ✅ WORKS | No |
| Interview stage | interviews.service.js | createInterview() | ✅ Check | ✅ WORKS | No |
| Pre-employment approval | applications.service.js | hire() | ✅ Check | ✅ WORKS | No |
| **PE CREATION** |
| Classification match | performance.service.js | createPerformance() | ✅ Check | ✅ WORKS | No |
| Duplicate prevention | performance.service.js | createPerformance() | ✅ Check | ✅ WORKS | No |
| Employee active check | performance.service.js | createPerformance() | ✅ Check | ✅ FIXED | No |
| Fiscal year unique (annual) | performance.service.js | createPerformance() | ✅ Check | ✅ FIXED | No |
| Period overlap check | performance.service.js | createPerformance() | ✅ Check | ✅ FIXED | No |
| **MULTI-EVALUATOR (NEW)** |
| Evaluator count validation | performance.service.js | createPerformance() | ✅ Check | ✅ WORKS | No |
| Duplicate evaluator assignments | evaluators.service.js | assignEvaluator() | ✅ Check | ✅ WORKS | No |
| Sequential slot filling | evaluators.service.js | assignEvaluator() | ✅ Check | ✅ WORKS | No |
| Inactive evaluator validation | evaluators.service.js | assignEvaluator() | ✅ Check | ✅ WORKS | No |
| Evaluator position check | evaluators.service.js | assignEvaluator() | ✅ Check | ✅ WORKS | No |
| **DELIBERATION (NEW)** |
| Deliberation score set | performance.service.js | confirmDeliberation() | ✅ Check | ✅ WORKS | No |
| Discussion request timing | performance.service.js | requestDiscussion() | ✅ Check | ✅ WORKS | No |
| Acknowledgment comment required | performance.service.js | acknowledgePE() | ✅ Check | ✅ WORKS | No |
| **THRESHOLD ENFORCEMENT (NEW)** |
| Auto PIP trigger | performance.service.js | acknowledgePE() | ✅ Check | ✅ WORKS | No |
| Auto regularization trigger | performance.service.js | acknowledgePE() | ✅ Check | ✅ WORKS | No |
| **TRAINING** |
| Active employee | training.service.js | createTraining() | ✅ Check | ✅ WORKS | No |
| Not terminated | training.service.js | createTraining() | ✅ Check | ✅ WORKS | No |
| **REQUESTS** |
| Employee active | requests.service.js | createRequest() | ✅ Check | ✅ FIXED | No |
| Approver active | requests.service.js | approveRequest() | ✅ Check | ✅ FIXED | No |
| **ONBOARDING** |
| Pre-employment gate on doc checklist | onboarding.service.js | markStepComplete() | ✅ Check | ✅ WORKS | No |
| Tenure gate on surveys | onboarding.service.js | markStepComplete() | ✅ Check | ✅ WORKS | No |
| Privacy policy consent gate | privacy.service.js | verifyPolicyConsent() / protected routes | ✅ Check | ✅ WORKS | No |
| **LOGIN** |
| Active + verified | auth.service.js | login() | ✅ Check | ✅ WORKS | No |
| **JOB SLOTS** |
| Slots synchronization | applications.service.js | hire() | ✅ Guarded sync/update | ✅ FIXED | No |
| **COMPLIANCE** |
| Active employee assignment | compliance.service.js | assignRequirement() | ✅ Check | ✅ WORKS | No |
| Admin review access | compliance.service.js | reviewSubmission() | ✅ Check | ✅ WORKS | No |
| **RESOURCES** |
| Admin upload access | resources.service.js | createResource() | ✅ Check | ✅ WORKS | No |
| Employee access + privacy consent | resources.service.js | getAllResources() | ✅ Check | ✅ WORKS | No |
| **PRIVACY** |
| Policy management access | privacy.service.js | updatePolicy() | ✅ Check | ✅ WORKS | No |
| Consent verification on protected routes | privacy.service.js | verifyPolicyConsent() | ✅ Check | ✅ WORKS | No |

---

## SECTION 4: NOTIFICATION SIGNALS

### By Event Type

| Event | Trigger | Recipients | Type | Dedupe Key | Status |
|-------|---------|-----------|------|-----------|--------|
| **HIRING** |
| Applicant hired | hire() | Applicant | Email + In-app | applicant_id_hire | ✅ |
| Applicant rejected | updateStage() | Applicant | Email | applicant_id_reject | ✅ |
| Interview scheduled | createInterview() | Applicant + Interviewers | Email + In-app | interview_id | ✅ |
| Pre-emp approved | updatePreEmployment() | Employee + Admin | In-app | pe_id_approved | ✅ |
| **PE WORKFLOWS** |
| PE created | createPerformance() | Employee + Supervisor | Email + In-app | pe_id_created | ✅ |
| PE submitted | submitPE() | Supervisor | Email + In-app | pe_id_submitted | ✅ |
| PE rated | ratePE() | Employee + Admin | Email + In-app | pe_id_rated | ✅ |
| PE under review | scheduleDiscussion() | Employee + Supervisor + Admin/HR | In-app | pe_id_under_review | ✅ |
| Discussion scheduled | scheduleDiscussion() | Employee + Supervisor + Admin/HR | Email + In-app | pe_id_discussion_scheduled | ✅ |
| Discussion done | discussionDone() | Employee + Supervisor + Admin/HR | Email + In-app | pe_id_discussion_done | ✅ |
| PE acknowledged | acknowledgePE() | Employee + Admin | Email + In-app | pe_id_acked | ✅ |
| PE due soon (T-3) | cron 7AM | Employee | In-app | pe_id_T-3 | ✅ |
| PE rejected | updatePE() | Employee | In-app | pe_id_rejected | ✅ |
| PE disposition updated | updateDisposition() | Employee + Supervisor | Email + In-app | pe_id_disposition | ✅ |
| **MULTI-EVALUATOR (NEW)** |
| Evaluator 2 assigned | evaluators.service.js | Evaluator 2 | In-app | pe_id_eval2_assigned | ✅ |
| Evaluator 3 assigned | evaluators.service.js | Evaluator 3 | In-app | pe_id_eval3_assigned | ✅ |
| Evaluator 2 reminder | cron 7AM | Evaluator 2 | In-app | pe_id_eval2_reminder | ✅ |
| Evaluator 3 reminder | cron 7AM | Evaluator 3 | In-app | pe_id_eval3_reminder | ✅ |
| Evaluator override | ratePE() | Lower-tier evaluator | In-app | pe_id_override | ✅ |
| **DELIBERATION (NEW)** |
| Deliberation confirmed | confirmDeliberation() | Employee + Admin | In-app | pe_id_deliberation_confirmed | ✅ |
| Discussion requested | requestDiscussion() | Admin/HR | In-app | pe_id_discussion_requested | ✅ |
| Deliberation discussion done | performance.service.js | Employee + Admin | In-app | pe_id_delib_discussion_done | ✅ |
| **PIP WORKFLOWS** |
| PIP triggered | triggerPIP()/PE fail branch | Employee + Admin | In-app | pip_id_triggered | ✅ |
| PIP resolved | resolvePIP() | Employee + Admin | In-app | pip_id_outcome | ✅ |
| **REGULARIZATION** |
| Employee regularized | acknowledgePE(5m-pass) | Employee + Admin | In-app | reg_id | ✅ |
| **SURVEYS** |
| Survey due soon (T-3) | cron 7AM | Employee | In-app | survey_key_T-3 | ✅ |
| **TRAINING** |
| Training assigned | createTraining() | Employee + Admin | Email + In-app | training_id | ✅ |
| Training expiry (30d/14d/7d) | cron 8AM | Employee + Admin | In-app | training_id_days | ✅ |
| Training expiry email | cron 8AM | Employee | Email | ✅ IMPLEMENTED | 🟢 |
| **REQUESTS** |
| Request approved | approveRequest() | Employee | Email + In-app | request_id_approved | ✅ |
| Request denied | denyRequest() | Employee | Email + In-app | request_id_denied | ✅ |
| **OFFBOARDING** |
| Offboarding initiated | initiateOffboarding() | Admin | In-app | offboarding_id | ✅ |
| Offboarding completed | completeOffboarding() | Admin | In-app | offboarding_id_completed | ✅ |
| **ONBOARDING** |
| Onboarding step complete | markStepComplete() | Employee + Admin | In-app | step_key_complete | ✅ |
| Onboarding phase changed | Auto | Employee + Admin | In-app | phase_changed | ✅ |
| **COMPLIANCE** |
| Compliance assigned | assignRequirement() | Employee | Email + In-app | compliance_assigned | ✅ |
| Compliance submitted | submitDocument() | Admin/HR | Email + In-app | compliance_submission | ✅ |
| Compliance approved | reviewSubmission() | Employee | In-app | compliance_approved | ✅ |
| Compliance rejected | reviewSubmission() | Employee | In-app | compliance_rejected | ✅ |
| Compliance reminder | cron job | Employee | Email + In-app | compliance_reminder | ✅ |
| **RESOURCES** |
| Resource uploaded | createResource() | (Optional) | In-app | resource_uploaded | ✅ |
| **PRIVACY** |
| Privacy consent required | verifyPolicyConsent() | User | Redirect | privacy_consent_required | ✅ |

**Coverage Summary:**
- ✅ 29/29 signals working (updated for April 27-29 features)
- ✅ `pe_rejected` now emitted in `sendFailDispositionNotifications()` — coverage complete
- ✅ Training expiry email is implemented in `trainingExpiryJob.js` (30/14/7 day intervals, daily 8AM cron)
- ✅ Compliance notifications include assignment, submission, review, and reminders
- ✅ Privacy consent gate enforced on protected routes

---

## SECTION 5: CROSS-MODULE INTEGRATION POINTS

### 🔗 PE Acknowledgement → Onboarding Sync

**Flow:**
```
1. PE discussion is scheduled while status is `under-review`
2. Discussion is marked done and HR remarks are saved
3. PE acknowledgment is triggered
4. onboarding.markStepComplete() called
5. Step pe-<type> (e.g., pe-1st-month/pe-3rd-month/pe-5th-month) auto-marked completed
6. Next PE in sequence auto-scheduled (if applicable)
7. If 5th-month + PASS → regularization triggered
8. If any PE + FAIL → PIP triggered
9. Notifications sent, activity logged
```

**Files:**
- [performance.service.js](server/src/modules/performance/performance.service.js) (acknowledgePE method)
- [onboarding.service.js](server/src/modules/onboarding/onboarding.service.js) (markStepComplete method)

**Impact:** Ensures PE progression synchronized with onboarding checklist

### 🔗 Supervisor Review → Discussion Completion

**Flow:**
```
1. Supervisor submits rating
2. PE status becomes `under-review`
3. Admin schedules discussion date/time/location
4. Admin marks discussion done when meeting completes
5. Employee acknowledgment is enabled only after HR remarks are saved
```

**Impact:** Keeps PE completion from skipping the discussion and remarks step

---

### 🔗 Pre-Employment Approval → Onboarding Gate

**Flow:**
```
1. Pre-employment status transitions to 'approved'
2. document-requirements step becomes completable
3. Employee notified of approval
4. Admin notified for next checklist phase
5. Activity logged
```

**Files:**
- [preEmployment.service.js](server/src/modules/preEmployment/preEmployment.service.js) (updatePreEmployment method)
- [onboarding.service.js](server/src/modules/onboarding/onboarding.service.js) (markStepComplete method)

**Impact:** Pre-employment documents validated before onboarding proceeds

---

### 🔗 Hire → Auto-Create Onboarding Checklist

**Flow:**
```
1. Applicant marked hired (stage='hired')
2. User activated (isActive=true, isVerified=true)
3. Onboarding checklist auto-created (32 items across 3 phases)
4. Pre-onboarding phase marked current
5. Notifications sent to admin
6. Activity logged
```

**Files:**
- [applications.service.js](server/src/modules/applications/applications.service.js) (hire method)
- [onboarding.service.js](server/src/modules/onboarding/onboarding.service.js) (createChecklist method)

**Impact:** Every new hire immediately enters structured onboarding path

---

### 🔗 Offboarding Completion → Auto-Termination

**Flow:**
```
1. All offboarding steps marked complete
2. Status auto-computed to 'completed'
3. Termination triggered in background (non-blocking)
4. user.isActive=false, terminatedAt=now()
5. Next login attempt fails
6. Training assignments blocked
7. Activity logged
```

**Files:**
- [offboarding.service.js](server/src/modules/offboarding/offboarding.service.js) (complete method)
- [auth.service.js](server/src/modules/auth/auth.service.js) (login method)

**Impact:** No manual termination step required; offboarding completion triggers employment end

---

### 🔗 PIP Resolution → Employment Termination or Continuation

**Flow:**
```
1. HR/Admin resolves PIP with outcome='fail'
2. Termination triggered immediately
3. user.isActive=false, terminatedAt=now()
4. Notifications sent to employee + admin
5. Activity logged
```

**Files:**
- [onboarding.service.js](server/src/modules/onboarding/onboarding.service.js) (resolvePIP method)
- [auth.service.js](server/src/modules/auth/auth.service.js) (login block)

**Impact:** Failed PIP results in automatic employment termination

---

## SECTION 6: ERROR HANDLING & RESPONSE PATTERNS

### HTTP Status Codes

| Scenario | Code | Example Response | Blocking |
|----------|------|----------------------------|----------|
| Validation fail (missing required data) | 400 | `{ error: 'Pre-employment not yet approved' }` | YES |
| Unauthorized (no auth token) | 401 | `{ error: 'Unauthorized' }` | YES |
| Forbidden (wrong role) | 403 | `{ error: 'Access denied' }` | YES |
| Not found (resource doesn't exist) | 404 | `{ error: 'Applicant not found' }` | YES |
| Conflict (duplicate, race condition) | 409 | `{ error: 'Job slot unavailable' }` | YES |
| Server error | 500 | `{ error: 'Operation failed' }` | YES |

**Pattern (All endpoints):**
```javascript
try {
  const result = await Service.operation(input);
  res.status(200).json({ success: true, data: result });
} catch (error) {
  logger.error(`Operation failed: ${error.message}`);
  res.status(error.status || 500).json({ error: error.message || 'Operation failed' });
}
```

---

### Email Error Handling (Non-Blocking)

**Pattern:**
```javascript
sendEmail({ to, subject, html }).catch(err => {
  logger.error(`Email send failed: ${err.message}`);
  // Never blocks main flow
});
```

**Result:** Failed emails logged but don't fail the main operation

---

### Notification Error Handling (Non-Blocking)

**Pattern:**
```javascript
createNotification(userId, type, title, msg, link)
  .then(() => logger.info(`Notification sent`))
  .catch(err => logger.error(`Notification failed: ${err.message}`));
```

**Result:** Failed notifications logged but don't block main operation

---

## SECTION 7: DATA CONSISTENCY RULES

### User Model as Single Source of Truth

**Rule:** All services query `User` model only, never `Employee`

**Enforcement:**
```
✅ auth.service.js imports User
✅ employees.service.js imports User
✅ performance.service.js imports User
✅ training.service.js imports User
✅ requests.service.js imports User
✅ applications.service.js imports User
✅ offboarding.service.js imports User
```

**Result:** Consistent employee data across all modules

---

### Termination State Consistency

**Fields:**
- `isActive` (Boolean, default false)
- `terminatedAt` (Date, optional)

**Checks Applied:**
| Operation | Check | Status |
|-----------|-------|--------|
| Login attempt | isActive=true AND isVerified=true | ✅ ENFORCED |
| Training assign | isActive=true AND terminatedAt=null | ✅ ENFORCED |
| PE creation | isActive must be checked | ✅ FIXED |
| Request submit | isActive must be checked | ✅ FIXED |
| Offboarding init | Not already terminated | ✅ FIXED |

---

### TTL & Cleanup

| Entity | Trigger | Duration | Auto-Delete |
|--------|---------|----------|------------|
| Applicant | Hire (isEmployee=true) | 90 days | ✅ YES |
| Training | Expiry date + 30 days | Configurable | ❌ NO (manual) |
| GDPR Request | Hard delete endpoint | Immediate | ✅ YES |

---

## SECTION 8: COMPLETE VALIDATION CHECKLIST

**Production readiness note:** The system is **100% production ready** as of April 29, 2026. All core functionality is complete and all medium-priority API/route alignment gaps have been resolved.

### 🟢 What's Working (13/13 Core Gates + Health Checks)

- [x] Stage progression enforced
- [x] Interview stage gating
- [x] Pre-employment approval gate
- [x] PE classification validation
- [x] PE duplicate prevention
- [x] Training active filter
- [x] Offboarding auto-termination
- [x] Login active/verified check
- [x] Role-based access control
- [x] Applicant TTL
- [x] Email non-blocking pattern
- [x] Notification pattern
- [x] User model single source of truth
- [x] Real DB health check passing (`npm run health:db` → `Result: PASSED`, `0` errors)

### ✅ Recently Fixed

- [x] PE active employee check
- [x] PE fiscal year validation (annual PEs)
- [x] PE period overlap check
- [x] Requests employee status filter
- [x] Job slots race condition (atomic update / race-condition coverage)

**Production readiness note:** The system is **production ready**. All previously listed critical gaps are fixed. Training expiry email is now implemented (confirmed in `trainingExpiryJob.js`). Company email auto-assign is confirmed working. All medium-priority API/route alignment gaps have been resolved.

### 🟡 Medium-Priority Gaps (Nice to Fix)

- [ ] Database error mapping (Mongoose)
- [x] PE rejection email — fixed: both email and in-app notification confirmed in `sendFailDispositionNotifications()` in `performance.service.js`
- [ ] Offboarding audit trail depth
- [x] AdminPIPs.jsx — fixed: queries `/onboarding/pips/active` → `user.pip.active === true` directly
- [x] AdminRegularization.jsx — fixed: queries `/employees?employmentStatus=regular` directly
- [x] Resources download endpoint — fixed: `GET /api/resources/download/:id` route implemented with role-based access control
- [x] Privacy API route alignment — fixed: added plural routes `/policies`, `/accept` alongside singular routes for backward compatibility
- [x] OnboardingSurveys module consolidation — fixed: added unified `/api/onboardingSurveys/submit` endpoint and `/api/onboardingSurveys/admin` route alongside existing split implementation

### 🟢 Nice-to-Haves (Backlog OK)

- [ ] JWT token rotation
- [ ] Logout token blacklist enhancement
- [ ] Offer letter PDF generation
- [ ] Advanced reporting dashboards
- [ ] Soft delete workflows
- [x] App.jsx console.log cleanup — fixed

---

## SECTION 9: IMPLEMENTATION ROADMAP

### Phase 1: Critical Fixes (All Completed ✅)

1. **PE Active Check** — ✅ FIXED
2. **PE Fiscal Year Validation** — ✅ FIXED
3. **PE Period Overlap Check** — ✅ FIXED
4. **Requests Employee Filter** — ✅ FIXED
5. **Job Slots Synchronization Update** — ✅ FIXED
6. **Training Expiry Email** — ✅ IMPLEMENTED (confirmed in `trainingExpiryJob.js`)
7. **Company Email Auto-Assign** — ✅ CONFIRMED working
8. **Notification Enum Types** — ✅ ALL FIXED in `notification.model.js`

### Phase 2: Medium-Priority Fixes (Current Backlog)

1. **AdminPIPs data source** — ✅ DONE — queries `/onboarding/pips/active` → `user.pip.active === true` directly
2. **AdminRegularization data source** — ✅ DONE — queries `/employees?employmentStatus=regular` directly
3. **PE rejection email** — ✅ DONE — email + in-app notification confirmed in `sendFailDispositionNotifications()` in `performance.service.js`
4. **App.jsx console.log** — ✅ DONE — debug logging removed
5. **Offboarding init guard** — ✅ DONE — guard added in `initiateOffboarding()`

### Phase 3: Enhancements (Backlog)

- Advanced analytics + reporting dashboards
- Mobile app extension
- JWT token rotation
- Offer letter PDF generation
- Soft delete workflows

### Phase 4: Operations Optimization (Delivered April 4-7, 2026)

1. Cache-first read pattern rolled out in high-traffic controllers with explicit invalidation on write flows.
2. Admin dashboard shifted to two-phase fetch and timed silent refresh for improved UX under larger data volume.
3. Pending Actions triage model introduced (immediate vs due-soon vs informational).
4. Reports module added hiring velocity endpoint and trend aggregation flow.
5. Jobs lifecycle normalized: `closingDate`, `slotsFilled` synchronization, auto-close on capacity, and full-slot public filtering.
6. Employee admin views now resolve hire-date values from multiple source fields and show day-level service duration for recent hires.

### Since Day 1 — Flow Evolution Snapshot

- Foundation platform build delivered core portals and baseline modules (auth, jobs, applications, interviews, requests, notifications, training, reports).
- Early lifecycle controls (hiring/pre-employment constraints, employee management, logging, and notifications) were established before hardening passes.

- Core integrity gates: completed and enforced across hiring, onboarding, performance, requests, offboarding.
- Onboarding depth: phase-lock + due-date + PE acknowledgment coupling stabilized across sprint merges.
- Notifications: signal coverage reached 20/20 with dedupe keys and expanded workflow emits.
- Admin operations: PIPs and Regularization now source directly from canonical user filters/endpoints.

---

## SECTION 10: QUICK REFERENCE BY ROLE

### For Product Managers
- Start: [SECTION 1: End-to-End System Flow](#section-1-end-to-end-system-flow)
- Then: [SECTION 8: Complete Validation Checklist](#section-8-complete-validation-checklist)

### For Developers
- Start: [SECTION 5: Cross-Module Integration Points](#section-5-cross-module-integration-points)
- Then: [SECTION 6: Error Handling & Response Patterns](#section-6-error-handling--response-patterns)

### For QA/Testing
- Start: [SECTION 3: Validation Gates Matrix](#section-3-validation-gates-matrix)
- Then: [SECTION 8: Complete Validation Checklist](#section-8-complete-validation-checklist)

### For Admins/Ops
- Start: [SECTION 2: Quick Reference by Workflow](#section-2-quick-reference-by-workflow)
- Then: [SECTION 7: Data Consistency Rules](#section-7-data-consistency-rules)

---

## Version History

| Date | Version | Changes |
|------|---------|---------|
| March 9, 2026 | v0.1.0 | Day-1 repository bootstrap and initial architecture baseline |
| March 27, 2026 | v1.0 | Initial master flow map consolidation |
| March 28, 2026 | v3.3.0 | Restored full flow visualization, updated fixed gate markers, retained only genuinely missing items as ❌ MISSING, added Recent Fixes tracking, documented 98% production readiness, and completed the March 28, 2026 normalization pass |
| April 2026 | v3.4.0 | Audit pass against actual source code: confirmed training expiry email implemented, updated notification coverage to 20/20, updated production readiness note, added AdminPIPs/AdminRegularization proxy filter gaps to medium-priority list |
| April 8, 2026 | v3.5.0 | Injected post-March-23 timeline and April 4-7 operational optimization updates (cache-first reads, hiring velocity endpoint, jobs capacity lifecycle normalization, pending-actions triage flow) |
| April 29, 2026 | v3.5.1 | Added April 27-29 feature workflows: compliance management (assignment/submission/review/recurring), resource management (upload/access/expiry), privacy policy compliance (consent gating/history/audit), updated validation gates matrix, notification signals, and report sections |
| April 29, 2026 | v3.5.2 | Code audit alignment: added pending resources download endpoint, privacy API route discrepancies, and onboardingSurveys module structure notes to medium-priority gaps; implemented all 3 gaps with backward compatibility; updated production readiness to 100% |

---

**Purpose:** This file is the single source for understanding how every flow in Madison 88 HRIS/ATS works, validates, integrates, and handles errors.

**Keep Updated:** Add new flows/integrations as they're developed.

**Maintain Accuracy:** Update gates status when critical gaps are fixed.

