// ─── Base primitive ──────────────────────────────────────────────────────────
const Bone = ({ className = '' }) => (
  <div className={`bg-gray-200 rounded animate-pulse ${className}`} />
);

// ─── Page header ─────────────────────────────────────────────────────────────
const HeaderSkeleton = () => (
  <div className="mb-1 pb-4 border-b border-gray-100 space-y-2">
    <Bone className="h-7 w-48" />
    <Bone className="h-4 w-72" />
  </div>
);

// ─── Generic blocks ───────────────────────────────────────────────────────────
const TableRowSkeleton = ({ cols = 5 }) => (
  <tr className="border-b border-gray-100">
    {Array.from({ length: cols }).map((_, i) => (
      <td key={i} className="px-4 py-3"><Bone className="h-4 w-full" /></td>
    ))}
  </tr>
);

const CardRowSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
    <div className="flex items-center justify-between">
      <Bone className="h-4 w-40" /><Bone className="h-5 w-16 rounded-full" />
    </div>
    <Bone className="h-3 w-56" /><Bone className="h-3 w-32" />
  </div>
);

const SurveyCardSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
    <div className="flex items-start justify-between">
      <Bone className="h-5 w-40" /><Bone className="h-5 w-16 rounded-full" />
    </div>
    <Bone className="h-3 w-32" /><Bone className="h-3 w-24" />
    <Bone className="h-8 w-full rounded-lg mt-2" />
  </div>
);

const DocumentCardSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
    <div className="flex items-start justify-between">
      <div className="space-y-1.5"><Bone className="h-4 w-36" /><Bone className="h-3 w-52" /></div>
      <Bone className="h-5 w-20 rounded-full" />
    </div>
    <Bone className="h-16 w-full rounded-lg" />
  </div>
);

const ChecklistItemSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
    <Bone className="h-5 w-5 rounded flex-shrink-0" />
    <div className="flex-1 space-y-1.5"><Bone className="h-4 w-48" /><Bone className="h-3 w-32" /></div>
    <Bone className="h-5 w-16 rounded-full" />
  </div>
);

const SettingsRowSkeleton = () => (
  <div className="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
    <div className="space-y-1.5"><Bone className="h-4 w-40" /><Bone className="h-3 w-56" /></div>
    <Bone className="h-6 w-10 rounded-full" />
  </div>
);

const PECardSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-4 flex items-start justify-between">
    <div className="flex-1 space-y-2">
      <div className="flex items-center gap-3"><Bone className="h-4 w-32" /><Bone className="h-5 w-16 rounded-full" /></div>
      <Bone className="h-3 w-44" /><Bone className="h-3 w-24" />
    </div>
    <Bone className="h-8 w-16 rounded-lg ml-4 flex-shrink-0" />
  </div>
);

const ProfileHeroSkeleton = () => (
  <div className="bg-gray-300 animate-pulse rounded-xl shadow-md overflow-hidden">
    <div className="flex items-center justify-between gap-6 p-6 min-h-[140px]">
      <div className="flex items-center gap-6 flex-1">
        <div className="w-16 h-16 rounded-full bg-gray-400 flex-shrink-0" />
        <div className="flex-1 space-y-3">
          <div className="h-7 bg-gray-400 rounded w-48" />
          <div className="h-4 bg-gray-400 rounded w-40" />
          <div className="flex gap-3 mt-1">
            <div className="h-3 bg-gray-400 rounded w-28" />
            <div className="h-3 bg-gray-400 rounded w-20" />
            <div className="h-3 bg-gray-400 rounded w-24" />
          </div>
        </div>
      </div>
      <div className="h-6 bg-gray-400 rounded-full w-32 flex-shrink-0" />
    </div>
    <div className="bg-gray-400/50 px-6 py-3 flex items-center gap-4">
      <div className="h-3 bg-gray-400 rounded w-28" />
      <div className="flex-1 h-1.5 bg-gray-400 rounded-full" />
      <div className="h-4 bg-gray-400 rounded w-10" />
    </div>
  </div>
);

const ProfileSectionSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
    <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
      <div className="flex items-center gap-2"><Bone className="h-4 w-4 rounded" /><Bone className="h-4 w-36" /></div>
      <Bone className="h-7 w-12 rounded-md" />
    </div>
    <div className="px-5 py-4 grid grid-cols-2 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="space-y-1.5"><Bone className="h-3 w-20" /><Bone className="h-4 w-32" /></div>
      ))}
    </div>
  </div>
);

const AnnouncementListRowSkeleton = () => (
  <div className="flex items-stretch border-b border-gray-100 last:border-0">
    <Bone className="w-1 flex-shrink-0 rounded-none" />
    <div className="flex items-start gap-3 px-4 py-3 flex-1">
      <Bone className="w-2 h-2 rounded-full flex-shrink-0 mt-1.5" />
      <Bone className="w-4 h-4 rounded flex-shrink-0 mt-0.5" />
      <div className="flex-1 space-y-1.5">
        <Bone className="h-4 w-2/3" /><Bone className="h-3 w-24" /><Bone className="h-3 w-full" />
        <div className="flex gap-2 mt-1"><Bone className="h-4 w-14 rounded-full" /><Bone className="h-4 w-10 rounded-full" /></div>
      </div>
      <Bone className="w-4 h-4 rounded flex-shrink-0 mt-1" />
    </div>
  </div>
);

const SubmissionRowSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
    <div className="flex items-center justify-between p-4">
      <div className="flex items-center gap-3">
        <Bone className="h-6 w-16 rounded-full" />
        <div className="space-y-1.5"><Bone className="h-4 w-48" /><Bone className="h-3 w-32" /></div>
      </div>
      <Bone className="h-4 w-4 rounded flex-shrink-0" />
    </div>
  </div>
);

const PrivacyPolicySkeleton = () => (
  <div className="space-y-6 p-6">
    <Bone className="h-7 w-40" />
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="p-6 border-b border-gray-200 space-y-4">
        <div className="space-y-1.5"><Bone className="h-5 w-32" /><Bone className="h-3 w-64" /></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-1.5"><Bone className="h-3 w-20" /><Bone className="h-4 w-28" /></div>
          ))}
        </div>
      </div>
      <div className="p-6 bg-gray-50 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => <Bone key={i} className={`h-3 ${i % 3 === 2 ? 'w-3/4' : 'w-full'}`} />)}
      </div>
    </div>
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="p-6 border-b border-gray-200"><Bone className="h-5 w-40" /></div>
      <div className="p-6 space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="p-4 border border-gray-200 rounded-md space-y-1.5">
            <Bone className="h-4 w-32" /><Bone className="h-3 w-44" /><Bone className="h-3 w-36" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

// ─── Employee Dashboard skeletons ─────────────────────────────────────────────
const DashboardHeroSkeleton = () => (
  <div className="bg-gray-300 animate-pulse rounded-xl shadow-md overflow-hidden">
    <div className="flex items-center justify-between gap-8 p-8 min-h-[160px]">
      <div className="flex items-center gap-6 flex-1">
        <div className="w-16 h-16 rounded-full bg-gray-400 flex-shrink-0" />
        <div className="flex-1 space-y-3">
          <div className="h-7 bg-gray-400 rounded w-56" />
          <div className="h-4 bg-gray-400 rounded w-44" />
          <div className="flex gap-4 mt-1">
            <div className="h-3 bg-gray-400 rounded w-24" />
            <div className="h-3 bg-gray-400 rounded w-24" />
          </div>
        </div>
      </div>
      <div className="flex flex-col items-end gap-3 w-64 flex-shrink-0">
        <div className="h-3 bg-gray-400 rounded w-32" />
        <div className="h-2 bg-gray-400 rounded-full w-full" />
        <div className="flex justify-between w-full">
          <div className="h-3 bg-gray-400 rounded w-10" />
          <div className="h-3 bg-gray-400 rounded w-36" />
        </div>
      </div>
    </div>
  </div>
);

const DashboardStatCardSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
    <Bone className="h-3 w-28" /><Bone className="h-9 w-12" /><Bone className="h-3 w-20" />
  </div>
);

const DashboardProfileCardSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-6 flex flex-col items-center gap-3">
    <Bone className="w-16 h-16 rounded-full" />
    <Bone className="h-4 w-32" /><Bone className="h-3 w-24" />
    <Bone className="h-6 w-20 rounded-full mt-1" />
    <div className="w-full border-t border-gray-100 pt-4 space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex justify-between"><Bone className="h-3 w-20" /><Bone className="h-3 w-24" /></div>
      ))}
    </div>
    <Bone className="h-8 w-full rounded-lg mt-2" />
  </div>
);

const DashboardQuickActionsCardSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-4">
    <Bone className="h-4 w-28 mb-3" />
    <div className="grid grid-cols-3 gap-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-40 border border-gray-200 rounded-md flex flex-col items-center justify-center gap-2 p-3 bg-gray-50">
          <Bone className="w-9 h-9 rounded-md" /><Bone className="h-3 w-16" /><Bone className="h-3 w-12" />
        </div>
      ))}
    </div>
  </div>
);

const DashboardFeedCardSkeleton = () => (
  <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col gap-3">
    <div className="flex items-center justify-between mb-1">
      <Bone className="h-4 w-40" /><Bone className="h-6 w-20 rounded-md" />
    </div>
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className="border-b border-gray-100 pb-3 last:border-0 space-y-1.5">
        <div className="flex items-center justify-between"><Bone className="h-3 w-44" /><Bone className="h-3 w-12" /></div>
        <Bone className="h-3 w-32" /><Bone className="h-3 w-full" />
      </div>
    ))}
    <div className="pt-1 border-t border-gray-100 flex justify-end"><Bone className="h-3 w-16" /></div>
  </div>
);

// ─── Admin Dashboard inline skeletons ─────────────────────────────────────────
export const AdminKpiCard = () => (
  <div className="rounded-xl bg-white border border-gray-100 p-4 space-y-2 shadow-sm">
    <div className="flex items-start justify-between mb-2">
      <Bone className="h-2.5 w-24" /><Bone className="h-5 w-12 rounded-full" />
    </div>
    <Bone className="h-8 w-16" /><Bone className="h-2.5 w-32 mt-2" />
  </div>
);

export const AdminKpiCardDark = () => (
  <div className="rounded-xl bg-gray-300 animate-pulse p-4 space-y-2">
    <div className="flex items-start justify-between mb-2">
      <div className="h-2.5 bg-gray-400 rounded w-24" />
      <div className="h-5 bg-gray-400 rounded-full w-12" />
    </div>
    <div className="h-8 bg-gray-400 rounded w-16" />
    <div className="h-2.5 bg-gray-400 rounded w-32 mt-2" />
  </div>
);

export const AdminAtsBars = () => (
  <div className="flex flex-col md:flex-row gap-2 h-16 items-end">
    {[48, 36, 28, 20, 40, 16].map((h, i) => (
      <div key={i} className="flex-1 flex flex-col items-center gap-2">
        <Bone className="w-full rounded-sm" style={{ height: `${h}px` }} />
        <Bone className="h-2 w-10" />
      </div>
    ))}
  </div>
);

export const AdminPendingActions = () => (
  <div className="space-y-2">
    {Array.from({ length: 4 }).map((_, i) => (
      <div key={i} className="flex items-center gap-3 py-2 border-b border-gray-100 last:border-0">
        <Bone className="h-4 w-4 rounded flex-shrink-0" />
        <div className="flex-1 space-y-1"><Bone className="h-3 w-full" /><Bone className="h-3 w-2/3" /></div>
        <Bone className="h-5 w-16 rounded-full flex-shrink-0" />
      </div>
    ))}
  </div>
);

