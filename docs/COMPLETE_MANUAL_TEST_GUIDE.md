# Complete Manual Testing Guide: Performance Evaluation Module (Tasks 1-14)

## Overview
This guide covers comprehensive manual testing for all 14 tasks of the Performance Evaluation Module Enhancement, from data model through frontend implementation.

---

# SECTION 1: BACKEND VERIFICATION (Tasks 1-12)

## TASK 1: Data Model & Migration

### Task 1.1: Mongoose Model Extensions
**What was done:** Extended performanceEvaluation model with multi-evaluator fields

**How to verify in MongoDB:**
1. Open MongoDB Compass or mongo shell
2. Connect to your database
3. Find one PE document:
```javascript
db.performanceevaluations.findOne()
```

**Expected fields to see:**
- ✓ `evaluator1Id` (previously `evaluatorId`)
- ✓ `evaluator2Id` (new)
- ✓ `evaluator3Id` (new)
- ✓ `evaluatorCount` (1, 2, or 3)
- ✓ `evaluator2Scores` (sub-document with factor scores)
- ✓ `evaluator3Scores` (sub-document with factor scores)
- ✓ `evaluator2FactorComments` (object with factor keys)
- ✓ `evaluator3FactorComments` (object with factor keys)
- ✓ `deliberationScore` (number or null)
- ✓ `deliberationConfirmedAt` (Date or null)
- ✓ `deliberationConfirmedBy` (ObjectId or null)
- ✓ `evaluator2RatedAt`, `evaluator2RatedBy` (audit fields)
- ✓ `evaluator3RatedAt`, `evaluator3RatedBy` (audit fields)
- ✓ `underReviewAt`, `completedAt` (audit fields)
- ✓ `discussionRequestedAt` (Date or null)
- ✓ Status enum includes: `evaluator2-review`, `evaluator3-review`, `deliberation`

### Task 1.2 & 1.3: Migration Script
**What was done:** Migration script to copy `evaluatorId` → `evaluator1Id`

**How to verify:**
1. Check if old PEs exist with `evaluatorId`:
```javascript
db.performanceevaluations.findOne({evaluatorId: {$exists: true}})
```
**Expected:** Should return null (no old-style PEs exist)

2. Check new PEs have `evaluator1Id`:
```javascript
db.performanceevaluations.findOne({evaluator1Id: {$exists: true}})
```
**Expected:** Should return a PE document with `evaluator1Id` set

---

## TASK 2: Status Flow Engine

### Task 2.1-2.4: Status Transitions
**What was done:** Implemented `resolveNextStatus()` and `assertValidTransition()` functions

**How to verify through API:**
1. Create a PE and watch status progression
2. Check that statuses flow in correct order:
   - Single evaluator: `self-rating` → `supervisor-rating` → `under-review` → `acknowledged` → `deliberation` → `completed`
   - Two evaluators: + `evaluator2-review` between `supervisor-rating` and `under-review`
   - Three evaluators: + `evaluator3-review` after `evaluator2-review`

3. Test invalid transitions:
   - Try to jump statuses (should fail with 409)
   - Try to go backwards (should fail with 409)
   - Try to transition terminal status (should fail with 409)

---

## TASK 3: Score Computation

### Task 3.1-3.4: Score Fallback Logic
**What was done:** Implemented `computeScoreWithFallback()` for multi-evaluator hierarchy

**How to verify:**
1. Create a 3-evaluator PE
2. Submit scores from Evaluator 2 (partial override)
3. Submit scores from Evaluator 3 (partial override)
4. Check that final scores use fallback:
   - Evaluator 3 score if set
   - Otherwise Evaluator 2 score
   - Otherwise Evaluator 1 score

**In database:**
```javascript
db.performanceevaluations.findOne({_id: ObjectId("...")}).evaluator3Scores
```
Should see only overridden factors, others should be null/undefined

---

## TASK 4: Date Formatting Utilities

### Task 4.1-4.4: Date Format Output
**What was done:** Created `formatDate()` and `formatDateTime()` utilities

**How to verify:**
1. Check server utility at: `server/src/utils/formatDate.js`
2. Check client utility at: `client/src/utils/formatDate.js`

**Expected format examples:**
- `formatDate(new Date('2026-06-15'))` → `"Jun-15-2026"`
- `formatDate(new Date('2026-06-05'))` → `"Jun-05-2026"` (zero-padded day)
- `formatDateTime(new Date('2026-06-15T14:30:00'))` → `"Jun-15-2026 at 2:30 PM"`

