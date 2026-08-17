import React from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  ClipboardCheck,
  FileCheck,
  LogOut,
  Mail,
  MessageSquare,
  TrendingUp,
} from 'lucide-react';
import LoadingSpinner from './LoadingSpinner';
import { DUE_SOON_WINDOW_DAYS } from '@shared/dashboardWindows';

export const ICON_COMPONENTS = {
  requests: MessageSquare,
  training: BookOpen,
  interviews: Calendar,
  inquiries: Mail,
  offboarding: LogOut,
  preEmployment: FileCheck,
  onboarding: ClipboardCheck,
  performance: TrendingUp,
};

export function ActionItemRow({ item, tier }) {
  const countClass = tier === 1 ? 'text-red-600' : 'text-amber-600';
  const Icon = ICON_COMPONENTS[item.icon] || MessageSquare;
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
        <Icon size={16} color={item.iconStroke} strokeWidth={1.8} />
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
    data.pendingPEOverdueCount > 0 ||
    data.surveysOverdueCount > 0;

  const hasTier2Items =
    data.needsSchedulingInterviewsCount > 0 ||
    data.unreadInquiriesCount > 0 ||
    data.overdueOffboardingCount > 0 ||
    data.preEmploymentCount > 0 ||
    data.pendingRequestsCount > 0 ||
    data.trainingDueSoonCount > 0 ||
    data.onboardingChecklistDueSoonCount > 0 ||
    data.pendingPEDueSoonCount > 0 ||
    data.performanceNeedsCreateCount > 0 ||
    data.surveysDueSoonCount > 0;

  // Prefer showing 'overdue' when any overdue items exist; otherwise show 'due-soon'
  const performanceCreateBadge = data.performanceNeedsCreateOverdueCount > 0
    ? 'overdue'
    : data.performanceNeedsCreateDueSoonCount > 0
      ? 'due-soon'
      : null;

  // Note: 'Leave Requests' was removed — no leave-request flow exists (the request
  // module's type enum is meeting/talent/incident), so the old chip was always 0.
  const tier3Items = [
    { key: 'draftJobs', label: 'Draft Jobs', count: data.draftJobsCount },
    { key: 'activePips', label: 'Active PIPs', count: data.activePipsCount },
  ].filter((item) => item.count === 0);

  const allSystemsClear =
    !hasTier1Items &&
    !hasTier2Items &&
    data.draftJobsCount === 0 &&
    data.activePipsCount === 0 &&
    data.performanceNeedsCreateCount === 0 &&
    data.surveysOverdueCount === 0 &&
    data.surveysDueSoonCount === 0;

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
      subtitle: 'Employees with checklist items past due date',
      count: data.onboardingChecklistOverdueCount,
      href: '/admin/onboarding?overdue=1',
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
      icon: 'performance',
      urgency: 'overdue',
    },
    {
      key: 'surveysOverdue',
      label: 'Surveys Overdue',
      subtitle: data.subtitles.surveysOverdue || 'Surveys past due date',
      count: data.surveysOverdueCount,
      href: '/admin/onboarding-surveys?status=overdue',
      iconBg: 'bg-red-50',
      iconStroke: '#a32d2d',
      icon: 'onboarding',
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
      key: 'needsSchedulingInterviews',
      label: 'Needs Scheduling',
      subtitle: data.subtitles.needsSchedulingInterviews,
      count: data.needsSchedulingInterviewsCount,
      href: '/admin/interviews',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'interviews',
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
      key: 'performanceEvaluationsCreate',
      label: 'Need New Performance Evaluation',
      subtitle: data.subtitles.performanceEvaluationsCreate,
      count: data.performanceNeedsCreateCount,
      href: '/admin/performance',
      iconBg: 'bg-blue-50',
      iconStroke: '#185FA5',
      icon: 'performance',
      urgency: performanceCreateBadge,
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
      icon: 'performance',
      urgency: 'due-soon',
    },
    {
      key: 'surveysDueSoon',
      label: 'Surveys Due Soon',
      subtitle: data.subtitles.surveysDueSoon || `Surveys due within the next ${DUE_SOON_WINDOW_DAYS} days`,
      count: data.surveysDueSoonCount,
      href: '/admin/onboarding-surveys?status=due-soon',
      iconBg: 'bg-amber-50',
      iconStroke: '#854f0b',
      icon: 'onboarding',
      urgency: 'due-soon',
    },
  ];

  return (
    <>
      {hasTier1Items && (
        <div className="mb-3">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.10em] text-red-600 mb-1.5">
            Needs immediate attention
          </p>
          <div className="space-y-1.5 overflow-y-auto pr-1" style={{ maxHeight: '11rem' }}>
            {tier1Items.filter((a) => a.count > 0).map((a) => (
              <ActionItemRow key={a.key} item={a} tier={1} />
            ))}
          </div>
        </div>
      )}

      {hasTier2Items && (
        <div className="mb-3">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.10em] text-amber-700 mb-1.5">
            Also needs attention
          </p>
          <div className="space-y-1.5 overflow-y-auto pr-1" style={{ maxHeight: '11rem' }}>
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
