# Manual Testing Guide: Performance Evaluation Module Enhancement (Waves 0-11)

## Overview
This guide covers manual testing for the multi-evaluator performance evaluation workflow. Test data should be created with 1, 2, and 3 evaluators to verify all paths work correctly.

---

## Part 1: Setup Test Data

### Step 1.1: Create Test Employees
1. Navigate to **Admin > Employees** or use the admin panel
2. Create the following test employees:
   - **Employee 1**: Name: "Test Employee One", Classification: "Regular"
   - **Employee 2**: Name: "Test Employee Two", Classification: "Probationary"
   - **Employee 3**: Name: "Test Employee Three", Classification: "Regular"

### Step 1.2: Create Test Evaluators
Create employees with manager/supervisor titles:
   - **Evaluator 1** (Supervisor): Name: "Manager One", Title: "Engineering Manager"
   - **Evaluator 2** (Manager): Name: "Manager Two", Title: "Senior Manager"
   - **Evaluator 3**: Name: "Manager Three", Title: "Director"

### Step 1.3: Create Test Performance Evaluations
1. Navigate to **Admin > Performance Evaluations**
2. Click "+ New Evaluation"
3. Create THREE separate PEs with different evaluator configurations:

#### PE #1: Single Evaluator (1-month evaluation)
- **Employee**: Test Employee One
- **Evaluation Type**: 1st-month
- **Evaluator Count**: 1
- **Evaluator 1**: Manager One
- Click Create

#### PE #2: Two Evaluators (1st-half evaluation)
- **Employee**: Test Employee Two
- **Evaluation Type**: 1st-half
- **Evaluator Count**: 2
- **Evaluator 1**: Manager One
- **Evaluator 2**: Manager Two
- Click Create

#### PE #3: Three Evaluators (annual evaluation)
- **Employee**: Test Employee Three
- **Evaluation Type**: annual
- **Evaluator Count**: 3
- **Evaluator 1**: Manager One
- **Evaluator 2**: Manager Two
- **Evaluator 3**: Manager Three
- Click Create

---

## Part 2: Test Task 14.1 - StepperProgress with buildPESteps

### Test 2.1: Verify Step Display for Different Evaluator Counts

**Action**: Open each PE detail view and observe the stepper

**Expected Results:**
- **PE #1 (1-evaluator)**: Stepper shows 6 steps:
  1. Self Rating
  2. Supervisor Rating
  3. Under Review
  4. Acknowledged
  5. Deliberation
  6. Completed

- **PE #2 (2-evaluators)**: Stepper shows 7 steps:
  1. Self Rating
  2. Supervisor Rating
  3. **Evaluator 2 Review** ← Additional step
  4. Under Review
  5. Acknowledged
  6. Deliberation
  7. Completed

- **PE #3 (3-evaluators)**: Stepper shows 8 steps:
  1. Self Rating
  2. Supervisor Rating
  3. **Evaluator 2 Review** ← Additional step
  4. **Evaluator 3 Review** ← Additional step
  5. Under Review
  6. Acknowledged
  7. Deliberation
  8. Completed

### Test 2.2: Verify Status Badge Colors

**Action**: Observe the status badge in each PE detail view

**Expected Results:**
- Self Rating: Blue badge
- Supervisor Rating: Green badge
- Evaluator 2 Review: Teal badge with label "Evaluator 2 Review"
- Evaluator 3 Review: Orange badge with label "Evaluator 3 Review"
- Under Review: Amber badge
- Acknowledged: Purple badge
- Deliberation: Amber badge
- Completed: Green badge

---

## Part 3: Complete the Rating Flow (All Evaluators)

### Step 3.1: Employee Self-Rating (All 3 PEs)

**For each PE:**
1. Log in as the respective employee (Test Employee One/Two/Three)
2. Go to **My Performance Evaluations**
3. Click on the PE
4. In **Section A — Your Self-Rating**, fill in:
   - All required factors with scores (1-5)
   - Comments for each factor
5. Scroll to bottom and click **Submit Self-Rating**
6. **Verify**: Badge changes to "Supervisor Rating"

**Expected**: PE moves to supervisor-rating status

### Step 3.2: Supervisor (Evaluator 1) Rating (All 3 PEs)

