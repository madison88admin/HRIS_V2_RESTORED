import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Card, LoadingSpinner, StatusBadge, Button, StatCard, PageSkeleton } from '../../components/ui';
import { ArrowRight, Briefcase, Building2, CalendarDays, CheckCircle2, Edit, FilePlus, Mail, File, ClipboardList, GraduationCap, Inbox } from 'lucide-react';

export default function EmployeeDashboard() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [employee, setEmployee] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [requests, setRequests] = useState([]);
  const [training, setTraining] = useState([]);
  const [compliance, setCompliance] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const getId = (item) => item?._id || item?.id || item?.announcementId;

  const normalizeAnnouncements = (items) => {
    if (!Array.isArray(items)) return [];
    return items.map((a) => ({
      ...a,
      isRead: Boolean(a?.isRead ?? a?.hasRead),
    }));
  };

  useEffect(() => {
    const loadDashboard = async () => {
      try {
        setIsLoading(true);
        setError('');

        const results = await Promise.all([
          api.get(`/employees/${user?.id}`),
          api.get('/announcements?limit=5'),
          api.get('/requests/my?limit=5'),
          api.get('/training/my').catch(() => ({ data: { data: [] } })),
          api.get('/compliance/my').catch(() => ({ data: { data: [] } })),
        ]);

        setEmployee(results[0].data.data);
        setAnnouncements(normalizeAnnouncements(results[1].data.data || []));
        setRequests(results[2].data.data || []);
        setTraining(results[3].data.data || []);
        setCompliance(results[4].data.data || []);
      } catch (err) {
        const errorMsg =
          typeof err?.response?.data?.error === 'string'
            ? err.response.data.error
            : typeof err?.response?.data?.message === 'string'
            ? err.response.data.message
            : typeof err?.message === 'string'
            ? err.message
            : 'Failed to load dashboard';
        setError(errorMsg);
      } finally {
        setIsLoading(false);
      }
    };

    loadDashboard();
  }, [user?.id]);

  if (isLoading) {
    return <PageSkeleton variant="dashboard" />;
  }

  const profile = employee || {};
  const fullName = `${profile?.personalInfo?.firstName || profile?.firstName || ''} ${profile?.personalInfo?.lastName || profile?.lastName || ''}`.trim() || profile?.personalInfo?.fullName || profile?.fullName || user?.name || '';
  const initials = fullName.split(' ').map(s => s[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'ME';
  const profileFieldValues = [
    profile?.personalInfo?.firstName || profile?.firstName,
    profile?.personalInfo?.lastName || profile?.lastName,
    profile?.personalInfo?.dateOfBirth || profile?.birthdate,
    profile?.personalInfo?.sex || profile?.gender,
    profile?.contactInfo?.personalEmail || profile?.personalEmail,
    profile?.contactInfo?.mainPhone || profile?.contactInfo?.mainContactNo || profile?.mainPhone,
    profile?.contactInfo?.address?.addressLine || profile?.address,
    profile?.employmentInfo?.department || profile?.department,
    profile?.employmentInfo?.position || profile?.positionTitle || profile?.position,
    profile?.employmentInfo?.employeeId || profile?.employeeId,
    profile?.employmentInfo?.hireDate || profile?.hireDate,
  ];
  const filledCount = profileFieldValues.filter(Boolean).length;
  const completion = Math.round((filledCount / profileFieldValues.length) * 100) || 0;
  const position = profile?.employmentInfo?.position || profile?.positionTitle || profile?.position || '—';
  const department = profile?.employmentInfo?.department || profile?.department || '—';
  const hireDate = profile?.employmentInfo?.hireDate || profile?.hireDate;
  const employeeId = profile?.employmentInfo?.employeeId || profile?.employeeId;
  const classification = profile?.employmentInfo?.classification || profile?.classification || 'Employee';
  const employmentStatus = profile?.employmentInfo?.status || profile?.status || 'Active';

  // Calculate real stats from API data
  const trainingCompleted = training.filter(t => t.status === 'completed').length;
  const trainingTotal = training.length || 1;
  const trainingProgress = trainingTotal > 0 ? Math.round((trainingCompleted / trainingTotal) * 100) : 0;
  const compliancePending = compliance.filter(c => c.submission?.status === 'pending').length;

  const stats = {
    pendingRequests: requests.filter(r => r.status === 'pending').length || 0,
    unreadAnnouncements: announcements.filter((a) => !(a?.isRead ?? a?.hasRead)).length || 0,
    trainingProgress: trainingProgress,
    compliancePending: compliancePending,
  };

  // Handlers for announcements and requests
  const handleViewAnnouncement = async (announcement) => {
    const id = getId(announcement);
    if (!id) return;
    try {
      api.patch(`/announcements/${id}/read`).catch(() => {});
    } catch (err) {
      // ignore
    }
    setAnnouncements((prev) => prev.map((a) => (getId(a) === id ? { ...a, isRead: true } : a)));
    navigate('/employee/announcements', { state: { openId: id } });
  };

  const handleMarkAllRead = async () => {
    const unread = announcements.filter((a) => !(a?.isRead ?? a?.hasRead));
    unread.forEach((a) => {
      const id = getId(a);
      if (id) api.patch(`/announcements/${id}/read`).catch(() => {});
    });
    setAnnouncements((prev) => prev.map(a => ({ ...a, isRead: true })));
  };

  const handleViewRequest = (request) => {
    navigate(`/employee/contact-hr`, { state: { requestId: request._id } });
  };

  const quickActions = [
    { name: 'Edit Profile', desc: 'Update your info', icon: <Edit className="w-5 h-5" />, to: '/employee/profile' },
    { name: 'Submit Request', desc: 'Meeting or talent', icon: <FilePlus className="w-5 h-5" />, to: '/employee/contact-hr' },
    { name: 'My Training', desc: 'View courses', icon: <GraduationCap className="w-5 h-5" />, to: '/employee/training' },
    { name: 'Contact HR', desc: 'Get HR support', icon: <Mail className="w-5 h-5" />, to: '/employee/contact-hr' },
    { name: 'My Documents', desc: 'View your files', icon: <File className="w-5 h-5" />, to: '/employee/documents' },
    { name: 'Performance', desc: 'View your reviews', icon: <ClipboardList className="w-5 h-5" />, to: '/employee/performance' },
  ];

  return (
    <div className="w-full min-h-screen bg-gray-50">
      <div className="w-full px-4 py-4 sm:px-6 sm:py-6 flex flex-col gap-4 sm:gap-6">
        <Card padding="none" className="bg-gradient-to-r from-brand-primary to-[#1f64a4] text-white overflow-hidden border-0 shadow-md">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 sm:gap-8 p-5 sm:p-8 min-h-[160px]">
            <div className="flex flex-col items-start sm:flex-row sm:items-center gap-4 sm:gap-6 flex-1 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/20 border-2 border-white/30 flex items-center justify-center text-xl sm:text-2xl font-bold text-white flex-shrink-0">
                {initials}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm text-white/90">Welcome back,</div>
                <div className="text-xl sm:text-2xl font-bold text-white break-words">{fullName || 'Employee'}</div>
                <div className="text-sm text-white/80 mt-1">Here's your workspace overview for today</div>
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/85 sm:text-sm">
                  <span className="flex items-center gap-1.5">
                    <Briefcase className="w-4 h-4" aria-hidden="true" />
                    {position}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Building2 className="w-4 h-4" aria-hidden="true" />
                    {department}
                  </span>
                  {hireDate && (
                    <span className="flex items-center gap-1.5">
                      <CalendarDays className="w-4 h-4" aria-hidden="true" />
                      Hired {new Date(hireDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2 w-full md:w-64 flex-shrink-0 md:border-l md:border-white/25 md:pl-7 pt-5 md:pt-0 border-t border-white/25 md:border-t-0">
              <div className="flex items-center justify-between text-sm">
                <span className="text-white/80">Profile completion</span>
                <span className="font-semibold text-white">{completion}%</span>
              </div>
              <div className="w-full bg-white/25 rounded-full h-2 overflow-hidden shadow-sm">
                <div className="h-2 bg-white rounded-full transition-all duration-300" style={{ width: `${Math.min(100, completion)}%` }} />
              </div>
              <button type="button" onClick={() => navigate('/employee/profile')} className="self-start text-xs text-white underline underline-offset-4 hover:text-white/80">
                Review missing information →
              </button>
            </div>
          </div>
        </Card>

        {error ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700 text-sm">
            {error}
          </div>
        ) : null}

        {/* Stats Row */}
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 xl:gap-6">
          <StatCard title="Pending Requests" value={stats.pendingRequests} valueClassName="text-amber-700" subtitle="Awaiting HR action" className="border-t-2 border-t-amber-400" />
          <StatCard title="Unread Announcements" value={stats.unreadAnnouncements} valueClassName="text-brand-accent" subtitle="New this week" className="border-t-2 border-t-brand-accent" />
          <StatCard title="Training Progress" value={`${stats.trainingProgress}%`} valueClassName="text-emerald-700" subtitle="Modules completed" className="border-t-2 border-t-emerald-400" />
          <StatCard title="Compliance Tasks" value={stats.compliancePending} valueClassName="text-amber-700" subtitle="Due this month" className="border-t-2 border-t-amber-400" />
        </div>

        {/* Profile Card + Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">
          {/* Profile Card */}
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm self-start overflow-hidden rounded-xl">
            <div className="h-[72px] bg-gradient-to-r from-brand-primary to-[#1f64a4]" aria-hidden="true" />
            <div className="px-5 pb-5">
              <div className="-mt-9 flex flex-col items-center text-center">
                <div className="w-[72px] h-[72px] rounded-full bg-[#eaf2fb] border-4 border-white shadow-sm flex items-center justify-center text-xl font-bold text-brand-primary">
                  {initials}
                </div>
                <h2 className="mt-3 text-base font-semibold leading-tight text-gray-950">{fullName || '—'}</h2>
                <p className="mt-1 text-xs leading-5 text-gray-500">{position}</p>
                <span className="mt-3 inline-flex items-center rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-[11px] font-semibold text-brand-primary">
                  {classification.toLowerCase().includes('employee') ? classification : `${classification} employee`}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-gray-100 pt-5">
                <div className="flex min-w-0 gap-2.5">
                  <Building2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400">Department</div>
                    <div className="mt-0.5 truncate text-xs font-semibold text-gray-900">{department}</div>
                  </div>
                </div>
                <div className="flex min-w-0 gap-2.5">
                  <CalendarDays className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400">Hire date</div>
                    <div className="mt-0.5 text-xs font-semibold leading-4 text-gray-900">
                      {hireDate ? new Date(hireDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                    </div>
                  </div>
                </div>
                <div className="flex min-w-0 gap-2.5">
                  <File className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-accent" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400">Employee ID</div>
                    <div className="mt-0.5 truncate text-xs font-semibold text-gray-900">{employeeId || 'Not assigned'}</div>
                  </div>
                </div>
                <div className="flex min-w-0 gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-gray-400">Status</div>
                    <div className="mt-0.5 truncate text-xs font-semibold text-emerald-700">{employmentStatus}</div>
                  </div>
                </div>
              </div>

              <Button
                size="md"
                className="mt-5 w-full"
                rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                onClick={() => navigate('/employee/profile')}
              >
                Edit profile
              </Button>
            </div>
          </Card>

          {/* Quick Actions */}
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm h-full">
            <div className="p-4 h-full flex flex-col">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Quick actions</h3>
              <div className="grid flex-1 grid-cols-2 sm:grid-cols-3 grid-rows-3 sm:grid-rows-2 gap-3 items-stretch">
                {quickActions.map((a) => (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() => navigate(a.to)}
                    className="group w-full h-full min-h-[104px] flex flex-col items-center justify-center text-center gap-1 px-3 py-4 border border-gray-200 rounded-lg bg-white hover:border-blue-200 hover:bg-blue-50/60 hover:shadow-sm transition-all"
                    aria-label={`${a.name} - ${a.desc}`}
                  >
                    <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 text-brand-accent mb-1 group-hover:bg-white group-hover:text-brand-primary transition-colors">{a.icon}</div>
                    <div className="text-sm font-semibold text-gray-900 leading-tight">{a.name}</div>
                    <div className="text-xs text-gray-500">{a.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          </Card>
        </div>

        {/* Bottom Row: Announcements & Recent Requests */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Announcements */}
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm h-full min-h-[248px]">
            <div className="h-full flex flex-col">
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-900">Recent announcements</h3>
                {stats.unreadAnnouncements > 0 && (
                  <button type="button" className="text-xs font-medium text-brand-accent hover:text-brand-primary" onClick={handleMarkAllRead}>Mark all read</button>
                )}
              </div>
              {announcements.length > 0 ? (
                <div className="space-y-4 flex-1 px-5 py-4">
                  {announcements
                    .slice(0, 3)
                    .map((announcement) => (
                      <button key={getId(announcement)} type="button" onClick={() => handleViewAnnouncement(announcement)} className="w-full text-left grid grid-cols-[auto_1fr_auto] gap-3 items-start border-b border-gray-100 pb-4 last:border-b-0 last:pb-0 group">
                        <span className={`mt-1.5 w-2 h-2 rounded-full ${announcement.isRead ? 'bg-gray-200' : 'bg-brand-accent'}`} aria-label={announcement.isRead ? 'Read' : 'Unread'} />
                        <span className="min-w-0">
                          <span className="block font-medium text-gray-900 text-sm group-hover:text-brand-accent">{announcement.title}</span>
                          <span className="block text-xs text-gray-500 mt-1">{new Date(announcement.publishedAt || announcement.createdAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span>
                          <span className="block text-xs text-gray-600 mt-3 line-clamp-2">{announcement.body || announcement.content}</span>
                        </span>
                        <span className="hidden sm:inline-flex rounded-full bg-blue-50 px-2 py-1 text-[11px] text-brand-primary whitespace-nowrap">{announcement.priority ? `${announcement.priority.charAt(0).toUpperCase()}${announcement.priority.slice(1)} priority` : 'Company-wide'}</span>
                      </button>
                    ))}
                </div>
              ) : (
                <p className="text-gray-500 text-sm flex-1 px-5 py-4">No announcements yet</p>
              )}
              <div className="px-5 py-4 border-t border-gray-100">
                <button
                  onClick={() => navigate('/employee/announcements')}
                  className="text-xs text-brand-accent font-medium hover:text-brand-primary"
                >
                  View all announcements →
                </button>
              </div>
            </div>
          </Card>

          {/* My Recent Requests */}
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm h-full min-h-[248px]">
            <div className="h-full flex flex-col">
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-900">My recent requests</h3>
                <button
                  type="button"
                  className="text-xs font-medium text-brand-accent hover:text-brand-primary"
                  onClick={() => navigate('/employee/contact-hr')}
                >
                  Submit new
                </button>
              </div>
              {requests && requests.length > 0 ? (
                <div className="space-y-3 flex-1 px-5 py-4">
                  {requests
                    .slice()
                    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                    .slice(0, 3)
                    .map((request) => (
                      <div key={request._id} className="border-b border-gray-100 pb-3 last:border-b-0 last:pb-0 flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <button className="text-left w-full" onClick={() => handleViewRequest(request)}>
                            <h4 className="font-medium text-gray-900 text-sm truncate">{request.subject || request.positionTitle || request.type || 'Request'}</h4>
                          </button>
                          <div className="text-xs text-gray-400 mt-1">Submitted {new Date(request.createdAt).toLocaleDateString()}{request.type ? ` · ${request.type}` : ''}</div>
                        </div>
                        <div className="ml-2 flex-shrink-0 flex flex-col items-end gap-2">
                          <StatusBadge status={request.status} />
                        </div>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-center px-5 py-6">
                  <div>
                    <div className="mx-auto mb-3 w-10 h-10 rounded-full bg-blue-50 text-brand-accent flex items-center justify-center">
                      <Inbox className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-medium text-gray-900">No requests yet</p>
                    <p className="text-xs text-gray-500 mt-1">Requests you submit to HR will appear here.</p>
                  </div>
                </div>
              )}
              <div className="px-5 py-4 border-t border-gray-100">
                <button
                  onClick={() => navigate('/employee/contact-hr')}
                  className="text-xs text-brand-accent font-medium hover:text-brand-primary"
                >
                  View request history →
                </button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
