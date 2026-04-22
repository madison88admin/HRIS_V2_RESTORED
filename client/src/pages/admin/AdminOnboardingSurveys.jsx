import React, { useEffect, useState, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { Modal, LoadingSpinner, StatusBadge, Table, Button, PageHeader, Select, FiltersBar, PaginationBar, Input } from '../../components/ui';
import Toast from '../../components/ui/Toast';
import { Bell } from 'lucide-react';

const SURVEY_TYPES = ['pre-joining', 'week-1', '30-day', '90-day', '120-day'];
const SURVEY_LABELS = {
  'pre-joining': 'Pre-Joining',
  'week-1': 'Week 1',
  '30-day': '30-Day',
  '90-day': '90-Day',
  '120-day': '120-Day',
};
const SURVEY_OFFSETS = {
  'pre-joining': -1,
  'week-1': 7,
  '30-day': 30,
  '90-day': 90,
  '120-day': 120,
};

const formatSurveyTypeLabel = (value) => {
  if (!value) return '—';
  return SURVEY_LABELS[value] || value;
};

const getEmployeeDisplayName = (employee) => {
  const firstName = employee?.personalInfo?.givenName || employee?.personalInfo?.firstName || employee?.firstName || '';
  const lastName = employee?.personalInfo?.lastName || employee?.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim();
  const placeholderNames = ['hr', 'admin', 'super admin', 'super-admin', 'system administrator', 'protected'];
  const normalizedFullName = typeof employee?.personalInfo?.fullName === 'string' ? employee.personalInfo.fullName.trim() : '';
  const positionTitle = typeof employee?.positionTitle === 'string' ? employee.positionTitle.trim() : '';
  if (fullName) return fullName;
  if (normalizedFullName && !placeholderNames.includes(normalizedFullName.toLowerCase())) return normalizedFullName;
  if (positionTitle && !placeholderNames.includes(positionTitle.toLowerCase())) return positionTitle;
  return employee?.name || employee?.email || '—';
};

const formatDueDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH');
};

const isSameDay = (a, b) => {
  if (!a || !b) return false;
  const first = new Date(a);
  const second = new Date(b);
  if (Number.isNaN(first.getTime()) || Number.isNaN(second.getTime())) return false;
  return first.getFullYear() === second.getFullYear()
    && first.getMonth() === second.getMonth()
    && first.getDate() === second.getDate();
};

const getHireDateValue = (employee) => employee?.employmentInfo?.hireDate ?? employee?.hireDate ?? employee?.dateOfEmployment ?? employee?.createdAt ?? null;

const getSurveyDueDate = (type, hireDate) => {
  const base = new Date(hireDate);
  if (!base || isNaN(base.getTime())) return null;
  base.setDate(base.getDate() + SURVEY_OFFSETS[type]);
  return base;
};

const isOverdue = (dueDate) => new Date(dueDate) < new Date();

const getAvatarToneClass = (name) => {
  const avatarToneClasses = [
    'bg-blue-50 text-blue-700',
    'bg-emerald-50 text-emerald-700',
    'bg-amber-50 text-amber-700',
    'bg-rose-50 text-rose-700',
    'bg-indigo-50 text-indigo-700',
    'bg-cyan-50 text-cyan-700',
  ];
  const c = String(name || '').trim().charAt(0).toUpperCase();
  const idx = c ? c.charCodeAt(0) % avatarToneClasses.length : 0;
  return avatarToneClasses[idx];
};

