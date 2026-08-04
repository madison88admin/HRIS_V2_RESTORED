# Madison 88 — Evaluator Workflow

**Purpose:** Comprehensive guide for the multi-evaluator performance evaluation system, including assignment management, rating workflow, and deliberation phase.

**Last Updated:** July 27, 2026 | **Implementation Date:** June 18-20, 2026
**Status:** ✅ Production-Ready

---

## Overview

The multi-evaluator PE system enables organizations to involve multiple evaluators (1-3) in the performance evaluation process, with hierarchical score override capabilities and a deliberation phase for final management review.

**Key Features:**
- Configurable evaluator count (1-3 evaluators) during PE creation
- Slot-based assignment system with sequential filling enforcement
- Hierarchical score override with mandatory comment requirements
- Deliberation phase for HR/Admin review and score confirmation/override
- Automated reminder system for evaluator2/3 assignments
- Real-time assignment tracking and stale assignment detection
- Draft persistence system with auto-save (2000ms debounce) for rating stages
- SLA monitoring system with hourly compliance checks
- Evaluator reassignment with password confirmation (July 2026)
- Leadership factor in PE evaluation scores (July 2026)
- Enhanced acknowledgment workflow with Employee & Acknowledgment Comment sections (July 2026)

---

## Evaluator Assignment Workflow

### Slot-Based System

The evaluator assignment system uses a slot-based approach with three slots:

| Slot | Evaluator Role | Sequential Requirement | Status |
|------|---------------|------------------------|--------|
| Slot 1 | Primary Evaluator | Required (must be filled first) | evaluator1Id |
| Slot 2 | Secondary Evaluator | Optional (Slot 1 must be filled) | evaluator2Id |
| Slot 3 | Tertiary Evaluator | Optional (Slot 2 must be filled) | evaluator3Id |

### Assignment Rules

**Sequential Filling:**
- Slot 1 must be filled before Slot 2 can be assigned
- Slot 2 must be filled before Slot 3 can be assigned
- Attempting to assign to a higher slot without filling lower slots returns HTTP 400

**Evaluator Eligibility:**
- Evaluator must have position: Supervisor, Manager, or Admin
- Evaluator must be active (`isActive: true`)
- Evaluator cannot be the evaluatee (self-assignment blocked)
- Evaluator cannot be assigned to the same slot for the same PE

**Stale Assignment Detection:**
- Assignment is considered stale if the evaluator becomes inactive after assignment
- Stale assignments are flagged in AdminEvaluatorAssignments dashboard
- PE creation is blocked if any assigned evaluator is inactive

### Assignment Management

**Admin Interface:** `AdminEvaluatorAssignments.jsx`

**Key Features:**
- Evaluator pool management (add/remove employees from evaluator pool)
- Slot-based assignment UI with sequential enforcement
- Real-time metrics: assignment completion, stale assignments, completion rates
- Automatic cleanup of evaluator pool when employees become inactive

**API Endpoints:**
- `POST /api/evaluators/assign` — Assign evaluator to slot
- `DELETE /api/evaluators/assign/:peId/:slot` — Remove evaluator assignment
- `GET /api/evaluators/pool` — Get evaluator pool
- `POST /api/evaluators/pool` — Add employee to evaluator pool
- `DELETE /api/evaluators/pool/:userId` — Remove employee from evaluator pool

---

## Multi-Evaluator Rating Workflow

### Status Flow

```
Self-Rating → Evaluator 1 Rating → [Optional] Evaluator 2 Review → [Optional] Evaluator 3 Review → Under-Review → Deliberation → Acknowledged
```

### Phase 1: Self-Rating

**Who:** Employee (evaluatee)

**Actions:**
1. Employee submits self-assessment with factor scores and comments
2. PE status transitions to `evaluator1-rating`
3. Evaluator 1 receives notification

**UI:** `EmployeePerformance.jsx`

### Phase 2: Evaluator 1 Rating