export const AdminRecentApps = () => (
  <div className="space-y-1">
    <div className="grid grid-cols-[1.2fr_1fr_80px_90px] gap-2 mb-2 px-1">
      {Array.from({ length: 4 }).map((_, i) => <Bone key={i} className="h-2 w-12" />)}
    </div>
    {Array.from({ length: 4 }).map((_, i) => (
      <div key={i} className="grid grid-cols-[1.2fr_1fr_80px_90px] gap-2 items-center py-2 border-b border-gray-100 last:border-0">
        <div className="flex items-center gap-2">
          <Bone className="w-7 h-7 rounded-full flex-shrink-0" /><Bone className="h-3 flex-1" />
        </div>
        <Bone className="h-3 w-full" /><Bone className="h-3 w-14" /><Bone className="h-5 w-16 rounded-full" />
      </div>
    ))}
  </div>
);

export const AdminOnboardingHealth = () => (
  <div className="space-y-4">
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className="rounded-xl border border-white/15 bg-white/10 px-4 py-3">
        <div className="flex items-center justify-between mb-2">
          <div className="h-2.5 bg-white/20 rounded animate-pulse w-24" />
          <div className="h-2.5 bg-white/20 rounded animate-pulse w-16" />
        </div>
        <div className="h-2.5 rounded-full overflow-hidden bg-white/20">
          <div className="h-full bg-white/30 rounded-full animate-pulse" style={{ width: `${[60, 40, 25][i]}%` }} />
        </div>
      </div>
    ))}
  </div>
);

export const AdminPerformanceSummary = () => (
  <div className="flex flex-col md:flex-row md:items-center md:justify-around gap-6">
    <Bone className="h-40 w-40 rounded-full mx-auto md:mx-0 flex-shrink-0" />
    <div className="space-y-3 flex-1">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Bone className="h-3 w-3 rounded-full flex-shrink-0" />
          <Bone className="h-3 flex-1" />
          <Bone className="h-3 w-8" />
        </div>
      ))}
    </div>
  </div>
);

export const AdminTrainingList = () => (
  <div className="space-y-2">
    {Array.from({ length: 4 }).map((_, i) => (
      <div key={i} className="flex items-center gap-2 py-1.5">
        <Bone className="w-7 h-7 rounded-lg flex-shrink-0" />
        <div className="flex-1 space-y-1"><Bone className="h-3 w-3/4" /><Bone className="h-2.5 w-1/2" /></div>
        <Bone className="h-5 w-14 rounded-full flex-shrink-0" />
      </div>
    ))}
  </div>
);

export const AdminRegularizationList = () => (
  <div className="space-y-2">
    {Array.from({ length: 4 }).map((_, i) => (
      <div key={i} className="flex items-center gap-2 py-1.5 border-b border-gray-100 last:border-0">
        <Bone className="w-7 h-7 rounded-full flex-shrink-0" />
        <div className="flex-1 space-y-1"><Bone className="h-3 w-32" /><Bone className="h-2.5 w-20" /></div>
        <Bone className="h-3 w-16" />
      </div>
    ))}
  </div>
);

export const AdminWorkforceSnapshot = () => (
  <div className="grid grid-cols-2 gap-4">
    {Array.from({ length: 4 }).map((_, i) => (
      <div key={i} className="bg-gray-100 p-5 rounded-2xl space-y-2">
        <Bone className="h-2.5 w-20" /><Bone className="h-8 w-12" />
      </div>
    ))}
  </div>
);