---

## TASK 5: Checkpoint - Utility Tests
**Status:** ✓ Pure utility tests should pass
Check: `npm test` in server directory for utility tests

---

## TASK 6: Service Layer Functions

### Task 6.1: createPerformanceEvaluation
**What was done:** Updated to accept evaluator1Id, evaluator2Id, evaluator3Id, evaluatorCount

**How to verify via API:**
```bash
POST /api/performance
Authorization: Bearer <admin-token>
Content-Type: application/json

{
  "employeeId": "6xxx",
  "evaluator1Id": "6yyy",
  "evaluator2Id": "6zzz",
  "evaluator3Id": "6www",
  "evaluatorCount": 3,
  "evaluationType": "annual",
  "evaluationPeriod": {
    "periodFrom": "2026-01-01",
    "periodTo": "2026-12-31"
  }
}
```

**Expected response:** 201 with PE document containing all three evaluator IDs

**Error cases to test:**
- Missing `evaluator1Id`: 400
- Duplicate evaluator IDs: 400
- Invalid position titles for E2/E3: 400
- `evaluatorCount` mismatch: 400

### Task 6.2: submitEvaluator2Rating
**What was done:** Evaluator 2 can override E1 scores with comment validation

**How to verify:**
1. Create 2-evaluator PE, move to `evaluator2-review` status
2. Submit as E2:
```bash
PATCH /api/performance/{id}/evaluator2-rating
Authorization: Bearer <evaluator2-token>

{
  "evaluator2Scores": {
    "factor1": 4,
    "factor3": 5
  },
  "evaluator2FactorComments": {
    "factor1": "Better performance observed",
    "factor3": "Exceeds expectations"
  }
}
```

**Expected:**
- ✓ 200 response with updated PE
- ✓ Status changes to `under-review` (2-evaluator) or `evaluator3-review` (3-evaluator)
- ✓ `evaluator2RatedAt` and `evaluator2RatedBy` timestamps set
- ✓ Notifications sent to E1 and HR

**Error cases:**
- Comments < 10 chars for changed factor: 400
- Score outside 0-100 range: 400
- Wrong PE status: 409
- Wrong user (not E2): 403

### Task 6.3: submitEvaluator3Rating
**Similar to 6.2 but:**
- ✓ Transitions to `under-review`
- ✓ Notifies both E1 and E2
- ✓ Comments required for changes from E2 scores

### Task 6.5: acknowledgePE
**What was done:** Employee acknowledges evaluation, auto-advances to `deliberation`

**How to verify:**
1. PE in `under-review` status
2. Employee calls:
```bash
PATCH /api/performance/{id}/acknowledge
Authorization: Bearer <employee-token>
```

**Expected:**
- ✓ 200 response
- ✓ Status changes to `deliberation`
- ✓ `acknowledgedAt` and `acknowledgedBy` timestamps set
- ✓ `deliberationStartedAt` set

**Error cases:**
- Wrong user (not employee): 403
- Wrong status: 409
- Already acknowledged/completed: 409

### Task 6.6: confirmDeliberation
**What was done:** HR confirms deliberation score, transitions to `completed`

**How to verify:**
1. PE in `deliberation` status
2. HR calls:
```bash
PATCH /api/performance/{id}/deliberation
Authorization: Bearer <hr-token>

{
  "deliberationScore": 88
}
```

**Expected:**
- ✓ 200 response
- ✓ Status changes to `completed`
- ✓ `deliberationScore` set to 88
- ✓ `deliberationConfirmedAt` and `deliberationConfirmedBy` set
- ✓ `completedAt` set
- ✓ Employee notified IF score differs from evaluated total

**Error cases:**
- Score outside 0-100: 400
- Wrong status: 409
- Already completed: 409

### Task 6.8: requestDiscussion
**What was done:** Employee requests discussion independently

**How to verify:**
```bash
PATCH /api/performance/{id}/request-discussion
Authorization: Bearer <employee-token>
```

**Expected:**
- ✓ 200 response
- ✓ `discussionRequestedAt` timestamp set
- ✓ PE status unchanged
- ✓ HR/Managers notified
- ✓ Idempotent (can call multiple times, no error)

---

## TASK 7: API Routes & Middleware

### Task 7.1: requireEvaluatorAccess Middleware
**How to verify:**
1. Try to access E2 route as E1: 403 Forbidden
2. Try to access E2 route as E2: Success
3. Try to access E2 route as HR Admin: Success

