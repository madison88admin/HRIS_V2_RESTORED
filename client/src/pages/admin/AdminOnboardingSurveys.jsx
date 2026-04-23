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
const SURVEY_SEQUENCE = ['pre-joining', 'week-1', '30-day', '90-day', '120-day'];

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
  const normalized = value && typeof value === 'object' && !(value instanceof Date)
    ? value.$date ?? value
    : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH');
};

const toDateInputValue = (value) => {
  if (!value) return '';
  const normalized = value && typeof value === 'object' && !(value instanceof Date)
    ? value.$date ?? value
    : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().split('T')[0];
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

const getHireDateValue = (employee) =>
  employee?.employmentInfo?.hireDate
  ?? employee?.hireDate
  ?? employee?.dateOfEmployment
  ?? employee?.createdAt
  ?? null;

const getEmployeeStatus = (employee) => String(
  employee?.status
  ?? employee?.employmentStatus
  ?? (employee?.isActive ? 'active' : 'inactive')
  ?? ''
).toLowerCase();


const getSurveyDueDate = (type, hireDate) => {
  const base = new Date(hireDate);
  if (!base || isNaN(base.getTime())) return null;
  base.setDate(base.getDate() + SURVEY_OFFSETS[type]);
  return base;
};

const getStatus = (dueDate) => {
  if (!dueDate) return 'no-date';
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return 'no-date';
  const now = new Date();
  if (d < now) return 'overdue';
  const soon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  if (d < soon) return 'due-soon';
  return 'upcoming';
};

const isOverdue = (dueDate) => getStatus(dueDate) === 'overdue';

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

  // Core states
  // Only holds submitted survey responses from backend
  const [allSurveys, setAllSurveys] = useState([]);
  const [surveysLoading, setSurveysLoading] = useState(false);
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

  // Tab + All Employees states
  const [activeTab, setActiveTab] = useState('surveys');
  const [allEmployees, setAllEmployees] = useState([]);
  const [allEmployeesLoading, setAllEmployeesLoading] = useState(false);
  const [allEmployeesSearch, setAllEmployeesSearch] = useState('');
  const [allEmployeesDepartment, setAllEmployeesDepartment] = useState('');
  const [allEmployeesStatus, setAllEmployeesStatus] = useState('');
  const [allEmployeesPage, setAllEmployeesPage] = useState(1);

  // Create form
  const [createForm, setCreateForm] = useState({
    employeeId: '',
    surveyType: 'pre-joining',
    dueDate: '',
  });

  // ─── Fetch functions ───────────────────────────────────────────

  const fetchAllSurveysData = async () => {
    try {
      setSurveysLoading(true);
      const res = await api.get('/onboarding/surveys', { params: { limit: 500 } });
      setAllSurveys(res.data.data ?? []);
    } catch {
      setAllSurveys([]);
    } finally {
      setSurveysLoading(false);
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

  const fetchEmployeeSurveyHistory = async (employeeId, surveyType) => {
    try {
      const params = { employeeId, limit: 100 };
      if (surveyType) params.surveyType = surveyType;
      const res = await api.get('/onboarding/surveys', { params });
      setEmployeeSurveyHistory(res.data.data ?? []);
    } catch {
      setEmployeeSurveyHistory([]);
    }
  };

  const openEmployeeDrawer = async (record, mode = 'survey') => {
    if (mode === 'employee') {
      setEmployeeDrawer({
        mode,
        employee: record,
        survey: null,
      });
      await fetchEmployeeSurveyHistory(record?._id, null);
      return;
    }

    setEmployeeDrawer({
      mode,
      employee: record?.employeeId ?? null,
      survey: record,
    });
    setEmployeeSurveyHistory([]);
  };

  const closeEmployeeDrawer = () => {
    setEmployeeDrawer(null);
    setEmployeeSurveyHistory([]);
  };

  const syncSurvey = (updatedSurvey) => {
    if (!updatedSurvey?._id) return;
    setAllSurveys((prev) => prev.map((row) =>
      row._id === updatedSurvey._id ? { ...row, ...updatedSurvey } : row
    ));
    setEmployeeSurveyHistory((prev) => prev.map((row) =>
      row._id === updatedSurvey._id ? { ...row, ...updatedSurvey } : row
    ));
  };

  // ─── Effects ───────────────────────────────────────────────────


  // Fetch all submitted survey responses (allSurveys)
  useEffect(() => { fetchAllSurveysData(); }, []);
  useEffect(() => { fetchEmployees(); }, []);
  // Always fetch all employees on mount
  useEffect(() => { fetchAllEmployees(); }, []);
  // Still refresh on tab switch
  useEffect(() => {
    if (activeTab === 'employees') fetchAllEmployees();
  }, [activeTab]);

  useEffect(() => {
    if (!showCreateModal || !createForm.employeeId) {
      setDuplicateGate({ loading: false, allowed: true, message: '' });
      return;
    }
    const checkDuplicate = async () => {
      try {
        setDuplicateGate({ loading: true, allowed: true, message: '' });
        const emp = employees.find(e => e._id === createForm.employeeId);

        // Duplicate check
        if (emp?.surveys?.some(s => s.surveyType === createForm.surveyType)) {
          setDuplicateGate({
            loading: false,
            allowed: false,
            message: 'Employee already has this survey type assigned.',
          });
          return;
        }

        // Sequencing gate
        const currentIndex = SURVEY_SEQUENCE.indexOf(createForm.surveyType);
        if (currentIndex > 0) {
          const previousType = SURVEY_SEQUENCE[currentIndex - 1];
          const previousSurvey = emp?.surveys?.find(s => s.surveyType === previousType);
          if (previousSurvey?.status !== 'submitted') {
            setDuplicateGate({
              loading: false,
              allowed: false,
              message: `"${SURVEY_LABELS[previousType]}" survey must be submitted by the employee before you can assign "${SURVEY_LABELS[createForm.surveyType]}"`,
            });
            return;
          }
        }

        setDuplicateGate({ loading: false, allowed: true, message: '' });
      } catch {
        setDuplicateGate({ loading: false, allowed: true, message: '' });
      }
    };
    checkDuplicate();
  }, [createForm.employeeId, createForm.surveyType, employees, showCreateModal]);

  // ─── Handlers ──────────────────────────────────────────────────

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
      await Promise.all([fetchAllSurveysData(), fetchEmployees(), fetchAllEmployees()]);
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
    const isBlockedToday = reminderConfirm.lastReminderSentAt
      ? isSameDay(reminderConfirm.lastReminderSentAt, new Date())
      : false;
    if (isBlockedToday) return;
    await handleSendReminder(reminderConfirm.surveyId, reminderConfirm.employeeId);
  };

  const filteredSurveys = useMemo(() => (
    allSurveys.filter((survey) => {
      const matchesType = !typeFilter || survey.surveyType === typeFilter;
      const derivedStatus = survey.status === 'submitted'
        ? 'submitted'
        : isOverdue(survey.dueDate)
          ? 'overdue'
          : 'pending';
      const matchesStatus = !statusFilter || derivedStatus === statusFilter;
      return matchesType && matchesStatus;
    })
  ), [allSurveys, statusFilter, typeFilter]);

  const surveysPageSize = 20;
  const surveysTotal = filteredSurveys.length;
  const surveysTotalPages = Math.max(1, Math.ceil(surveysTotal / surveysPageSize));
  const normalizedSurveyPage = Math.min(page, surveysTotalPages);
  const paginatedSurveys = filteredSurveys.slice(
    (normalizedSurveyPage - 1) * surveysPageSize,
    normalizedSurveyPage * surveysPageSize
  );
  const surveysPagination = {
    page: normalizedSurveyPage,
    limit: surveysPageSize,
    total: surveysTotal,
    totalPages: surveysTotalPages,
  };

  const employeeSurveyCounts = useMemo(() => {
    const counts = new Map();
    allSurveys.forEach((survey) => {
      const employeeKey = String(survey.employeeId?._id ?? survey.employeeId ?? '');
      if (!employeeKey) return;
      const current = counts.get(employeeKey) ?? { assigned: new Set(), submitted: 0 };
      current.assigned.add(survey.surveyType);
      if (survey.status === 'submitted') current.submitted += 1;
      counts.set(employeeKey, current);
    });
    return counts;
  }, [allSurveys]);

  // Banner attention uses hire-date-based due windows across employees.
  const bannerAttention = useMemo(() => {
    const employeeSurveyMap = new Map();
    const attentionItems = [];

    allSurveys.forEach((survey) => {
      const employeeKey = String(survey.employeeId?._id ?? survey.employeeId ?? '');
      if (!employeeKey) return;
      const surveyKey = `${employeeKey}:${survey.surveyType}`;
      const existing = employeeSurveyMap.get(surveyKey);
      if (!existing || existing.status !== 'submitted') {
        employeeSurveyMap.set(surveyKey, survey);
      }
    });

    let overdue = 0;
    let dueSoon = 0;

    allEmployees.forEach((employee) => {
      const hireDate = getHireDateValue(employee);
      SURVEY_TYPES.forEach((type) => {
        const survey = employeeSurveyMap.get(`${employee._id}:${type}`);
        if (survey?.status === 'submitted' || !hireDate) return;

        const dueDate = getSurveyDueDate(type, hireDate);
        const dueStatus = dueDate ? getStatus(dueDate.toISOString()) : 'no-date';
        if (dueStatus === 'overdue' || dueStatus === 'due-soon') {
          attentionItems.push({
            employeeId: employee._id,
            employeeName: getEmployeeDisplayName(employee),
            employeeEmail: employee.email || '',
            surveyType: type,
            dueStatus,
          });
        }
        if (dueStatus === 'overdue') overdue += 1;
        else if (dueStatus === 'due-soon') dueSoon += 1;
      });
    });

    return {
      overdue,
      dueSoon,
      total: overdue + dueSoon,
      attentionItems,
    };
  }, [allEmployees, allSurveys]);

  const allExpectedStats = useMemo(() => {
    let total = 0;
    let pending = 0;
    let overdue = 0;
    let dueSoon = 0;
    let submitted = 0;

    allEmployees.forEach((emp) => {
      const hireDate = getHireDateValue(emp);
      SURVEY_TYPES.forEach((type) => {
        total += 1;
        const isSubmitted = allSurveys.some((s) =>
          String(s.employeeId?._id ?? s.employeeId) === String(emp._id)
          && s.surveyType === type
          && s.status === 'submitted'
        );
        if (isSubmitted) {
          submitted += 1;
          return;
        }
        pending += 1;
        if (!hireDate) return;
        const dueDate = getSurveyDueDate(type, hireDate);
        if (!dueDate) return;
        const status = getStatus(dueDate.toISOString());
        if (status === 'overdue') overdue += 1;
        else if (status === 'due-soon') dueSoon += 1;
      });
    });

    return {
      total,
      pending,
      overdue,
      dueSoon,
      submitted,
      completionRate: total > 0 ? Math.round((submitted / total) * 100) : 0,
    };
  }, [allEmployees, allSurveys]);

  // Table columns ─────────────────────────────────────────────

  const columns = [
    {
      key: 'employee',
      label: 'Employee',
      render: (row) => (
        <div>
          <p className="text-[13px] font-medium text-brand-primary">{getEmployeeDisplayName(row.employeeId)}</p>
          <p className="text-[11px] text-gray-400">{row.employeeId?.email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'surveys',
      label: 'Current Survey',
      render: (row) => (
        <span className="inline-flex text-[10px] px-2 py-0.5 rounded-full font-medium bg-green-100 text-success-text">
          {formatSurveyTypeLabel(row.surveyType)}
        </span>
      ),
    },
    {
      key: 'count',
      label: 'Count',
      render: (row) => {
        const employeeKey = String(row.employeeId?._id ?? row.employeeId ?? '');
        const surveyCounts = employeeSurveyCounts.get(employeeKey);
        const submittedCount = surveyCounts?.submitted ?? 0;
        const assignedCount = surveyCounts?.assigned.size ?? 0;
        return (
          <span className="text-[13px] text-gray-700 font-medium">
            {submittedCount} / {assignedCount}
          </span>
        );
      },
    },
    {
      key: 'dueDate',
      label: 'Due Date',
      render: (row) => {
        const dueDateValue = row.dueDate || (() => {
          const hireDate = getHireDateValue(row.employeeId)
          if (!hireDate) return null
          return getSurveyDueDate(row.surveyType, hireDate)
            ?.toISOString()
        })()
        
        if (!dueDateValue) return <span className="text-gray-400">—</span>
        
        const ds = getStatus(dueDateValue)
        return (
          <span className={`text-[12px] font-medium ${
            ds === 'overdue'  ? 'text-red-600' :
            ds === 'due-soon' ? 'text-amber-600' :
            'text-gray-600'
          }`}>
            {formatDueDate(dueDateValue)}
          </span>
        )
      },
    },

    {
      key: 'status',
      label: 'Status',
      render: (row) => {
        if (row.status === 'submitted') {
          return <StatusBadge status="submitted" />;
        }
        const ds = getStatus(row.dueDate);
        return (
          <div className="flex flex-col gap-1">
            <StatusBadge status={row.status} />
            {ds === 'overdue' && (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700 w-fit">
                Overdue
              </span>
            )}
            {ds === 'due-soon' && (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-700 w-fit">
                Due Soon
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => openEmployeeDrawer(row, 'survey')}>
            View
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
              Remind Employee
            </Button>
          )}
        </div>
      ),
    },
  ];

  const allEmployeesColumns = [
    {
      key: 'employee',
      label: 'Employee',
      render: (emp) => {
        const displayName = getEmployeeDisplayName(emp);
        const parts = String(displayName || '').trim().split(/\s+/).filter(Boolean);
        const initials = ((parts[0]?.charAt(0) || '') + (parts[1]?.charAt(0) || '')).toUpperCase() || 'E';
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
        );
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
      key: 'surveyProgress',
      label: 'Survey Progress',
      render: (emp) => {
        const empSurveys = allSurveys.filter(s =>
          String(s.employeeId?._id ?? s.employeeId) === String(emp._id)
        );
        const submittedCount = empSurveys.filter(s =>
          s.status === 'submitted'
        ).length;
        const percent = Math.round((submittedCount / 5) * 100);

        return (
          <div>
            <div className="flex items-center gap-1 flex-wrap">
              {SURVEY_TYPES.map(type => {
                const hireDate = getHireDateValue(emp);
                const submittedSurvey = allSurveys.find(s =>
                  String(s.employeeId?._id ?? s.employeeId) === String(emp._id) &&
                  s.surveyType === type &&
                  s.status === 'submitted'
                );
                if (submittedSurvey) {
                  return (
                    <span key={type} className="text-[10px] px-1.5 py-0.5 rounded-full font-medium bg-green-100 text-success-text">
                      {SURVEY_LABELS[type]}
                    </span>
                  );
                }
                if (!hireDate) {
                  return (
                    <span key={type} className="text-[10px] px-1.5 py-0.5 rounded-full font-medium bg-gray-100 text-gray-400">
                      {SURVEY_LABELS[type]}
                    </span>
                  );
                }
                const dueDate = getSurveyDueDate(type, hireDate);
                if (!dueDate) {
                  return (
                    <span key={type} className="text-[10px] px-1.5 py-0.5 rounded-full font-medium bg-gray-100 text-gray-400">
                      {SURVEY_LABELS[type]}
                    </span>
                  );
                }
                const dueDateStatus = getStatus(dueDate.toISOString());
                const badgeClass =
                  dueDateStatus === 'overdue' ? 'bg-red-100 text-red-700' :
                  dueDateStatus === 'due-soon' ? 'bg-amber-100 text-amber-700' :
                  'bg-gray-100 text-gray-400';
                return (
                  <span key={type} className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${badgeClass}`}>
                    {SURVEY_LABELS[type]}
                  </span>
                );
              })}
            </div>
            <div className="flex items-center gap-2 mt-1">
              <div className="w-20 bg-gray-200 rounded-full h-1.5">
                <div className="bg-brand-accent h-1.5 rounded-full" style={{ width: `${percent}%` }} />
              </div>
              <span className="text-[11px] text-gray-500">
                {submittedCount}/5 ({percent}%)
              </span>
            </div>
          </div>
        );
      },
    },
    {
      key: 'action',
      label: 'Action',
      render: (emp) => (
        <Button size="sm" variant="ghost" onClick={() => openEmployeeDrawer(emp, 'employee')}>
          View
        </Button>
      ),
    },
  ];

  if (allEmployeesLoading && allEmployees.length === 0) {
    return <LoadingSpinner />;
  }

  // ─── All Employees pagination ──────────────────────────────────

  const allEmployeesDepartments = Array.from(
    new Set(allEmployees.map(emp => emp.department || emp.employmentInfo?.department || '').filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredAllEmployees = allEmployees.filter(emp => {
    const displayName = String(getEmployeeDisplayName(emp) || '').toLowerCase();
    const email = String(emp.email || '').toLowerCase();
    const search = allEmployeesSearch.trim().toLowerCase();
    const department = emp.department || emp.employmentInfo?.department || '';
    const status = getEmployeeStatus(emp);
    const matchesSearch = !search || displayName.includes(search) || email.includes(search);
    const matchesDepartment = !allEmployeesDepartment || department === allEmployeesDepartment;
    const matchesStatus = !allEmployeesStatus || status === allEmployeesStatus;
    return matchesSearch && matchesDepartment && matchesStatus;
  });

  const allEmployeesPageSize = 20;
  const allEmployeesTotal = filteredAllEmployees.length;
  const allEmployeesTotalPages = Math.max(1, Math.ceil(allEmployeesTotal / allEmployeesPageSize));
  const normalizedAllEmployeesPage = Math.min(allEmployeesPage, allEmployeesTotalPages);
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

  const renderEmployeeSurveyView = () => {
    if (!employeeDrawer) return null;

    const drawerEmployee = employeeDrawer.employee;
    const selectedSurvey = employeeDrawer.survey;
    const isEmployeeHistoryView = employeeDrawer.mode === 'employee';
    const detailContent = (
      <div className="space-y-4">
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
          <p className="text-[14px] font-semibold text-brand-primary">{getEmployeeDisplayName(drawerEmployee)}</p>
          <p className="text-[12px] text-gray-500">{drawerEmployee?.email || 'â€”'}</p>
          <p className="text-[12px] text-gray-600 mt-1">
            {drawerEmployee?.department || drawerEmployee?.employmentInfo?.department || 'â€”'} Â· {drawerEmployee?.positionTitle || drawerEmployee?.employmentInfo?.position || 'â€”'}
          </p>
          <p className="text-[12px] text-gray-600 mt-1">Date Hired: {formatDueDate(getHireDateValue(drawerEmployee))}</p>
        </div>

        <div className="flex justify-end">
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              const hire = getHireDateValue(drawerEmployee);
              const nextSurveyType = selectedSurvey?.surveyType || 'pre-joining';
              const due = hire ? toDateInputValue(getSurveyDueDate(nextSurveyType, hire)) : '';
              setCreateForm({
                employeeId: drawerEmployee?._id,
                surveyType: nextSurveyType,
                dueDate: due || '',
              });
              setShowCreateModal(true);
              closeEmployeeDrawer();
            }}
          >
            Assign Survey
          </Button>
        </div>

        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2 bg-gray-50 border-b border-gray-200 text-[12px] font-semibold text-gray-600">
            {isEmployeeHistoryView ? 'Survey History' : 'Selected Survey'}
          </div>
          {isEmployeeHistoryView ? (
            employeeSurveyHistory.length === 0 ? (
              <div className="p-4 text-[12px] text-gray-500">No surveys found.</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {employeeSurveyHistory.map(s => (
                  <div key={s._id} className="p-3">
                    <p className="text-[12px] font-medium text-brand-primary">{formatSurveyTypeLabel(s.surveyType)}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <StatusBadge status={s.status} />
                    </div>
                    {s.submittedAt ? (
                      <div className="mt-1 text-[11px] text-gray-500">
                        Submitted on {new Date(s.submittedAt).toLocaleDateString('en-PH')}
                      </div>
                    ) : s.lastReminderSentAt ? (
                      <div className="mt-1 text-[11px] text-gray-500">
                        Last reminded: {new Date(s.lastReminderSentAt).toLocaleDateString('en-PH')}
                      </div>
                    ) : (
                      <div className="mt-1 text-[11px] text-gray-500">
                        Due: {formatDueDate(s.dueDate)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : selectedSurvey ? (
            <div className="p-4 space-y-3">
              <div>
                <p className="text-[12px] font-medium text-brand-primary">{formatSurveyTypeLabel(selectedSurvey.surveyType)}</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge status={selectedSurvey.status} />
                </div>
              </div>
              {selectedSurvey.submittedAt ? (
                <div className="text-[11px] text-gray-500">
                  Submitted on {new Date(selectedSurvey.submittedAt).toLocaleDateString('en-PH')}
                </div>
              ) : selectedSurvey.lastReminderSentAt ? (
                <div className="text-[11px] text-gray-500">
                  Last reminded: {new Date(selectedSurvey.lastReminderSentAt).toLocaleDateString('en-PH')}
                </div>
              ) : (
                <div className="text-[11px] text-gray-500">
                  Due: {formatDueDate(selectedSurvey.dueDate)}
                </div>
              )}
              {selectedSurvey.submittedAt ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-gray-200 bg-white p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Rating</p>
                    <p className="mt-1 text-[14px] font-medium text-brand-primary">{selectedSurvey.rating || 0}/5</p>
                  </div>
                  <div className="rounded-lg border border-gray-200 bg-white p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Feedback</p>
                    <p className="mt-1 text-[13px] text-gray-700 whitespace-pre-wrap">
                      {selectedSurvey.responses?.feedback || 'No feedback provided.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-gray-200 bg-white p-3 text-[12px] text-gray-500">
                  No submitted response yet.
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 text-[12px] text-gray-500">No survey selected.</div>
          )}
        </div>
      </div>
    );

    if (isEmployeeHistoryView) {
      return (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-end">
          <div className="bg-white h-full w-full max-w-xl border-l border-gray-200 p-5 overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[16px] font-semibold text-brand-primary">Survey Details</h3>
              <button onClick={closeEmployeeDrawer} className="text-gray-500 hover:text-gray-700 text-[14px]">Close</button>
            </div>
            {detailContent}
          </div>
        </div>
      );
    }

    return (
      <Modal
        isOpen={true}
        onClose={closeEmployeeDrawer}
        title={`Survey Details - ${getEmployeeDisplayName(drawerEmployee)}`}
        size="lg"
      >
        {detailContent}
      </Modal>
    );
  };

  // ─── Render ────────────────────────────────────────────────────

  return (
    <>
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

        {/* Attention Banner */}
        {allEmployees.length === 0 ? (
          <div className="rounded-full border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] leading-4 text-blue-700 flex items-center gap-2">
            <span className="font-semibold whitespace-nowrap">No surveys assigned yet</span>
            <span>-</span>
            <span>Use "+ Assign Survey" to get started</span>
          </div>
        ) : bannerAttention.total > 0 ? (
          <div className="rounded-full border border-warning-border bg-warning-bg px-3 py-2 text-[11px] leading-4 text-warning-text flex items-center gap-2 overflow-hidden">
            <span className="font-semibold whitespace-nowrap">
              {bannerAttention.total === 1 ? '1 urgent survey needs attention' : `${bannerAttention.total} urgent surveys need attention`}
            </span>
            <span>-</span>
            <span className="truncate">
              {bannerAttention.total === 1 ? <span>{bannerAttention.attentionItems[0]?.employeeEmail || bannerAttention.attentionItems[0]?.employeeName || 'Employee'} &middot; {SURVEY_LABELS[bannerAttention.attentionItems[0]?.surveyType] || bannerAttention.attentionItems[0]?.surveyType} &middot; waiting for employee response</span> : <span>{bannerAttention.overdue} overdue &middot; {bannerAttention.dueSoon} due soon</span>}
            </span>
          </div>
        ) : (
          <div className="rounded-full border border-green-200 bg-green-50 px-3 py-2 text-[11px] leading-4 text-green-800 flex items-center gap-2 overflow-hidden">
            <span className="font-semibold whitespace-nowrap">All surveys on track</span>
            <span>-</span>
            <span className="truncate">No overdue or due-soon surveys</span>
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Total Surveys</p>
            <p className="text-2xl font-bold text-[#223B5B]">{allExpectedStats.total}</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Pending</p>
            <p className="text-2xl font-bold text-[#223B5B]">{allExpectedStats.pending}</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Overdue</p>
            <p className="text-2xl font-bold text-[#223B5B]">{allExpectedStats.overdue}</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Submitted</p>
            <p className="text-2xl font-bold text-[#223B5B]">{allExpectedStats.submitted}</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Completion</p>
            <p className="text-2xl font-bold text-[#223B5B]">{allExpectedStats.completionRate}%</p>
          </div>
        </div>

        {/* Tabs */}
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

        {/* Surveys Tab */}
        {activeTab === 'surveys' && (
          <>
            <FiltersBar
              onReset={() => { setStatusFilter(''); setTypeFilter(''); setPage(1); }}
            >
              <div className="min-w-[180px]">
                <Select
                  label=""
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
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
                  onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
                  options={[
                    { value: '', label: 'All Types' },
                    ...SURVEY_TYPES.map(t => ({ value: t, label: SURVEY_LABELS[t] })),
                  ]}
                />
              </div>
            </FiltersBar>
            <Table columns={columns} data={paginatedSurveys} isLoading={surveysLoading} />
            <PaginationBar pagination={surveysPagination} onPageChange={setPage} />
          </>
        )}

        {/* All Employees Tab */}
        {activeTab === 'employees' && (
          <>
            <FiltersBar
              onReset={() => { setAllEmployeesSearch(''); setAllEmployeesDepartment(''); setAllEmployeesStatus(''); setAllEmployeesPage(1); }}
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
                  onChange={(e) => { setAllEmployeesDepartment(e.target.value); setAllEmployeesPage(1); }}
                  options={[
                    { value: '', label: 'All Departments' },
                    ...allEmployeesDepartments.map(d => ({ value: d, label: d })),
                  ]}
                />
              </div>
              <div className="min-w-[160px]">
                <Select
                  label=""
                  name="allEmpStatus"
                  value={allEmployeesStatus}
                  onChange={(e) => { setAllEmployeesStatus(e.target.value); setAllEmployeesPage(1); }}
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
              {!allEmployeesLoading && (
                <PaginationBar pagination={allEmployeesPagination} onPageChange={setAllEmployeesPage} compact />
              )}
            </div>
          </>
        )}

      </div>

      {/* Assign Survey Modal */}
      <Modal isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} title="Assign Onboarding Survey">
        <div className="space-y-4">
          <div>
            <label className="text-[12px] font-semibold uppercase text-gray-700">Employee</label>
            <select
              value={createForm.employeeId}
              onChange={(e) => {
                const id = e.target.value;
                const emp = employees.find(em => em._id === id);
                const hire = getHireDateValue(emp);
                const due = hire ? toDateInputValue(getSurveyDueDate(createForm.surveyType, hire)) : '';
                setCreateForm({ ...createForm, employeeId: id, dueDate: due || '' });
              }}
              className="w-full mt-1 p-2 border rounded-md text-[13px]"
            >
              <option value="">Select employee</option>
              {employees.map(emp => (
                <option key={emp._id} value={emp._id}>
                  {getEmployeeDisplayName(emp)}
                </option>
              ))}
            </select>
            {!duplicateGate.allowed && (
              <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-800 text-[12px]">
                {duplicateGate.message}
              </div>
            )}
          </div>
          <div>
            <label className="text-[12px] font-semibold uppercase text-gray-700">Survey Type</label>
            <select
              value={createForm.surveyType}
              onChange={(e) => {
                const type = e.target.value;
                const emp = employees.find(em => em._id === createForm.employeeId);
                const hire = getHireDateValue(emp);
                const due = hire ? toDateInputValue(getSurveyDueDate(type, hire)) : '';
                setCreateForm({ ...createForm, surveyType: type, dueDate: due || '' });
              }}
              className="w-full mt-1 p-2 border rounded-md text-[13px]"
            >
              {SURVEY_TYPES.map(type => (
                <option key={type} value={type}>{SURVEY_LABELS[type]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[12px] font-semibold uppercase text-gray-700">Due Date</label>
            <input
              type="date"
              value={toDateInputValue(createForm.dueDate)}
              onChange={(e) => setCreateForm({ ...createForm, dueDate: e.target.value })}
              className="w-full mt-1 p-2 border rounded-md text-[13px]"
            />
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>Cancel</Button>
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

      {renderEmployeeSurveyView()}

      {/* Legacy Employee Modal */}
      {false ? (
        <Modal
          isOpen={true}
          onClose={closeEmployeeDrawer}
          title={`Survey Details - ${getEmployeeDisplayName(employeeDrawer.employee)}`}
          size="lg"
        >
          {(() => {
            const drawerEmployee = employeeDrawer.employee;
            const selectedSurvey = employeeDrawer.survey;
            const isEmployeeHistoryView = employeeDrawer.mode === 'employee';

            return (
              <div className="space-y-4">

                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                    <p className="text-[14px] font-semibold text-brand-primary">{getEmployeeDisplayName(drawerEmployee)}</p>
                    <p className="text-[12px] text-gray-500">{drawerEmployee?.email || '—'}</p>
                    <p className="text-[12px] text-gray-600 mt-1">
                      {drawerEmployee?.department || drawerEmployee?.employmentInfo?.department || '—'} · {drawerEmployee?.positionTitle || drawerEmployee?.employmentInfo?.position || '—'}
                    </p>
                    <p className="text-[12px] text-gray-600 mt-1">Date Hired: {formatDueDate(getHireDateValue(drawerEmployee))}</p>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        const hire = getHireDateValue(drawerEmployee);
                        const nextSurveyType = selectedSurvey?.surveyType || 'pre-joining';
                        const due = hire ? toDateInputValue(getSurveyDueDate(nextSurveyType, hire)) : '';
                        setCreateForm({
                          employeeId: drawerEmployee?._id,
                          surveyType: nextSurveyType,
                          dueDate: due || '',
                        });
                        setShowCreateModal(true);
                        closeEmployeeDrawer();
                      }}
                    >
                      Assign Survey
                    </Button>
                  </div>

                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-4 py-2 bg-gray-50 border-b border-gray-200 text-[12px] font-semibold text-gray-600">
                      {isEmployeeHistoryView ? 'Survey History' : 'Selected Survey'}
                    </div>
                    {isEmployeeHistoryView ? (
                      employeeSurveyHistory.length === 0 ? (
                        <div className="p-4 text-[12px] text-gray-500">No surveys found.</div>
                      ) : (
                        <div className="divide-y divide-gray-100">
                          {employeeSurveyHistory.map(s => (
                            <div key={s._id} className="p-3">
                              <p className="text-[12px] font-medium text-brand-primary">{formatSurveyTypeLabel(s.surveyType)}</p>
                              <div className="mt-1 flex items-center gap-2">
                                <StatusBadge status={s.status} />
                              </div>
                              {s.submittedAt ? (
                                <div className="mt-1 text-[11px] text-gray-500">
                                  Submitted on {new Date(s.submittedAt).toLocaleDateString('en-PH')}
                                </div>
                              ) : s.lastReminderSentAt ? (
                                <div className="mt-1 text-[11px] text-gray-500">
                                  Last reminded: {new Date(s.lastReminderSentAt).toLocaleDateString('en-PH')}
                                </div>
                              ) : (
                                <div className="mt-1 text-[11px] text-gray-500">
                                  Due: {formatDueDate(s.dueDate)}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    ) : selectedSurvey ? (
                      <div className="p-4 space-y-3">
                        <div>
                          <p className="text-[12px] font-medium text-brand-primary">{formatSurveyTypeLabel(selectedSurvey.surveyType)}</p>
                          <div className="mt-1 flex items-center gap-2">
                            <StatusBadge status={selectedSurvey.status} />
                          </div>
                        </div>
                        {selectedSurvey.submittedAt ? (
                          <div className="text-[11px] text-gray-500">
                            Submitted on {new Date(selectedSurvey.submittedAt).toLocaleDateString('en-PH')}
                          </div>
                        ) : selectedSurvey.lastReminderSentAt ? (
                          <div className="text-[11px] text-gray-500">
                            Last reminded: {new Date(selectedSurvey.lastReminderSentAt).toLocaleDateString('en-PH')}
                          </div>
                        ) : (
                          <div className="text-[11px] text-gray-500">
                            Due: {formatDueDate(selectedSurvey.dueDate)}
                          </div>
                        )}
                        {selectedSurvey.submittedAt ? (
                          <div className="space-y-3">
                            <div className="rounded-lg border border-gray-200 bg-white p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Rating</p>
                              <p className="mt-1 text-[14px] font-medium text-brand-primary">{selectedSurvey.rating || 0}/5</p>
                            </div>
                            <div className="rounded-lg border border-gray-200 bg-white p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Feedback</p>
                              <p className="mt-1 text-[13px] text-gray-700 whitespace-pre-wrap">
                                {selectedSurvey.responses?.feedback || 'No feedback provided.'}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-dashed border-gray-200 bg-white p-3 text-[12px] text-gray-500">
                            No submitted response yet.
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-4 text-[12px] text-gray-500">No survey selected.</div>
                    )}
                  </div>

              </div>
            );
          })()}
        </Modal>
      ) : null}

      {/* Reminder Confirm Modal */}
      {reminderConfirm && (
        <Modal
          isOpen={true}
          onClose={() => setReminderConfirm(null)}
          title="Send Reminder?"
          footer={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setReminderConfirm(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={confirmReminderSend}
                isLoading={sendingReminder}
                disabled={sendingReminder || isSameDay(reminderConfirm.lastReminderSentAt, new Date())}
              >
                Send Reminder
              </Button>
            </div>
          }
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-brand-accent">
              <Bell className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-brand-primary">Send Reminder?</p>
              <p className="mt-2 text-sm text-gray-700">
                This will notify the employee that their {formatSurveyTypeLabel(reminderConfirm.surveyType)} survey is pending.
              </p>
              <p className="text-sm text-gray-700">Only 1 reminder can be sent per day.</p>
              {reminderConfirm.lastReminderSentAt && isSameDay(reminderConfirm.lastReminderSentAt, new Date()) && (
                <p className="mt-2 text-xs text-amber-700">
                  ⚠ A reminder was already sent today. You cannot send another until tomorrow.
                </p>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Toast */}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </>
  );
}





