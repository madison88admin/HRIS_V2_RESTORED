import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/api';
import { PageHeader, Card, StatusBadge, Table, LoadingSpinner, Button } from '../../components/ui';
import { toNumber, firstNumeric } from '../../utils/toNumber';
import { useAuthStore } from '../../store/authStore';

const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];

const STAGE_BAR_CLASSES = {
  applied:   'bg-sky-500',
  screening: 'bg-amber-500',
  interview: 'bg-violet-500',
  offer:     'bg-emerald-500',
  hired:     'bg-green-500',
  rejected:  'bg-red-500',
};

const timeOfDay = (() => {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
})();

const formattedDate = new Date().toLocaleDateString('en-US', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

// ── Icons ────────────────────────────────────────────────────────────────────

function IconUsers({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <path d="M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 20v-1a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function IconBriefcase({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M3 12h18" />
    </svg>
  );
}

function IconDoc({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <rect x="6" y="3" width="12" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </svg>
  );
}

function IconCalendar({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18M8 14h3M13 14h3M8 17h3" />
    </svg>
  );
}

function IconWarning({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
    </svg>
  );
}

// ── Stat Card (Section 3 & 4) ────────────────────────────────────────────────

function StatCard({ label, value, iconEl, iconBg, badge, badgeColor }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-2 mb-2">
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{label}</p>
        <span className={`inline-flex items-center justify-center w-9 h-9 rounded-lg ${iconBg}`}>
          {iconEl}
        </span>
      </div>
      <p className="text-3xl font-bold text-brand-primary leading-none">{value}</p>
      {badge != null && (
        <p className={`text-xs mt-2 font-medium ${badgeColor}`}>{badge}</p>
      )}
    </Card>
  );
}

// ── Action Card (Section 4) ──────────────────────────────────────────────────

