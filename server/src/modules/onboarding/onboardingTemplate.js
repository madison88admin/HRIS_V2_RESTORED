const ONBOARDING_WORKFLOW_TEMPLATE = [
  // Pre-onboarding (6 steps)
  { key: 'document-requirements', title: 'Document Requirements Checklist', ownerRole: 'hr', phase: 'pre-onboarding', dueInDays: 1 },
  { key: 'gov-benefits-registration', title: 'Government Benefits Registration', ownerRole: 'hr', phase: 'pre-onboarding', dueInDays: 2 },
  { key: 'm88-email-it-request', title: 'M88 Email + Computer Request to IT', ownerRole: 'it', phase: 'pre-onboarding', dueInDays: 1 },
  { key: 'company-email-auto-assign', title: 'Company Email Auto-Assign', ownerRole: 'it', phase: 'pre-onboarding', dueInDays: 1 },
  { key: 'workspace-arrangement', title: 'Workspace Arrangement', ownerRole: 'admin', phase: 'pre-onboarding', dueInDays: 2 },
  { key: 'attendance-confirmation', title: 'Confirmation of Attendance from Employee', ownerRole: 'employee', phase: 'pre-onboarding', dueInDays: 1 },

  // Onboarding (15 steps)
  { key: 'employee-intro-email', title: 'Employee Introduction Email', ownerRole: 'hr', phase: 'onboarding', dueInDays: 1 },
  { key: 'onsite-team-intro', title: 'Onsite Employee Introduction with the Team', ownerRole: 'hr', phase: 'onboarding', dueInDays: 2 },
  { key: 'new-hire-kit', title: 'New Hire Kit Issuance (ID + Planner)', ownerRole: 'hr', phase: 'onboarding', dueInDays: 2 },
  { key: 'biometrics-registration', title: 'Biometrics Registration', ownerRole: 'hr', phase: 'onboarding', dueInDays: 2 },
  { key: 'employment-contract', title: 'Employment Contract Issuance', ownerRole: 'hr', phase: 'onboarding', dueInDays: 1 },
  { key: 'nda-issuance', title: 'NDA Issuance', ownerRole: 'hr', phase: 'onboarding', dueInDays: 1 },
  { key: 'atm-application', title: 'ATM Application', ownerRole: 'hr', phase: 'onboarding', dueInDays: 3 },
  { key: 'file-201-update', title: '201 File Update', ownerRole: 'hr', phase: 'onboarding', dueInDays: 5 },
  { key: 'hr-orientation', title: 'HR Orientation', ownerRole: 'hr', phase: 'onboarding', dueInDays: 3 },
  { key: 'business-introduction', title: 'Business Introduction', ownerRole: 'hr', phase: 'onboarding', dueInDays: 3 },
  { key: 'employee-handbook', title: 'Employee Handbook Discussion', ownerRole: 'hr', phase: 'onboarding', dueInDays: 3 },
  { key: 'dept-training-tracking', title: 'Departmental Training Tracking', ownerRole: 'admin', phase: 'onboarding', dueInDays: 10 },
  { key: 'pre-joining-feedback', title: 'Pre-Joining Experience Feedback Form', ownerRole: 'employee', phase: 'onboarding', dueInDays: 14 },
  { key: 'survey-week-1', title: '1st Week Onboarding Survey', ownerRole: 'employee', phase: 'onboarding', dueInDays: 7 },
  { key: 'monthly-checkin', title: '1st Month Weekly Check-in', ownerRole: 'hr', phase: 'onboarding', dueInDays: 30 },

  // Post-onboarding (11 steps) - surveys precede their corresponding PE
  { key: 'survey-30-day', title: '30-Day Onboarding Survey Form', ownerRole: 'employee', phase: 'post-onboarding', dueInDays: 30 },
  { key: 'pe-1st-month', title: '1st Month Performance Evaluation', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 30 },
  { key: 'survey-90-day', title: '90-Day Onboarding Survey Form', ownerRole: 'employee', phase: 'post-onboarding', dueInDays: 90 },
  { key: 'pe-3rd-month', title: '3rd Month Performance Evaluation', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 90 },
  { key: 'survey-120-day', title: '120-Day Onboarding Survey Form', ownerRole: 'employee', phase: 'post-onboarding', dueInDays: 120 },
  { key: 'pe-5th-month', title: '5th Month Performance Evaluation', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 150 },
  { key: 'pip-flow', title: 'Performance Improvement Plan (PIP) Flow', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 150 },
  { key: 'regularization-trigger', title: 'Regularization or Termination Trigger', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 180 },
  { key: 'hmo-enrollment', title: 'HMO Enrollment', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 180 },
  { key: 'idp-creation', title: 'IDP Creation', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 180 },
  { key: 'payroll-benefits-update', title: 'Payroll + Benefits Update', ownerRole: 'hr', phase: 'post-onboarding', dueInDays: 180 },
];

export const buildDefaultOnboardingChecklist = ({ autoCompleteKeys = [], completedBy = null } = {}) => {
  const completedKeySet = new Set(autoCompleteKeys);
  const now = new Date();

  return ONBOARDING_WORKFLOW_TEMPLATE.map((item, index) => {
    const isCompleted = completedKeySet.has(item.key);
    return {
      key: item.key,
      title: item.title,
      ownerRole: item.ownerRole,
      phase: item.phase,
      stepOrder: index + 1,
      status: isCompleted ? 'completed' : 'pending',
      dueInDays: item.dueInDays,
      completedAt: isCompleted ? now : null,
      completedBy: isCompleted ? completedBy : null,
      completionNote: '',
    };
  });
};

export const getOnboardingStatusFromChecklist = (checklist = []) => {
  if (!Array.isArray(checklist) || checklist.length === 0) {
    return 'pending';
  }

  const completedCount = checklist.filter((item) => item.status === 'completed').length;
  if (completedCount === 0) return 'pending';
  if (completedCount === checklist.length) return 'completed';
  return 'in-progress';
};

export { ONBOARDING_WORKFLOW_TEMPLATE };