**Who:** Evaluator 1 (Primary)

**Actions:**
1. Evaluator 1 views PE from Assigned Evaluations section
2. Rates all factors with scores and comments
3. Draft auto-saves every 2 seconds (debounced) while editing
4. Submits rating (draft flushed before submission)
5. PE status transitions:
   - If `evaluatorCount === 1`: `under-review`
   - If `evaluatorCount >= 2`: `evaluator2-review`

**UI:** `AdminPerformance.jsx` (Evaluator 1 rating panel)

**SLA Monitoring:**
- SLA timer starts when PE enters `evaluator1-rating` status
- Timeframe: 72 hours for supervisor rating
- Warning notification at 75% of timeframe (54 hours)
- Breach notification when timeframe exceeded
- SLA calculations skip weekends

### Phase 3: Evaluator 2 Rating (Optional)

**Who:** Evaluator 2 (Secondary)

**Trigger:** Only if `evaluatorCount >= 2`

**Actions:**
1. Evaluator 2 views PE from Assigned Evaluations section
2. Rates all factors with scores and comments
3. Can override Evaluator 1's scores with mandatory 10+ char comments
4. Draft auto-saves every 2 seconds (debounced) while editing
5. Submits rating (draft flushed before submission)
6. PE status transitions:
   - If `evaluatorCount === 2`: `under-review`
   - If `evaluatorCount >= 3`: `evaluator3-review`

**UI:** `Evaluator2RatingPanel.jsx`

**SLA Monitoring:**
- SLA timer starts when PE enters `evaluator2-review` status
- Timeframe: 48 hours for evaluator 2 rating
- Warning notification at 75% of timeframe (36 hours)
- Breach notification when timeframe exceeded
- SLA calculations skip weekends

**Override Rules:**
- Higher-tier evaluators can override lower-tier scores
- Override requires mandatory comment (minimum 10 characters)
- Override comment is logged in activity history

### Phase 4: Evaluator 3 Rating (Optional)

**Who:** Evaluator 3 (Tertiary)

**Trigger:** Only if `evaluatorCount >= 3`

**Actions:**
1. Evaluator 3 views PE from Assigned Evaluations section
2. Rates all factors with scores and comments
3. Can override Evaluator 1/2's scores with mandatory 10+ char comments
4. Draft auto-saves every 2 seconds (debounced) while editing
5. Submits rating (draft flushed before submission)
6. PE status transitions to `under-review`

**UI:** `Evaluator3RatingPanel.jsx`

**SLA Monitoring:**
- SLA timer starts when PE enters `evaluator3-review` status
- Timeframe: 48 hours for evaluator 3 rating
- Warning notification at 75% of timeframe (36 hours)
- Breach notification when timeframe exceeded
- SLA calculations skip weekends

**Override Rules:**
- Evaluator 3 can override Evaluator 1 and Evaluator 2 scores
- Override requires mandatory comment (minimum 10 characters)
- Override comment is logged in activity history

### Phase 5: Score Calculation

**Hierarchical Fallback Logic:**

The final score is calculated using hierarchical fallback:

```
if evaluator3Scores exists:
    use evaluator3Scores
else if evaluator2Scores exists:
    use evaluator2Scores
else:
    use evaluator1Scores
```

**Implementation:** `performance.service.js` → `calculateFinalScore()`

---

## Deliberation Phase

### Purpose

The deliberation phase allows HR/Admin to review all evaluator scores and either:
- **Agree** with the final score (no change)
- **Override** the final score with a deliberation score

### Deliberation Workflow

**Who:** HR/Admin

**Actions:**
1. HR/Admin opens PE in deliberation status
2. Reviews score comparison table (side-by-side comparison of all evaluator scores)
3. Chooses to Agree or Override:
   - **Agree:** No score change; deliberationScore remains null
   - **Override:** Set deliberationScore with mandatory comment