function ActionCard({ label, count, threshold }) {
  let countColor = 'text-gray-400';
  if (count > 0 && (threshold == null || count <= threshold)) countColor = 'text-brand-accent';
  if (threshold != null && count > threshold) countColor = 'text-red-600';

  return (
    <Card>
      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">{label}</p>
      <p className={`text-3xl font-bold leading-none ${countColor}`}>{count}</p>
    </Card>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const { user } = useAuthStore();

  const adminFirstName =
    user?.name?.given_name ||
    user?.personalInfo?.givenName ||
    user?.firstName ||
    'Admin';

  const fetchDashboard = async () => {
    try {
      setIsLoading(true);
      setError('');
      const res = await api.get('/reports/dashboard');
      setStats(res.data?.data || res.data || null);
    } catch (err) {
      const message = err.response?.data?.error || 'Failed to load dashboard data.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  // ── Task 14.7: Loading & Error states ──────────────────────────────────────

  if (isLoading) {
    return <LoadingSpinner isFullPage />;
  }

  if (error) {
    return (
      <div className="w-full px-6 py-5">
        <div className="bg-red-50 border-l-4 border-red-500 rounded-lg p-4 flex items-center justify-between">
          <p className="text-sm text-red-700">{error}</p>
          <Button variant="outline" size="sm" onClick={fetchDashboard}>Retry</Button>
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="w-full px-6 py-5">
        <div className="bg-red-50 border-l-4 border-red-500 rounded-lg p-4 flex items-center justify-between">
          <p className="text-sm text-red-700">Failed to load dashboard data.</p>
          <Button variant="outline" size="sm" onClick={fetchDashboard}>Retry</Button>
        </div>
      </div>
    );
  }

  // ── Derived values ─────────────────────────────────────────────────────────

  const totalApplications = stats.applications?.total || 0;
  const totalJobs = (stats.jobs?.active || 0) + (stats.jobs?.draft || 0) + (stats.jobs?.closed || 0);

  const interviewStats   = { missed: stats.interviews?.missed || 0 };
  const offboardingStats = { overdue: stats.offboarding?.overdue || 0 };
  const dashboardStats   = {
    expiredTrainings: stats.training?.expired || 0,
    pendingRequests:  stats.requests?.pending || 0,
    unreadInquiries:  stats.inquiries?.unread || 0,
  };

  // ── Task 14.2: Alert level ─────────────────────────────────────────────────

  let alertColor, alertMessage;
  if (
    interviewStats.missed > 0 ||
    offboardingStats.overdue > 0 ||
    dashboardStats.expiredTrainings > 0
  ) {
    alertColor = 'red';
    const parts = [];
    if (interviewStats.missed > 0)        parts.push(`${interviewStats.missed} missed interview${interviewStats.missed > 1 ? 's' : ''}`);
    if (offboardingStats.overdue > 0)     parts.push(`${offboardingStats.overdue} overdue offboarding task${offboardingStats.overdue > 1 ? 's' : ''}`);
    if (dashboardStats.expiredTrainings > 0) parts.push(`${dashboardStats.expiredTrainings} expired training${dashboardStats.expiredTrainings > 1 ? 's' : ''}`);
    alertMessage = `Urgent: ${parts.join(', ')} require immediate attention.`;
  } else if (dashboardStats.pendingRequests > 10 || dashboardStats.unreadInquiries > 0) {
    alertColor = 'amber';
    const parts = [];
    if (dashboardStats.pendingRequests > 10) parts.push(`${dashboardStats.pendingRequests} pending requests`);
    if (dashboardStats.unreadInquiries > 0)  parts.push(`${dashboardStats.unreadInquiries} unread inquir${dashboardStats.unreadInquiries > 1 ? 'ies' : 'y'}`);
    alertMessage = `Heads up: ${parts.join(' and ')} need your review.`;
  } else {
    alertColor = 'blue';
    alertMessage = 'All clear — no urgent items today.';
  }

  // ── Task 14.3: Primary stat row values ────────────────────────────────────

  const openRate  = totalJobs > 0 ? Math.round((stats.jobs?.active || 0) / totalJobs * 100) : 0;
  const hireRate  = totalApplications > 0
    ? Math.round((stats.applications?.byStage?.hired || 0) / totalApplications * 100)
    : 0;

  // ── Task 14.4: Action-required row values ─────────────────────────────────

  const pendingRequests  = stats.requests?.pending || 0;
  const unreadInquiries  = stats.inquiries?.unread || 0;
  const expiredTrainings = stats.training?.expired || 0;
  const preEmploymentPending =
    (stats.preEmployment?.inProgress || 0) + (stats.preEmployment?.notStarted || 0);

  // ── Task 14.5: ATS pipeline conversion ────────────────────────────────────

  const stageCounts = STAGES.map((s) => stats.applications?.byStage?.[s] || 0);

  const recentAppColumns = [
    { key: 'fullName', label: 'Name' },
    { key: 'email',    label: 'Email' },
    {
      key: 'stage',
      label: 'Stage',
      render: (row) => <StatusBadge status={row.stage} />,
    },
    {
      key: 'createdAt',
      label: 'Date',
      render: (row) => new Date(row.createdAt).toLocaleDateString(),
    },
  ];

  // ── Task 14.5: Pending actions list ───────────────────────────────────────

  const pendingActions = [
    { label: 'Pending requests',           count: pendingRequests,                          href: '/admin/requests' },
    { label: 'Draft jobs',                 count: stats.jobs?.draft || 0,                   href: '/admin/jobs' },
    { label: 'Upcoming interviews',        count: stats.interviews?.upcoming || 0,           href: '/admin/interviews' },
    { label: 'Offboarding overdue',        count: offboardingStats.overdue,                  href: '/admin/offboarding' },
    { label: 'Performance pending rating', count: stats.performance?.pendingSelfRating || 0, href: '/admin/performance' },
  ];

  // ── Task 14.5: Workforce snapshot ─────────────────────────────────────────

  const departmentCount =
    firstNumeric([stats.employees?.departmentCount, stats.employees?.departments]) ?? '—';

  const workforceItems = [
    { label: 'Headcount',    value: stats.employees?.total || 0 },
    { label: 'Departments',  value: departmentCount },
    { label: 'On Leave',     value: stats.employees?.onLeave || 0 },
    { label: 'New Hires',    value: stats.employees?.newHiresThisMonth || 0 },
  ];

  // ── Task 14.6: Onboarding / Training ──────────────────────────────────────

  const onboardingRate     = stats.onboarding?.completionRate || 0;
  const onboardingPending  = stats.onboarding?.pending || 0;
  const onboardingProgress = stats.onboarding?.inProgress || 0;
  const onboardingComplete = stats.onboarding?.completed || 0;
  const trainingInProgress = stats.training?.inProgress || 0;
  const trainingExpired    = stats.training?.expired || 0;

  // ── Task 14.6: Announcements ──────────────────────────────────────────────

  const latestAnnouncements = stats.announcements?.latest || [];

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-6">

      {/* ── Section 1: PageHeader (task 14.1) ── */}
      <PageHeader
        breadcrumb={['Home', 'Dashboard']}
        title={`Good ${timeOfDay}, ${adminFirstName}`}
        subtitle={formattedDate}
      />

      {/* ── Section 2: Urgent Alert Bar (task 14.2) ── */}
      <div
        className={`border-l-4 border-${alertColor}-500 bg-${alertColor}-50 px-4 py-3 rounded-lg text-sm text-${alertColor}-800`}
      >
        {alertMessage}
      </div>

      {/* ── Section 3: Primary Stat Row grid-cols-4 (task 14.3) ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Employees */}
        <StatCard
          label="Total Employees"
          value={stats.employees?.total || 0}
          iconEl={<IconUsers className="w-5 h-5 text-blue-600" />}
          iconBg="bg-blue-50"
          badge={`${stats.employees?.active || 0} active`}
          badgeColor="text-gray-500"
        />

        {/* Open Jobs */}
        <StatCard
          label="Open Jobs"
          value={stats.jobs?.active || 0}
          iconEl={<IconBriefcase className="w-5 h-5 text-green-600" />}
          iconBg="bg-green-50"
          badge={`${openRate}% open rate`}
          badgeColor="text-amber-600"
        />

        {/* Applications */}
        <StatCard
          label="Applications"
          value={totalApplications}
          iconEl={<IconDoc className="w-5 h-5 text-amber-600" />}
          iconBg="bg-amber-50"
          badge={`${hireRate}% hire rate`}
          badgeColor="text-green-600"
        />

        {/* Upcoming Interviews */}
        <Card>
          <div className="flex items-start justify-between gap-2 mb-2">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">Upcoming Interviews</p>
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-purple-50">
              <IconCalendar className="w-5 h-5 text-purple-600" />
            </span>
          </div>
          <p className="text-3xl font-bold text-brand-primary leading-none">
            {stats.interviews?.upcoming || 0}
          </p>
          {(stats.interviews?.missed || 0) > 0 && (
            <p className="text-xs mt-2 font-medium text-red-600">
              {stats.interviews.missed} missed
            </p>
          )}
        </Card>
      </div>

      {/* ── Section 4: Action-Required Row grid-cols-4 (task 14.4) ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <ActionCard label="Pending Requests"  count={pendingRequests}      threshold={10} />
        <ActionCard label="Unread Inquiries"  count={unreadInquiries}      threshold={0} />
        <ActionCard label="Expired Trainings" count={expiredTrainings}     threshold={0} />
        <ActionCard label="Pre-Employment"    count={preEmploymentPending} threshold={null} />
      </div>

      {/* ── Section 5: Two-column main grid (task 14.5) ── */}
      <div className="flex gap-6">

        {/* Left column */}
        <div className="flex-1 flex flex-col gap-6">

          {/* ATS Pipeline */}
          <Card>
            <h2 className="text-sm font-semibold text-gray-700 mb-4">ATS Pipeline</h2>
            {STAGES.map((stage, idx) => {
              const count    = stageCounts[idx];
              const nextCount = idx < STAGES.length - 1 ? stageCounts[idx + 1] : null;
              const barWidth  = totalApplications > 0 ? (count / totalApplications) * 100 : 0;
              const conversion = nextCount != null && count > 0
                ? `${Math.round(nextCount / count * 100)}%`
                : '—';

              return (
                <div key={stage} className="flex items-center gap-3 mb-2 last:mb-0">
                  <span className="text-xs text-gray-500 w-20 text-right capitalize">{stage}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full ${STAGE_BAR_CLASSES[stage]}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium text-gray-700 w-8 text-right">{count}</span>
                  <span className="text-xs text-gray-400 w-8 text-right">{conversion}</span>
                </div>
              );
            })}
          </Card>

          {/* Recent Applications */}
          <Card padding="none">
            <div className="flex items-center justify-between px-4 pt-4 pb-3">
              <h2 className="text-sm font-semibold text-gray-700">Recent Applications</h2>
              <Link to="/admin/applicants" className="text-xs text-brand-accent hover:underline">View all</Link>
            </div>
            <Table
              columns={recentAppColumns}
              data={stats.recentApplications || []}
              emptyMessage="No recent applications"
            />
          </Card>
        </div>

        {/* Right column */}
        <div className="w-[300px] flex flex-col gap-6">

          {/* Pending Actions */}
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-gray-700">Pending Actions</h2>
              <Link to="/admin/requests" className="text-xs text-brand-accent hover:underline">View all</Link>
            </div>
            <div className="space-y-2">
              {pendingActions.map((item) => (
                <Link
                  key={item.label}
                  to={item.href}
                  className="flex items-center justify-between border border-gray-100 rounded-lg px-3 py-2 hover:border-gray-200 transition-colors"
                >
                  <p className="text-sm text-gray-700">{item.label}</p>
                  <span className={`text-xs font-semibold ${item.count > 0 ? 'text-brand-accent' : 'text-gray-400'}`}>
                    {item.count}
                  </span>
                </Link>
              ))}
            </div>
          </Card>

          {/* Workforce Snapshot */}
          <Card>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Workforce Snapshot</h2>
            <div className="grid grid-cols-2 gap-3">
              {workforceItems.map((item) => (
                <div key={item.label} className="border border-gray-100 rounded-lg p-3">
                  <p className="text-[11px] uppercase tracking-wide text-gray-500">{item.label}</p>
                  <p className="text-xl font-semibold text-brand-primary mt-1">{item.value}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* ── Section 6: Three-column bottom grid (task 14.6) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Col 1 — Open Positions */}
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-700">Open Positions</h2>
            <Link to="/admin/jobs" className="text-xs text-brand-accent hover:underline">View all</Link>
          </div>
          {(stats.openJobs || []).length === 0 ? (
            <p className="text-sm text-gray-400 py-2">No open positions.</p>
          ) : (
            <div className="space-y-2">
              {(stats.openJobs || []).map((job) => (
                <div key={job._id} className="flex items-center justify-between border-b border-gray-50 pb-2 last:border-0 last:pb-0">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{job.title}</p>
                    <p className="text-xs text-gray-400">{job.department} · {job.slots} slot{job.slots !== 1 ? 's' : ''}</p>
                  </div>
                  <StatusBadge status="active" />
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Col 2 — Onboarding Health + Training Compliance */}
        <div className="flex flex-col gap-4">

          {/* Onboarding Health */}
          <Card>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Onboarding Health</h2>
            <div className="mb-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-gray-500">Completion rate</span>
                <span className="text-xs font-semibold text-gray-700">{onboardingRate}%</span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-2">
                <div
                  className="h-2 rounded-full bg-brand-accent"
                  style={{ width: `${Math.min(onboardingRate, 100)}%` }}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Pending',     value: onboardingPending },
                { label: 'In Progress', value: onboardingProgress },
                { label: 'Complete',    value: onboardingComplete },
              ].map((cell) => (
                <div key={cell.label} className="border border-gray-100 rounded-lg p-2 text-center">
                  <p className="text-[11px] text-gray-500">{cell.label}</p>
                  <p className="text-lg font-semibold text-brand-primary">{cell.value}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Training Compliance */}
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-gray-700">Training Compliance</h2>
              {trainingExpired > 0 && (
                <span className="text-amber-500"><IconWarning /></span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="border border-gray-100 rounded-lg p-3 text-center">
                <p className="text-[11px] text-gray-500">In Progress</p>
                <p className="text-xl font-semibold text-brand-primary">{trainingInProgress}</p>
              </div>
              <div className={`border rounded-lg p-3 text-center ${trainingExpired > 0 ? 'bg-red-50 border-red-200' : 'border-gray-100'}`}>
                <p className="text-[11px] text-gray-500">Expired</p>
                <p className={`text-xl font-semibold ${trainingExpired > 0 ? 'text-red-600' : 'text-brand-primary'}`}>
                  {trainingExpired}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Col 3 — Upcoming Events + Announcements */}
        <div className="flex flex-col gap-4">

          {/* Upcoming Events */}
          <Card>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Upcoming Events</h2>
            <div className="space-y-2">
              {[
                { label: 'Birthdays this month',  value: stats.employees?.birthdaysThisMonth || 0 },
                { label: 'Work anniversaries',    value: stats.employees?.anniversariesThisMonth || 0 },
                { label: 'Training expiring soon', value: stats.training?.expiringSoon || 0, warn: true },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between border-b border-gray-50 pb-2 last:border-0 last:pb-0">
                  <p className="text-sm text-gray-600">{item.label}</p>
                  <p className={`text-sm font-semibold ${item.warn && item.value > 0 ? 'text-red-600' : 'text-gray-700'}`}>
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* Announcements — only render if items exist */}
          {latestAnnouncements.length > 0 && (
            <Card>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-gray-700">Announcements</h2>
                <Link to="/admin/announcements" className="text-xs text-brand-accent hover:underline">View all</Link>
              </div>
              <div className="space-y-2">
                {latestAnnouncements.slice(0, 2).map((ann, idx) => (
                  <div key={ann._id || idx} className="border-b border-gray-50 pb-2 last:border-0 last:pb-0">
                    <p className="text-sm font-medium text-gray-800 line-clamp-1">{ann.title}</p>
                    {ann.createdAt && (
                      <p className="text-xs text-gray-400 mt-0.5">
                        {new Date(ann.createdAt).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

    </div>
  );
}