**For each PE:**
1. Log in as Manager One (Evaluator 1)
2. Go to **My Performance Evaluations** > **To Evaluate** tab
3. Find the PE and click it
4. Fill in **Section A — Supervisor Rating**:
   - Score each factor (can be same or different from employee)
   - Add comments for each factor
   - Fill in Strengths, Progress, Mistakes, Corrections
5. Click **Submit Supervisor Rating**

**Expected**: 
- PE #1: Moves directly to **Under Review**
- PE #2: Moves to **Evaluator 2 Review**
- PE #3: Moves to **Evaluator 2 Review**

---

## Part 4: Test Task 13.3 & 13.4 - Evaluator 2 & 3 Rating Panels

### Step 4.1: Evaluator 2 Rating (PE #2 & #3)

**For PE #2 (Two Evaluators):**
1. Log in as Manager Two (Evaluator 2)
2. Go to **To Evaluate** tab
3. Click on PE #2
4. Observe the **Evaluator 2 Rating Panel**:
   - Should show read-only view with Evaluator 1 scores and comments
   - Should have an "Override Scores" button

**Test 4.1.1: Read-Only Mode**
- **Verify**: See Evaluator 1 reference scores
- **Verify**: See Evaluator 1 comments
- **Verify**: "Override Scores" button is visible and clickable

**Test 4.1.2: Edit Mode**
1. Click "Override Scores" button
2. For 2-3 factors, change the score to be different from Evaluator 1
3. For changed factors, add comments (minimum 10 characters)
4. For unchanged factors, leave as is
5. Click "Submit Override"

**Expected Results:**
- ✓ Scores are updated
- ✓ Status moves to **Under Review**
- ✓ Evaluator 1 receives email notification about override
- ✓ Evaluator 1 can now see the comparison

**For PE #3 (Three Evaluators):**
1. Log in as Manager Two (Evaluator 2)
2. Repeat the same process as PE #2
3. After submit, status should move to **Evaluator 3 Review**

---

### Step 4.2: Evaluator 3 Rating (PE #3 Only)

**For PE #3:**
1. Log in as Manager Three (Evaluator 3)
2. Go to **To Evaluate** tab
3. Click on PE #3
4. Observe the **Evaluator 3 Rating Panel**:
   - Should show comparison of Evaluator 1, Evaluator 2, and their own input
   - Should show Evaluator 2 comments where applicable
   - Should show "—" for factors where Evaluator 2 didn't override

**Test 4.2.1: Read-Only Mode**
- **Verify**: See three-column comparison (E1, E2, E3)
- **Verify**: "Override Scores" button visible

**Test 4.2.2: Edit Mode**
1. Click "Override Scores"
2. Change 1-2 factors from E2 scores
3. Add required comments (min 10 chars) for changed factors
4. Click "Submit Override"

**Expected Results:**
- ✓ Scores updated
- ✓ Status moves to **Under Review**
- ✓ Both Evaluator 1 and 2 receive email notification
- ✓ All three can now see the comparison

---

## Part 5: Test Task 13.5 - Score Comparison Table

### Step 5.1: View Comparison Table (PE #2 & #3)

**For PE #2 (after Evaluator 2 submits):**
1. Log in as Manager One (Evaluator 1) or Admin
2. Open PE #2 detail view
3. Scroll down to find **Score Comparison Table**

**Expected Table Columns:**
- Factor | Evaluator 1 | Evaluator 2 | Change (▲/▼)

**Test 5.1.1: Highlight Changed Rows**
- **Verify**: Rows where E2 changed score are highlighted in amber
- **Verify**: Comment from Evaluator 2 shown below changed rows

**Test 5.1.2: Display Totals**
- **Verify**: Bottom of table shows total score with fallback logic:
  - Uses E3 if available
  - Falls back to E2
  - Falls back to E1
- **Verify**: Read-only for previous evaluators

**For PE #3 (after Evaluator 3 submits):**
- Same verification but with 4 columns: Factor | E1 | E2 | E3 | Change
- Verify E2 comments shown below E2 rows
- Verify E3 comments shown below E3 rows

---

## Part 6: Test Task 14.2 - Discussion Request & Acknowledgment (Under-Review)

### Step 6.1: Test Discussion Request

**For all 3 PEs (after they reach Under Review):**
1. Log in as the respective employee
2. Open the PE detail
3. Scroll to find **Discussion Request** section (blue box)
4. **Verify**: 
   - Button says "Request Discussion"
   - Text shows "Not yet scheduled"