4. Confirms deliberation
5. PE status transitions to `deliberation`
6. Employee receives notification of deliberation completion

**UI:** `DeliberationSection.jsx`, `ScoreComparisonTable.jsx`

**API Endpoints:**
- `POST /api/performance/:id/deliberation` — Confirm deliberation
- `POST /api/performance/:id/request-discussion` — Request discussion (employee)

### Visibility Rules

**Employee Visibility:**
- Employee can view scores when `deliberationScore != null` (HR has confirmed/overridden)
- PDF download enabled when `deliberationScore != null`
- Section A shows 2-column layout (Self | Deliberation Score) when acknowledged

**Discussion Request:**
- "Request Deliberation Discussion" button only visible if `deliberationScore != null`
- Employee can request discussion only after HR confirms deliberation

### Discussion Request (Optional)

**Who:** Employee

**Trigger:** Only if HR overrides score (sets deliberationScore)

**Actions:**
1. Employee clicks "Request Deliberation Discussion"
2. Adds reason for discussion
3. Submits request
4. HR/Admin receives notification
5. `discussionRequestedAt` timestamp set

**UI:** `EmployeePerformance.jsx` (Discussion request modal)

### Discussion Completion

**Who:** HR/Admin

**Actions:**
1. HR/Admin marks deliberation discussion done
2. `discussionDiscussionDoneAt` timestamp set
3. Employee receives notification
4. Employee can now acknowledge the PE

**API Endpoint:**
- `POST /api/performance/:id/deliberation/discussion-done` — Mark discussion done

---

## Acknowledgment Phase

### Employee Acknowledgment

**Who:** Employee

**Actions:**
1. Employee clicks Acknowledge button
2. Adds required acknowledgment comment (mandatory) - Section H in modal
3. Submits acknowledgment
4. PE status transitions to `acknowledged`
5. Threshold automatically calculated
6. Disposition auto-triggered (PIP/regularization)

**Acknowledgment Enhancements (July 2026):**
- Employee acknowledgment comment required for completion
- Section H: "Acknowledge Your Evaluation? — Your Comments" in modal
- Acknowledgment comment persists for Contractual/Fixed Term employees
- Acknowledgment comment displayed in PDF export
- Non-regular employees need explicit acknowledgment to complete workflow

**UI:** `EmployeePerformance.jsx` (Acknowledgment modal)

**API Endpoint:**
- `POST /api/performance/:id/acknowledge` — Acknowledge PE

### Threshold Enforcement

**Automatic Calculation:**

On acknowledgment, the system automatically:
1. Calculates threshold based on classification and evaluation type
2. Determines disposition:
   - **Pass:** Next PE scheduled (or regularization if 5th-month)
   - **Fail:** PIP automatically triggered
   - **Regularize:** Employee regularized automatically

**Implementation:** `performance.service.js` → `deriveThresholdResult()`

**Updated Scoring Thresholds (June 30, 2026):**
- S grade: >=100 (exact 100 points, was >=98)
- A+ grade: 95-99 points (was 95-97)
- Other grades unchanged

---

## Automated Reminders

### Reminder Job

**File:** `performanceReminderJob.js`
**Schedule:** Daily at 7:00 AM

**Reminder Types:**

| Reminder | Trigger | Recipients | Dedupe Key |
|----------|---------|------------|------------|
| Evaluator 2 Reminder | Daily check for pending Evaluator 2 ratings | Evaluator 2 | pe_id_eval2_reminder |
| Evaluator 3 Reminder | Daily check for pending Evaluator 3 ratings | Evaluator 3 | pe_id_eval3_reminder |

**Reminder Logic:**
- Checks for PEs in `evaluator2-review` or `evaluator3-review` status
- Sends in-app notification to assigned evaluator
- Uses event key deduplication to prevent duplicate reminders

---

## Notification Signals

### Multi-Evaluator Notifications

