# Evaluator Assignments Feature Walkthrough

This walkthrough covers testing the new Evaluator Assignments module across three main areas: Bulk Import, Admin Evaluator Assignments, and Performance Evaluation creation.

---

## 1. Bulk Import with Evaluator Data

### Prerequisites
- Have a CSV file with employee data including the new `isEvaluator` column
- Access to Admin Console with Bulk Import permissions

### Steps

1. **Navigate to Bulk Import**
   - Click "Admin" in the sidebar
   - Click "Bulk Import" in the admin menu
   - Click "Import Employees" button

2. **Prepare CSV with Evaluator Column**
   - Add a column named `isEvaluator` to your CSV
   - Valid values: `yes`, `no`, `true`, `false`, `1`, `0`, or leave blank
   - Example:
     ```
     name,companyEmail,hireDate,department,position,classification,isEvaluator
     John Doe,john@example.com,2024-01-15,Engineering,Developer,Regular,yes
     Jane Smith,jane@example.com,2024-02-01,Engineering,Manager,Regular,no
     ```

3. **Upload CSV**
   - Click "Choose File" and select your CSV
   - Click "Upload and Validate"
   - Review validation results

### Expected Outputs

**Valid CSV:**
- ✅ Green checkmark for each row
- "Validation passed" message
- "Import" button becomes enabled
- `isEvaluator` column shows as valid

**Invalid isEvaluator values:**
- ⚠️ Yellow warning for rows with invalid `isEvaluator` values
- Error message: "Invalid — must be yes, no, true, false, 1, or 0 (or leave blank)"
- Import button remains disabled until fixed

**After successful import:**
- Success message: "X employees imported successfully"
- Employees marked as evaluators appear in Evaluator Pool
- Non-evaluators appear in employee list

---

## 2. Admin Evaluator Assignments

### Prerequisites
- At least one employee imported
- Some employees marked as evaluators (via Bulk Import or manual assignment)

### Steps

1. **Navigate to Evaluator Assignments**
   - Click "Admin" in the sidebar
   - Click "Evaluator Assignments" in the admin menu

2. **View Dashboard Stats**
   - Top row shows 5 stat cards:
     - **Total**: Number of all employees
     - **Complete**: Employees with all 3 slots filled
     - **Incomplete**: Employees missing some slots
     - **Stale**: Employees with inactive evaluators
     - **Completion**: Percentage of fully assigned employees

3. **Toggle Between Views**
   - Click "Assign Slots" button in header (default)
   - Click "Evaluator Pool" button to switch views
   - Active tab is highlighted in brand accent color

4. **Assign Evaluators (Assign Slots Tab)**
   - **Left Panel**: Employee list with search
     - Click search icon in FiltersBar
     - Type employee name or department to filter
     - Employee cards show assignment status pill (e.g., "0/3", "1/3", "2/3", "3/3")
     - Click an employee to select them
   
   - **Right Panel**: Slot assignment details
     - **Slot 1** (Primary evaluator - direct supervisor):
       - Click dropdown, select evaluator
       - Click "Clear" to remove assignment
       - If evaluator is inactive: Amber background with warning "⚠️ CRITICAL: This evaluator is inactive..."
     - **Slot 2** (Secondary evaluator - department manager):
       - Same as Slot 1
     - **Slot 3** (Optional - HR or cross-functional lead):
       - Same as Slot 1
     - Click "Save assignment" button
     - Success message: "Saved ✓" appears

5. **Manage Evaluator Pool (Evaluator Pool Tab)**
   - **Left Panel**: Add to Evaluator Pool
     - Shows non-evaluator employees
     - Click "Add" button next to employee to make them an evaluator
     - Success message: "Evaluator added successfully"
   
   - **Right Panel**: Current Evaluator Pool
     - Shows all current evaluators
     - Click "Remove" button to remove evaluator
     - Confirmation dialog: "Are you sure you want to remove [name] from the evaluator pool?"
     - Confirm removes evaluator and clears all their assignments