Test endpoints:
- `PATCH /api/performance/{id}/evaluator2-rating` (requires E2)
- `PATCH /api/performance/{id}/evaluator3-rating` (requires E3)

### Task 7.3: requireDiscussionRole Middleware
**How to verify:**
1. Try to schedule discussion as employee: 403 Forbidden
2. Try as manager/supervisor: Success
3. Try as HR Admin: Success

Test endpoint:
- `PATCH /api/performance/{id}/schedule-discussion`

---

## TASK 8: API Routes

### Task 8.1-8.9: Route Implementation
**All endpoints to test:**

| Endpoint | Method | Purpose |
|----------|--------|---------|
| /api/performance | POST | Create PE with multi-evaluators |
| /api/performance/{id}/evaluator2-rating | PATCH | Submit E2 rating |
| /api/performance/{id}/evaluator3-rating | PATCH | Submit E3 rating |
| /api/performance/{id}/deliberation | PATCH | Confirm deliberation |
| /api/performance/deliberation | GET | List PEs in deliberation |
| /api/performance/{id}/request-discussion | PATCH | Request discussion |
| /api/performance/{id}/schedule-discussion | PATCH | Schedule discussion |
| /api/performance/{id}/acknowledge | PATCH | Acknowledge evaluation |

**Verify all return correct status codes:**
- ✓ 200: Success
- ✓ 201: Created
- ✓ 400: Bad request (validation)
- ✓ 403: Forbidden (auth)
- ✓ 404: Not found
- ✓ 409: Conflict (status/transition)

---

## TASK 9: Checkpoint - Backend Tests
**Run:** `cd server && npm test`

**Expected:** All integration tests pass

---

## TASK 10: Notifications

### Task 10.1-10.8: Email Notifications
**What was done:** Implemented email notifications for each workflow step

**How to verify (check email/logs):**

1. **After E2 submits (Task 10.2):**
   - E1 receives: "Evaluator 2 rating complete — Your review required"
   - Lists changed factors with new scores

2. **After E3 submits (Task 10.3):**
   - E2 receives: "Evaluator 3 rating complete — Your review required"
   - E1 receives: "Evaluator 3 review complete"

3. **When moved to Under Review (Task 10.4):**
   - Employee receives: "Your evaluation is ready for acknowledgment"

4. **Discussion Scheduled (Task 10.5):**
   - Employee receives date/time/location
   - All evaluators receive same
   - HR Admin receives confirmation

5. **Deliberation Complete (Task 10.6):**
   - Employee receives (only if score changed): "Your final evaluation score has been updated"
   - Includes new grade label

---

## TASK 11: PDF Export

### Task 11.1-11.4: PDF Score Display
**How to verify:**
1. Go to PE detail
2. Click "Download PDF"
3. Check PDF content:

**Expected in PDF:**
- ✓ Discussion Date: Shows formatted date or "Not yet scheduled"
- ✓ Discussion Completed: Shows formatted date or "Not yet completed"
- ✓ All dates formatted using `formatDate`/`formatDateTime`
- ✓ Factor scores use fallback: E3 → E2 → E1
- ✓ Score display section:
  - Non-completed: Show total only
  - Completed no change: Show total only
  - Completed with change: Show both evaluated and deliberation scores

---

## TASK 12: Frontend UI Components

### Task 12.1: StatusBadge Updates
**Component:** `client/src/components/ui/StatusBadge.jsx`

**How to verify in UI:**
1. View PE with status `evaluator2-review`:
   - **Expected:** Teal badge "Evaluator 2 Review"

2. View PE with status `evaluator3-review`:
   - **Expected:** Orange badge "Evaluator 3 Review"

3. View PE with status `deliberation`:
   - **Expected:** Amber badge "Deliberation"

### Task 12.2: buildPESteps Helper
**Component:** Uses in `StepperProgress`

**Verify:**
- 1-evaluator: 6 steps (no E2/E3 steps)
- 2-evaluators: 7 steps (includes E2 step)
- 3-evaluators: 8 steps (includes E2 and E3 steps)

### Task 12.3: EvaluatorDropdown Component
**How to verify:**
1. Go to **Admin > Create New PE**
2. In modal, select evaluator count = 2
3. Click on "Evaluator 2" dropdown
4. **Expected:**
   - ✓ Shows list of eligible evaluators
   - ✓ Format: "Full Name — Position Title — Department"
   - ✓ Greyed out if already assigned (E1)
   - ✓ Search input appears if > 50 items
   - ✓ Empty state if no matches

