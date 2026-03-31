export default function StatusBadge({ status, label: labelProp, size = 'md' }) {
  const styles = {
    // Employee statuses
    active:         { pill: 'bg-green-50 text-green-700 border-green-200',   dot: 'bg-green-500' },
    inactive:       { pill: 'bg-red-50 text-red-700 border-red-200',         dot: 'bg-red-500' },
    'on-leave':     { pill: 'bg-amber-50 text-amber-700 border-amber-200',   dot: 'bg-amber-500' },
    terminated:     { pill: 'bg-gray-100 text-gray-500 border-gray-200',     dot: 'bg-gray-400' },
    // ATS stages
    applied:        { pill: 'bg-blue-50 text-blue-700 border-blue-200',      dot: 'bg-blue-500' },
    screening:      { pill: 'bg-amber-50 text-amber-700 border-amber-200',   dot: 'bg-amber-500' },
    interview:      { pill: 'bg-purple-50 text-purple-700 border-purple-200',dot: 'bg-purple-500' },
    offer:          { pill: 'bg-green-50 text-green-700 border-green-200',   dot: 'bg-green-500' },
    hired:          { pill: 'bg-green-100 text-green-800 border-green-300 ring-1 ring-green-300', dot: 'bg-green-500' },
    rejected:       { pill: 'bg-red-100 text-red-700 border-red-300 ring-1 ring-red-300',         dot: 'bg-red-500' },
    // Job & Draft statuses
    draft:          { pill: 'bg-gray-100 text-gray-500 border-gray-200',     dot: 'bg-gray-400' },
    open:           { pill: 'bg-green-50 text-green-700 border-green-200',   dot: 'bg-green-500' },
    closed:         { pill: 'bg-red-50 text-red-700 border-red-200',         dot: 'bg-red-500' },
    paused:         { pill: 'bg-amber-50 text-amber-700 border-amber-200',   dot: 'bg-amber-500' },
    // Performance Evaluation statuses
    'self-rating':        { pill: 'bg-amber-50 text-amber-700 border-amber-200',   dot: 'bg-amber-500' },
    'supervisor-rating':  { pill: 'bg-blue-50 text-blue-700 border-blue-200',      dot: 'bg-blue-500' },
    acknowledged:         { pill: 'bg-purple-50 text-purple-700 border-purple-200',dot: 'bg-purple-500' },
    // Performance Evaluation dispositions
    fail:           { pill: 'bg-red-50 text-red-700 border-red-200',         dot: 'bg-red-500' },
    'next-pe':      { pill: 'bg-amber-50 text-amber-700 border-amber-200',   dot: 'bg-amber-500' },
    regularize:     { pill: 'bg-green-50 text-green-700 border-green-200',   dot: 'bg-green-500' },
    // General
    pending:        { pill: 'bg-amber-50 text-amber-700 border-amber-200',   dot: 'bg-amber-500' },
    approved:       { pill: 'bg-green-50 text-green-700 border-green-200',   dot: 'bg-green-500' },
    completed:      { pill: 'bg-green-50 text-green-700 border-green-200',   dot: 'bg-green-500' },
    cancelled:      { pill: 'bg-red-50 text-red-700 border-red-200',         dot: 'bg-red-500' },
    'not-started':  { pill: 'bg-gray-100 text-gray-500 border-gray-200',     dot: 'bg-gray-400' },
    // Priority
    urgent:         { pill: 'bg-red-50 text-red-700 border-red-200',         dot: 'bg-red-500' },
    high:           { pill: 'bg-orange-50 text-orange-700 border-orange-200',dot: 'bg-orange-500' },
    normal:         { pill: 'bg-blue-50 text-blue-700 border-blue-200',      dot: 'bg-blue-500' },
    low:            { pill: 'bg-gray-100 text-gray-500 border-gray-200',     dot: 'bg-gray-400' },
    // Misc
    overdue:        { pill: 'bg-red-50 text-red-700 border-red-200',         dot: 'bg-red-500' },
    quiet:          { pill: 'bg-gray-100 text-gray-500 border-gray-200',     dot: 'bg-gray-400' },
  };

  const labelMap = {
    'on-leave':           'On leave',
    'not-started':        'Not started',
    'self-rating':        'Self rating',
    'supervisor-rating':  'Supervisor rating',
    'next-pe':            'Proceed to next PE',
    regularize:           'For Regularization',
    hired:                'Hired',
    rejected:             'Rejected',
  };

  const key = status?.toLowerCase?.() ?? '';
  const config = styles[key];
  const styleClass = config ? config.pill : 'bg-gray-100 text-gray-500 border-gray-200';
  const dotClass   = config ? config.dot  : 'bg-gray-400';

  const label = labelProp
    ?? labelMap[key]
    ?? (status ? status.charAt(0).toUpperCase() + status.slice(1) : '—');

  const sizeClass = size === 'sm'
    ? 'text-[10px] px-2 py-0.5'
    : 'text-[11px] px-2.5 py-0.5';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-medium border ${sizeClass} ${styleClass}`}>
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotClass}`} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      {label}
    </span>
  );
}
