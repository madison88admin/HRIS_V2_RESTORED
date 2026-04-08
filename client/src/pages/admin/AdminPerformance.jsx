import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { Modal, LoadingSpinner, StatusBadge, Table, Button, PageHeader, Select, FiltersBar, PaginationBar, StepperProgress } from '../../components/ui';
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
  const canManageDiscussion = isHRAdmin;
  const currentUserId = String(user?.id ?? user?._id ?? '');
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
    productivity: '',
    quality: '',
    mvvEmbrace: '',
    initiative: '',
    attendance: '',
    adherenceCRR: '',
    humanRelations: '',
  });

  const [sections, setSections] = useState({
    strengths: '',
    progress: '',
    mistakes: '',
    corrections: '',
  });

  const [developmentNotesDraft, setDevelopmentNotesDraft] = useState('');

  const [updatingDisposition, setUpdatingDisposition] = useState(false);

  const factors = [
    { key: 'productivity', label: 'Productivity', max: 20 },
    { key: 'quality', label: 'Quality', max: 20 },
    { key: 'mvvEmbrace', label: 'MVV Embrace', max: 10 },
    { key: 'initiative', label: 'Initiative/Creativity', max: 10 },
    { key: 'attendance', label: 'Attendance & Punctuality', max: 18 },
    { key: 'adherenceCRR', label: 'Adherence to CR&R', max: 12 },
    { key: 'humanRelations', label: 'Human Relations', max: 10 },
  ];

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
      setToast({
        message: err.response?.data?.error || 'Failed to create evaluation',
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
      setSubmitting(true);
      const res = await api.patch(
        `/performance/${selectedPE._id}/supervisor-rating`,
        {
          scores: scoreForm,
          sections,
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
      const url = URL.createObjectURL(
        new Blob([res.data], { type: 'application/pdf' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `PE-${peId}.pdf`;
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
  const isEmployee = user?.role === 'employee';
  const canViewScores = isHRAdmin || selectedIsEvaluator || (isEmployee && ['completed', 'acknowledged'].includes(selectedPEStatus));
  const scoresLocked = Boolean(selectedPE?.scoresLockedAt) || selectedPEStatus === 'completed' || selectedPEStatus === 'acknowledged';
  const showSupervisorEditor = selectedIsEvaluator && (
    selectedPEStatus === 'supervisor-rating'
    || (selectedPEStatus === 'under-review' && editingSupervisorRating && !scoresLocked)
  );
  const selectedHasRemarks = Boolean(String(selectedPE?.remarks ?? '').trim());
  const showLockedScores = ['completed', 'under-review'].includes(selectedPEStatus);
  const canToggleSupervisorEdit = selectedIsEvaluator && selectedPEStatus === 'under-review' && !scoresLocked;
  const schedulerDisplayName = getSchedulerDisplayName(selectedPE?.discussionScheduledBy, user);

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
      render: (row) => <StatusBadge status={row.status} />,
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
          <StatusBadge status={row.disposition} />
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

  const totalPE = pes.length;
  const completedPE = pes.filter((row) => row.status === 'completed' || row.status === 'acknowledged').length;
  const pendingPE = pes.filter((row) => ['draft', 'self-rating', 'supervisor-rating', 'under-review', 'pending', 'in-progress'].includes(row.status)).length;
  const underReviewPE = pes.filter((row) => row.status === 'under-review').length;
  const passPE = pes.filter((row) => row.disposition === 'pass').length;
  const attentionItems = pes.filter((p) => ['self-rating', 'supervisor-rating', 'under-review', 'completed'].includes(p.status || p._status));
  const activePathname = typeof window !== 'undefined' ? window.location.pathname : location.pathname;
  const showPEAttentionBanner =
    /^\/admin\/performance(?:\/|$)/.test(activePathname)
    && !/^\/admin\/onboarding(?:\/|$)/.test(activePathname);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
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
              const status = p.status || p._status;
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
              onChange={(e) =>
                setCreateForm({ ...createForm, employeeId: e.target.value })
              }
              className="w-full h-[32px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
            >
              <option value="">Select employee</option>
              {employees.map((emp) => (
                <option key={emp._id} value={emp._id}>
                  {emp.personalInfo?.fullName ?? emp.email}
                </option>
              ))}
            </select>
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
              onChange={(e) =>
                setCreateForm({ ...createForm, evaluationType: e.target.value })
              }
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
              isDisabled={submitting}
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
        size="lg"
      >
        {selectedPE ? (
          <div className="space-y-5">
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

            <StepperProgress
              steps={[
                { key: 'self-rating', label: 'Self Rating', status: getStepStatus(selectedPEStatus, 'self-rating') },
                { key: 'supervisor-rating', label: 'Supervisor Rating', status: getStepStatus(selectedPEStatus, 'supervisor-rating') },
                { key: 'under-review', label: 'Under Review', status: getStepStatus(selectedPEStatus, 'under-review') },
                { key: 'acknowledged', label: 'Acknowledged', status: getStepStatus(selectedPEStatus, 'acknowledged') },
              ]}
              orientation="horizontal"
            />

            <div className="grid grid-cols-2 gap-4 p-4 bg-gray-50 rounded-lg">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Type</div>
                <div className="text-[13px] text-gray-700 mt-1">{formatEvaluationTypeLabel(selectedPE.evaluationType)}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Status</div>
                <div className="mt-1"><StatusBadge status={selectedPE.status} /></div>
              </div>
            </div>

            {isHRAdmin ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-gray-50 rounded-lg">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Self Rated</div>
                  <div className="text-[13px] text-gray-700 mt-1">{formatDateTime(timelineDates.selfRatedAt)}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Supervisor Rated</div>
                  <div className="text-[13px] text-gray-700 mt-1">{formatDateTime(timelineDates.supervisorRatedAt)}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Acknowledged</div>
                  <div className="text-[13px] text-gray-700 mt-1">{formatDateTime(timelineDates.acknowledgedAt)}</div>
                </div>
              </div>
            ) : null}

            {showSupervisorEditor ? (
              <div className="space-y-4">
                <div>
                  <h4 className="text-[13px] font-semibold text-brand-primary mb-3">Section A — Supervisor Rating</h4>
                  <div className="flex flex-col gap-4">
                    {FACTOR_KEYS.map((key) => {
                      const factor = PE_CRITERIA[key];
                      const selected = Number(scoreForm[key]);
                      return (
                        <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                          <div className="bg-brand-primary px-4 py-2 flex items-center justify-between">
                            <div>
                              <p className="text-[12px] font-semibold text-white">{factor.label}</p>
                              <p className="text-[10px] text-blue-200 mt-0.5">{factor.description}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              {factor.supervisorOnly ? (
                                <span className="text-[9px] font-semibold bg-amber-400 text-white px-2 py-0.5 rounded-full flex-shrink-0">Supervisor-rated only</span>
                              ) : null}
                              <span className="text-[10px] text-blue-200">Max {factor.max} pts</span>
                              {scoreForm[key] ? (
                                <span className="text-[12px] font-bold text-white bg-white/20 px-2 py-0.5 rounded">{scoreForm[key]} pts</span>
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
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold flex-shrink-0 border" style={{ background: gc.bg, color: gc.text, borderColor: gc.border }}>{opt.grade}</span>
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">{opt.score} pts</span>
                                    <span className={`text-[12px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>{opt.text}</span>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    <div className="bg-brand-primary rounded-lg px-4 py-3 flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-white">Total Score</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[24px] font-bold text-white">{FACTOR_KEYS.reduce((sum, k) => sum + (Number(scoreForm[k]) || 0), 0)}</span>
                        <span className="text-[13px] font-bold px-2 py-1 rounded" style={{
                          background: GRADE_COLORS[(() => {
                            const t = FACTOR_KEYS.reduce((s, k) => s + (Number(scoreForm[k]) || 0), 0);
                            return t >= 100 ? 'S' : t >= 90 ? 'A' : t >= 80 ? 'B' : t >= 66 ? 'C' : t >= 47 ? 'D' : 'E';
                          })()]?.bg,
                          color: GRADE_COLORS[(() => {
                            const t = FACTOR_KEYS.reduce((s, k) => s + (Number(scoreForm[k]) || 0), 0);
                            return t >= 100 ? 'S' : t >= 90 ? 'A' : t >= 80 ? 'B' : t >= 66 ? 'C' : t >= 47 ? 'D' : 'E';
                          })()]?.text,
                        }}>
                          {(() => {
                            const t = FACTOR_KEYS.reduce((s, k) => s + (Number(scoreForm[k]) || 0), 0);
                            return t >= 100 ? 'S' : t >= 90 ? 'A' : t >= 80 ? 'B' : t >= 66 ? 'C' : t >= 47 ? 'D' : 'E';
                          })()}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-[13px] font-semibold text-brand-primary mb-3">Section B — Strengths & Superior Performance</h4>
                  <textarea
                    value={sections.strengths}
                    onChange={(e) => setSections({ ...sections, strengths: e.target.value })}
                    placeholder="Describe strengths and superior performance..."
                    className="w-full h-[100px] px-3 py-2 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <h4 className="text-[13px] font-semibold text-brand-primary mb-3">Section C — Progress Achieved</h4>
                  <textarea
                    value={sections.progress}
                    onChange={(e) => setSections({ ...sections, progress: e.target.value })}
                    placeholder="Describe progress achieved..."
                    className="w-full h-[100px] px-3 py-2 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <h4 className="text-[13px] font-semibold text-brand-primary mb-3">Section D — Mistakes/Inefficiencies</h4>
                  <textarea
                    value={sections.mistakes}
                    onChange={(e) => setSections({ ...sections, mistakes: e.target.value })}
                    placeholder="Describe mistakes and inefficiencies..."
                    className="w-full h-[100px] px-3 py-2 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                  />
                </div>

                <div>
                  <h4 className="text-[13px] font-semibold text-brand-primary mb-3">Section E — Corrections/Goals</h4>
                  <textarea
                    value={sections.corrections}
                    onChange={(e) => setSections({ ...sections, corrections: e.target.value })}
                    placeholder="Describe corrections and goals for next period..."
                    className="w-full h-[100px] px-3 py-2 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                  />
                </div>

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
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-[13px] font-semibold text-brand-primary mb-3">Evaluation Scores</h4>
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
                <div className="space-y-2 bg-gray-50 rounded-lg p-3">
                  {factors.map((f) => {
                    const s = selectedPE.scores?.[f.key];
                    return (
                      <div key={f.key} className="flex items-center justify-between">
                        <span className="text-[13px] text-gray-700">{f.label}</span>
                        <div className="text-[13px] font-medium text-brand-primary">
                          {s?.self ?? '—'} / {s?.supervisor ?? '—'} <span className="text-[11px] text-gray-500 font-normal">(max {f.max})</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 p-3 bg-green-50 rounded-lg">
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
                        <h4 className="text-[13px] font-semibold text-brand-primary mb-2">Section B — Strengths</h4>
                        <p className="text-[13px] text-gray-700 whitespace-pre-wrap">{selectedPE.strengths}</p>
                      </div>
                    ) : null}
                    {selectedPE.progress ? (
                      <div>
                        <h4 className="text-[13px] font-semibold text-brand-primary mb-2">Section C — Progress Achieved</h4>
                        <p className="text-[13px] text-gray-700 whitespace-pre-wrap">{selectedPE.progress}</p>
                      </div>
                    ) : null}
                    {selectedPE.mistakes ? (
                      <div>
                        <h4 className="text-[13px] font-semibold text-brand-primary mb-2">Section D — Mistakes/Inefficiencies</h4>
                        <p className="text-[13px] text-gray-700 whitespace-pre-wrap">{selectedPE.mistakes}</p>
                      </div>
                    ) : null}
                    {selectedPE.corrections ? (
                      <div>
                        <h4 className="text-[13px] font-semibold text-brand-primary mb-2">Section E — Corrections/Goals</h4>
                        <p className="text-[13px] text-gray-700 whitespace-pre-wrap">{selectedPE.corrections}</p>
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
                      className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                    />
                    <input
                      type="text"
                      value={discussionForm.location}
                      onChange={(e) => setDiscussionForm({ ...discussionForm, location: e.target.value })}
                      placeholder="Room / Video call link"
                      className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                    />
                    <textarea
                      value={discussionForm.notes}
                      onChange={(e) => setDiscussionForm({ ...discussionForm, notes: e.target.value })}
                      placeholder="Notes for attendees (optional)"
                      className="w-full h-[100px] px-3 py-2 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                    />
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        onClick={handleScheduleDiscussion}
                        isLoading={schedulingDiscussion}
                        isDisabled={schedulingDiscussion}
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
                      className="w-full h-[100px] px-3 py-2 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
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
                        return (
                          <div key={f.key} className="flex items-center justify-between">
                            <span className="text-[13px] text-gray-700">{f.label}</span>
                            <div className="text-[13px] font-medium text-brand-primary">
                              {s?.self ?? '—'} / {s?.supervisor ?? '—'} <span className="text-[11px] text-gray-500 font-normal">(max {f.max})</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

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
                      className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent disabled:opacity-50"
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
                        className="w-full h-[100px] px-3 py-2 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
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