### Expected Outputs

**Dashboard Stats:**
- Numbers update in real-time as assignments change
- Stale count shows employees with inactive evaluators
- Completion percentage recalculates automatically

**Assigning Evaluators:**
- Dropdown shows only active evaluators
- Inactive evaluators appear in dropdown with "(inactive)" suffix
- Stale evaluator warning appears in red/amber
- Save button shows loading state during save
- Success toast appears after save

**Adding to Pool:**
- Employee disappears from "Add to Evaluator Pool" list
- Employee appears in "Current Evaluator Pool" list
- Toast: "[Name] added to evaluator pool"

**Removing from Pool:**
- Confirmation dialog appears
- After confirmation, employee removed from pool
- All assignments for that evaluator are cleared
- Toast: "[Name] removed from evaluator pool"

**Search:**
- Typing in search filters both employee lists
- Results update in real-time
- "No employees found" message if no matches

---

## 3. Performance Evaluation Creation

### Prerequisites
- At least one employee with evaluator assignments
- Access to Admin Performance page

### Steps

1. **Navigate to Performance Evaluation**
   - Click "Admin" in the sidebar
   - Click "Performance Evaluation" in the admin menu

2. **Create New PE**
   - Click "Create Performance Evaluation" button
   - Modal opens with form fields

3. **Fill Out Form**
   - **Employee**: Select employee from dropdown
     - Evaluator slots auto-populate based on assignments
     - Dropdown shows evaluator names with their positions
   - **Evaluation Type**: Select (e.g., "Annual Review", "Probationary")
   - **Period From**: Select start date
   - **Period To**: Select end date
   - **Evaluator Count**: Select 1, 2, or 3
     - Slot dropdowns appear based on count
   - **Evaluator 1/2/3**: Dropdowns (auto-filled from assignments)
     - Can manually change if needed
     - Inactive evaluators are filtered out

4. **Validation Checks**
   - Try to create PE with missing evaluators
   - Try to create PE with employee evaluating themselves
   - Try to create PE with duplicate evaluators
   - Try to create PE with circular dependency (A evaluates B, B evaluates A)

5. **Submit**
   - Click "Create Performance Evaluation"
   - Success message appears
   - New PE appears in the list

### Expected Outputs

**Auto-populated Evaluators:**
- Evaluator 1, 2, 3 dropdowns filled with assigned evaluators
- Dropdown shows: "Name · Position"
- If no assignment: "No evaluator assigned" message

**Validation Errors:**
- **Missing evaluators**: "At least one evaluator is required. Please assign evaluators in the Evaluator Assignments page."
- **Slot 1 missing**: "Evaluator 1 (Slot 1) is required. Please assign an evaluator in the Evaluator Assignments page."
- **Slot 2 missing**: "Evaluator 2 (Slot 2) is required when evaluator count is 2 or 3."
- **Slot 3 missing**: "Evaluator 3 (Slot 3) is required when evaluator count is 3."
- **Self-assignment**: "An employee cannot evaluate themselves. Please select different evaluators."
- **Duplicate evaluators**: "Each evaluator must be unique. Please remove duplicate evaluators."
- **Circular dependency**: "Circular dependency detected: [Name] is evaluating this employee, and this employee is evaluating [Name]. Please adjust assignments."
- **Inactive evaluator**: "[Name] is inactive and cannot evaluate. Please assign active evaluators."
- **Invalid evaluator**: "One or more assigned evaluators are invalid or no longer marked as evaluators. Please fix their assignments in Evaluator Assignments page."

**Successful Creation:**
- Modal closes
- Toast: "Performance evaluation created successfully"
- New PE appears in the table with status "Pending"
- PE shows assigned evaluators in the list

---

## 4. Complete Performance Evaluation Workflow

This section covers the full PE lifecycle from three perspectives: Employee, Evaluator, and HR/Admin.

### 4.1 Employee View - Viewing and Completing PEs

#### Prerequisites
- Employee account with assigned evaluators
- At least one PE created by HR