| Event | Trigger | Recipients | Type | Dedupe Key |
|-------|---------|-----------|------|-----------|
| Evaluator 2 assigned | assignEvaluator() | Evaluator 2 | In-app | pe_id_eval2_assigned |
| Evaluator 3 assigned | assignEvaluator() | Evaluator 3 | In-app | pe_id_eval3_assigned |
| Evaluator override | ratePE() | Lower-tier evaluator | In-app | pe_id_override |

### Deliberation Notifications

| Event | Trigger | Recipients | Type | Dedupe Key |
|-------|---------|-----------|------|-----------|
| Deliberation confirmed | confirmDeliberation() | Employee + Admin | In-app | pe_id_deliberation_confirmed |
| Discussion requested | requestDiscussion() | Admin/HR | In-app | pe_id_discussion_requested |
| Deliberation discussion done | performance.service.js | Employee + Admin | In-app | pe_id_delib_discussion_done |

---

## UI Components

### Admin Components

**AdminEvaluatorAssignments.jsx**
- Slot-based assignment management
- Evaluator pool management
- Real-time metrics dashboard
- Stale assignment detection

**AdminPerformance.jsx**
- Evaluator rating panels (Evaluator 1, 2, 3)
- Deliberation section
- Score comparison table
- Discussion management

### Employee Components

**EmployeePerformance.jsx**
- Self-rating interface
- Deliberation score display
- Discussion request modal
- Acknowledgment modal

**Evaluator2RatingPanel.jsx**
- Evaluator 2 rating interface
- Override support with mandatory comments
- Score comparison with Evaluator 1

**Evaluator3RatingPanel.jsx**
- Evaluator 3 rating interface
- Override support with mandatory comments
- Score comparison with Evaluator 1 and Evaluator 2

**DeliberationSection.jsx**
- HR/Admin deliberation interface
- Score comparison table
- Agree/Override options

**ScoreComparisonTable.jsx**
- Side-by-side score comparison
- Factor-level score display
- Override history

---

## Backend Modules

### Evaluator Module

**Location:** `server/src/modules/evaluators/`

**Files:**
- `evaluator.controller.js` — Request handlers
- `evaluator.service.js` — Business logic
- `evaluator.routes.js` — Route definitions

**Key Functions:**
- `assignEvaluator()` — Assign evaluator to slot with validation
- `removeEvaluatorAssignment()` — Remove evaluator assignment
- `getEvaluatorPool()` — Get evaluator pool
- `addToEvaluatorPool()` — Add employee to evaluator pool
- `removeFromEvaluatorPool()` — Remove employee from evaluator pool

### Performance Module Integration

**Location:** `server/src/modules/performance/`

**Modified Files:**
- `performance.service.js` — Multi-evaluator logic, score calculation
- `performance.model.js` — Schema changes for multi-evaluator
- `performance.controller.js` — Deliberation endpoints

**Schema Changes:**
- `evaluator1Id` — Primary evaluator ID
- `evaluator2Id` — Secondary evaluator ID
- `evaluator3Id` — Tertiary evaluator ID
- `evaluatorCount` — Total evaluator count (1-3)
- `evaluator2Scores` — Evaluator 2 factor scores
- `evaluator3Scores` — Evaluator 3 factor scores
- `deliberationScore` — HR/Admin deliberation score
- `deliberationConfirmedAt` — Deliberation confirmation timestamp
- `deliberationAcknowledgedAt` — Deliberation acknowledgment timestamp
- `deliberationDiscussionRequestedAt` — Discussion request timestamp
- `deliberationDiscussionDoneAt` — Discussion completion timestamp

---

## Validation Gates

### Evaluator Assignment Gates

