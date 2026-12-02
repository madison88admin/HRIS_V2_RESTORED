const styles = {
  // Employee
  active:           'bg-success-bg text-success-text border-success-border',
  inactive:         'bg-danger-bg text-danger-text border-danger-border',
  'on-leave':       'bg-warning-bg text-warning-text border-warning-border',
  terminated:       'bg-gray-100 text-gray-500 border-gray-200',
  probationary:     'bg-warning-bg text-warning-text border-warning-border',
  regular:          'bg-success-bg text-success-text border-success-border',
  'fixed-term':     'bg-info-bg text-info-text border-info-border',
  intern:           'bg-gray-100 text-gray-600 border-gray-200',
  // ATS
  applied:          'bg-info-bg text-info-text border-info-border',
  screening:        'bg-warning-bg text-warning-text border-warning-border',
  interview:        'bg-purple-50 text-purple-700 border-purple-200',
  'pre-employment': 'bg-info-bg text-info-text border-info-border',
  offer:            'bg-success-bg text-success-text border-success-border',
  hired:            'bg-green-100 text-green-800 border-green-300',
  rejected:         'bg-danger-bg text-danger-text border-danger-border',
  // Job
  draft:            'bg-gray-100 text-gray-500 border-gray-200',
  open:             'bg-success-bg text-success-text border-success-border',
  closed:           'bg-danger-bg text-danger-text border-danger-border',
  paused:           'bg-warning-bg text-warning-text border-warning-border',
  // PE statuses
  'administratively-closed': 'bg-gray-100 text-gray-700 border-gray-300',
  'self-rating':        'bg-warning-bg text-warning-text border-warning-border',
  'supervisor-rating':  'bg-info-bg text-info-text border-info-border',
  'evaluator2-review':  'bg-teal-50 text-teal-700 border-teal-200',
  'evaluator3-review':  'bg-orange-50 text-orange-700 border-orange-200',
  'under-review':       'bg-amber-50 text-amber-700 border-amber-200',
  acknowledged:         'bg-green-50 text-green-700 border-green-200',
  'pending-acknowledgment': 'bg-green-50 text-green-700 border-green-200',
  deliberation:         'bg-amber-100 text-amber-700 border-amber-300',
  // PE dispositions
  fail:             'bg-danger-bg text-danger-text border-danger-border',
  'next-pe':        'bg-warning-bg text-warning-text border-warning-border',
  regularize:       'bg-success-bg text-success-text border-success-border',
  'regularize-pending': 'bg-info-bg text-info-text border-info-border',
  // General
  submitted:        'bg-success-bg text-success-text border-success-border',
  overdue:          'bg-danger-bg text-danger-text border-danger-border',
  'due-soon':       'bg-amber-100 text-amber-700 border-amber-200',
  'in-progress':    'bg-info-bg text-info-text border-info-border',
  pending:          'bg-warning-bg text-warning-text border-warning-border',
  approved:         'bg-success-bg text-success-text border-success-border',
  completed:        'bg-success-bg text-success-text border-success-border',
  cancelled:        'bg-danger-bg text-danger-text border-danger-border',
  'not-started':    'bg-gray-100 text-gray-500 border-gray-200',
  // Priority
  urgent:           'bg-danger-bg text-danger-text border-danger-border',
  high:             'bg-orange-50 text-orange-700 border-orange-200',
  normal:           'bg-info-bg text-info-text border-info-border',
  low:              'bg-gray-100 text-gray-500 border-gray-200',
  // Roles
  admin:            'bg-purple-50 text-purple-700 border-purple-200',
  'super-admin':    'bg-purple-100 text-purple-800 border-purple-300',
  hr:               'bg-teal-50 text-teal-700 border-teal-200',
  employee:         'bg-info-bg text-info-text border-info-border',
  applicant:        'bg-gray-100 text-gray-600 border-gray-200',
};

const labels = {
  'administratively-closed': 'Administratively Closed',
  active:           'Active',
  inactive:         'Inactive',
  'on-leave':       'On Leave',
  terminated:       'Terminated',
  probationary:     'Probationary',
  regular:          'Regular',
  'fixed-term':     'Fixed-term',
  intern:           'Intern',
  applied:          'Applied',
  screening:        'Screening',
  interview:        'Interview',
  'pre-employment': 'Pre-Employment',
  offer:            'Offer',
  hired:            'Hired',
  rejected:         'Rejected',
  draft:            'Draft',
  open:             'Open',
  closed:           'Closed',
  paused:           'Paused',
  submitted:        'Submitted',
  overdue:          'Overdue',
  'due-soon':       'Due Soon',
  pending:          'Pending',
  approved:         'Approved',
  completed:        'Completed',
  cancelled:        'Cancelled',
  'not-started':    'Not Started',
  'in-progress':    'In Progress',
  'self-rating':    'Self Rating',
  'supervisor-rating': 'Supervisor Rating',
  'evaluator2-review': 'Evaluator 2 Review',
  'evaluator3-review': 'Evaluator 3 Review',
  'under-review':   'Under Review',
  acknowledged:     'Acknowledged',
  'pending-acknowledgment': 'Pending Acknowledgment',
  deliberation:     'Deliberation',
  fail:             'Fail',
  'next-pe':        'Proceed to Next PE',
  regularize:       'For Regularization',
  'regularize-pending': 'Regularize Pending',
  urgent:           'Urgent',
  high:             'High',
  normal:           'Normal',
  low:              'Low',
  admin:            'Admin',
  'super-admin':    'Super Admin',
  hr:               'HR',
  employee:         'Employee',
  applicant:        'Applicant',
};

const sizes = {
  sm: 'px-2 py-0.5 text-[10px]',
  md: 'px-2.5 py-0.5 text-xs',
  lg: 'px-3 py-1 text-[14px]',
};

export default function StatusBadge({ status, dot = false, size = 'md' }) {
  const key = status?.toLowerCase?.() ?? '';
  const colorClass = styles[key] ?? 'bg-gray-100 text-gray-500 border-gray-200';
  const sizeClass = sizes[size] ?? sizes.md;
  const label = labels[key] ?? (status ? status.charAt(0).toUpperCase() + status.slice(1) : '—');

  return (
    <span
      aria-label={label}
      className={`inline-flex items-center gap-1.5 rounded-full font-medium border ${sizeClass} ${colorClass}`}
    >
      {dot && (
        <span className="w-1.5 h-1.5 rounded-full bg-current flex-shrink-0" />
      )}
      {label}
    </span>
  );
}