#### Steps

1. **Navigate to Performance Evaluation**
   - Click "Performance" in the sidebar
   - View list of performance evaluations

2. **View PE Details**
   - Click on a PE card to open details
   - See evaluation period, type, and status
   - View assigned evaluators (Slot 1, Slot 2, Slot 3)
   - See current progress (e.g., "1/3 evaluators completed")

3. **Complete Self-Evaluation**
   - Click "Start Self-Evaluation" button
   - Fill out self-assessment form:
     - Rate yourself on various criteria (1-5 scale)
     - Add comments for each section
     - Set goals for next period
   - Click "Submit Self-Evaluation"
   - Status updates to "Self-Evaluation Completed"

4. **View Evaluator Ratings**
   - Once evaluators submit ratings, they appear in the PE
   - View individual evaluator scores and comments
   - See overall calculated score
   - View deliberation notes (if any)

5. **View Final Score**
   - After HR finalizes, see final score
   - View performance rating (e.g., "Exceeds Expectations")
   - View HR comments and action items

#### Expected Outputs

**PE List:**
- Shows all PEs assigned to employee
- Status badges: "Pending", "In Progress", "Completed", "Finalized"
- Progress indicators show evaluator completion

**Self-Evaluation:**
- Form shows all rating criteria
- Save button shows loading state
- Success toast after submission
- Status updates to "Self-Evaluation Completed"

**Evaluator Ratings:**
- Each evaluator's rating appears as they submit
- Scores are displayed with color coding (green for high, red for low)
- Comments are visible below each rating
- Overall score updates automatically

**Final Score:**
- Final score displayed prominently
- Performance rating shown (e.g., "Meets Expectations")
- HR comments and action items visible
- PE marked as "Finalized"

---

### 4.2 Evaluator View - Completing Assigned Evaluations

#### Prerequisites
- Evaluator account with assigned employees to evaluate
- PE created for those employees

#### Steps

1. **Navigate to Performance Evaluation**
   - Click "Performance" in the sidebar
   - View list of evaluations assigned to you

2. **View Assigned PE**
   - Click on a PE card to open details
   - See employee information and evaluation period
   - View employee's self-evaluation (if completed)
   - See which slot you are assigned to (Slot 1, 2, or 3)

3. **Complete Evaluation**
   - Click "Start Evaluation" button
   - Review employee's self-evaluation
   - Fill out evaluator form:
     - Rate employee on criteria (1-5 scale)
     - Provide detailed comments for each section
     - Add specific examples or observations
   - Click "Submit Evaluation"
   - Status updates to "Evaluator [Slot] Completed"

4. **View Other Evaluators' Ratings**
   - After submission, view other evaluators' ratings
   - See overall calculated score
   - View deliberation notes (if any)

#### Expected Outputs

**Assigned PEs List:**
- Shows only PEs where you are an assigned evaluator
- Shows which slot you're assigned to
- Status shows your completion status

**Evaluation Form:**
- Employee's self-evaluation visible for reference
- Rating criteria match evaluation type
- Comments are required for low ratings
- Submit button disabled until all sections completed

**After Submission:**
- Toast: "Evaluation submitted successfully"
- Status updates to "Evaluator [Slot] Completed"
- Other evaluators' ratings become visible (if they submitted)
- Overall score recalculates

---

### 4.3 HR/Admin View - Managing PEs

#### Prerequisites
- HR or Admin account
- Access to Admin Performance page

#### Steps

1. **Navigate to Admin Performance**
   - Click "Admin" in the sidebar
   - Click "Performance Evaluation"

2. **Create New PE**
   - Click "Create Performance Evaluation"
   - Select employee (evaluators auto-populate from assignments)
   - Set evaluation type and period
   - Set evaluator count (1, 2, or 3)
   - Click "Create Performance Evaluation"
   - PE appears in list with status "Pending"

3. **Monitor PE Progress**
   - View PE list with status indicators
   - Filter by status (Pending, In Progress, Completed, Finalized)
   - Click on PE to view details
   - See completion status for each evaluator
   - View self-evaluation status

