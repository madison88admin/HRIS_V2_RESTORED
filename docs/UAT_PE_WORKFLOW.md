# UAT — Performance Evaluation Workflow

**Purpose:** Manual end-to-end test of the full PE cycle  
**Roles:** Super-Admin · HR · Admin · Employee (evaluatee) · Employee (evaluator)

---

## Test Setup

Before starting, ensure:
- Server is running
- Client is running
- Super-Admin account exists
- Two employee accounts will be created via bulk import

---

## Phase 1 — Bulk Import

**Who:** Super-Admin or Admin

| Step | What to do | Expected output |
|---|---|---|
| 1 | Log in as Super-Admin | Admin dashboard loads |
| 2 | Go to Admin → Bulk Import | Page loads with upload area and Download Template button |
| 3 | Click Download Template | XLSX file downloads |
| 4 | Fill the template with 2 employees — one Probationary (evaluatee), one Probationary (evaluator) | File ready to upload |
| 5 | Upload the file and start import | Progress bar appears |
| 6 | Wait for import to finish | Status shows Completed with 2 successes, 0 errors |
| 7 | Go to Admin → Employees and search both names | Both employees appear as Active |

---

## Phase 2 — Reset Passwords

**Who:** Each imported employee (do separately)

| Step | What to do | Expected output |
|---|---|---|
| 1 | Go to the login page and click Forgot Password | Password reset form appears |
| 2 | Enter the evaluatee employee's email and submit | Confirmation message shown; reset link sent |
| 3 | Open the reset link and set a new password | Password updated successfully |
| 4 | Repeat steps 1–3 for the evaluator employee | Both accounts can now log in |

---

## Phase 3 — Sign In Verification

**Who:** Each role

| Step | Who | What to do | Expected output |
|---|---|---|---|
| 1 | Super-Admin | Log in | Admin dashboard with full navigation |
| 2 | HR | Log in | Admin dashboard with Performance module accessible |
| 3 | Admin | Log in | Admin dashboard loads |
| 4 | Evaluatee employee | Log in | Employee dashboard loads |
| 5 | Evaluator employee | Log in | Employee dashboard loads |

---

## Phase 4 — Create Performance Evaluation

**Who:** HR

| Step | What to do | Expected output |
|---|---|---|
| 1 | Log in as HR and go to Performance | PE list page loads |
| 2 | Click Create PE | Create form opens |
| 3 | Select the evaluatee employee, evaluation type (1st Month), and set the evaluator to the evaluator employee | Form filled without validation errors |
| 4 | Set a period start date on or after the employee's hire date | No error shown |
| 5 | Submit | PE created, status = Self-Rating |
| 6 | Check evaluatee's email | Email received: Performance Evaluation Created |
| 7 | Check evaluator's email | Email received: Performance Evaluation Assignment — Action Required |
| 8 | Check Super-Admin notification bell | No notification |
| 9 | Check Admin notification bell | No notification |
| 10 | Check HR notification bell | No notification |

---

## Phase 5 — Employee Self-Rating

**Who:** Evaluatee employee

| Step | What to do | Expected output |
|---|---|---|
| 1 | Log in and go to My Performance | PE card shows status Self-Rating |
| 2 | Click View on the PE | PE detail opens |
| 3 | Observe the factor list | KPI 1, Team KPI, MVV Embrace, and Human Relations show full radio score options. Quality of Work, Accuracy, and Customer Satisfaction show the same radio options with an amber Supervisor-rated badge. Adherence to CR&R shows a locked HR-rated only card with no input. |
| 4 | Select a score for each rateable factor (all except CR&R) | Radio buttons highlight on selection; score shown in card header |
| 5 | Add a comment in the comment box for each required factor | Comment text accepted; red border clears |
| 6 | Observe the Your Total Score bar at the bottom | Score updates live as factors are rated |
| 7 | Add an optional overall comment | Text saved in the overall comment box |
| 8 | Click Submit Self-Rating | Success toast shown; PE status changes to Supervisor-Rating |
| 9 | Check evaluator's email | Email received: Self-Rating Submitted — Action Required |
| 10 | Check HR creator's notification bell | In-app notification: Employee Self-Rating Submitted |
| 11 | Check Super-Admin's notification bell | In-app notification: Employee Self-Rating Submitted |
| 12 | Check Admin's notification bell | No notification |

