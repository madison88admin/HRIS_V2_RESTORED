import React from 'react';
import { Link } from 'react-router-dom';
import LoadingSpinner from './LoadingSpinner';

export const ICON_PATHS = {
  requests: (
    <>
      <path d="M4 2h8a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V3a1 1 0 011-1z" />
      <path d="M6 7h4M6 10h2" />
    </>
  ),
  training: (
    <>
      <rect x="2" y="3" width="12" height="9" rx="1" />
      <path d="M6 12v2M10 12v2M4 12h8" />
    </>
  ),
  interviews: (
    <>
      <rect x="2" y="3" width="12" height="11" rx="1" />
      <path d="M2 7h12M6 2v2M10 2v2M6 10l4 0M8 9v2" />
    </>
  ),
  inquiries: (
    <>
      <rect x="2" y="4" width="12" height="9" rx="1" />
      <path d="M2 4l6 5 6-5" />
    </>
  ),
  offboarding: (
    <>
      <circle cx="7" cy="5" r="3" />
      <path d="M2 14c0-3 2-5 5-5M11 10l3 2-3 2M11 12h4" />
    </>
  ),
  preEmployment: (
    <>
      <rect x="3" y="2" width="10" height="13" rx="1" />
      <path d="M6 2h4v2H6zM6 8h4M6 11h2" />
    </>
  ),
  onboarding: (
    <>
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
      <path d="M5.5 6.5h5M5.5 9h3" />
      <path d="M10.5 4.5l1 1 2-2" />
    </>
  ),
};