4. **Review Evaluations**
   - Open PE details
   - Review employee's self-evaluation
   - Review each evaluator's ratings and comments
   - View calculated overall score
   - Check for any discrepancies or issues

5. **Deliberation (Optional)**
   - If evaluators disagree significantly, start deliberation
   - Click "Start Deliberation"
   - Add notes discussing the evaluation
   - Request clarification from evaluators
   - Adjust final score if needed
   - Click "Complete Deliberation"

6. **Finalize PE**
   - Once all evaluations are complete, click "Finalize"
   - Add HR comments and action items
   - Set final performance rating
   - Click "Confirm Finalization"
   - PE status changes to "Finalized"
   - Employee receives notification

7. **Export PE Report**
   - Click "Export" button on PE
   - Select format (PDF)
   - Report includes all ratings, comments, and final score
   - Download automatically

#### Expected Outputs

**PE List:**
- Shows all PEs with status badges
- Progress indicators show evaluator completion
- Filter by status, employee, or period
- Search by employee name

**PE Details:**
- Employee information and evaluation period
- Self-evaluation (if completed)
- Each evaluator's rating with comments
- Calculated overall score
- Deliberation notes (if any)

**Deliberation:**
- Deliberation panel opens
- Can add notes and discussion
- Evaluator ratings can be reviewed
- Score adjustments possible with justification

**Finalization:**
- Confirmation dialog appears
- Final score and rating set
- HR comments added
- Employee notified via email
- PE marked as "Finalized"

**Export:**
- PDF report generated
- Includes all evaluation data
- Downloaded automatically
- Professional formatting

---

### 4.4 PE Status Flow

```
Pending (Created by HR)
  ↓
In Progress (Self-evaluation started or evaluator submissions)
  ↓
Completed (All evaluators submitted, awaiting HR review)
  ↓
Finalized (HR reviewed and finalized)
```

**Status Descriptions:**
- **Pending**: PE created, waiting for self-evaluation and/or evaluator submissions
- **In Progress**: Self-evaluation completed and/or some evaluators have submitted
- **Completed**: All evaluators submitted, awaiting HR finalization
- **Finalized**: HR has reviewed and finalized the evaluation

---

## 5. Notifications and Emails

The system sends both in-app notifications and email notifications at various stages of the PE lifecycle.

### 5.1 Notification Types

**PE Created**
- **Trigger**: HR creates a new Performance Evaluation
- **Recipients**: Employee being evaluated
- **In-app notification**: "Performance evaluation initiated"
- **Email**: Sent to employee with PE details

**Evaluator Assigned**
- **Trigger**: PE is created with evaluator assignments
- **Recipients**: All assigned evaluators (Slot 1, 2, 3)
- **In-app notification**: "Evaluation assignment"
- **Email**: Sent to each evaluator with assignment details

**Self-Assessment Submitted**
- **Trigger**: Employee completes and submits self-evaluation
- **Recipients**: Primary evaluator (Slot 1) and all admins
- **In-app notification**: "Self-assessment submitted"
- **Email**: Sent to primary evaluator and admins

**Evaluation Completed**
- **Trigger**: Evaluator submits their rating
- **Recipients**: Employee and other evaluators
- **In-app notification**: "Evaluation completed"
- **Email**: Sent to notify of completion

**Deliberation Score Revised**
- **Trigger**: HR changes score during deliberation
- **Recipients**: Employee and all evaluators
- **In-app notification**: "Evaluation score revised"
- **Email**: Sent with new score details

**PE Finalized**
- **Trigger**: HR finalizes the PE
- **Recipients**: Employee
- **In-app notification**: "Evaluation finalized"
- **Email**: Sent with final score and rating

**PE Rejected**
- **Trigger**: HR rejects the PE
- **Recipients**: Employee and all evaluators
- **In-app notification**: "Performance evaluation — action required"
- **Email**: Sent with rejection reason