**Test 6.1.1: Request Discussion**
1. Click "Request Discussion" button
2. Confirmation dialog should appear
3. Click "Yes, Request Discussion"

**Expected Results:**
- ✓ Button becomes disabled (greyed out)
- ✓ Text shows "Discussion request sent on [date/time]"
- ✓ HR/Manager receives email notification
- ✓ `discussionRequestedAt` timestamp is set

**Test 6.1.2: Discussion Scheduling (HR/Manager)**
1. Log in as HR Admin or Manager
2. Go to PE detail (or use discussion scheduling interface)
3. Schedule the discussion
4. Set a future date/time and location

**Expected Results:**
- ✓ Employee sees "Discussion Scheduled: [date/time]"
- ✓ All evaluators receive email with discussion details
- ✓ Employee receives email confirmation

### Step 6.2: Test Acknowledgment (Independent of Discussion)

**For each PE in Under Review:**
1. Log in as the employee
2. Open PE detail
3. Scroll to find **Acknowledge Evaluation** section (green box)
4. **Verify**: 
   - Button says "Acknowledge"
   - Text mentions acknowledgment is independent of discussion completion

**Test 6.2.1: Acknowledge Without Discussion**
1. Click "Acknowledge" button
2. Confirmation dialog appears
3. Click "Yes, Acknowledge"

**Expected Results:**
- ✓ PE status changes to **Acknowledged** (or **Deliberation**)
- ✓ Stepper updates to show Acknowledged as current step
- ✓ Message shows "I hereby certify that this performance evaluation has been discussed with me on [date]"
- ✓ Can acknowledge even if discussion is not yet scheduled

**Test 6.2.2: Verify Independence**
1. Request discussion but don't schedule it
2. Still able to click Acknowledge
3. Acknowledgment succeeds without discussion completion

---

## Part 7: Test Task 13.6 - Deliberation Section

### Step 7.1: Access Deliberation (Admin/Evaluators Only)

**After PE reaches Acknowledged status:**
1. Log in as **HR Admin** or assigned **Evaluator**
2. Open PE detail
3. **Verify**: See **Deliberation** section (hidden from employee)

**Test 7.1.1: Deliberation Panel Content**
- **Verify**: Shows Evaluator 1 score
- **Verify**: Shows Evaluator 2 score (if applicable)
- **Verify**: Shows Evaluator 3 score (if applicable)
- **Verify**: Shows Employee Acknowledged Total
- **Verify**: Number input for deliberation score (0-100 range)

**Test 7.1.2: Logged in as Employee**
1. Open same PE as employee
2. **Verify**: Deliberation section is completely hidden

### Step 7.2: Enter & Confirm Deliberation Score

**As HR Admin:**
1. In Deliberation section, enter a score in the input (0-100)
2. Click "Confirm Score" button
3. Confirmation dialog appears with details
4. Click "Yes, Confirm"

**Expected Results:**
- ✓ Score saved
- ✓ PE status changes to **Completed**
- ✓ Timestamp recorded: `deliberationConfirmedAt`, `deliberationConfirmedBy`

---

## Part 8: Test Task 14.3 - Score Display for Completed Status

### Step 8.1: Score Display (No Deliberation Change)

**For PE where deliberationScore == totalScore:**
1. Log in as Employee
2. Open the PE detail
3. Scroll to **Your Final Score** section

**Expected Display:**
- Single card showing:
  - Total Score: [number] (blue card)
  - Grade: [letter grade] (purple card)
- NO "Your final score was updated" message
- NO side-by-side comparison

### Step 8.2: Score Display (With Deliberation Change)

**For PE where deliberationScore ≠ totalScore:**
1. Log in as Employee
2. Open the PE detail
3. Scroll down to find score display

**Expected Display:**
- ✓ Amber box with message: "✓ Your final score was updated after management review."
- ✓ Two cards side-by-side:

  **Left Card (Blue):**
  - Label: "Evaluated Total Score"
  - Score: [evaluated total]
  - Grade badge: [grade from evaluation]

  **Right Card (Green):**
  - Label: "Final Score"
  - Score: [deliberation score]
  - Grade badge: [grade from deliberation]

**Test 8.2.1: Grade Color Consistency**
- **Verify**: Grade badges use correct colors:
  - S/A+/A-/B+/B-: Green (PASS)
  - C/D: Yellow/Amber
  - E: Red (FAIL)

---

## Part 9: Under-Review Status Score Display

### Step 9.1: View Scores in Under-Review