export default function AdminOnboardingSurveys() {
  const { user } = useAuthStore();
  const location = useLocation();
  const [surveys, setSurveys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);
  const [reminderConfirm, setReminderConfirm] = useState(null);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [duplicateGate, setDuplicateGate] = useState({ loading: false, allowed: true, message: '' });
  const [employeeDrawer, setEmployeeDrawer] = useState(null);
  const [employeeSurveyHistory, setEmployeeSurveyHistory] = useState([]);

  // All Employees tab states (copied from AdminPerformance.jsx)
  const [activeTab, setActiveTab] = useState('surveys');
  const [allEmployees, setAllEmployees] = useState([]);
  const [allEmployeesLoading, setAllEmployeesLoading] = useState(false);
  const [allEmployeesSearch, setAllEmployeesSearch] = useState('');
  const [allEmployeesDepartment, setAllEmployeesDepartment] = useState('');
  const [allEmployeesStatus, setAllEmployeesStatus] = useState('');
  const [allEmployeesPage, setAllEmployeesPage] = useState(1);

  // Overview summary for checklist attention
  const [overviewSummary, setOverviewSummary] = useState(null);

  const [createForm, setCreateForm] = useState({
    employeeId: '',
    surveyType: 'pre-joining',
    dueDate: '',
  });

  const fetchSurveys = async () => {
    try {
      setLoading(true);
      const res = await api.get('/onboarding', {
        params: {
          status: statusFilter || undefined,
          surveyType: typeFilter || undefined,
          page,
          limit: 20,
        },
      });
      setSurveys(res.data.surveys ?? res.data.data?.surveys ?? []);
      setPagination(res.data.pagination ?? null);
    } catch (err) {
      setToast({ message: 'Failed to load surveys', type: 'error' });
      setSurveys([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployees = async () => {
    try {
      const res = await api.get('/employees', { params: { limit: 500 } });
      setEmployees(res.data.data?.employees ?? res.data?.employees ?? []);
    } catch {
      setEmployees([]);
    }
  };

  const fetchAllEmployees = async () => {
    try {
      setAllEmployeesLoading(true);
      const res = await api.get('/employees', { params: { limit: 500 } });
      const rows = res.data?.data?.employees || res.data?.employees || [];
      setAllEmployees(Array.isArray(rows) ? rows : []);
    } catch {
      setAllEmployees([]);
    } finally {
      setAllEmployeesLoading(false);
    }
  };

  const fetchEmployeeSurveyHistory = async (employeeId) => {
    try {
      const res = await api.get('/onboarding', { params: { employeeId, limit: 100 } });
      setEmployeeSurveyHistory(res.data.surveys ?? []);
    } catch {
      setEmployeeSurveyHistory([]);
    }
  };

  const openEmployeeDrawer = async (employee) => {
    setEmployeeDrawer(employee);
    await fetchEmployeeSurveyHistory(employee._id);
  };

  const closeEmployeeDrawer = () => {
    setEmployeeDrawer(null);
    setEmployeeSurveyHistory([]);
  };

  const syncSurvey = (updatedSurvey) => {
    if (!updatedSurvey?._id) return;
    setSurveys((prev) => prev.map((row) => row._id === updatedSurvey._id ? { ...row, ...updatedSurvey } : row));
  };

  useEffect(() => {
    fetchSurveys();
  }, [page, statusFilter, typeFilter]);

  useEffect(() => {
    fetchEmployees();
  }, []);

  useEffect(() => {
    fetchAllEmployees();
  }, []);

  useEffect(() => {
    if (!showCreateModal || !createForm.employeeId) {
      setDuplicateGate({ loading: false, allowed: true, message: '' });
      return;
    }

    const checkDuplicate = async () => {
      try {
        setDuplicateGate({ loading: true, allowed: true, message: '' });
        const emp = employees.find(e => e._id === createForm.employeeId);
        if (emp?.surveys?.some(s => s.surveyType === createForm.surveyType)) {
          setDuplicateGate({
            loading: false,
            allowed: false,
            message: 'Employee already has this survey type assigned.'
          });
        } else {
          // Sequencing gate: check if previous survey type is submitted
          const SURVEY_SEQUENCE = ['pre-joining', 'week-1', '30-day', '90-day', '120-day'];
          const currentIndex = SURVEY_SEQUENCE.indexOf(createForm.surveyType);

          if (currentIndex > 0) {
            const previousType = SURVEY_SEQUENCE[currentIndex - 1];
            const previousSurvey = emp?.surveys?.find(s => s.surveyType === previousType);
            const previousSubmitted = previousSurvey?.status === 'submitted';

            if (!previousSubmitted) {
              setDuplicateGate({
                loading: false,
                allowed: false,
                message: `"${SURVEY_LABELS[previousType]}" survey must be submitted by the employee before you can assign "${SURVEY_LABELS[createForm.surveyType]}"`
              });
              return;
            }
          }

          setDuplicateGate({ loading: false, allowed: true, message: '' });
        }
      } catch {
        setDuplicateGate({ loading: false, allowed: true, message: '' });
      }
    };

    checkDuplicate();
  }, [createForm.employeeId, createForm.surveyType, employees, showCreateModal]);

  const handleCreateSurvey = async () => {
    if (!createForm.employeeId || !createForm.surveyType || !createForm.dueDate) {
      setToast({ message: 'All fields required', type: 'error' });
      return;
    }

    if (!duplicateGate.allowed) return;

    try {
      setSubmitting(true);
      await api.post('/onboarding/survey/assign', createForm);
      setToast({ message: 'Survey assigned successfully', type: 'success' });
      setShowCreateModal(false);
      setCreateForm({ employeeId: '', surveyType: 'pre-joining', dueDate: '' });
      await fetchSurveys();
    } catch (err) {
      setToast({ message: err.response?.data?.error || 'Failed to assign survey', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReminder = async (surveyId, employeeId) => {
    try {
      setSendingReminder(true);
      const surveyType = reminderConfirm.surveyType;
      await api.post(`/onboarding/survey/${surveyId}/remind`, { employeeId, surveyType });
      const reminderSentAt = new Date().toISOString();
      syncSurvey({ _id: surveyId, lastReminderSentAt: reminderSentAt });
      setToast({ message: 'Reminder sent successfully', type: 'success' });
      setReminderConfirm(null);
    } catch (err) {
      setToast({ message: err.response?.data?.error || 'Failed to send reminder', type: 'error' });
    } finally {
      setSendingReminder(false);
    }
  };

  const confirmReminderSend = async () => {
    if (!reminderConfirm) return;
    const isBlockedToday = reminderConfirm.lastReminderSentAt ? isSameDay(reminderConfirm.lastReminderSentAt, new Date()) : false;
    if (isBlockedToday) return;
    await handleSendReminder(reminderConfirm.surveyId, reminderConfirm.employeeId);
  };

  const getStatus = (dueDate) => {
    const now = new Date();
    const d = new Date(dueDate);
    if (d < now) return 'overdue';
    const soon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    if (d < soon) return 'due-soon';
    return 'upcoming';
  };

  // Stats computation for assigned surveys (stats cards)
  const totalSurveys = surveys.length;
  const pendingSurveys = surveys.filter(s => s.status !== 'submitted').length;
  const overdueSurveys = surveys.filter(s => !s.submittedAt && isOverdue(s.dueDate)).length;
  const dueSoonSurveys = surveys.filter(s => getStatus(s.dueDate) === 'due-soon' && s.status !== 'submitted');
  const submittedSurveys = surveys.filter(s => s.status === 'submitted').length;
  const completionRate = totalSurveys > 0 ? Math.round((submittedSurveys / totalSurveys) * 100) : 0;

  // Attention calculation based on EXPECTED surveys from hire dates (for banner)
  const attentionBreakdown = useMemo(() => {
    let expectedOverdue = 0;
    let expectedDueSoon = 0;

    allEmployees.forEach((emp) => {
      const hireDate = getHireDateValue(emp);
      if (!hireDate) return;
      
      SURVEY_TYPES.forEach((type) => {
        const dueDate = getSurveyDueDate(type, hireDate);
        if (!dueDate) return;
        
        const status = getStatus(dueDate);
        if (status === 'overdue') {
          expectedOverdue += 1;
        } else if (status === 'due-soon') {
          expectedDueSoon += 1;
        }
      });
    });

    return {
      overdue: expectedOverdue,
      dueSoon: expectedDueSoon,
      total: expectedOverdue + expectedDueSoon,
    };
  }, [allEmployees]);

  const surveyAttentionTotal = attentionBreakdown.total;

  const columns = [
    {
      key: 'employee',
      label: 'Employee',
      render: (row) => (
        <div>
          <p className="text-[13px] font-medium text-brand-primary">{getEmployeeDisplayName(row.employeeId)}</p>
          <p className="text-[11px] text-gray-400">{row.employeeId?.department || row.employeeId?.employmentInfo?.department || '—'}</p>
        </div>
      )
    },
    {
      key: 'surveys',
      label: 'Surveys Submitted',
      render: (row) => (
        <div className="flex items-center gap-1 flex-wrap">
          {SURVEY_TYPES.map(type => {
            const hasSurvey = row.employeeId?.surveys?.some(s => s.surveyType === type) || row.surveys?.some(s => s.surveyType === type);
            return (
              <span key={type} className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${hasSurvey ? 'bg-green-100 text-success-text' : 'bg-gray-100 text-gray-400'}`}>
                {SURVEY_LABELS[type]}
              </span>
            );
          })}
        </div>
      )
    },
    {
      key: 'count',
      label: 'Count',
      render: (row) => {
        const empSurveys = row.employeeId?.surveys || row.surveys || [];
        const submittedCount = empSurveys.filter(s => s.status === 'submitted').length;
        return (
          <span className="text-[13px] text-gray-700 font-medium">
            {submittedCount} / {SURVEY_TYPES.length}
          </span>
        );
      }
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => openEmployeeDrawer(row.employeeId)}>
            View History
          </Button>
          {row.status !== 'submitted' && (
            <Button
              size="sm"
              variant="action-amber"
              onClick={() => setReminderConfirm({
                surveyId: row._id,
                employeeId: row.employeeId._id,
                surveyType: row.surveyType,
                lastReminderSentAt: row.lastReminderSentAt,
              })}
            >
              Send Reminder
            </Button>
          )}
        </div>
      ),
    },
  ];

  // All Employees columns (copied from AdminPerformance.jsx)
  const allEmployeesColumns = [
  {
    key: 'employee',
    label: 'Employee',
    render: (emp) => {
      const displayName = getEmployeeDisplayName(emp)
      const parts = String(displayName || '').trim().split(/\s+/).filter(Boolean)
      const initials = ((parts[0]?.charAt(0) || '') + (parts[1]?.charAt(0) || '')).toUpperCase() || 'E'
      return (
        <div className="flex items-center gap-3">
          {emp.avatarUrl ? (
            <img src={emp.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
          ) : (
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-semibold flex-shrink-0 ${getAvatarToneClass(displayName)}`}>
              {initials}
            </div>
          )}
          <div>
            <div className="text-[13px] font-medium text-brand-primary">{displayName || '—'}</div>
            <div className="text-[11px] text-gray-400 mt-0.5">{emp.email || '—'}</div>
          </div>
        </div>
      )
    },
  },
  {
    key: 'department',
    label: 'Department',
    render: (emp) => emp.department || emp.employmentInfo?.department || '—',
  },
  {
    key: 'position',
    label: 'Position',
    render: (emp) => emp.positionTitle || emp.employmentInfo?.position || '—',
  },
  {
    key: 'dateHired',
    label: 'Date Hired',
    render: (emp) => {
      const d = emp.employmentInfo?.hireDate ?? emp.hireDate ?? emp.dateOfEmployment
      return d ? new Date(d?.$date ?? d).toLocaleDateString('en-PH') : '—'
    },
  },
  {
    key: 'surveyProgress',
    label: 'Survey Progress',
    render: (emp) => {
      const empSurveys = surveys.filter(s =>
        String(s.employeeId?._id ?? s.employeeId) === String(emp._id)
      )
      const submittedCount = empSurveys.filter(s => s.status === 'submitted').length
      const percent = Math.round((submittedCount / 5) * 100)
      return (
        <div>
          <div className="flex items-center gap-1 flex-wrap mb-1">
            {SURVEY_TYPES.map(type => {
              const done = empSurveys.some(s =>
                s.surveyType === type && s.status === 'submitted'
              )
              return (
                <span key={type} className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                  done ? 'bg-green-100 text-success-text' : 'bg-gray-100 text-gray-400'
                }`}>
                  {SURVEY_LABELS[type]}
                </span>
              )
            })}
          </div>
          <div className="flex items-center gap-2">
            <div className="w-20 bg-gray-200 rounded-full h-1.5">
              <div className="bg-brand-accent h-1.5 rounded-full"
                style={{ width: `${percent}%` }} />
            </div>
            <span className="text-[11px] text-gray-500">
              {submittedCount}/5 ({percent}%)
            </span>
          </div>
        </div>
      )
    },
  },
  {
    key: 'action',
    label: 'Action',
    render: (emp) => (
      <Button size="sm" variant="ghost" onClick={() => openEmployeeDrawer(emp)}>
        View
      </Button>
    ),
  },
];

  if (loading) return <LoadingSpinner />;

  // All Employees pagination logic (copied from PE)
  const allEmployeesDepartments = Array.from(
    new Set(
      allEmployees.map((emp) => emp.department || emp.employmentInfo?.department || '').filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const filteredAllEmployees = allEmployees.filter((emp) => {
    const displayName = String(getEmployeeDisplayName(emp) || '').toLowerCase();
    const email = String(emp.email || '').toLowerCase();
    const search = allEmployeesSearch.trim().toLowerCase();
    const department = emp.department || emp.employmentInfo?.department || '';
    const status = String(emp.status || emp.employmentStatus || (emp.isActive ? 'active' : 'inactive') || '').toLowerCase();
    const matchesSearch = !search || displayName.includes(search) || email.includes(search);
    const matchesDepartment = !allEmployeesDepartment || department === allEmployeesDepartment;
    const matchesStatus = !allEmployeesStatus || status === allEmployeesStatus;
    return matchesSearch && matchesDepartment && matchesStatus;
  });

  const allEmployeesPageSize = 20;
  const allEmployeesTotal = filteredAllEmployees.length;
  const allEmployeesTotalPages = Math.max(1, Math.ceil(allEmployeesTotal / allEmployeesPageSize));
  const normalizedAllEmployeesPage = Math.min(allEmployeesPage, allEmployeesTotalPages);
  const allEmployeesStartIndex = allEmployeesTotal === 0 ? 0 : ((normalizedAllEmployeesPage - 1) * allEmployeesPageSize) + 1;
  const allEmployeesEndIndex = Math.min(normalizedAllEmployeesPage * allEmployeesPageSize, allEmployeesTotal);
  const paginatedAllEmployees = filteredAllEmployees.slice(
    (normalizedAllEmployeesPage - 1) * allEmployeesPageSize,
    normalizedAllEmployeesPage * allEmployeesPageSize
  );
  const allEmployeesPagination = {
    page: normalizedAllEmployeesPage,
    limit: allEmployeesPageSize,
    total: allEmployeesTotal,
    totalPages: allEmployeesTotalPages,
  };

  return (
    <div className="w-full max-w-none px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Onboarding Surveys"
        subtitle="Assign and manage employee onboarding surveys"
        action={
          <Button variant="primary" onClick={() => setShowCreateModal(true)}>
            + Assign Survey
          </Button>
        }
      />

      {allEmployees.length === 0 ? (
    <div className="rounded-xl border border-blue-200 bg-blue-50 
      px-4 py-2.5 text-[11px] text-blue-700">
      <span className="font-semibold">No employees yet</span>
      <span className="ml-1">— Hire employees to get started</span>
    </div>
  ) : surveyAttentionTotal > 0 ? (
    <div className="rounded-xl border border-warning-border 
      bg-warning-bg px-4 py-2.5 text-[11px] text-warning-text">
      <span className="font-semibold">
        {surveyAttentionTotal} survey{surveyAttentionTotal === 1 ? '' : 's'} 
        need{surveyAttentionTotal === 1 ? 's' : ''} your attention
      </span>
      <span className="ml-1">
        — {attentionBreakdown.overdue} overdue · {attentionBreakdown.dueSoon} due soon
      </span>
    </div>
  ) : (
    <div className="rounded-xl border border-green-200 bg-green-50 
      px-4 py-2.5 text-[11px] text-green-700">
      <span className="font-semibold">All surveys on track</span>
      <span className="ml-1">— No overdue or due-soon surveys</span>
    </div>
  )}

      {/* Stats Cards (copied from PE structure, adapted for surveys) */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Total</p>
          <p className="text-2xl font-bold text-[#223B5B]">{totalSurveys}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Pending</p>
          <p className="text-2xl font-bold text-[#223B5B]">{pendingSurveys}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Overdue</p>
          <p className="text-2xl font-bold text-[#223B5B]">{overdueSurveys}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Submitted</p>
          <p className="text-2xl font-bold text-[#223B5B]">{submittedSurveys}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Completion</p>
          <p className="text-2xl font-bold text-[#223B5B]">{completionRate}%</p>
        </div>
      </div>

      {/* Tabs (copied from PE) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('surveys')}
          className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${activeTab === 'surveys' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
        >
          Surveys
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('employees')}
          className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${activeTab === 'employees' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
        >
          All Employees
        </button>
      </div>

      {activeTab === 'surveys' && (
        <>
          <FiltersBar
            onReset={() => {
              setStatusFilter('');
              setTypeFilter('');
              setPage(1);
            }}
          >
            <div className="min-w-[180px]">
              <Select
                label=""
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Statuses' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'submitted', label: 'Submitted' },
                  { value: 'overdue', label: 'Overdue' },
                ]}
              />
            </div>
            <div className="min-w-[180px]">
              <Select
                label=""
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Types' },
                  ...SURVEY_TYPES.map(t => ({ value: t, label: SURVEY_LABELS[t] })),
                ]}
              />
            </div>
          </FiltersBar>
          <Table columns={columns} data={surveys} isLoading={loading} />
          {pagination && <PaginationBar pagination={pagination} onPageChange={setPage} />}
        </>
      )}

      {activeTab === 'employees' && (
        <>
          <FiltersBar
            className="bg-white border border-gray-200 rounded-lg px-4 py-3 flex flex-wrap items-center gap-3"
            onReset={() => {
              setAllEmployeesSearch('');
              setAllEmployeesDepartment('');
              setAllEmployeesStatus('');
              setAllEmployeesPage(1);
            }}
          >
            <div className="min-w-[220px]">
              <Input
                label=""
                name="allEmployeesSearch"
                placeholder="Search name or email..."
                value={allEmployeesSearch}
                onChange={(e) => setAllEmployeesSearch(e.target.value)}
              />
            </div>
            <div className="min-w-[180px]">
              <Select
                label=""
                name="allEmpDept"
                value={allEmployeesDepartment}
                onChange={(e) => {
                  setAllEmployeesDepartment(e.target.value);
                  setAllEmployeesPage(1);
                }}
                options={[
                  { value: '', label: 'All Departments' },
                  ...allEmployeesDepartments.map((d) => ({ value: d, label: d })),
                ]}
              />
            </div>
            <div className="min-w-[160px]">
              <Select
                label=""
                name="allEmpStatus"
                value={allEmployeesStatus}
                onChange={(e) => {
                  setAllEmployeesStatus(e.target.value);
                  setAllEmployeesPage(1);
                }}
                options={[
                  { value: '', label: 'All Statuses' },
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ]}
              />
            </div>
          </FiltersBar>

          <div className="w-full space-y-4">
            <Table
              columns={allEmployeesColumns}
              data={paginatedAllEmployees}
              isLoading={allEmployeesLoading}
              emptyMessage="No employees found"
            />
            {!allEmployeesLoading ? (
              <PaginationBar pagination={allEmployeesPagination} onPageChange={setAllEmployeesPage} compact />
            ) : null}
          </div>
        </>
      )}

      {/* Create Modal (existing) */}
      <Modal isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} title="Assign Onboarding Survey">
        <div className="space-y-4">
          <div>
            <label className="text-[12px] font-semibold uppercase text-gray-700">Employee</label>
            <select
              value={createForm.employeeId}
              onChange={(e) => {
                const id = e.target.value;
                const emp = employees.find((e) => e._id === id);
                const hire = getHireDateValue(emp);
                const due = hire ? getSurveyDueDate(createForm.surveyType, hire).toISOString().split('T')[0] : '';
                setCreateForm({ ...createForm, employeeId: id, dueDate: due });
              }}
              className="w-full mt-1 p-2 border rounded-md"
            >
              <option value="">Select employee</option>
              {employees.map((emp) => (
                <option key={emp._id} value={emp._id}>
                  {getEmployeeDisplayName(emp)}
                </option>
              ))}
            </select>
            {!duplicateGate.allowed ? (
              <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-800 text-sm">
                {duplicateGate.message}
              </div>
            ) : null}
          </div>
          <div>
            <label className="text-[12px] font-semibold uppercase text-gray-700">Survey Type</label>
            <select
              value={createForm.surveyType}
              onChange={(e) => {
                const type = e.target.value;
                const emp = employees.find((e) => e._id === createForm.employeeId);
                const hire = getHireDateValue(emp);
                const due = hire ? getSurveyDueDate(type, hire).toISOString().split('T')[0] : '';
                setCreateForm({ ...createForm, surveyType: type, dueDate: due });
              }}
              className="w-full mt-1 p-2 border rounded-md"
            >
              {SURVEY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {SURVEY_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-semibold uppercase text-gray-700">Due Date</label>
            <input
              type="date"
              value={createForm.dueDate}
              onChange={(e) => setCreateForm({ ...createForm, dueDate: e.target.value })}
              className="w-full mt-1 p-2 border rounded-md"
            />
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateSurvey}
              isLoading={submitting}
              disabled={submitting || !duplicateGate.allowed || duplicateGate.loading}
            >
              Assign Survey
            </Button>
          </div>
        </div>
      </Modal>

      {/* Employee Drawer (existing) */}
      {employeeDrawer ? (
  <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-end">
    <div className="bg-white h-full w-full max-w-xl border-l border-gray-200 p-5 overflow-y-auto">

      <div className="flex items-center justify-between mb-4">
        <h3 className="text-[16px] font-semibold text-brand-primary">
          Survey History
        </h3>
        <button onClick={closeEmployeeDrawer}
          className="text-gray-500 hover:text-gray-700 text-[14px]">
          Close
        </button>
      </div>

      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 mb-4">
        <p className="text-[14px] font-semibold text-brand-primary">
          {getEmployeeDisplayName(employeeDrawer)}
        </p>
        <p className="text-[12px] text-gray-500">
          {employeeDrawer.email || '—'}
        </p>
        <p className="text-[12px] text-gray-600 mt-1">
          {employeeDrawer.department ||
           employeeDrawer.employmentInfo?.department || '—'} · 
          {employeeDrawer.positionTitle ||
           employeeDrawer.employmentInfo?.position || '—'}
        </p>
        <p className="text-[12px] text-gray-600 mt-1">
          Date Hired: {formatDueDate(getHireDateValue(employeeDrawer))}
        </p>
      </div>

      <div className="flex justify-end mb-4">
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            const hire = getHireDateValue(employeeDrawer);
            const due = hire
              ? getSurveyDueDate('pre-joining', hire)
                  .toISOString().split('T')[0]
              : '';
            setCreateForm({
              employeeId: employeeDrawer._id,
              surveyType: 'pre-joining',
              dueDate: due
            });
            setShowCreateModal(true);
            closeEmployeeDrawer();
          }}
        >
          Assign Survey
        </Button>
      </div>

      <div className="border border-gray-200 rounded-lg overflow-hidden">
        <div className="px-4 py-2 bg-gray-50 border-b border-gray-200
          text-[12px] font-semibold text-gray-600">
          Survey History
        </div>
        {employeeSurveyHistory.length === 0 ? (
          <div className="p-4 text-[12px] text-gray-500">
            No surveys found.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {employeeSurveyHistory.map((s) => (
              <div key={s._id} className="p-3">
                <p className="text-[12px] font-medium text-brand-primary">
                  {formatSurveyTypeLabel(s.surveyType)}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={s.status} />
                </div>
                {s.submittedAt ? (
                  <div className="mt-1 text-[11px] text-gray-500">
                    Submitted on {new Date(s.submittedAt)
                      .toLocaleDateString('en-PH')}
                  </div>
                ) : s.lastReminderSentAt ? (
                  <div className="mt-1 text-[11px] text-gray-500">
                    Last reminded: {new Date(s.lastReminderSentAt)
                      .toLocaleDateString('en-PH')}
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-gray-500">
                    Due: {formatDueDate(s.dueDate)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  </div>
) : null}

      {/* Reminder Confirm (existing) */}
      {reminderConfirm && (
        <Modal
          isOpen={true}
          onClose={() => setReminderConfirm(null)}
          title="Send Reminder?"
          footer={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setReminderConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={confirmReminderSend}
                isLoading={sendingReminder}
                disabled={sendingReminder}
              >
                Send Reminder
              </Button>
            </div>
          }
        >
          <p>This will send a reminder email to the employee for {formatSurveyTypeLabel(reminderConfirm.surveyType)} survey.</p>
          <p className="text-sm text-gray-500 mt-2">Only 1 reminder per day.</p>
          {reminderConfirm.lastReminderSentAt && isSameDay(reminderConfirm.lastReminderSentAt, new Date()) && (
            <p className="text-sm font-medium text-amber-700 mt-2">Reminder already sent today.</p>
          )}
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}