### 5.2 Testing Notifications

#### Steps

1. **Enable Test Mode**
   - Ensure email service is configured
   - Check notification settings in admin panel

2. **Create PE**
   - Create a PE for a test employee
   - Check employee's notification center
   - **Expected**: "Performance evaluation initiated" notification appears
   - **Expected**: Email received by employee

3. **Submit Self-Evaluation**
   - Log in as test employee
   - Complete and submit self-evaluation
   - Log in as primary evaluator
   - Check evaluator's notification center
   - **Expected**: "Self-assessment submitted" notification appears
   - **Expected**: Email received by primary evaluator

4. **Submit Evaluator Rating**
   - Log in as evaluator
   - Complete and submit evaluation
   - Log in as employee
   - Check notification center
   - **Expected**: "Evaluation completed" notification appears

5. **Finalize PE**
   - Log in as HR/admin
   - Finalize the PE
   - Log in as employee
   - Check notification center
   - **Expected**: "Evaluation finalized" notification appears
   - **Expected**: Email received with final score

### 5.3 Expected Notification Behavior

**In-App Notifications:**
- Appear in notification bell icon (top right)
- Show timestamp
- Can be clicked to navigate to relevant PE
- Persist until dismissed
- Grouped by type

**Email Notifications:**
- Sent to user's registered email
- Include PE details (employee name, period, type)
- Include action links (e.g., "View Evaluation")
- Professional formatting with company branding
- Sent immediately after trigger event

**Notification Preferences:**
- Users can manage notification preferences in settings
- Can disable email notifications while keeping in-app
- Can disable specific notification types

---

## 6. Score Calculation and Rating System

### 6.1 Score Calculation

The system calculates performance scores using a **cascade fallback system** where evaluator scores take precedence in order: Evaluator 3 → Evaluator 2 → Evaluator 1 (supervisor).

#### Scoring Components

**Scoring Keys**
The system evaluates employees across multiple scoring criteria (keys):
- KPI scores (kpi1, kpi2, etc.)
- Human Relations
- Job Knowledge
- Quality of Work
- And other evaluation factors

**Cascade Fallback Logic**
For each scoring key, the system uses:
1. **Evaluator 3's score** (if provided and valid)
2. **Evaluator 2's score** (if Evaluator 3's score is missing)
3. **Evaluator 1's score** (if both Evaluator 3 and 2 scores are missing)

**Final Score Formula**
```
Total Score = Sum of all scoring keys (using cascade fallback)
Valid Range: 0-110
```

#### Example

If Evaluator 3 provides partial scores and Evaluator 2 provides others, the system cascades:
- `kpi1`: Uses Evaluator 3's score (if provided)
- `humanRelations`: Uses Evaluator 2's score (if Evaluator 3 didn't provide)
- `jobKnowledge`: Uses Evaluator 1's score (if neither E3 nor E2 provided)

### 6.2 Performance Ratings