---

## Phase 6 — Supervisor Rating

**Who:** Evaluator employee

| Step | What to do | Expected output |
|---|---|---|
| 1 | Log in and go to My Performance | Assigned Evaluations section visible below own PE list |
| 2 | Find the evaluatee's PE in the assigned list | PE card shows status Supervisor-Rating |
| 3 | Check the action buttons on the row | Only a View button appears — no Remind Supervisor button |
| 4 | Click View | PE detail opens without a 403 error |
| 5 | Observe the factor list | All 7 supervisor factors (KPI 1, Team KPI, Quality, Accuracy, Customer Satisfaction, MVV, Human Relations) show radio options with the employee's self-score shown as reference. CR&R shows a locked HR-only card. |
| 6 | Select a score for each of the 7 supervisor factors | Radio buttons work; scores appear in card headers |
| 7 | Add a comment for each required factor | Comments accepted |
| 8 | Fill in Section B (Progress Achieved), Section C (Strengths), Section D (Areas for Improvement), Section E (Plan Moving Forward), and Overall Comment | All text areas accept input |
| 9 | Click Submit Rating | Success toast; PE status changes to Under Review |
| 10 | Check evaluatee's email | Email received: Your Performance Evaluation is Ready for Discussion |
| 11 | Check evaluatee's notification bell | In-app: Supervisor Completed Rating |
| 12 | Check HR creator's email | Email received: Performance Evaluation Ready for Review |
| 13 | Check HR creator's notification bell | In-app: Supervisor Rating Submitted |
| 14 | Check Super-Admin's email | Email received: Performance Evaluation Ready for Review |
| 15 | Check Super-Admin's notification bell | In-app: Supervisor Rating Submitted |
| 16 | Check Admin's email | No email |
| 17 | Check Admin's notification bell | No notification |

---

## Phase 7 — Evaluator Edits Score (Under Review)

**Who:** Evaluator employee

| Step | What to do | Expected output |
|---|---|---|
| 1 | Log in and open the evaluatee's PE from Assigned Evaluations | Amber banner reads: "Your rating has been submitted. You can still adjust your scores if needed before the discussion is scheduled." Edit Rating button is visible. |
| 2 | Click Edit Rating | Supervisor score edit form opens |
| 3 | Observe the warning at the top of the form | Warning shown: "HR has not yet rated the CR&R factor. This must be rated by HR before the discussion meeting can be scheduled. Your score edits will still be saved." |
| 4 | Change one score | Score updates in the form |
| 5 | Submit the updated rating | Success toast; changes saved |

---

## Phase 8 — HR Rates CR&R

**Who:** HR

| Step | What to do | Expected output |
|---|---|---|
| 1 | Log in as HR and open the evaluatee's PE from the Performance list | PE detail opens in Under Review status |
| 2 | Find the Adherence to Employee Handbook / CR&R section | HR-only input is visible and editable |
| 3 | Select a score and add a comment | Score and comment saved |
| 4 | Submit the HR score | Success; adherenceCRR.hr is now populated |
| 5 | Log in as the evaluator and open the PE in Edit Rating mode | The CR&R warning is no longer shown |

---

## Phase 9 — Schedule Discussion

**Who:** HR

| Step | What to do | Expected output |
|---|---|---|
| 1 | Open the evaluatee's PE in the admin Performance view | PE detail shows Schedule Discussion option |
| 2 | Click Schedule Discussion and fill in date, time, and location | Fields accept input |
| 3 | Submit | Toast: Discussion scheduled. Date appears on the PE record. |
| 4 | Check evaluatee's email | Email received: Performance Evaluation Discussion Scheduled |
| 5 | Check evaluator's email | Email received: Performance Evaluation Discussion Scheduled |
| 6 | Check HR creator's notification bell | In-app: PE Discussion Scheduled |
| 7 | Check Super-Admin's notification bell | In-app: PE Discussion Scheduled |
| 8 | Check Admin's notification bell | No notification |

---

## Phase 10 — Mark Discussion Done

**Who:** HR