| Gate | Location | Triggers | Enforced |
|------|----------|----------|----------|
| Sequential slot filling | evaluator.service.js | assignEvaluator() | ✅ Check |
| Evaluator position check | evaluator.service.js | assignEvaluator() | ✅ Check |
| Inactive evaluator validation | evaluator.service.js | assignEvaluator() | ✅ Check |
| Self-assignment prevention | evaluator.service.js | assignEvaluator() | ✅ Check |
| Duplicate assignment prevention | evaluator.service.js | assignEvaluator() | ✅ Check |

### Rating Gates

| Gate | Location | Triggers | Enforced |
|------|----------|----------|----------|
| Override comment required | performance.service.js | ratePE() | ✅ Check |
| Sequential status transitions | performance.service.js | ratePE() | ✅ Check |

### Deliberation Gates

| Gate | Location | Triggers | Enforced |
|------|----------|----------|----------|
| Deliberation score set | performance.service.js | confirmDeliberation() | ✅ Check |
| Discussion request timing | performance.service.js | requestDiscussion() | ✅ Check |
| Acknowledgment comment required | performance.service.js | acknowledgePE() | ✅ Check |

---

## Error Handling

### Common Error Scenarios

**Assignment Errors:**
- HTTP 400: "Slot 2 cannot be assigned before Slot 1 is filled"
- HTTP 400: "Evaluator must have position: Supervisor, Manager, or Admin"
- HTTP 400: "Evaluator is inactive and cannot be assigned"
- HTTP 400: "Cannot assign self as evaluator"

**Rating Errors:**
- HTTP 400: "Override comment must be at least 10 characters"
- HTTP 400: "Evaluator not authorized to rate this PE"

**Deliberation Errors:**
- HTTP 400: "Discussion can only be requested after deliberation score is set"
- HTTP 400: "Acknowledgment comment is required"

---

## Testing & Verification

### Manual Testing Checklist

**Assignment Testing:**
- [ ] Assign Evaluator 1 to Slot 1
- [ ] Attempt to assign Evaluator 2 before Slot 1 (should fail)
- [ ] Assign Evaluator 2 to Slot 2 after Slot 1 filled
- [ ] Attempt to assign Evaluator 3 before Slot 2 (should fail)
- [ ] Assign Evaluator 3 to Slot 3 after Slot 2 filled
- [ ] Attempt to assign inactive evaluator (should fail)
- [ ] Attempt self-assignment (should fail)

**Rating Testing:**
- [ ] Evaluator 1 submits rating
- [ ] Evaluator 2 overrides without comment (should fail)
- [ ] Evaluator 2 overrides with 10+ char comment (should succeed)
- [ ] Evaluator 3 overrides without comment (should fail)
- [ ] Evaluator 3 overrides with 10+ char comment (should succeed)

**Deliberation Testing:**
- [ ] HR confirms deliberation (Agree)
- [ ] Employee requests discussion before HR confirms (should fail)
- [ ] HR overrides score with deliberationScore
- [ ] Employee requests discussion after HR confirms (should succeed)
- [ ] Employee acknowledges without comment (should fail)
- [ ] Employee acknowledges with comment (should succeed)

**Threshold Testing:**
- [ ] Acknowledgment triggers PIP on fail
- [ ] Acknowledgment triggers regularization on 5th-month pass
- [ ] S grade threshold: >=100
- [ ] A+ grade range: 95-99

---

## Integration Points

### Onboarding Integration

The multi-evaluator PE system integrates with the onboarding workflow:
- PE checklist items auto-marked on acknowledgment
- PIP/regularization auto-triggered based on threshold
- Notifications sent to employee and admin

### Notification Integration

Multi-evaluator and deliberation events trigger notifications:
- Evaluator assignment notifications
- Deliberation confirmation notifications
- Discussion request notifications
- Acknowledgment notifications

---

## Future Enhancements

**Potential Improvements:**
- Evaluator performance metrics and analytics
- Historical evaluator rating patterns
- Evaluator calibration sessions
- Advanced override approval workflows
- Evaluator feedback collection

---

*Last updated: July 2, 2026 — Multi-Evaluator PE System Documentation*