Final scores map to performance ratings (based on your system's configuration):

| Score Range | Rating | Description |
|------------|--------|-------------|
| 90-110 | Outstanding | Exceeds all expectations consistently |
| 80-89 | Exceeds Expectations | Consistently exceeds expectations |
| 70-79 | Meets Expectations | Meets all expectations |
| 60-69 | Needs Improvement | Some areas need improvement |
| 0-59 | Unsatisfactory | Does not meet expectations |

### 6.3 Deliberation Score Adjustment

HR can adjust scores during deliberation if evaluators disagree significantly.

#### Steps

1. **Start Deliberation**
   - Click "Start Deliberation" on PE details
   - Review all evaluator ratings and comments
   - Identify discrepancies

2. **Adjust Score**
   - Enter new score (0-110)
   - Provide justification for change
   - Click "Save Adjustment"
   - System validates score is within valid range [0-110]

3. **Notify Stakeholders**
   - System automatically notifies employee and evaluators
   - Email sent with score change details
   - In-app notification appears

#### Expected Outputs

- Score change triggers notifications to all parties
- Justification is recorded in PE history
- Previous score is preserved for audit trail
- Employee can request clarification if needed
- Validation error if score outside 0-110 range

---

## 7. Evaluation Types

The system supports different evaluation types based on employee classification. Each type has specific timing and criteria.

### 7.1 Probationary Evaluations

**For**: Probationary employees

**Available Types**:
- **1st Month**: Initial evaluation after first month
- **3rd Month**: Mid-probation evaluation
- **5th Month**: Final probation evaluation before regularization decision

**Workflow**:
- Usually 1-2 evaluators
- Focus on fit, learning speed, and basic performance
- Can trigger regularization (if score ≥ 70) or termination
- Shorter deliberation period

### 7.2 Contractual Evaluations

**For**: Contractual employees

**Available Types**:
- **1st Month**: Initial evaluation
- **2nd Month**: Progress check
- **3rd Month**: Mid-contract evaluation
- **4th Month**: Progress check
- **5th Month**: Final evaluation before contract renewal decision

**Workflow**:
- Flexible evaluator count (1-3)
- Focus on deliverables and contract compliance
- Can trigger contract renewal or termination
- Regular progress tracking

### 7.3 Fixed Term Evaluations

**For**: Fixed-term employees

**Available Types**:
- **1st Month**: Initial evaluation
- **2nd Month**: Progress check
- **3rd Month**: Mid-term evaluation
- **4th Month**: Progress check
- **5th Month**: Final evaluation before term end

**Workflow**:
- Similar to contractual evaluations
- Focus on project deliverables
- Can trigger contract extension or non-renewal

### 7.4 Regular Evaluations

**For**: Regular/FTE employees

**Available Types**:
- **1st Half**: Jan. 1 - Jun. 30 (Mid-year review)
- **2nd Half**: Jul. 1 - Dec. 31 (Annual review)

**Workflow**:
- Standard 3-evaluator process
- Full deliberation period
- Detailed feedback required
- Comprehensive criteria across all sections
- Can trigger PIP for low scores

---

## 8. Scoring Criteria and Grading

### 8.1 Scoring Sections

The evaluation is divided into three main sections with specific criteria:

**Productivity (Max: 60 points)**
- **Individual KPI 1** (Max: 30) - Job completed as per JD
- **Individual KPI 2** (Max: 10) - Specify for next evaluation period
- **Individual KPI 3** (Max: 10) - Specify for next evaluation period
- **Teamwork / Team KPI** (Max: 10) - Contribution to team KPI targets

**Quality (Max: 30 points)**
- **Quality of Work** (Max: 10) - Ability to produce work that meets or exceeds quality standards (supervisor only)
- **Accuracy** (Max: 10) - Attention to detail and precision in completing tasks (supervisor only)
- **Customer Satisfaction** (Max: 10) - Ability to meet customer expectations and deliver value (supervisor only)

**Professional Behavior (Max: 30 points)**
- **Embrace of MVV** (Max: 10) - Ability to live by Company's Mission, Vision, Values
- **Human Relations & General Conduct** (Max: 10) - Camaraderie and teamwork with co-employees
- **Adherence to Employee Handbook / CR&R** (Max: 10) - Rules and regulations score from HR (HR only)

### 8.2 Grading Scale

Each criterion is graded on a scale from S (best) to E (worst):

| Grade | Score Range | Description |
|-------|------------|-------------|
| S | Highest | Exceeds all expectations |
| A | High | Exceeds requirements most of the time |
| B | Good | Consistently meets requirements |
| C | Fair | Sometimes meets requirements, needs improvement |
| D | Poor | Partially sufficient, needs significant improvement |
| E | Fail | Below expected standards |

### 8.3 Evaluator Permissions

Different evaluators can rate different sections:

- **Employee**: Can rate Productivity and Professional Behavior (except Adherence to CRR)
- **Evaluators (Slot 1, 2, 3)**: Can rate Productivity, Quality, and Professional Behavior (except Adherence to CRR)
- **HR Only**: Can rate Adherence to Employee Handbook / CR&R
- **Supervisor Only**: Quality of Work, Accuracy, Customer Satisfaction

### 8.4 Total Score Calculation

**Maximum Possible Score**: 100 points
**Valid Range**: 0-100 points

The total score is calculated using the cascade fallback system (Evaluator 3 → Evaluator 2 → Evaluator 1) for each scoring key.

---

## 9. PIP and Regularization Integration

### 9.1 Performance Improvement Plan (PIP)

**Trigger**: Score below 60 (Unsatisfactory) or specific concerns

#### Steps

1. **Automatic PIP Trigger**
   - When PE is finalized with unsatisfactory rating
   - System automatically creates PIP
   - HR is notified to review

2. **PIP Setup**
   - HR reviews PE details
   - Sets PIP goals and timeline
   - Assigns PIP monitor (usually Slot 1 evaluator)
   - Employee receives notification

3. **PIP Execution**
   - Employee works on improvement goals
   - Regular check-ins with monitor
   - Progress tracked in system

4. **PIP Completion**
   - After PIP period, new PE created
   - If improved: PIP closed successfully
   - If not improved: May lead to termination

#### Expected Outputs

- PIP automatically created for unsatisfactory ratings
- Employee receives PIP notification with details
- HR can customize PIP goals
- PIP status tracked throughout process

### 9.2 Regularization

**Trigger**: Successful completion of probationary evaluation

#### Steps

1. **Regularization Eligibility**
   - Probationary PE with score ≥ 70
   - No disciplinary issues
   - Attendance meets requirements

2. **Regularization Process**
   - HR reviews probationary PE
   - Confirms regularization eligibility
   - Initiates regularization workflow
   - Updates employee status to "Regular"

3. **Notification**
   - Employee receives regularization confirmation
   - Contract updated
   - Benefits adjusted accordingly

#### Expected Outputs

- Employee status changes from "Probationary" to "Regular"
- Contract type updated
- Benefits package adjusted
- Employee receives confirmation email

---

## 10. Edge Cases to Test

### Circular Dependency
1. Assign Employee A to evaluate Employee B
2. Assign Employee B to evaluate Employee A
3. Try to create PE for Employee A
4. **Expected**: Error message about circular dependency

### Self-Assignment
1. Try to assign Employee A as their own evaluator
2. **Expected**: Error message "An employee cannot evaluate themselves"

### Inactive Evaluator
1. Mark an evaluator as inactive (terminate them)
2. Try to create PE with that evaluator
3. **Expected**: Error message about inactive evaluator
4. In Evaluator Assignments: Stale warning appears in red

### Sequential Slot Validation
1. Set evaluator count to 3
2. Leave Slot 1 empty, fill Slot 2
3. Try to create PE
4. **Expected**: Error "Evaluator 1 (Slot 1) is required"

### Bulk Import Edge Cases
1. Import CSV with invalid `isEvaluator` value (e.g., "maybe")
2. **Expected**: Validation error, import blocked
3. Import CSV with blank `isEvaluator`
4. **Expected**: Treated as `false` (not an evaluator)

### Evaluator Removal
1. Remove an evaluator from pool who has assignments
2. **Expected**: Confirmation dialog, then all assignments cleared
3. Check employees who had that evaluator
4. **Expected**: Slots are now empty, status shows incomplete

---

## 11. Success Criteria

The feature is working correctly if:
- ✅ Bulk import accepts valid `isEvaluator` values and rejects invalid ones
- ✅ Dashboard stats accurately reflect assignment status
- ✅ Evaluators can be added/removed from pool
- ✅ Assignments can be saved and persist correctly
- ✅ Inactive evaluators show stale warnings
- ✅ PE creation auto-populates evaluators from assignments
- ✅ All validation errors prevent invalid PE creation
- ✅ Circular dependency detection works
- ✅ Self-assignment prevention works
- ✅ Sequential slot validation works
- ✅ Removing evaluator clears all their assignments