// ─── Main export ─────────────────────────────────────────────────────────────
export default function PageSkeleton({ variant = 'generic', count, bare = false }) {
  const wrap = (children) =>
    bare ? children : (
      <div className="w-full px-6 py-5 flex flex-col gap-4">
        <HeaderSkeleton />
        {children}
      </div>
    );

  switch (variant) {
    case 'dashboard':
      return (
        <div className="w-full min-h-screen bg-gray-50">
          <div className="w-full px-6 py-6 flex flex-col gap-6">
            <DashboardHeroSkeleton />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {Array.from({ length: 4 }).map((_, i) => <DashboardStatCardSkeleton key={i} />)}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">
              <DashboardProfileCardSkeleton />
              <DashboardQuickActionsCardSkeleton />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <DashboardFeedCardSkeleton />
              <DashboardFeedCardSkeleton />
            </div>
          </div>
        </div>
      );

    case 'announcements':
      return wrap(
        <div className="space-y-3">
          {Array.from({ length: count ?? 5 }).map((_, i) => (
            <div key={i} className="bg-white border border-gray-200 rounded-xl p-4 flex gap-3">
              <Bone className="w-1 min-h-[60px] rounded-full flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between">
                  <Bone className="h-4 w-48" /><Bone className="h-4 w-20 rounded-full" />
                </div>
                <Bone className="h-3 w-full" /><Bone className="h-3 w-3/4" /><Bone className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      );

    case 'announcements-list':
      return wrap(
        <div className="rounded-xl border border-gray-200 overflow-hidden bg-white">
          {Array.from({ length: count ?? 7 }).map((_, i) => <AnnouncementListRowSkeleton key={i} />)}
        </div>
      );

    case 'training':
      return wrap(
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {Array.from({ length: 6 }).map((_, i) => (
                  <th key={i} className="px-4 py-3 text-left"><Bone className="h-3 w-16" /></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: count ?? 5 }).map((_, i) => <TableRowSkeleton key={i} cols={6} />)}
            </tbody>
          </table>
        </div>
      );

    case 'surveys':
      return wrap(
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: count ?? 3 }).map((_, i) => <SurveyCardSkeleton key={i} />)}
        </div>
      );

    case 'documents':
      return wrap(
        <div className="grid gap-4">
          {Array.from({ length: count ?? 5 }).map((_, i) => <DocumentCardSkeleton key={i} />)}
        </div>
      );

    case 'onboarding':
      return wrap(
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1.5"><Bone className="h-5 w-32" /><Bone className="h-3 w-48" /></div>
            <Bone className="h-6 w-20 rounded-full" />
          </div>
          <div className="flex gap-4 py-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1">
                <Bone className="h-6 w-6 rounded-full" /><Bone className="h-3 w-20" />
              </div>
            ))}
          </div>
          <div className="space-y-3 mt-2">
            {Array.from({ length: count ?? 4 }).map((_, i) => <ChecklistItemSkeleton key={i} />)}
          </div>
        </div>
      );

    case 'settings':
      return wrap(
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          {Array.from({ length: count ?? 3 }).map((_, i) => <SettingsRowSkeleton key={i} />)}
        </div>
      );

    case 'performance':
      return wrap(
        <div className="space-y-3">
          {Array.from({ length: count ?? 4 }).map((_, i) => <PECardSkeleton key={i} />)}
        </div>
      );

    case 'compliance':
      return wrap(
        <div className="grid gap-4">
          {Array.from({ length: count ?? 4 }).map((_, i) => <CardRowSkeleton key={i} />)}
        </div>
      );

    case 'profile':
      return (
        <div className="w-full min-h-screen bg-gray-50">
          <div className="w-full px-5 py-5 flex flex-col gap-4">
            <HeaderSkeleton />
            <ProfileHeroSkeleton />
            {Array.from({ length: count ?? 4 }).map((_, i) => <ProfileSectionSkeleton key={i} />)}
          </div>
        </div>
      );

    case 'submissions':
      return (
        <div className="space-y-3">
          {Array.from({ length: count ?? 4 }).map((_, i) => <SubmissionRowSkeleton key={i} />)}
        </div>
      );

    case 'privacy':
      return <PrivacyPolicySkeleton />;

    case 'nopa':
      return wrap(
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1.5"><Bone className="h-5 w-24" /><Bone className="h-3 w-72" /></div>
            <Bone className="h-9 w-36 rounded-md" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="border border-gray-200 rounded-lg p-3 space-y-2">
                <Bone className="h-3 w-28" /><Bone className="h-4 w-24" />
              </div>
            ))}
          </div>
        </div>
      );

    default:
      return wrap(
        <div className="space-y-3">
          {Array.from({ length: count ?? 5 }).map((_, i) => <CardRowSkeleton key={i} />)}
        </div>
      );
  }
}
