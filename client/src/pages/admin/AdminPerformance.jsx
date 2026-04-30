import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { Modal, LoadingSpinner, StatusBadge, Table, Button, PageHeader, Select, FiltersBar, PaginationBar, StepperProgress, Input } from '../../components/ui';
import Toast from '../../components/ui/Toast';
import { Download, Bell } from 'lucide-react';
import { PE_CRITERIA, FACTOR_KEYS, GRADE_COLORS } from '../../constants/peCriteria';

const formatEvaluationTypeLabel = (value) => {
  if (!value) return '—';
  return String(value)
    .split('-')
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : part))
    .join(' ');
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

const getSchedulerDisplayName = (scheduler, currentUser) => {
  if (!scheduler) {
    return getEmployeeDisplayName(currentUser);
  }

  const placeholderNames = ['hr', 'admin', 'super admin', 'super-admin', 'system administrator', 'protected'];
  const schedulerName = typeof scheduler === 'object'
    ? (scheduler.discussionScheduledByName || scheduler.personalInfo?.fullName || '')
    : String(scheduler);

  if (schedulerName && !placeholderNames.includes(schedulerName.trim().toLowerCase())) {
    return schedulerName;
  }

  if (typeof scheduler === 'object') {
    return getEmployeeDisplayName(scheduler);
  }

  return getEmployeeDisplayName(currentUser);
};

const formatReminderDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const datePart = date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} at ${timePart}`;
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }) + ' at ' + date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
};

const toDateTimeLocalValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
};

const formatDiscussionDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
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

const getAttentionMessage = (status, pe = null) => {
  if (status === 'self-rating') return 'Waiting for employee self-rating';
  if (status === 'supervisor-rating') return 'Waiting for supervisor rating';
  if (status === 'under-review') return 'Waiting for discussion to be scheduled and completed';
  if (status === 'completed') {
    const hasRemarks = Boolean(String(pe?.remarks ?? '').trim());
    return hasRemarks
      ? 'Waiting for employee acknowledgment'
      : 'Waiting for HR remarks before employee acknowledgment';
  }
  return '';
};

export default function AdminPerformance() {
  const { user } = useAuthStore();
  const isHRAdmin = ['super-admin', 'admin', 'hr'].includes(user?.role);
  const currentUserId = String(user?.id ?? user?._id ?? '');
  const canManageDiscussion = isHRAdmin;
  const location = useLocation();
  const [pes, setPes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showSelfRatingModal, setShowSelfRatingModal] = useState(false);
  const [selectedPE, setSelectedPE] = useState(null);
  const [editingSupervisorRating, setEditingSupervisorRating] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [evaluators, setEvaluators] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);
  const [reminderConfirm, setReminderConfirm] = useState(null);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [remarksDraft, setRemarksDraft] = useState('');
  const [savingRemarks, setSavingRemarks] = useState(false);
  const [savingDevelopmentNotes, setSavingDevelopmentNotes] = useState(false);
  const [timelineDates, setTimelineDates] = useState({});
  const [schedulingDiscussion, setSchedulingDiscussion] = useState(false);
  const [markingDone, setMarkingDone] = useState(false);
  const [discussionForm, setDiscussionForm] = useState({
    scheduledAt: '',
    location: '',
    notes: '',
  });

  const [createForm, setCreateForm] = useState({
    employeeId: '',
    evaluatorId: '',
    evaluationType: '1st-month',
    periodFrom: '',
    periodTo: '',
  });

  const [scoreForm, setScoreForm] = useState({
    kpi1: '',
    kpi2: '',
    teamKpi: '',
    mvvEmbrace: '',
    adherenceCRR: '',
    humanRelations: '',
    attendance: '',
    quality: '',
  });

  const [sections, setSections] = useState({
    strengths: '',
    progress: '',
    mistakes: '',
    corrections: '',
  });
  const [supervisorComments, setSupervisorComments] = useState({
    kpi1: '',
    kpi2: '',
    teamKpi: '',
    mvvEmbrace: '',
    adherenceCRR: '',
    humanRelations: '',
    attendance: '',
    quality: '',
  });

  const [developmentNotesDraft, setDevelopmentNotesDraft] = useState('');

  const [updatingDisposition, setUpdatingDisposition] = useState(false);
  const [activeTab, setActiveTab] = useState('evaluations');
  const [allEmployees, setAllEmployees] = useState([]);
  const [allEmployeesLoading, setAllEmployeesLoading] = useState(false);
  const [allEmployeesSearch, setAllEmployeesSearch] = useState('');
  const [allEmployeesDepartment, setAllEmployeesDepartment] = useState('');
  const [allEmployeesStatus, setAllEmployeesStatus] = useState('');
  const [allEmployeesPage, setAllEmployeesPage] = useState(1);
  const [employeeDrawer, setEmployeeDrawer] = useState(null);
  const [employeeEvalHistory, setEmployeeEvalHistory] = useState([]);
  const [employeeEvalLoading, setEmployeeEvalLoading] = useState(false);
  const [onboardingGate, setOnboardingGate] = useState({
    loading: false,
    allowed: true,
    message: '',
  });

  const factors = [
    { key: 'kpi1', label: 'KPI 1', max: 20 },
    { key: 'kpi2', label: 'KPI 2', max: 20 },
    { key: 'teamKpi', label: 'Team KPI', max: 10 },
    { key: 'mvvEmbrace', label: 'Core Values (MVP)', max: 10 },
    { key: 'adherenceCRR', label: 'Compliance (CR&R)', max: 10 },
    { key: 'humanRelations', label: 'Human Relations', max: 10 },
    { key: 'attendance', label: 'Attendance & Punctuality', max: 10 },
    { key: 'quality', label: 'Quality', max: 10 },
  ];

  const getEmploymentStartDateValue = (employee) => (
    employee?.dateOfEmployment
    || employee?.hireDate
    || employee?.employmentInfo?.dateOfEmployment
    || employee?.employmentInfo?.hireDate
    || employee?.employmentInfo?.dateHired
    || employee?.employmentInfo?.startDate
    || employee?.createdAt
    || null
  );

  const toDateInputValue = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  };

  const autoSetDates = (type, hireDate) => {
    const base = new Date(
      hireDate && typeof hireDate === 'object' && hireDate['$date']
        ? hireDate['$date']
        : hireDate
    );
    console.log('base date:', base, 'type:', type);
    if (!base || isNaN(base.getTime())) return;
    let from, to;
    if (type === '1st Month') {
      from = new Date(base);
      to = new Date(base);
      to.setDate(to.getDate() + 30);
    } else if (type === '3rd Month') {
      from = new Date(base);
      from.setDate(from.getDate() + 60);
      to = new Date(base);
      to.setDate(to.getDate() + 90);
    } else if (type === '5th Month') {
      from = new Date(base);
      from.setDate(from.getDate() + 120);
      to = new Date(base);
      to.setDate(to.getDate() + 150);
    } else if (type === 'Annual') {
      const year = base.getFullYear();
      from = new Date(year, 0, 1);
      to = new Date(year, 11, 31);
    }
    if (from && to) {
      setCreateForm(prev => ({
        ...prev,
        periodFrom: from.toISOString().split('T')[0],
        periodTo: to.toISOString().split('T')[0]
      }));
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

  const fetchEmployeeEvaluationHistory = async (employeeId) => {
    try {
      setEmployeeEvalLoading(true);
      const res = await api.get('/performance', { params: { employeeId, limit: 100 } });
      const rows = res.data?.evaluations || res.data?.data?.evaluations || [];
      setEmployeeEvalHistory(Array.isArray(rows) ? rows : []);
    } catch {
      setEmployeeEvalHistory([]);
    } finally {
      setEmployeeEvalLoading(false);
    }
  };

  const openEmployeeDrawer = async (employee) => {
    setEmployeeDrawer(employee);
    await fetchEmployeeEvaluationHistory(employee?._id);
  };

  const closeEmployeeDrawer = () => {
    setEmployeeDrawer(null);
    setEmployeeEvalHistory([]);
  };

  const syncPerformanceEvaluation = (updatedPE) => {
    if (!updatedPE?._id) return;

    setSelectedPE((prev) => (
      prev && prev._id === updatedPE._id
        ? { ...prev, ...updatedPE }
        : prev
    ));

    setPes((prev) => prev.map((row) => (
      row._id === updatedPE._id
        ? { ...row, ...updatedPE }
        : row
    )));
  };

  const fetchPEs = async () => {
    try {
      setLoading(true);
      const res = await api.get('/performance', {
        params: {
          status: statusFilter || undefined,
          evaluationType: typeFilter || undefined,
          page,
          limit: 20,
        },
      });
      setPes(res.data.evaluations ?? []);
      setPagination(res.data.pagination ?? null);
    } catch (err) {
      setToast({
        message: 'Failed to load performance evaluations',
        type: 'error',
      });
      setPes([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployees = async () => {
    try {
      const res = await api.get('/employees', { params: { limit: 100 } });
      setEmployees(res.data.data?.employees ?? []);
    } catch {
      setEmployees([]);
    }
  };

  const fetchEvaluators = async () => {
    try {
      const res = await api.get('/admins/evaluators')
      setEvaluators(res.data?.data ?? [])
    } catch {
      setEvaluators([])
    }
  };

  useEffect(() => {
    fetchPEs();
  }, [page, statusFilter, typeFilter]);

  useEffect(() => {
    fetchEmployees();
  }, []);

  useEffect(() => {
    fetchEvaluators();
  }, []);

  useEffect(() => {
    if (activeTab !== 'employees') return;
    fetchAllEmployees();
  }, [activeTab]);

  useEffect(() => {
    if (!showCreateModal || !createForm.employeeId) {
      setOnboardingGate({ loading: false, allowed: true, message: '' });
      return;
    }

    let mounted = true;
    const fetchOnboardingGate = async () => {
      try {
        setOnboardingGate({ loading: true, allowed: true, message: '' });
        const res = await api.get(`/onboarding/employee/${createForm.employeeId}`);
        const data = res.data?.data || res.data || {};
        const allowed = data?.allowed === false
          ? false
          : data?.isAllowed === false
            ? false
            : data?.preEmploymentApproved === false
              ? false
              : true;
        const message = data?.message || data?.error || 'Onboarding gate check failed for this employee.';
        const gateMessage = 'Employee has not completed Pre-Employment checklist or Pre-boarding. Evaluation cannot be created.';

        if (!mounted) return;
        setOnboardingGate({ loading: false, allowed, message: allowed ? '' : gateMessage });
      } catch (err) {
        if (!mounted) return;
        setOnboardingGate({
          loading: false,
          allowed: false,
          message: 'Employee has not completed Pre-Employment checklist or Pre-boarding. Evaluation cannot be created.',
        });
      }
    };

    fetchOnboardingGate();
    return () => {
      mounted = false;
    };
  }, [createForm.employeeId, showCreateModal]);

  const handleCreatePE = async () => {
    try {
      if (
        !createForm.employeeId ||
        !createForm.evaluatorId ||
        !createForm.evaluationType ||
        !createForm.periodFrom ||
        !createForm.periodTo
      ) {
        setToast({
          message: 'All fields are required',
          type: 'error',
        });
        return;
      }

      setSubmitting(true);
      await api.post('/performance', createForm);
      setToast({
        message: 'Performance evaluation created successfully',
        type: 'success',
      });
      setShowCreateModal(false);
      setCreateForm({
        employeeId: '',
        evaluatorId: '',
        evaluationType: '1st-month',
        periodFrom: '',
        periodTo: '',
      });
      await fetchPEs();
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.error || 'Something went wrong.';
      setToast({
        message: errMsg,
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitSupervisorRating = async ({
    closeModal = true,
    successMessage = 'Supervisor rating submitted successfully',
  } = {}) => {
    try {
// Only require comments for factors that the current user can rate
      const missingSupervisorCommentKey = visibleSupervisorFactors.find(
        (key) => !String(supervisorComments?.[key] ?? '').trim()
      );
      if (missingSupervisorCommentKey) {
        setToast({
          message: `Comment required for ${PE_CRITERIA[missingSupervisorCommentKey].label}`,
          type: 'error',
        });
        return;
      }

      const supervisorScores = visibleSupervisorFactors.reduce((acc, key) => {
        if (scoreForm[key] !== undefined) {
          acc[key] = scoreForm[key];
        }
        return acc;
      }, {});

      setSubmitting(true);
      const res = await api.patch(
        `/performance/${selectedPE._id}/supervisor-rating`,
        {
          scores: supervisorScores,
          sections,
          supervisorFactorComments: supervisorComments,
        }
      );
      const updated = res.data?.data || {};
      syncPerformanceEvaluation(updated);
      setToast({
        message: successMessage,
        type: 'success',
      });
      if (selectedPEStatus === 'under-review') {
        setEditingSupervisorRating(false);
      }
      if (closeModal) {
        setShowDetailModal(false);
      }
      await fetchPEs();
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to submit rating',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateScores = async () => {
    await handleSubmitSupervisorRating({
      closeModal: false,
      successMessage: 'Scores updated successfully',
    });
  };

  const handleScheduleDiscussion = async () => {
    if (!discussionForm.scheduledAt || !discussionForm.location.trim()) {
      setToast({
        message: 'Discussion date and location are required',
        type: 'error',
      });
      return;
    }

    try {
      setSchedulingDiscussion(true);
      const res = await api.patch(`/performance/${selectedPE._id}/schedule-discussion`, {
        scheduledAt: discussionForm.scheduledAt,
        location: discussionForm.location,
        notes: discussionForm.notes,
      });
      const updated = res.data?.data || {};
      syncPerformanceEvaluation(updated);
      setDiscussionForm({
        scheduledAt: toDateTimeLocalValue(updated.discussionScheduledAt || discussionForm.scheduledAt),
        location: updated.discussionLocation || discussionForm.location,
        notes: updated.discussionNotes || discussionForm.notes,
      });
      setToast({
        message: 'Discussion scheduled. All parties have been notified.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to schedule discussion',
        type: 'error',
      });
    } finally {
      setSchedulingDiscussion(false);
    }
  };

  const handleMarkDiscussionDone = async () => {
    try {
      setMarkingDone(true);
      const res = await api.patch(`/performance/${selectedPE._id}/discussion-done`);
      const updated = res.data?.data || {};
      syncPerformanceEvaluation(updated);
      setShowDetailModal(false);
      await fetchPEs();
      setToast({
        message: 'Discussion marked as done. Employee notified to acknowledge.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to mark discussion done',
        type: 'error',
      });
    } finally {
      setMarkingDone(false);
    }
  };

  const handleUpdateDisposition = async (newDisposition) => {
    try {
      setUpdatingDisposition(true);
      const res = await api.patch(`/performance/${selectedPE._id}/disposition`, {
        disposition: newDisposition,
      });
      const updated = res.data?.data || {};
      syncPerformanceEvaluation(updated);
      setToast({
        message: 'Disposition updated successfully',
        type: 'success',
      });
      await fetchPEs();
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to update disposition',
        type: 'error',
      });
    } finally {
      setUpdatingDisposition(false);
    }
  };

  const handleDownloadPDF = async (peId) => {
    try {
      const res = await api.get(`/performance/${peId}/export`, {
        responseType: 'blob',
      });
      const evaluation = pes.find((item) => item._id === peId) || selectedPE;
      const emp = evaluation?.employeeId || {};
      const nameSource =
        emp?.personalInfo?.givenName ||
        emp?.personalInfo?.firstName ||
        emp?.personalInfo?.fullName ||
        emp?.firstName ||
        emp?.name ||
        'Employee';
      const cleanName = (
        nameSource
      ).replace(/\s+/g, '_');
      const cleanType = evaluation?.evaluationType?.replace(/-/g, '_') || 'Evaluation';
      const year = new Date().getFullYear();
      const filename = `PE_${cleanName}_${cleanType}_${year}.pdf`;
      const url = URL.createObjectURL(
        new Blob([res.data], { type: 'application/pdf' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setToast({
        message: 'Failed to download PDF',
        type: 'error',
      });
    }
  };

  const handleSendReminder = async (evaluationId, target) => {
    try {
      setSendingReminder(true);
      await api.post(`/performance/${evaluationId}/remind`, { target });
      const reminderSentAt = new Date().toISOString();
      setPes((prev) => prev.map((row) => (
        row._id === evaluationId
          ? { ...row, lastReminderSentAt: reminderSentAt }
          : row
      )));
      setSelectedPE((prev) => (
        prev && prev._id === evaluationId
          ? { ...prev, lastReminderSentAt: reminderSentAt }
          : prev
      ));
      setToast({
        message: 'Reminder sent successfully',
        type: 'success',
      });
      setReminderConfirm(null);
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to send reminder',
        type: 'error',
      });
    } finally {
      setSendingReminder(false);
    }
  };

  const handleSaveRemarks = async () => {
    if (!selectedPE?._id) return;
    if (!remarksDraft.trim()) {
      setToast({
        message: 'HR remarks are required before employee acknowledgment',
        type: 'error',
      });
      return;
    }
    try {
      setSavingRemarks(true);
      const res = await api.patch(`/performance/${selectedPE._id}/remarks`, {
        remarks: remarksDraft,
      });
      const updated = res.data?.data || {};
      const remarks = updated.remarks ?? remarksDraft;
      setSelectedPE((prev) => (prev ? { ...prev, remarks } : prev));
      setPes((prev) => prev.map((row) => (
        row._id === selectedPE._id
          ? { ...row, remarks }
          : row
      )));
      setToast({
        message: 'Remarks saved successfully',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to save remarks',
        type: 'error',
      });
    } finally {
      setSavingRemarks(false);
    }
  };

  const handleSaveDevelopmentNotes = async () => {
    if (!selectedPE?._id) return;
    try {
      setSavingDevelopmentNotes(true);
      const res = await api.patch(`/performance/${selectedPE._id}/remarks`, {
        developmentNotes: developmentNotesDraft,
      });
      const updated = res.data?.data || {};
      const developmentNotes = updated.developmentNotes ?? developmentNotesDraft;
      setSelectedPE((prev) => (prev ? { ...prev, developmentNotes } : prev));
      setPes((prev) => prev.map((row) => (
        row._id === selectedPE._id
          ? { ...row, developmentNotes }
          : row
      )));
      setToast({
        message: 'Development notes saved successfully',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to save development notes',
        type: 'error',
      });
    } finally {
      setSavingDevelopmentNotes(false);
    }
  };

  useEffect(() => {
    const loadTimelineDates = async () => {
      if (!showDetailModal || !selectedPE?._id) {
        setTimelineDates({});
        return;
      }

      try {
        const res = await api.get('/logs', {
          params: {
            resource: 'performance',
            resourceId: selectedPE._id,
            limit: 50,
          },
        });

        const logs = res.data?.data || [];
        const safeLogs = Array.isArray(logs) ? logs : [];

        const selfRatedLog = safeLogs.find((log) => String(log.details || '').toLowerCase().includes('submitted self-rating'));
        const supervisorRatedLog = safeLogs.find((log) => String(log.details || '').toLowerCase().includes('supervisor rating submitted'));
        const acknowledgedLog = safeLogs.find((log) => String(log.details || '').toLowerCase().includes('acknowledged pe'));

        setTimelineDates({
          selfRatedAt: selectedPE.selfRatedAt || selfRatedLog?.createdAt || null,
          supervisorRatedAt: selectedPE.supervisorRatedAt || supervisorRatedLog?.createdAt || null,
          acknowledgedAt: selectedPE.acknowledgedAt || acknowledgedLog?.createdAt || null,
        });
      } catch {
        setTimelineDates({
          selfRatedAt: selectedPE.selfRatedAt || null,
          supervisorRatedAt: selectedPE.supervisorRatedAt || null,
          acknowledgedAt: selectedPE.acknowledgedAt || null,
        });
      }
    };

    loadTimelineDates();
  }, [showDetailModal, selectedPE?._id, selectedPE?.selfRatedAt, selectedPE?.supervisorRatedAt, selectedPE?.acknowledgedAt]);

  const openReminderConfirm = (row, target) => {
    setReminderConfirm({
      evaluationId: row._id,
      target,
      lastReminderSentAt: row.lastReminderSentAt || null,
    });
  };

  const closeReminderConfirm = () => {
    setReminderConfirm(null);
  };

  const confirmReminderSend = async () => {
    if (!reminderConfirm) return;
    const isBlockedToday = reminderConfirm.lastReminderSentAt
      ? isSameDay(reminderConfirm.lastReminderSentAt, new Date())
      : false;
    if (isBlockedToday) return;
    await handleSendReminder(reminderConfirm.evaluationId, reminderConfirm.target);
  };

  const getStepStatus = (currentStatus, stepKey) => {
    const stepOrder = ['self-rating', 'supervisor-rating', 'under-review', 'completed', 'acknowledged'];
    const statusToIndex = {
      'self-rating': 0,
      'supervisor-rating': 1,
      'under-review': 2,
      'completed': 2,
      'acknowledged': 3,
    };
    const currentIdx = statusToIndex[currentStatus] ?? -1;
    const stepIdx = statusToIndex[stepKey] ?? stepOrder.indexOf(stepKey);
    const normalizedCurrent = currentStatus === 'completed' ? 'under-review' : currentStatus;
    if (normalizedCurrent === stepKey) return 'current';
    if (currentIdx > stepIdx) return 'completed';
    return 'upcoming';
  };

  const selectedPEStatus = selectedPE?.status;
  const selectedIsEvaluator = String(selectedPE?.evaluatorId?._id ?? selectedPE?.evaluatorId ?? '') === currentUserId;
  const canRateHrOnly = !selectedIsEvaluator && isHRAdmin;
  const attendancePending = selectedPE?.scores?.attendance?.supervisor == null;
  const isEmployee = user?.role === 'employee';
  const canViewScores = isHRAdmin || selectedIsEvaluator || (isEmployee && ['completed', 'acknowledged'].includes(selectedPEStatus));
  const scoresLocked = Boolean(selectedPE?.scoresLockedAt) || selectedPEStatus === 'completed' || selectedPEStatus === 'acknowledged';
  const attendanceEditOnly = selectedPEStatus === 'under-review' && attendancePending && isHRAdmin && !selectedIsEvaluator;
  const visibleSupervisorFactors = attendanceEditOnly
    ? ['attendance']
    : FACTOR_KEYS.filter((key) => {
      const factor = PE_CRITERIA[key];
      if (factor.hrOnly && !canRateHrOnly) return false;
      return true;
    });
  const showSupervisorEditor = (selectedIsEvaluator || isHRAdmin) && (
    selectedPEStatus === 'supervisor-rating'
    || (selectedPEStatus === 'under-review' && (editingSupervisorRating || attendanceEditOnly) && !scoresLocked)
  );
  const selectedHasRemarks = Boolean(String(selectedPE?.remarks ?? '').trim());
  const showLockedScores = ['completed', 'under-review'].includes(selectedPEStatus);
  const canToggleSupervisorEdit = (selectedIsEvaluator || isHRAdmin) && selectedPEStatus === 'under-review' && !scoresLocked;
  const schedulerDisplayName = getSchedulerDisplayName(selectedPE?.discussionScheduledBy, user);

  const getStatusBadgeClass = (status) => {
    if (status === 'acknowledged' || status === 'completed') return 'bg-green-100 text-green-800';
    if (status === 'under-review' || status === 'supervisor-rating') return 'bg-blue-100 text-blue-800';
    if (status === 'self-rating' || status === 'draft') return 'bg-amber-100 text-amber-800';
    return 'bg-gray-100 text-gray-700';
  };

  const getDispositionBadgeClass = (disposition) => {
    if (disposition === 'pass' || disposition === 'regularize') return 'bg-green-100 text-green-800';
    if (disposition === 'next-pe') return 'bg-blue-100 text-blue-800';
    if (disposition === 'fail') return 'bg-red-100 text-red-800';
    return 'bg-gray-100 text-gray-700';
  };

  const avatarToneClasses = [
    'bg-blue-50 text-blue-700',
    'bg-emerald-50 text-emerald-700',
    'bg-amber-50 text-amber-700',
    'bg-rose-50 text-rose-700',
    'bg-indigo-50 text-indigo-700',
    'bg-cyan-50 text-cyan-700',
  ];

  const getAvatarToneClass = (name) => {
    const c = String(name || '').trim().charAt(0).toUpperCase();
    const idx = c ? c.charCodeAt(0) % avatarToneClasses.length : 0;
    return avatarToneClasses[idx];
  };

  const allEmployeesDepartments = Array.from(
    new Set(
      allEmployees
        .map((emp) => emp.department || emp.employmentInfo?.department || '')
        .filter(Boolean)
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

  const allEmployeesPageSize = pagination?.limit || 20;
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

  useEffect(() => {
    setAllEmployeesPage(1);
  }, [allEmployeesSearch, allEmployeesDepartment, allEmployeesStatus]);

  const columns = [
    {
      key: 'employee',
      label: 'Employee',
      render: (row) => (
        <div>
          <div className="text-[13px] font-medium text-brand-primary">
            {getEmployeeDisplayName(row.employeeId)}
          </div>
          <div className="text-[11px] text-gray-400">
            {row.employeeId?.email ?? '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'evaluationType',
      label: 'Type',
      render: (row) => formatEvaluationTypeLabel(row.evaluationType),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${getStatusBadgeClass(row.status)}`}>
          {row.status || '—'}
        </span>
      ),
    },
    {
      key: 'discussion',
      label: 'Discussion',
      render: (row) => (
        row.discussionScheduledAt
          ? formatDiscussionDate(row.discussionScheduledAt)
          : '—'
      ),
    },
    {
      key: 'totalScore',
      label: 'Score',
      render: (row) =>
        row.totalScore != null ? (
          <span className="font-medium text-brand-primary">
            {row.totalScore}
            <span className="text-[11px] text-gray-400 font-normal ml-1">
              ({row.overallRating})
            </span>
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'disposition',
      label: 'Disposition',
      render: (row) =>
        row.status === 'acknowledged' && row.disposition ? (
          <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${getDispositionBadgeClass(row.disposition)}`}>
            {row.disposition}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => {
        const openDetail = async () => {
          let peData = row;
          try {
            const detailRes = await api.get(`/performance/${row._id}`);
            peData = detailRes.data?.data || row;
          } catch {
            peData = row;
          }

          const rowIsEvaluator = String(peData.evaluatorId?._id ?? peData.evaluatorId ?? '') === currentUserId;
          setSelectedPE(peData);
          setRemarksDraft(peData?.remarks ?? '');
          setDevelopmentNotesDraft(peData?.developmentNotes ?? '');
          setEditingSupervisorRating(peData.status === 'supervisor-rating' && rowIsEvaluator);
          const scores = {};
          factors.forEach((f) => {
            scores[f.key] = peData.scores?.[f.key]?.supervisor ?? '';
          });
          setScoreForm(scores);
          setSections({
            strengths: peData.strengths ?? '',
            progress: peData.progress ?? '',
            mistakes: peData.mistakes ?? '',
            corrections: peData.corrections ?? '',
          });
          setSupervisorComments({
            kpi1: peData.supervisorFactorComments?.kpi1 ?? '',
            kpi2: peData.supervisorFactorComments?.kpi2 ?? '',
            teamKpi: peData.supervisorFactorComments?.teamKpi ?? '',
            mvvEmbrace: peData.supervisorFactorComments?.mvvEmbrace ?? '',
            adherenceCRR: peData.supervisorFactorComments?.adherenceCRR ?? '',
            humanRelations: peData.supervisorFactorComments?.humanRelations ?? '',
            attendance: peData.supervisorFactorComments?.attendance ?? '',
            quality: peData.supervisorFactorComments?.quality ?? '',
          });
          setDiscussionForm({
            scheduledAt: toDateTimeLocalValue(peData.discussionScheduledAt),
            location: peData.discussionLocation ?? '',
            notes: peData.discussionNotes ?? '',
          });
          setShowDetailModal(true);
        };

        const isCompletedOrPassed = row.status === 'completed' || row.status === 'acknowledged' || row.disposition === 'pass';
        const isUnderReview = row.status === 'under-review';
        const rowEvaluatorId = String(row.evaluatorId?._id ?? row.evaluatorId ?? '');
        const canActAsSupervisor = rowEvaluatorId === currentUserId;

        if (row.status === 'draft') {
          return (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => openReminderConfirm(row, 'employee')}
              >
                Send to Employee
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleDownloadPDF(row._id)}
              >
                <Download size={12} />
                PDF
              </Button>
            </div>
          );
        }

        if (isUnderReview) {
          return (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={openDetail}>
                View
              </Button>
              {canManageDiscussion && !canActAsSupervisor ? (
                <Button
                  size="sm"
                  variant="pdf"
                  onClick={() => handleDownloadPDF(row._id)}
                >
                  <Download size={12} />
                  PDF
                </Button>
              ) : null}
            </div>
          );
        }

        if (row.status === 'self-rating') {
          return (
            <div className="flex items-center gap-2">
              {isHRAdmin ? (
                <Button
                  size="sm"
                  variant="action-amber"
                  onClick={() => openReminderConfirm(row, 'employee')}
                >
                  Remind Employee
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={openDetail}>
                View
              </Button>
              <Button
                size="sm"
                variant="pdf"
                onClick={() => handleDownloadPDF(row._id)}
              >
                <Download size={12} />
                Export PDF
              </Button>
            </div>
          );
        }

        if (row.status === 'supervisor-rating') {
          return (
            <div className="flex items-center gap-2">
              {isHRAdmin ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openReminderConfirm(row, 'supervisor')}
                >
                  Remind Supervisor
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={openDetail}>
                View
              </Button>
              <Button
                size="sm"
                variant="pdf"
                onClick={() => handleDownloadPDF(row._id)}
              >
                <Download size={12} />
                PDF
              </Button>
            </div>
          );
        }

        if (isCompletedOrPassed) {
          return (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={openDetail}>
                View
              </Button>
              <Button
                size="sm"
                variant="pdf"
                onClick={() => handleDownloadPDF(row._id)}
              >
                <Download size={12} />
                PDF
              </Button>
            </div>
          );
        }

        return (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={openDetail}>
              View
            </Button>
            <Button
              size="sm"
              variant="pdf"
              onClick={() => handleDownloadPDF(row._id)}
            >
              <Download size={12} />
              PDF
            </Button>
          </div>
        );
      },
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
      key: 'dateHired',
      label: 'Date Hired',
      render: (emp) => (emp.dateOfEmployment ? new Date(emp.dateOfEmployment?.$date ?? emp.dateOfEmployment).toLocaleDateString('en-PH') : '—'),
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

  const totalPE = pes.length;
  const completedPE = pes.filter((row) => row.status === 'completed' || row.status === 'acknowledged').length;
  const pendingPE = pes.filter((row) => ['draft', 'self-rating', 'supervisor-rating', 'under-review', 'pending', 'in-progress'].includes(row.status)).length;
  const underReviewPE = pes.filter((row) => row.status === 'under-review').length;
  const passPE = pes.filter((row) => row.disposition === 'pass').length;
  const attentionItems = pes.filter((p) => ['self-rating', 'supervisor-rating', 'under-review', 'completed'].includes(p.status));
  const activePathname = typeof window !== 'undefined' ? window.location.pathname : location.pathname;
  const showPEAttentionBanner =
    /^\/admin\/performance(?:\/|$)/.test(activePathname)
    && !/^\/admin\/onboarding(?:\/|$)/.test(activePathname);

  if (loading) return <div className="py-12"><LoadingSpinner /></div>;

  return (
    <div className="w-full max-w-none px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Performance Evaluations"
        subtitle="Manage employee performance evaluations"
        action={
          <Button variant="primary" onClick={() => setShowCreateModal(true)}>
            + New Evaluation
          </Button>
        }
      /> 
      {showPEAttentionBanner && attentionItems.length > 0 ? (
        <div className="rounded-xl border border-warning-border bg-warning-bg px-4 py-2.5 text-[11px] text-warning-text">
          <span className="font-semibold">{attentionItems.length} evaluation{attentionItems.length === 1 ? '' : 's'} need{attentionItems.length === 1 ? 's' : ''} your attention</span>
          <span className="ml-1">— {attentionItems.length === 1
            ? (() => {
              const p = attentionItems[0];
              const status = p.status;
              const typeLabel = formatEvaluationTypeLabel(p.evaluationType || p.type);
              const name = p.employeeId?.personalInfo?.givenName
                ? `${p.employeeId.personalInfo.givenName} ${p.employeeId.personalInfo.lastName || ''}`.trim()
                : p.employeeId?.email || 'Employee';
              const message = getAttentionMessage(status, p).toLowerCase();
              return `${name} · ${typeLabel} · ${message}`;
            })()
            : 'Review the evaluations below, complete required steps, and send reminders as needed.'}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Total</p>
          <p className="text-2xl font-bold text-[#223B5B]">{totalPE}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Pending</p>
          <p className="text-2xl font-bold text-[#223B5B]">{pendingPE}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Under Review</p>
          <p className="text-2xl font-bold text-[#223B5B]">{underReviewPE}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Completed</p>
          <p className="text-2xl font-bold text-[#223B5B]">{completedPE}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Passed</p>
          <p className="text-2xl font-bold text-[#223B5B]">{passPE}</p>
        </div>
      </div>


      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('evaluations')}
          className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${activeTab === 'evaluations' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
        >
          Evaluations
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('employees')}
          className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${activeTab === 'employees' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
        >
          All Employees
        </button>
      </div>

      {activeTab === 'evaluations' && (
      <>
      {/* Filters */}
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
            name="peStatus"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'draft', label: 'Draft' },
              { value: 'self-rating', label: 'Self Rating' },
              { value: 'supervisor-rating', label: 'Supervisor Rating' },
              { value: 'under-review', label: 'Under Review' },
              { value: 'completed', label: 'Completed' },
              { value: 'acknowledged', label: 'Acknowledged' },
            ]}
          />
        </div>

        <div className="min-w-[180px]">
          <Select
            label=""
            name="peType"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Types' },
              { value: '1st-month', label: '1st Month' },
              { value: '3rd-month', label: '3rd Month' },
              { value: '5th-month', label: '5th Month' },
              { value: 'annual', label: 'Annual' },
            ]}
          />
        </div>
      </FiltersBar>

      {/* Table */}
      <Table columns={columns} data={pes} isLoading={loading} />

      {/* Pagination */}
      {pagination ? (
        <PaginationBar pagination={pagination} onPageChange={setPage} />
      ) : null}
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

      {employeeDrawer ? (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-end">
          <div className="bg-white h-full w-full max-w-xl border-l border-gray-200 p-5 overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[16px] font-semibold text-brand-primary">Employee Performance</h3>
              <button onClick={closeEmployeeDrawer} className="text-gray-500 hover:text-gray-700 text-[14px]">Close</button>
            </div>

            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 mb-4">
              <p className="text-[14px] font-semibold text-brand-primary">{getEmployeeDisplayName(employeeDrawer)}</p>
              <p className="text-[12px] text-gray-500">{employeeDrawer.email || '—'}</p>
              <p className="text-[12px] text-gray-600 mt-1">{employeeDrawer.department || employeeDrawer.employmentInfo?.department || '—'} · {employeeDrawer.positionTitle || employeeDrawer.employmentInfo?.position || '—'}</p>
              <p className="text-[12px] text-gray-600 mt-1">Date Hired: {employeeDrawer.dateOfEmployment ? new Date(employeeDrawer.dateOfEmployment?.['$date'] ?? employeeDrawer.dateOfEmployment).toLocaleDateString('en-PH') : '—'}</p>
            </div>

            <div className="flex justify-end mb-4">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  const hireDate = employeeDrawer?.dateOfEmployment?.$date ?? employeeDrawer?.dateOfEmployment ?? getEmploymentStartDateValue(employeeDrawer);
                  const typeLabel = createForm.evaluationType === '1st-month'
                    ? '1st Month'
                    : createForm.evaluationType === '3rd-month'
                      ? '3rd Month'
                      : createForm.evaluationType === '5th-month'
                        ? '5th Month'
                        : createForm.evaluationType === 'annual'
                          ? 'Annual'
                          : createForm.evaluationType;
                  setCreateForm((prev) => ({ ...prev, employeeId: employeeDrawer._id }));
                  if (hireDate) autoSetDates(typeLabel, hireDate);
                  setShowCreateModal(true);
                }}
              >
                Create Evaluation
              </Button>
            </div>

            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2 bg-gray-50 border-b border-gray-200 text-[12px] font-semibold text-gray-600">Evaluation History</div>
              {employeeEvalLoading ? (
                <div className="py-12"><LoadingSpinner /></div>
              ) : employeeEvalHistory.length === 0 ? (
                <div className="p-4 text-[12px] text-gray-500">No evaluations found.</div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {employeeEvalHistory.map((row) => (
                    <div key={row._id} className="p-3">
                      <p className="text-[12px] font-medium text-brand-primary">{formatEvaluationTypeLabel(row.evaluationType)}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${getStatusBadgeClass(row.status)}`}>{row.status || '—'}</span>
                        {row.disposition ? (
                          <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${getDispositionBadgeClass(row.disposition)}`}>{row.disposition}</span>
                        ) : null}
                      </div>
                      {row.acknowledgedAt ? (
                        <div className="mt-1 text-[11px] text-gray-500">
                          Acknowledged on {new Date(row.acknowledgedAt).toLocaleDateString('en-PH')}
                        </div>
                      ) : row.supervisorRatedAt ? (
                        <div className="mt-1 text-[11px] text-gray-500">
                          Supervisor rated on {new Date(row.supervisorRatedAt).toLocaleDateString('en-PH')}
                        </div>
                      ) : row.selfRatedAt ? (
                        <div className="mt-1 text-[11px] text-gray-500">
                          Self-rated on {new Date(row.selfRatedAt).toLocaleDateString('en-PH')}
                        </div>
                      ) : null}

                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Create Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Performance Evaluation"
        size="lg"
      >
        <div className="space-y-4">
          <div>
            <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
              Employee
            </label>
            <select
              value={createForm.employeeId}
              onChange={(e) => {
                const employeeId = e.target.value;
                const selectedEmployee = allEmployees.find((emp) => emp._id === employeeId) || employees.find((emp) => emp._id === employeeId);
                const hireDate = selectedEmployee?.dateOfEmployment?.$date ?? selectedEmployee?.dateOfEmployment;
                const typeLabel = createForm.evaluationType === '1st-month'
                  ? '1st Month'
                  : createForm.evaluationType === '3rd-month'
                    ? '3rd Month'
                    : createForm.evaluationType === '5th-month'
                      ? '5th Month'
                      : createForm.evaluationType === 'annual'
                        ? 'Annual'
                        : createForm.evaluationType;
                setCreateForm((prev) => ({ ...prev, employeeId }));
                if (hireDate) autoSetDates(typeLabel, hireDate);
              }}
              className="w-full h-[32px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
            >
              <option value="">Select employee</option>
              {employees.map((emp) => (
                <option key={emp._id} value={emp._id}>
                  {emp.personalInfo?.fullName ?? emp.email}
                </option>
              ))}
            </select>
            {!onboardingGate.allowed && createForm.employeeId ? (
              <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-700">
                {onboardingGate.message || 'Employee is not eligible for evaluation yet due to onboarding gate requirements.'}
              </div>
            ) : null}
          </div>

          <div>
            <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
              Evaluator
            </label>
            <select
              value={createForm.evaluatorId}
              onChange={e => setCreateForm(f => ({
                ...f, evaluatorId: e.target.value
              }))}
              className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
            >
              <option value="">Select evaluator</option>
              {evaluators.map(ev => {
                const name =
                  ev.personalInfo?.fullName?.trim() ||
                  `${ev.personalInfo?.firstName ?? ''} ${ev.personalInfo?.lastName ?? ''}`.trim() ||
                  ev.email ||
                  'Unknown'
                return (
                  <option key={ev._id} value={ev._id}>
                    {name} ({ev.role})
                  </option>
                )
              })}
            </select>
          </div>

          <div>
            <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
              Evaluation Type
            </label>
            <select
              value={createForm.evaluationType}
              onChange={(e) => {
                const newType = e.target.value;
                const selectedEmp = createForm.employeeId
                  ? (allEmployees.find((emp) => emp._id === createForm.employeeId)
                    || employees.find((emp) => emp._id === createForm.employeeId))
                  : null;
                const hireDate = selectedEmp?.dateOfEmployment?.$date ?? selectedEmp?.dateOfEmployment;
                const typeLabel = newType === '1st-month'
                  ? '1st Month'
                  : newType === '3rd-month'
                    ? '3rd Month'
                    : newType === '5th-month'
                      ? '5th Month'
                      : newType === 'annual'
                        ? 'Annual'
                        : newType;
                setCreateForm((prev) => ({ ...prev, evaluationType: newType }));
                if (hireDate) autoSetDates(typeLabel, hireDate);
              }}
              className="w-full h-[32px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
            >
              <option value="1st-month">1st Month</option>
              <option value="3rd-month">3rd Month</option>
              <option value="5th-month">5th Month</option>
              <option value="annual">Annual</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
                Period From
              </label>
              <input
                type="date"
                value={createForm.periodFrom}
                onChange={(e) =>
                  setCreateForm({ ...createForm, periodFrom: e.target.value })
                }
                className="w-full h-[32px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
              />
            </div>

            <div>
              <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
                Period To
              </label>
              <input
                type="date"
                value={createForm.periodTo}
                onChange={(e) =>
                  setCreateForm({ ...createForm, periodTo: e.target.value })
                }
                className="w-full h-[32px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
              />
            </div>
          </div>

          <div className="flex gap-2 justify-end pt-2">
            <button
              onClick={() => setShowCreateModal(false)}
              className="h-[32px] px-4 border border-gray-200 rounded-md text-[13px] bg-white hover:bg-gray-50"
            >
              Cancel
            </button>
            <Button
              onClick={handleCreatePE}
              isLoading={submitting}
              isDisabled={submitting || onboardingGate.loading || !onboardingGate.allowed}
            >
              Create Evaluation
            </Button>
          </div>
        </div>
      </Modal>

      {/* Detail Modal */}
      <Modal
        isOpen={showDetailModal}
        onClose={() => setShowDetailModal(false)}
        title={`Performance Evaluation — ${
          getEmployeeDisplayName(selectedPE?.employeeId) ??
          selectedPE?.employeeId?.email ??
          ''
        }`}
        size="2xl"
        closeOnBackdropClick={false}
      >
        {selectedPE ? (
          <div className="space-y-6 max-h-[78vh] overflow-y-auto pr-1 text-[14px] leading-relaxed text-gray-700">
              {canManageDiscussion && !selectedIsEvaluator && ['under-review', 'completed'].includes(selectedPEStatus) ? (
              <div className="flex justify-end">
                <Button
                  size="lg"
                  variant="pdf"
                  onClick={() => handleDownloadPDF(selectedPE._id)}
                >
                  <Download size={12} />
                  Export PDF for Discussion
                </Button>
              </div>
            ) : null}

            {selectedPEStatus === 'under-review' ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3">
                <p className="text-[13px] text-amber-800">📋 Supervisor rating submitted. Schedule a discussion meeting before locking scores.</p>
              </div>
            ) : null}

            {selectedPEStatus === 'completed' ? (
              <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 flex items-center justify-between gap-3">
                <p className="text-[13px] text-green-800">
                  {selectedHasRemarks
                    ? '✅ Discussion complete. Waiting for employee acknowledgment.'
                    : '✅ Discussion complete. Add HR remarks before employee acknowledgment.'}
                </p>
                {selectedHasRemarks ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openReminderConfirm(selectedPE, 'employee')}
                  >
                    Remind Employee to Acknowledge
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-4 shadow-sm">
              <StepperProgress
                steps={[
                  { key: 'self-rating', label: 'Self Rating', status: getStepStatus(selectedPEStatus, 'self-rating') },
                  { key: 'supervisor-rating', label: 'Supervisor Rating', status: getStepStatus(selectedPEStatus, 'supervisor-rating') },
                  { key: 'under-review', label: 'Under Review', status: getStepStatus(selectedPEStatus, 'under-review') },
                  { key: 'acknowledged', label: 'Acknowledged', status: getStepStatus(selectedPEStatus, 'acknowledged') },
                ]}
                orientation="horizontal"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div className="rounded-md bg-white border border-gray-100 px-3 py-2">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-gray-500">Type</div>
                <div className="text-[14px] text-gray-700 mt-1">{formatEvaluationTypeLabel(selectedPE.evaluationType)}</div>
                </div>
                <div className="rounded-md bg-white border border-gray-100 px-3 py-2">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-gray-500">Status</div>
                <div className="mt-1"><StatusBadge status={selectedPE.status} /></div>
                </div>
                <div className="rounded-md bg-white border border-gray-100 px-3 py-2">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-gray-500">Period</div>
                <div className="text-[14px] text-gray-700 mt-1">
                  {selectedPE.periodFrom && selectedPE.periodTo
                    ? `${new Date(selectedPE.periodFrom).toLocaleDateString('en-PH')} - ${new Date(selectedPE.periodTo).toLocaleDateString('en-PH')}`
                    : '—'}
                </div>
                </div>
              </div>
            </div>

            {isHRAdmin ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div className="rounded-md bg-white border border-gray-100 px-3 py-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-gray-500">Self Rated</div>
                  <div className="text-[14px] text-gray-700 mt-1">{formatDateTime(timelineDates.selfRatedAt)}</div>
                </div>
                <div className="rounded-md bg-white border border-gray-100 px-3 py-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-gray-500">Supervisor Rated</div>
                  <div className="text-[14px] text-gray-700 mt-1">{formatDateTime(timelineDates.supervisorRatedAt)}</div>
                </div>
                <div className="rounded-md bg-white border border-gray-100 px-3 py-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-gray-500">Acknowledged</div>
                  <div className="text-[14px] text-gray-700 mt-1">{formatDateTime(timelineDates.acknowledgedAt)}</div>
                </div>
              </div>
            ) : null}

            {showSupervisorEditor ? (
              <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div>
                  <h4 className="text-[15px] font-semibold text-brand-primary mb-3">Section A — Supervisor Rating</h4>
                  {attendanceEditOnly ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
                  Attendance & Punctuality is required before scheduling discussion. Only this factor is editable at this stage.
                </div>
              ) : null}
              <div className="flex flex-col gap-4">
                {visibleSupervisorFactors.map((key) => {
                      const factor = PE_CRITERIA[key];
                      const selected = Number(scoreForm[key]);
                      const cannotRateHrFactor = factor.hrOnly && !canRateHrOnly;
                      if (cannotRateHrFactor) {
                        return (
                          <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                            <div className="bg-gray-100 px-4 py-2 flex items-center justify-between">
                              <div>
                                <p className="text-[14px] font-semibold text-gray-700">{factor.label}</p>
                                <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
                              </div>
                              <span className="text-[11px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium flex-shrink-0">Max {factor.max} pts</span>
                            </div>
                            <div className="px-4 py-4 bg-purple-50 border-t border-purple-100">
                              <div className="flex items-center gap-2 mb-2">
                                <span className="text-[14px]">🔒</span>
                                <p className="text-[13px] text-purple-700 font-medium">HR-rated only</p>
                              </div>
                              <p className="text-[13px] text-purple-600">
                                This factor is reserved for HR and cannot be rated by the assigned evaluator.
                              </p>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                          <div className="bg-brand-primary px-4 py-2 flex items-center justify-between">
                            <div>
                              <p className="text-[14px] font-semibold text-white">{factor.label}</p>
                              <p className="text-[12px] text-blue-200 mt-0.5">{factor.description}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {factor.supervisorOnly ? (
                                <span className="text-[9px] font-semibold bg-amber-400 text-white px-2 py-0.5 rounded-full flex-shrink-0">Supervisor-rated only</span>
                              ) : null}
                              {factor.hrOnly ? (
                                <span className="text-[9px] font-semibold bg-purple-400 text-white px-2 py-0.5 rounded-full flex-shrink-0">HR-rated only</span>
                              ) : null}
                              <span className="text-[12px] text-blue-200">Max {factor.max} pts</span>
                              {scoreForm[key] ? (
                                <span className="text-[14px] font-bold text-white bg-white/20 px-2 py-0.5 rounded">{scoreForm[key]} pts</span>
                              ) : null}
                            </div>
                          </div>
                          <div className="divide-y divide-gray-100">
                            {factor.options.map((opt) => {
                              const isSelected = selected === opt.score;
                              const gc = GRADE_COLORS[opt.grade];
                              return (
                                <label
                                  key={opt.score}
                                  className={`flex items-start gap-3 px-4 py-2.5 cursor-pointer transition-colors ${isSelected ? 'bg-blue-50' : 'bg-white hover:bg-gray-50'}`}
                                >
                                  <input
                                    type="radio"
                                    name={`supervisor-${key}`}
                                    value={opt.score}
                                    checked={isSelected}
                                    onChange={() => setScoreForm((f) => ({ ...f, [key]: opt.score }))}
                                    className="mt-0.5 flex-shrink-0 accent-brand-accent"
                                  />
                                  <div className="flex items-start gap-2 flex-1 min-w-0">
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[12px] font-bold flex-shrink-0 border" style={{ background: gc.bg, color: gc.text, borderColor: gc.border }}>{opt.grade}</span>
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[12px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">{opt.score} pts</span>
                                    <span className={`text-[14px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>{opt.text}</span>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                          <div className="border-t border-blue-100 px-4 py-3 bg-blue-50">
                            <label className="block text-[14px] font-medium text-gray-700 mb-2">
                              Comment Required <span className="text-red-500">*</span>
                            </label>
                            <textarea
                              value={supervisorComments[key] || ''}
                              onChange={(e) => setSupervisorComments((prev) => ({
                                ...prev,
                                [key]: e.target.value,
                              }))}
                              placeholder={`Provide specific examples that justify your rating for ${factor.label}...`}
                              className="w-full h-[96px] px-3 py-2 border border-blue-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent focus:border-brand-accent"
                            />
                            {(!supervisorComments[key] || supervisorComments[key].trim() === '') ? (
                              <p className="text-[13px] text-red-600 mt-1">Comment is required</p>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}

{(() => {
                      const rateableFactorKeys = attendanceEditOnly
                        ? visibleSupervisorFactors
                        : FACTOR_KEYS.filter((key) => {
                          const factor = PE_CRITERIA[key];
                          if (factor.hrOnly && !canRateHrOnly) return false;
                          return true;
                        });
                      const totalScore = rateableFactorKeys.reduce((sum, k) => sum + (Number(scoreForm[k]) || 0), 0);
                      const maxScore = rateableFactorKeys.reduce((sum, k) => sum + (PE_CRITERIA[k].max || 0), 0);
                      const grade = totalScore >= maxScore * 0.9 ? 'S' : totalScore >= maxScore * 0.8 ? 'A' : totalScore >= maxScore * 0.66 ? 'B' : totalScore >= maxScore * 0.47 ? 'C' : totalScore >= maxScore * 0.3 ? 'D' : 'E';
                      return (
                        <div className="bg-brand-primary rounded-lg px-4 py-3 flex items-center justify-between">
                          <span className="text-[15px] font-semibold text-white">Total Score</span>
                          <div className="flex items-center gap-3">
                            <span className="text-[24px] font-bold text-white">{totalScore}</span>
                            <span className="text-[15px] font-bold px-2 py-1 rounded" style={{
                              background: GRADE_COLORS[grade]?.bg,
                              color: GRADE_COLORS[grade]?.text,
                            }}>
                              {grade}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {!attendanceEditOnly ? (
                  <>
                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">Section B — Strengths & Superior Performance</h4>
                      <textarea
                        value={sections.strengths}
                        onChange={(e) => setSections({ ...sections, strengths: e.target.value })}
                        placeholder="Describe strengths and superior performance..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>

                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">Section C — Progress Achieved</h4>
                      <textarea
                        value={sections.progress}
                        onChange={(e) => setSections({ ...sections, progress: e.target.value })}
                        placeholder="Describe progress achieved..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>

                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">Section D — Mistakes/Inefficiencies</h4>
                      <textarea
                        value={sections.mistakes}
                        onChange={(e) => setSections({ ...sections, mistakes: e.target.value })}
                        placeholder="Describe mistakes and inefficiencies..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>

                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">Section E — Corrections/Goals</h4>
                      <textarea
                        value={sections.corrections}
                        onChange={(e) => setSections({ ...sections, corrections: e.target.value })}
                        placeholder="Describe corrections and goals for next period..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>
                  </>
                ) : null}
                <div className="flex gap-2 justify-end pt-2">
                  <button
                    onClick={() => setShowDetailModal(false)}
                    className="h-[32px] px-4 border border-gray-200 rounded-md text-[13px] bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <Button
                    onClick={() => handleSubmitSupervisorRating({
                      closeModal: selectedPEStatus !== 'under-review',
                      successMessage: selectedPEStatus === 'under-review' ? 'Scores updated successfully' : 'Supervisor rating submitted successfully',
                    })}
                    isLoading={submitting}
                    isDisabled={submitting}
                  >
                    {selectedPEStatus === 'under-review' ? 'Update Scores' : 'Submit Rating'}
                  </Button>
                </div>
              </div>
            ) : null}

            {showLockedScores ? (
              <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-[15px] font-semibold text-brand-primary">Evaluation Scores</h4>
                  {canToggleSupervisorEdit ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setEditingSupervisorRating((prev) => !prev)}
                    >
                      {editingSupervisorRating ? 'Hide Edit Form' : 'Edit Scores'}
                    </Button>
                  ) : null}
                </div>
                <div className="space-y-2 bg-gray-50 rounded-lg p-3 border border-gray-100">
                  {factors.map((f) => {
                    const s = selectedPE.scores?.[f.key];
                    const factorMeta = PE_CRITERIA[f.key] ?? f;
                    return (
                      <div key={f.key} className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] text-gray-700">{f.label}</span>
                          {factorMeta.hrOnly ? (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-700 bg-purple-100 rounded-full px-2 py-0.5">
                              HR-only
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[13px] font-medium text-brand-primary">
                          {s?.self ?? '—'} / {s?.supervisor ?? '—'} <span className="text-[11px] text-gray-500 font-normal">(max {f.max})</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {FACTOR_KEYS.some((key) => String(selectedPE?.factorComments?.[key] ?? '').trim()) ? (
                  <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-600">
                      Employee Comments (Section A)
                    </p>
                    {FACTOR_KEYS.map((key) => {
                      const comment = String(selectedPE?.factorComments?.[key] ?? '').trim();
                      if (!comment) return null;
                      return (
                        <div key={key} className="text-[12px] text-blue-800">
                          <span className="font-semibold">{PE_CRITERIA[key].label}:</span>{' '}
                          <span className="italic">"{comment}"</span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {FACTOR_KEYS.some((key) => String(selectedPE?.supervisorFactorComments?.[key] ?? '').trim()) ? (
                  <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-600">
                      Supervisor Comments (Section A)
                    </p>
                    {FACTOR_KEYS.map((key) => {
                      const comment = String(selectedPE?.supervisorFactorComments?.[key] ?? '').trim();
                      if (!comment) return null;
                      return (
                        <div key={key} className="text-[12px] text-emerald-800">
                          <span className="font-semibold">{PE_CRITERIA[key].label}:</span>{' '}
                          <span className="italic">"{comment}"</span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}


                <div className="mt-4 p-3 bg-green-50 rounded-lg border border-green-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-green-800">Total Score</span>
                    <span className="text-[16px] font-bold text-success-text">
                      {selectedPE.totalScore ?? '—'} <span className="text-[13px]">({selectedPE.overallRating ?? '—'})</span>
                    </span>
                  </div>
                </div>

                {selectedPE.strengths || selectedPE.progress || selectedPE.mistakes || selectedPE.corrections ? (
                  <div className="space-y-4">
                    {selectedPE.strengths ? (
                      <div>
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Section B — Strengths</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap">{selectedPE.strengths}</p>
                      </div>
                    ) : null}
                    {selectedPE.progress ? (
                      <div>
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Section C — Progress Achieved</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap">{selectedPE.progress}</p>
                      </div>
                    ) : null}
                    {selectedPE.mistakes ? (
                      <div>
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Section D — Mistakes/Inefficiencies</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap">{selectedPE.mistakes}</p>
                      </div>
                    ) : null}
                    {selectedPE.corrections ? (
                      <div>
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Section E — Corrections/Goals</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap">{selectedPE.corrections}</p>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {selectedPEStatus === 'under-review' && canManageDiscussion && !selectedIsEvaluator ? (
                  <div className="space-y-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
                <h4 className="text-[13px] font-semibold text-brand-primary">Schedule Discussion Meeting</h4>
                {selectedPE.discussionDoneAt ? (
                  <div className="space-y-2 text-[13px] text-gray-700">
                    <p>Discussion completed on {formatDateTime(selectedPE.discussionDoneAt)}</p>
                  </div>
                ) : selectedPE.discussionScheduledAt ? (
                  <div className="space-y-3 text-[13px] text-gray-700">
                    <p><strong>Discussion scheduled:</strong> {formatDateTime(selectedPE.discussionScheduledAt)} at {selectedPE.discussionLocation || '—'}</p>
                    {selectedPE.discussionNotes ? <p className="whitespace-pre-wrap">{selectedPE.discussionNotes}</p> : null}
                    <p><strong>Scheduled by:</strong> {schedulerDisplayName}</p>
                    <p><strong>Attendees:</strong> {getEmployeeDisplayName(selectedPE.employeeId)}, {getEmployeeDisplayName(selectedPE.evaluatorId)}, {schedulerDisplayName}</p>
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        onClick={handleMarkDiscussionDone}
                        isLoading={markingDone}
                        isDisabled={markingDone}
                      >
                        Mark Discussion as Done
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <input
                      type="datetime-local"
                      value={discussionForm.scheduledAt}
                      onChange={(e) => setDiscussionForm({ ...discussionForm, scheduledAt: e.target.value })}
                      className="w-full h-[40px] px-3 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                    />
                    <input
                      type="text"
                      value={discussionForm.location}
                      onChange={(e) => setDiscussionForm({ ...discussionForm, location: e.target.value })}
                      placeholder="Room / Video call link"
                      className="w-full h-[40px] px-3 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                    />
                    <textarea
                      value={discussionForm.notes}
                      onChange={(e) => setDiscussionForm({ ...discussionForm, notes: e.target.value })}
                      placeholder="Notes for attendees (optional)"
                      className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                    />
                    {attendancePending ? (
                      <div className="rounded-md bg-red-50 border border-red-200 p-3 text-[13px] text-red-700">
                        Attendance & Punctuality must be rated before scheduling discussion.
                      </div>
                    ) : null}
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        onClick={handleScheduleDiscussion}
                        isLoading={schedulingDiscussion}
                        isDisabled={schedulingDiscussion || attendancePending}
                      >
                        Schedule & Notify All Parties
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {selectedPEStatus === 'completed' && canManageDiscussion && !selectedIsEvaluator ? (
              <div className="space-y-4">
                {selectedPE.discussionDoneAt ? (
                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-1 text-[13px] text-gray-700">
                    <p><strong>Discussion held:</strong> {formatDateTime(selectedPE.discussionDoneAt)}</p>
                    <p><strong>Location:</strong> {selectedPE.discussionLocation || '—'}</p>
                  </div>
                ) : null}

                {canManageDiscussion && !selectedIsEvaluator ? (
                  <div className="space-y-3 border-t border-gray-200 pt-4">
                    <h4 className="text-[13px] font-semibold text-brand-primary">HR Remarks</h4>
                    <p className="text-[12px] text-gray-500">Required before employee can acknowledge.</p>
                    <textarea
                      value={remarksDraft}
                      onChange={(e) => setRemarksDraft(e.target.value)}
                      placeholder="Add remarks or notes for this evaluation..."
                      className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                    />
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        onClick={handleSaveRemarks}
                        isLoading={savingRemarks}
                        isDisabled={savingRemarks}
                      >
                        Save Remarks
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {selectedPEStatus === 'acknowledged' ? (
              <div className="space-y-4">
                {selectedPE.discussionDoneAt ? (
                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-1 text-[13px] text-gray-700">
                    <p><strong>Discussion held:</strong> {formatDateTime(selectedPE.discussionDoneAt)}</p>
                    <p><strong>Location:</strong> {selectedPE.discussionLocation || '—'}</p>
                  </div>
                ) : null}

                {canViewScores ? (
                  <div>
                    <h4 className="text-[13px] font-semibold text-brand-primary mb-3">Evaluation Scores</h4>
                    <div className="space-y-2 bg-gray-50 rounded-lg p-3">
                      {factors.map((f) => {
                        const s = selectedPE.scores?.[f.key];
                        const factorMeta = PE_CRITERIA[f.key] ?? f;
                        return (
                          <div key={f.key} className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <span className="text-[13px] text-gray-700">{f.label}</span>
                              {factorMeta.hrOnly ? (
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-700 bg-purple-100 rounded-full px-2 py-0.5">
                                  HR-only
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[13px] font-medium text-brand-primary">
                              {s?.self ?? '—'} / {s?.supervisor ?? '—'} <span className="text-[11px] text-gray-500 font-normal">(max {f.max})</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {FACTOR_KEYS.some((key) => String(selectedPE?.factorComments?.[key] ?? '').trim()) ? (
                      <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-600">
                          Employee Comments (Section A)
                        </p>
                        {FACTOR_KEYS.map((key) => {
                          const comment = String(selectedPE?.factorComments?.[key] ?? '').trim();
                          if (!comment) return null;
                          return (
                            <div key={key} className="text-[12px] text-blue-800">
                              <span className="font-semibold">{PE_CRITERIA[key].label}:</span>{' '}
                              <span className="italic">"{comment}"</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                    {FACTOR_KEYS.some((key) => String(selectedPE?.supervisorFactorComments?.[key] ?? '').trim()) ? (
                      <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-600">
                          Supervisor Comments (Section A)
                        </p>
                        {FACTOR_KEYS.map((key) => {
                          const comment = String(selectedPE?.supervisorFactorComments?.[key] ?? '').trim();
                          if (!comment) return null;
                          return (
                            <div key={key} className="text-[12px] text-emerald-800">
                              <span className="font-semibold">{PE_CRITERIA[key].label}:</span>{' '}
                              <span className="italic">"{comment}"</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}


                    <div className="mt-4 p-3 bg-green-50 rounded-lg">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-medium text-green-800">Total Score</span>
                        <span className="text-[16px] font-bold text-success-text">
                          {selectedPE.totalScore ?? '—'} <span className="text-[13px]">({selectedPE.overallRating ?? '—'})</span>
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}

                {canManageDiscussion && !selectedIsEvaluator ? (
                  <div className="space-y-3 border-t border-gray-200 pt-4">
                    <h4 className="text-[13px] font-semibold text-brand-primary">HR Remarks History</h4>
                    <div className="rounded-md bg-gray-50 border border-gray-200 px-3 py-2">
                      <p className="text-[12px] text-gray-700 whitespace-pre-wrap">{selectedPE?.remarks || 'No HR remarks recorded.'}</p>
                    </div>
                  </div>
                ) : null}

                {canManageDiscussion && !selectedIsEvaluator ? (
                  <div className="space-y-4 border-t border-gray-200 pt-4">
                    <h4 className="text-[13px] font-semibold text-brand-primary">Disposition</h4>
                    <p className="text-[12px] text-gray-500">Set Disposition (available after acknowledgment)</p>
                    <select
                      value={selectedPE.disposition ?? ''}
                      onChange={(e) => handleUpdateDisposition(e.target.value)}
                      disabled={updatingDisposition}
                      className="w-full h-[40px] px-3 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent disabled:opacity-50"
                    >
                      <option value="">No disposition set</option>
                      <option value="fail">Fail</option>
                      <option value="next-pe">Proceed to next PE</option>
                      <option value="regularize">For Regularization</option>
                    </select>

                    <div>
                      <h4 className="text-[13px] font-semibold text-brand-primary mb-2">Development Plan / Next Steps</h4>
                      <textarea
                        value={developmentNotesDraft}
                        onChange={(e) => setDevelopmentNotesDraft(e.target.value)}
                        placeholder="Enter development goals or next steps for this employee..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                      <div className="flex justify-end mt-3">
                        <Button
                          variant="primary"
                          onClick={handleSaveDevelopmentNotes}
                          isLoading={savingDevelopmentNotes}
                          isDisabled={savingDevelopmentNotes}
                        >
                          Save Development Notes
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Read-only view for other statuses */}
            {!['supervisor-rating', 'completed', 'acknowledged'].includes(
              selectedPE.status
            ) ? (
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <p className="text-[13px] text-blue-800">
                  This evaluation is in{' '}
                  <strong>{selectedPE.status}</strong> status. Waiting for
                  next step.
                </p>
              </div>
            ) : null}

          </div>
        ) : null}
      </Modal>

      {/* Self-Rating Modal */}
      {showSelfRatingModal && selectedPE ? (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
            {/* Modal header */}
            <div className="sticky top-0 bg-white border-b border-gray-200 px-5 py-4 flex items-center justify-between z-10">
              <div className="flex items-start gap-3">
                {/* Avatar initial */}
                <div className="w-9 h-9 rounded-full bg-brand-primary flex items-center justify-center flex-shrink-0 text-white text-[14px] font-bold">
                  {((selectedPE.employeeId?.personalInfo?.fullName ?? selectedPE.employeeId?.email ?? 'E').charAt(0)).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold text-brand-primary">
                    Employee Self-Rating
                  </h2>
                  <div className="flex items-center gap-2 mt-0.5">
                    <p className="text-[12px] text-gray-500">
                      {selectedPE.employeeId?.personalInfo?.fullName ?? selectedPE.employeeId?.email ?? '—'}
                    </p>
                    <span className="text-gray-300">·</span>
                    <span className="text-[11px] font-medium text-brand-accent bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                      {selectedPE.evaluationType}
                    </span>
                    <span className="text-gray-300">·</span>
                    <StatusBadge status={selectedPE.status} />
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowSelfRatingModal(false);
                  setSelectedPE(null);
                }}
                className="text-gray-400 hover:text-gray-600 text-[22px] leading-none w-8 h-8 flex items-center justify-center rounded-md hover:bg-gray-100"
              >
                ×
              </button>
            </div>

            {/* Modal body */}
            <div className="px-5 py-4 flex flex-col gap-4">
              {selectedPE.status === 'draft' || selectedPE.status === 'self-rating' ? (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-[13px] text-amber-700">
                  ⏳ Employee has not yet submitted their self-rating.
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {FACTOR_KEYS.filter((k) => !PE_CRITERIA[k].supervisorOnly).map((key) => {
                    const factor = PE_CRITERIA[key];
                    const selfVal = selectedPE.scores?.[key]?.self;
                    const selfOpt = factor.options.find((o) => o.score === selfVal);
                    const gc = selfOpt ? GRADE_COLORS[selfOpt.grade] : null;
                    const comment = selectedPE.factorComments?.[key];

                    return (
                      <div key={key} className="rounded-xl overflow-hidden border border-gray-200 shadow-sm">
                        {/* Factor header with grade color accent */}
                        <div
                          className="px-4 py-3 flex items-center justify-between border-l-4"
                          style={{
                            borderLeftColor: gc?.text ?? '#e5e7eb',
                            background: gc?.bg ?? '#f8f9fa',
                          }}
                        >
                          <div>
                            <p className="text-[13px] font-semibold text-brand-primary">
                              {factor.label}
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {factor.description}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {selfVal != null ? (
                              <>
                                <span
                                  className="text-[22px] font-bold leading-none"
                                  style={{ color: gc?.text }}
                                >
                                  {selfVal}
                                </span>
                                <span className="text-[11px] text-gray-400">
                                  / {factor.max}
                                </span>
                                <span
                                  className="text-[13px] font-bold px-2.5 py-1 rounded-lg border ml-1"
                                  style={{
                                    color: gc?.text,
                                    background: gc?.bg,
                                    borderColor: gc?.border,
                                  }}
                                >
                                  {selfOpt?.grade ?? '—'}
                                </span>
                              </>
                            ) : (
                              <span className="text-[12px] text-gray-400 italic">
                                Not rated
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Description */}
                        {selfOpt ? (
                          <div className="px-4 py-3 bg-white border-t border-gray-100">
                            <p className="text-[12px] text-gray-700 leading-relaxed">
                              {selfOpt.text}
                            </p>
                          </div>
                        ) : null}

                        {/* S/A justification comment */}
                        {comment ? (
                          <div className="px-4 py-3 bg-blue-50 border-t border-blue-100 flex items-start gap-2">
                            <span className="text-[14px] flex-shrink-0 mt-0.5">
                              💬
                            </span>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-widest text-blue-500 mb-1">
                                Justification
                              </p>
                              <p className="text-[12px] text-blue-800 leading-snug italic">
                                "{comment}"
                              </p>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}

                  {/* Overall employee comment */}
                  {selectedPE.employeeComment ? (
                    <div className="rounded-xl border border-gray-200 overflow-hidden shadow-sm">
                      <div className="bg-brand-primary px-4 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-200">
                          Overall Employee Comment
                        </p>
                      </div>
                      <div className="px-4 py-4 bg-white">
                        <p className="text-[13px] text-gray-700 leading-relaxed italic">
                          "{selectedPE.employeeComment}"
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-gray-200 px-5 py-3 flex justify-end">
              <button
                onClick={() => {
                  setShowSelfRatingModal(false);
                  setSelectedPE(null);
                }}
                className="h-[32px] px-4 border border-gray-200 rounded-md text-[12px] text-gray-600 bg-white hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Toast */}
      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}

      {reminderConfirm ? (
        (() => {
          const isBlockedToday = reminderConfirm.lastReminderSentAt
            ? isSameDay(reminderConfirm.lastReminderSentAt, new Date())
            : false;
          const targetLabel = reminderConfirm.target === 'employee' ? 'employee' : 'supervisor';
          const messageSecondary = !reminderConfirm.lastReminderSentAt
            ? 'No reminder has been sent yet.'
            : isBlockedToday
              ? `⚠ A reminder was already sent today at ${new Date(reminderConfirm.lastReminderSentAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. You cannot send another until tomorrow.`
              : `Last reminder sent: ${formatReminderDateTime(reminderConfirm.lastReminderSentAt)}`;

          return (
            <Modal
              isOpen
              onClose={closeReminderConfirm}
              title="Send Reminder?"
              size="sm"
              footer={
                <div className="flex gap-2 justify-end">
                  <Button variant="secondary" onClick={closeReminderConfirm} isDisabled={sendingReminder}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    onClick={confirmReminderSend}
                    isLoading={sendingReminder}
                    isDisabled={isBlockedToday || sendingReminder}
                  >
                    Yes, Send Reminder
                  </Button>
                </div>
              }
            >
              <div className="py-1">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-brand-accent">
                    <Bell className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-brand-primary">Send Reminder?</p>
                    <p className="mt-2 text-sm text-gray-700">
                      This will notify the {targetLabel} that their rating is pending.
                    </p>
                    <p className="text-sm text-gray-700">Only 1 reminder can be sent per day.</p>
                    <p className={`mt-2 text-xs ${isBlockedToday ? 'text-amber-700' : 'text-gray-500'}`}>
                      {messageSecondary}
                    </p>
                  </div>
                </div>
              </div>
            </Modal>
          );
        })()
      ) : null}
    </div>
  );
}