| Step | What to do | Expected output |
|---|---|---|
| 1 | Open the PE and click Mark Discussion Done | PE status changes to Completed |
| 2 | Check evaluatee's email | Email received: Performance Evaluation Discussion Complete |
| 3 | Check evaluatee's notification bell | In-app: Discussion Complete — please acknowledge |

---

## Phase 11 — Employee Views Final Scores

**Who:** Evaluatee employee

| Step | What to do | Expected output |
|---|---|---|
| 1 | Log in and go to My Performance | PE shows Completed status |
| 2 | Click View on the PE | Full score breakdown visible: all factor scores, total score, grade, and disposition |
| 3 | Scroll through the sections | Supervisor narrative (Sections B–E) and overall comment visible |

---

## Phase 12 — Employee Acknowledges

**Who:** Evaluatee employee

| Step | What to do | Expected output |
|---|---|---|
| 1 | Click the Acknowledge button on the PE | Confirmation prompt appears |
| 2 | Confirm | Toast: Acknowledged. PE status changes to Acknowledged. |
| 3 | Check HR creator's email | Email received: Performance Evaluation Acknowledged |
| 4 | Check Super-Admin's email | Email received: Performance Evaluation Acknowledged |
| 5 | Check Admin's email | No email |
| 6 | Check HR creator's notification bell | In-app: PE Acknowledged |
| 7 | Check Super-Admin's notification bell | In-app: PE Acknowledged |
| 8 | Check Admin's notification bell | No notification |
| 9 | Check evaluator's notification bell | In-app: PE Acknowledged |

---

## Phase 13 — Export PDF

**Who:** HR or Super-Admin (or the employee from their view)

| Step | What to do | Expected output |
|---|---|---|
| 1 | Open the acknowledged PE and click Export PDF | PDF file downloads |
| 2 | Check the logo at the top | Madison88 dark logo renders correctly — not a navy fallback block |
| 3 | Check Section A — Productivity group row | Max Score shows 40 |
| 4 | Check Section A — sub-rows under Productivity | Max Score column is blank for sub-rows |
| 5 | Check the Adherence to CR&R row | Row label shows a "c/HR" badge. Team Member Score = dash. Manager Score = HR's submitted score. |
| 6 | Check Sections B–E header bars | Each section title has a smaller italic subtitle inside the same navy bar |
| 7 | Check the Acknowledgement box | Date shown is the actual date Jane acknowledged — not today's date if acknowledged on a different day |
| 8 | Check the footer on every page | Shows: Madison Performance Evaluation — [Employee Name] \| [Classification] — Page X of Y |

---

## Phase 14 — Role Access Final Check

| Step | Who | What to do | Expected output |
|---|---|---|---|
| 1 | Admin | Go to Performance, open any PE | Can view; no 403 error |
| 2 | Admin | Check notification bell after all phases | Zero PE-related notifications |
| 3 | Admin | Check email inbox after all phases | Zero PE-related emails |
| 4 | HR (non-creator, different HR account) | Check notification bell | Zero PE-related notifications |
| 5 | HR (creator) | Review notification bell across all phases | Received: Self-Rating Submitted, Supervisor Rating Submitted, Discussion Scheduled, Acknowledged |
| 6 | HR (creator) | Review email inbox across all phases | Received: same 4 event emails |
| 7 | Super-Admin | Review notification bell across all phases | Same 4 events as HR creator |
| 8 | Super-Admin | Review email inbox across all phases | Same 4 event emails |

---

## Pass Criteria

| Area | Pass condition |
|---|---|
| Bulk Import | 2 employees imported successfully |
| Authentication | All 5 roles log in after reset |
| PE Creation | Correct emails sent to evaluatee and evaluator only |
| Self-Rating | All factors rateable except HR-only; submission succeeds |
| Supervisor Rating | All 7 factors rateable; CR&R locked; narratives saved; submission succeeds |
| Notifications | Only HR creator + Super-Admin get admin-facing emails and in-app; Admin gets nothing |
| CR&R | HR rates from admin view; warning shown before HR rates, gone after |
| Discussion | Scheduled and completed; employee and evaluator receive emails |
| Acknowledgement | Status = Acknowledged; HR creator + Super-Admin notified; Admin excluded |
| PDF | Logo correct, Productivity max = 40, c/HR badge on CR&R, section subtitles visible, acknowledgement date is actual date, footer has employee name |
