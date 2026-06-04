import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Card, LoadingSpinner, StatusBadge, Button, StatCard, PageSkeleton } from '../../components/ui';
import { Briefcase, Edit, FilePlus, Mail, File, ClipboardList, GraduationCap } from 'lucide-react';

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
  const fullName = `${profile?.personalInfo?.firstName || profile?.firstName || ''} ${profile?.personalInfo?.lastName || profile?.lastName || ''}`.trim() || profile?.fullName || user?.name || '';
  const initials = fullName.split(' ').map(s => s[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'ME';
  const profileFields = ['firstName', 'lastName', 'middleName', 'birthdate', 'gender', 'personalEmail', 'mainPhone', 'address', 'department', 'position', 'employeeId'];
  const filledCount = profileFields.reduce((acc, f) => (profile?.[f] ? acc + 1 : acc), 0);
  const completion = Math.round((filledCount / profileFields.length) * 100) || 0;
  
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
      <div className="w-full px-6 py-6 flex flex-col gap-6">
        <Card padding="none" className="bg-brand-primary text-white overflow-hidden border-0 shadow-md">
          <div className="flex items-center justify-between gap-8 p-8 min-h-[160px]">
            <div className="flex items-center gap-6 flex-1">
              <div className="w-16 h-16 rounded-full bg-white/20 border-2 border-white/30 flex items-center justify-center text-2xl font-bold text-white flex-shrink-0">
                {initials}
              </div>
              <div className="flex-1">
                <div className="text-2xl font-bold text-white">Welcome back, {profile?.personalInfo?.firstName || profile?.firstName || user?.name || 'there'}</div>
                <div className="text-sm text-white/75 mt-1">Here's your workspace overview for today</div>
                <div className="mt-4 flex items-center gap-4">
                  <div className="flex items-center gap-2 text-xs text-white/70">
                    <span className="font-medium">{profile?.employmentInfo?.department || profile?.department || '—'}</span>
                    <span>•</span>
                    <span>{profile?.employmentInfo?.employeeId || profile?.employeeId || '—'}</span>
                  </div>
                  {(profile?.employmentInfo?.hireDate || profile?.hireDate) && (
                    <>
                      <span>•</span>
                      <div className="text-xs text-white/70">Hired {new Date(profile?.employmentInfo?.hireDate || profile?.hireDate).toLocaleDateString()}</div>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-col items-end gap-3 w-64 flex-shrink-0">
              <div className="text-xs font-medium text-white/80 uppercase tracking-wide">Profile completion</div>
              <div className="w-full bg-white/25 rounded-full h-2 overflow-hidden shadow-sm">
                <div className="h-2 bg-white rounded-full transition-all duration-300" style={{ width: `${Math.min(100, completion)}%` }} />
              </div>
              <div className="flex items-center justify-between w-full">
                <div className="text-sm font-semibold text-white">{completion}%</div>
                <div className="text-xs text-white/70">Complete your profile →</div>
              </div>
            </div>
          </div>
        </Card>

        {error ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700 text-sm">
            {error}
          </div>
        ) : null}

        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          <StatCard title="Pending Requests" value={stats.pendingRequests} valueClassName="text-warning-text" subtitle="Awaiting HR action" />
          <StatCard title="Unread Announcements" value={stats.unreadAnnouncements} valueClassName="text-brand-primary" subtitle="New this week" />
          <StatCard title="Training Progress" value={`${stats.trainingProgress}%`} valueClassName="text-success-text" subtitle="Modules completed" />
          <StatCard title="Compliance Tasks" value={stats.compliancePending} valueClassName="text-warning-text" subtitle="Due this month" />
        </div>

        {/* Profile Card + Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">
          {/* Profile Card */}
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm self-start">
            <div className="flex flex-col items-center text-center p-6">
              <div className="w-16 h-16 rounded-full bg-brand-primary/10 flex items-center justify-center text-xl font-semibold text-brand-primary">{initials}</div>
              <div className="mt-4 text-sm font-medium text-gray-900">{fullName || '—'}</div>
              <div className="text-xs text-gray-500 mt-1">{profile?.employmentInfo?.positionTitle || profile?.position || '—'}</div>
              <div className="mt-3"><span className="inline-block bg-brand-primary text-white text-xs font-medium px-3 py-1 rounded-full">{profile?.employmentInfo?.classification || profile?.classification || 'Employee'}</span></div>
              <hr className="w-full my-4 border-gray-100" />
              <div className="w-full text-xs space-y-3">
                <div className="flex justify-between gap-2"><span className="text-gray-500">Department</span><span className="font-medium text-gray-900 text-right">{profile?.employmentInfo?.department || profile?.department || '—'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-gray-500">Employee ID</span><span className="font-medium text-gray-900 text-right">{profile?.employmentInfo?.employeeId || profile?.employeeId || '—'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-gray-500">Hire Date</span><span className="font-medium text-gray-900 text-right">{(profile?.employmentInfo?.hireDate || profile?.hireDate) ? new Date(profile?.employmentInfo?.hireDate || profile?.hireDate).toLocaleDateString() : '—'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-gray-500">Status</span><span className="font-medium text-green-600 text-right">Active</span></div>
              </div>
              <div className="mt-5 w-full"><Button variant="ghost" size="sm" className="w-full text-brand-primary hover:bg-blue-50" onClick={() => navigate('/employee/profile')}>Edit profile →</Button></div>
            </div>
          </Card>

          {/* Quick Actions */}
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm">
            <div className="p-4">
              <h3 className="text-sm font-medium text-gray-900 mb-3">Quick actions</h3>
              <div className="grid grid-cols-3 gap-3 auto-rows-fr items-stretch">
                {quickActions.map((a) => (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() => navigate(a.to)}
                    className="w-full h-40 flex flex-col items-center justify-center text-center gap-1 py-2 px-3 border border-gray-200 rounded-md bg-white hover:bg-gray-300 transition-colors"
                    aria-label={`${a.name} - ${a.desc}`}
                  >
                    <div className="flex items-center justify-center w-9 h-9 rounded-md bg-gray-100 border border-gray-200 text-brand-primary mb-1">{a.icon}</div>
                    <div className="text-sm font-medium text-gray-900 leading-tight">{a.name}</div>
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
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm h-full">
            <div className="p-4 h-full flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-900">Recent announcements</h3>
                <Button variant="ghost" size="sm"  className="h-6 px-2 text-[11px]" onClick={handleMarkAllRead}>Mark all read</Button>
              </div>
              {announcements.length > 0 ? (
                <div className="space-y-2 flex-1">
                  {announcements
                    .slice(0, 3)
                    .map((announcement) => (
                      <div key={getId(announcement)} className="border-b border-gray-100 pb-2 last:border-b-0">
                        <div className="flex items-center justify-between">
                          <h4 className="font-medium text-gray-900 text-sm cursor-pointer" onClick={() => handleViewAnnouncement(announcement)}>{announcement.title}</h4>
                          {!announcement.isRead && <span className="inline-block w-2 h-2 bg-brand-primary rounded-full ml-2" aria-hidden="true" />}
                        </div>
                        <div className="text-xs text-gray-500 mt-1">{new Date(announcement.createdAt).toLocaleDateString()} · {announcement.category || announcement.priority || 'Company-wide'}</div>
                        <p className="text-xs text-gray-400 mt-2 line-clamp-2">{announcement.body || announcement.content}</p>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-gray-500 text-sm flex-1">No announcements yet</p>
              )}
              <div className="mt-2 pt-2 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => navigate('/employee/announcements')}
                  className="text-xs text-[#2596BE] underline font-medium"
                >
                  View all →
                </button>
              </div>
            </div>
          </Card>

          {/* My Recent Requests */}
          <Card padding="none" className="border border-gray-200 bg-white shadow-sm h-full">
            <div className="p-4 h-full flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-gray-900">My recent requests</h3>
                <Button
                  variant="primary"
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => navigate('/employee/contact-hr')}
                >
                  Submit new
                </Button>
              </div>
              {requests && requests.length > 0 ? (
                <div className="space-y-2 flex-1">
                  {requests
                    .slice()
                    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                    .slice(0, 3)
                    .map((request) => (
                      <div key={request._id} className="border-b border-gray-100 pb-2 last:border-b-0 flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <button className="text-left w-full" onClick={() => handleViewRequest(request)}>
                            <h4 className="font-medium text-gray-900 text-sm">{request.subject || request.positionTitle || request.type || 'Request'}</h4>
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
                <p className="text-gray-500 text-sm flex-1">No requests yet</p>
              )}
              <div className="mt-2 pt-2 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => navigate('/employee/contact-hr')}
                  className="text-xs text-[#2596BE] underline font-medium"
                >
                  View requests →
                </button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