export function ActionItemRow({ item, tier }) {
  const countClass = tier === 1 ? 'text-red-600' : 'text-amber-600';
  const urgencyBadge = item.urgency === 'overdue'
    ? { label: 'Overdue', className: 'bg-red-100 text-red-700 border-red-200' }
    : item.urgency === 'due-soon'
      ? { label: 'Due Soon', className: 'bg-amber-100 text-amber-700 border-amber-200' }
      : null;

  return (
    <Link
      to={item.href}
      className="flex items-center gap-2.5 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 hover:bg-gray-100 transition-colors"
    >
      <div
        className={`w-8 h-8 rounded-lg flex-shrink-0 inline-flex items-center justify-center ${item.iconBg}`}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke={item.iconStroke}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {ICON_PATHS[item.icon]}
        </svg>
      </div>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-1.5 min-w-0">
          <p className="text-[12px] font-medium text-brand-primary truncate">{item.label}</p>
          {urgencyBadge ? (
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-wide ${urgencyBadge.className}`}>
              {urgencyBadge.label}
            </span>
          ) : null}
        </span>
        <p className="text-[10px] text-gray-500 truncate">{item.subtitle}</p>
      </span>
      <span className={`text-[14px] font-bold flex-shrink-0 ${countClass}`}>{item.count}</span>
    </Link>
  );
}

export function PendingActionsCard({ data, isLoading }) {
  if (isLoading) {
    return (
      <div className="h-32 flex items-center justify-center">
        <LoadingSpinner size="sm" />
      </div>
    );
  }

  const hasTier1Items =
    data.expiredTrainingsCount > 0 ||
    data.missedInterviewsCount > 0 ||
    data.onboardingChecklistOverdueCount > 0 ||
    data.pendingPEOverdueCount > 0;

  const hasTier2Items =
    data.unreadInquiriesCount > 0 ||
    data.overdueOffboardingCount > 0 ||
    data.preEmploymentCount > 0 ||
    data.pendingRequestsCount > 0 ||
    data.trainingDueSoonCount > 0 ||
    data.onboardingChecklistDueSoonCount > 0 ||
    data.pendingPEDueSoonCount > 0 ||
    data.onboardingChecklistCount > 0;

  const tier3Items = [
    { key: 'leaveRequests', label: 'Leave Requests', count: data.leaveRequestsCount },
    { key: 'draftJobs', label: 'Draft Jobs', count: data.draftJobsCount },
    { key: 'activePips', label: 'Active PIPs', count: data.activePipsCount },
    { key: 'surveysOverdue', label: 'Surveys Overdue', count: data.surveysOverdueCount },
  ].filter((item) => item.count === 0);

  const allSystemsClear =
    !hasTier1Items &&
    !hasTier2Items &&
    data.leaveRequestsCount === 0 &&
    data.draftJobsCount === 0 &&
    data.activePipsCount === 0 &&
    data.surveysOverdueCount === 0;

  const tier1Items = [
    {
      key: 'expiredTrainings',
      label: 'Expired Trainings',
      subtitle: data.subtitles.expiredTrainings,
      count: data.expiredTrainingsCount,
      href: '/admin/training',
      iconBg: 'bg-red-50',
      iconStroke: '#a32d2d',
      icon: 'training',
      urgency: 'overdue',
    },
    {
      key: 'missedInterviews',
      label: 'Missed Interviews',
      subtitle: data.subtitles.missedInterviews,
      count: data.missedInterviewsCount,
      href: '/admin/interviews',
      iconBg: 'bg-red-50',
      iconStroke: '#a32d2d',
      icon: 'interviews',
    },
    {
      key: 'onboardingChecklistOverdue',
      label: 'Overdue Checklists',
      subtitle: 'Checklist items past due date',
      count: data.onboardingChecklistOverdueCount,
      href: '/admin/onboarding',
      iconBg: 'bg-red-50',
      iconStroke: '#a32d2d',
      icon: 'onboarding',
      urgency: 'overdue',
    },
    {
      key: 'performanceEvaluationsOverdue',
      label: 'Performance Evaluations',
      subtitle: data.subtitles.performanceEvaluationsOverdue,
      count: data.pendingPEOverdueCount,
      href: '/admin/performance',
      iconBg: 'bg-red-50',
      iconStroke: '#a32d2d',
      icon: 'training',
      urgency: 'overdue',
    },
  ];

  const tier2Items = [
    {
      key: 'pendingRequests',
      label: 'Pending Requests',
      subtitle: data.subtitles.pendingRequests,
      count: data.pendingRequestsCount,
      href: '/admin/requests',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'requests',
    },
    {
      key: 'unreadInquiries',
      label: 'Unread Inquiries',
      subtitle: data.subtitles.unreadInquiries,
      count: data.unreadInquiriesCount,
      href: '/admin/inquiries',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'inquiries',
    },
    {
      key: 'overdueOffboarding',
      label: 'Overdue Offboarding',
      subtitle: data.subtitles.overdueOffboarding,
      count: data.overdueOffboardingCount,
      href: '/admin/offboarding',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'offboarding',
    },
    {
      key: 'preEmployment',
      label: 'Pre-Employment',
      subtitle: data.subtitles.preEmployment,
      count: data.preEmploymentCount,
      href: '/admin/pre-employment',
      iconBg: 'bg-blue-50',
      iconStroke: '#185FA5',
      icon: 'preEmployment',
    },
    {
      key: 'trainingDueSoon',
      label: 'Training Expirations',
      subtitle: data.subtitles.trainingDueSoon,
      count: data.trainingDueSoonCount,
      href: '/admin/training',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'training',
      urgency: 'due-soon',
    },
    {
      key: 'onboardingChecklistsDueSoon',
      label: 'Onboarding Checklists',
      subtitle: data.subtitles.onboardingChecklistsDueSoon,
      count: data.onboardingChecklistDueSoonCount,
      href: '/admin/onboarding',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'onboarding',
      urgency: 'due-soon',
    },
    {
      key: 'performanceEvaluationsDueSoon',
      label: 'Performance Evaluations',
      subtitle: data.subtitles.performanceEvaluationsDueSoon,
      count: data.pendingPEDueSoonCount,
      href: '/admin/performance',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'training',
      urgency: 'due-soon',
    },
  ];

  return (
    <>
      {hasTier1Items && (
        <div className="mb-3">
          <p className="text-[9px] font-bold uppercase tracking-wider text-red-500 mb-1.5">
            Needs immediate attention
          </p>
          <div className="space-y-1.5">
            {tier1Items.filter((a) => a.count > 0).map((a) => (
              <ActionItemRow key={a.key} item={a} tier={1} />
            ))}
          </div>
        </div>
      )}

      {hasTier2Items && (
        <div className="mb-3">
          <p className="text-[9px] font-bold uppercase tracking-wider text-amber-600 mb-1.5">
            Also needs attention
          </p>
          <div className="space-y-1.5">
            {tier2Items.filter((a) => a.count > 0).map((a) => (
              <ActionItemRow key={a.key} item={a} tier={2} />
            ))}
          </div>
        </div>
      )}

      {tier3Items.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-1">
          {tier3Items.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 rounded-full bg-green-50 border border-green-200 px-2 py-0.5 text-[10px] font-medium text-green-700"
            >
              <svg
                width="8"
                height="8"
                viewBox="0 0 10 10"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M2 5l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {chip.label}
            </span>
          ))}
        </div>
      )}

      {allSystemsClear && (
        <div className="flex items-center gap-2 rounded-lg bg-green-50 border border-green-200 px-3 py-3">
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="#16a34a"
            strokeWidth="2"
          >
            <circle cx="8" cy="8" r="7" />
            <path d="M5 8l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div>
            <p className="text-[12px] font-semibold text-green-700">All systems clear</p>
            <p className="text-[10px] text-green-600">No pending actions at this time</p>
          </div>
        </div>
      )}
    </>
  );
}