**For any PE in Under Review status:**
1. Log in as Employee
2. Open PE detail
3. Look for **Your Current Score** section

**Expected Display:**
- Two cards:
  - Total Score: [number] (blue)
  - Grade: [letter] (purple)

**Verify:**
- Score displayed matches the computed total
- Grade matches the total score

---

## Part 10: Verification Checklist

### Multi-Evaluator Workflow
- [ ] PE creation accepts 1, 2, or 3 evaluators
- [ ] Each evaluator ID must be distinct (no duplicates)
- [ ] Stepper shows correct number of steps for each count

### Rating Flow
- [ ] Employee self-rating moves PE to supervisor-rating
- [ ] Evaluator 1 submission moves to E2-review (2+ evaluators) or Under-Review (1 evaluator)
- [ ] Evaluator 2 submission moves to E3-review (3 evaluators) or Under-Review (2 evaluators)
- [ ] Evaluator 3 submission moves to Under-Review

### Evaluator Panels
- [ ] Read-only mode shows reference scores
- [ ] Edit mode allows override with comment validation
- [ ] Changed factors require ≥10 char comments
- [ ] Comparison table shows correct fallback logic

### Discussion & Acknowledgment
- [ ] Discussion request independent of acknowledgment
- [ ] Button disabled after request sent
- [ ] Acknowledgment works without discussion scheduled
- [ ] Email notifications sent to appropriate recipients

### Score Display
- [ ] Under-Review shows total score and grade
- [ ] Completed with no change shows single total score
- [ ] Completed with change shows both evaluated and final scores
- [ ] Grade badges display correct colors

### Status Badges
- [ ] Badge colors match specification:
  - Supervisor Rating: Green
  - Evaluator 2 Review: Teal
  - Evaluator 3 Review: Orange
  - Under Review: Amber
  - Deliberation: Amber
  - Completed: Green

---

## Troubleshooting

### If score display not showing correctly:
1. Verify PE status in database (should be `completed` or `under-review`)
2. Check if `deliberationScore` is set and different from `totalScore`
3. Verify `computeEmployeeTotal()` is calculating correctly

### If stepper has wrong number of steps:
1. Check `evaluatorCount` field in PE document
2. Verify `buildPESteps` utility is being called
3. Check evaluator2-review/evaluator3-review visibility based on count

### If discussion request not working:
1. Verify PE status is `under-review`
2. Check API endpoint: `PATCH /performance/{id}/request-discussion`
3. Verify `discussionRequestedAt` field exists in schema

### If evaluation scores not persisting:
1. Check required field comments (≥10 chars for changed factors)
2. Verify score is in valid range (0-100)
3. Check evaluator has write access to PE

---

## Browser Developer Tools Checks

After each major action, check the Network tab:

1. **After creating PE**: 
   - POST /api/performance → 201 response
   - Response includes all evaluator IDs

2. **After submitting ratings**:
   - PATCH /api/performance/{id}/supervisor-rating → 200
   - PATCH /api/performance/{id}/evaluator2-rating → 200
   - PATCH /api/performance/{id}/evaluator3-rating → 200

3. **After requesting discussion**:
   - PATCH /api/performance/{id}/request-discussion → 200
   - Response includes `discussionRequestedAt` timestamp

4. **After confirming deliberation**:
   - PATCH /api/performance/{id}/deliberation → 200
   - Response includes `deliberationScore` and `status: 'completed'`

---

## Database Verification

To verify data is being saved correctly, check MongoDB:

```javascript
// Check PE document structure
db.performanceevaluations.findOne({_id: ObjectId("...")})

// Should contain:
// - evaluator1Id, evaluator2Id, evaluator3Id
// - evaluatorCount (1, 2, or 3)
// - evaluator2Scores, evaluator2FactorComments (if E2 submitted)
// - evaluator3Scores, evaluator3FactorComments (if E3 submitted)
// - deliberationScore, deliberationConfirmedAt (if deliberation done)
// - discussionRequestedAt (if discussion requested)
// - status (draft, self-rating, supervisor-rating, evaluator2-review, evaluator3-review, under-review, acknowledged, deliberation, completed)
```

---

## Notes

- Each PE type (1, 2, or 3 evaluators) should be tested completely
- Test with different employees to verify data isolation
- Verify email notifications are sent to correct recipients
- Check timestamps are being recorded accurately
- All changes should be visible in real-time (no page refresh needed)