---

# SECTION 2: FRONTEND VERIFICATION (Tasks 13-14)

## TASK 13: AdminPerformance Updates

### Task 13.1: Multi-Evaluator PE Creation
**Location:** Admin > Performance Evaluations > + New Evaluation

**How to test:**
1. Click "+ New Evaluation"
2. Fill in employee and evaluation type
3. **Select Evaluator Count:** Radio buttons for 1, 2, 3

**For 1 evaluator:**
- Only Evaluator 1 dropdown shows

**For 2 evaluators:**
- Evaluator 1 dropdown (all employees)
- Evaluator 2 dropdown (supervisors/managers only)
- Cannot select same person twice

**For 3 evaluators:**
- All three dropdowns visible
- All must be distinct

**Expected:** PE created with correct evaluatorCount and IDs

### Task 13.2: PE Detail View - Evaluator Names
**How to verify:**
1. Open PE detail
2. Look for evaluator display section
3. **Expected:**
   - ✓ Shows "Evaluator 1 (Supervisor): [Name]"
   - ✓ Shows "Evaluator 2 (Manager): [Name]" (if assigned)
   - ✓ Shows "Evaluator 3: [Name]" (if assigned)
   - ✓ Shows "Not assigned" for empty slots

4. In PE list table:
   - ✓ Shows all assigned evaluator names in a row

### Task 13.3: Evaluator 2 Rating Panel
**How to verify:**
1. Create 2-evaluator PE
2. Move to `evaluator2-review` status
3. Log in as Evaluator 2
4. Open PE

**Read-only mode (initial):**
- ✓ Shows table with Evaluator 1 scores
- ✓ Shows Evaluator 1 comments
- ✓ "Override Scores" button visible

**Edit mode (after clicking Override):**
- ✓ Score inputs become editable
- ✓ E1 reference scores visible
- ✓ Comment inputs appear
- ✓ Red border on comments for changed factors
- ✓ Validates: Comments ≥ 10 chars for changed factors
- ✓ "Submit Override" and "Cancel" buttons

**After submit:**
- ✓ Status changes appropriately
- ✓ E1 can see comparison table
- ✓ Email sent to E1

### Task 13.4: Evaluator 3 Rating Panel
**Similar to 13.3 but:**
- ✓ Shows 3-column comparison: E1, E2, E3
- ✓ Shows "—" for E2 factors E2 didn't override
- ✓ Shows E2 comments below changed rows
- ✓ After submit: Notifies E1 and E2

### Task 13.5: Score Comparison Table
**How to verify:**
1. PE with E2 override completed
2. Open as E1 or Admin
3. Look for comparison table

**Expected columns:**
- Factor | Evaluator 1 | Evaluator 2 | Change (▲/▼)

**Verify:**
- ✓ Rows with E2 changes highlighted in amber
- ✓ E2 comment shown below changed rows
- ✓ Total score displayed at bottom
- ✓ Read-only (no edits)
- ✓ Visible to HR Admin always
- ✓ Visible to E1 after submission
- ✓ Visible to E2 after submission

### Task 13.6: Deliberation Section
**How to verify:**
1. PE in `deliberation` status
2. Log in as HR Admin or Evaluator

**Expected to see:**
- ✓ Section title: "Deliberation"
- ✓ Evaluator score cards (blue, green, purple for E1, E2, E3)
- ✓ Employee acknowledged total
- ✓ Number input for deliberation score (0-100)
- ✓ "Confirm Score" button

**As Employee:**
- ✓ Section completely hidden

**After clicking "Confirm Score":**
- ✓ Confirmation dialog appears
- ✓ After confirming: Status → `completed`

### Task 13.7: Score Display - Completed (Admin View)
**How to verify:**
1. PE status = `completed`
2. Open PE detail in AdminPerformance

**Case 1: No deliberation change (deliberationScore == totalScore):**
- ✓ Shows only totalScore
- ✓ No "score changed" message

**Case 2: Deliberation changed (deliberationScore ≠ totalScore):**
- ✓ Shows amber box: "Your final score was updated after management review."
- ✓ Left card: "Evaluated Total Score" (blue)
- ✓ Right card: "Final Score" (green, bold)
- ✓ Both show grade badges with correct colors

---

## TASK 14: EmployeePerformance Updates

### Task 14.1: Stepper with buildPESteps
**How to verify:**
1. Log in as employee
2. Open PE detail
3. Observe stepper at top

**For 1-evaluator PE:**
- ✓ 6 steps: Self → Supervisor → Under Review → Acknowledged → Deliberation → Completed

**For 2-evaluator PE:**
- ✓ 7 steps: Add "Evaluator 2 Review" step

**For 3-evaluator PE:**
- ✓ 8 steps: Add "Evaluator 2 Review" and "Evaluator 3 Review" steps

**Status progression:**
- ✓ Current step shows blue/highlighted
- ✓ Completed steps shown with checkmark
- ✓ Upcoming steps greyed out

### Task 14.2: Discussion Request & Acknowledgment
**How to verify:**
1. PE in `under-review` status
2. Log in as employee
3. Open PE detail

**Discussion Request section (blue box):**
- ✓ Button: "Request Discussion"
- ✓ Text: "Not yet scheduled"

**After clicking "Request Discussion":**
- ✓ Confirmation dialog appears
- ✓ After confirming:
  - Button becomes disabled/greyed out
  - Text shows: "Discussion request sent on [date]"
  - HR receives email

**After discussion scheduled (by HR):**
- ✓ Text shows: "Discussion Scheduled: [date/time]"

**Acknowledgment section (green box):**
- ✓ Always accessible
- ✓ Independent of discussion completion
- ✓ Button: "Acknowledge"
- ✓ Explanation text

**After clicking "Acknowledge":**
- ✓ Confirmation dialog
- ✓ After confirming: Status → `acknowledged` or `deliberation`

### Task 14.3: Score Display - Employee Views

**Under-Review view:**
1. PE status = `under-review`
2. Scroll to score section
3. **Expected:**
   - ✓ Section title: "Your Current Score"
   - ✓ Two cards: Total Score (blue) | Grade (purple)
   - ✓ Shows computed total and matching grade

**Completed view - No Change:**
1. PE status = `completed`
2. deliberationScore == totalScore
3. **Expected:**
   - ✓ Section title: "Your Final Score"
   - ✓ Two cards: Total Score (blue) | Grade (purple)
   - ✓ NO amber message
   - ✓ NO side-by-side comparison

**Completed view - Score Changed:**
1. PE status = `completed`
2. deliberationScore ≠ totalScore
3. **Expected:**
   - ✓ Amber box: "Your final score was updated after management review."
   - ✓ Left card (blue): "Evaluated Total Score" with original score
   - ✓ Right card (green): "Final Score" with deliberation score
   - ✓ Grade badges show correct colors

---

# FINAL VERIFICATION CHECKLIST

## Data Model & Migrations
- [ ] PE document has all multi-evaluator fields
- [ ] Old PEs migrated correctly
- [ ] No `evaluatorId` field in new PEs
- [ ] Status enum includes all 9 statuses

## API Routes
- [ ] POST /api/performance accepts 1-3 evaluators
- [ ] PATCH endpoints exist for E2, E3, deliberation
- [ ] Middleware enforces correct access control
- [ ] All status transitions work correctly
- [ ] Error codes match spec (400, 403, 404, 409)

## Notifications
- [ ] Emails sent to correct recipients
- [ ] All dates use formatDate/formatDateTime
- [ ] Conditional notifications for score changes
- [ ] Reminder jobs include E2/E3 phases

## PDF Export
- [ ] All dates formatted correctly
- [ ] Score display logic correct
- [ ] Fallback scoring displayed
- [ ] Discussion fields show correctly

## Frontend
- [ ] Stepper shows correct steps for each count
- [ ] Status badges use correct colors
- [ ] Dropdowns prevent duplicate assignment
- [ ] Rating panels validate comments
- [ ] Score displays match requirements
- [ ] Discussion/acknowledgment independent
- [ ] Deliberation section hidden from employees

## End-to-End Flow
- [ ] Create 1-evaluator PE → Complete full workflow
- [ ] Create 2-evaluator PE → Complete with overrides
- [ ] Create 3-evaluator PE → Complete with all overrides
- [ ] Verify email notifications at each step
- [ ] Verify timestamps recorded in database
- [ ] Verify scores computed correctly with fallback

---

## Troubleshooting

**If tests fail at Task 2-5:** Check backend utilities aren't properly imported
**If API returns 400:** Check required field validation in service functions
**If stepper shows wrong steps:** Verify evaluatorCount in PE document
**If scores not displaying:** Check computeEmployeeTotal() calculation
**If emails not sending:** Check SMTP configuration and notification service

