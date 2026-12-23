import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import api from '../../lib/api';
import { getSecondHalfExceptionWindow } from '@shared/peCycleException.mjs';
import { fetchEmployeeDirectory } from '../../utils/employeeDirectory';
import AdministrativeCloseout from '../../components/ui/AdministrativeCloseout';
import { Modal, LoadingSpinner, StatusBadge, Table, Button, PageHeader, Select, FiltersBar, PaginationBar, EvaluationHeaderStrip, Input, EvaluatorDropdown, Evaluator2RatingPanel, Evaluator3RatingPanel, DeliberationPanel, EvaluationDetailSkeleton } from '../../components/ui';
import Toast from '../../components/ui/Toast';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { buildPESteps } from '../../utils/buildPESteps';
import { getPositionLevelForEmployee, resolveLeadershipKPI } from '../../utils/positionUtils';
import { debounce } from '../../utils/debounce';
import { formatDateTime } from '../../utils/formatDate';
import { hasMeaningfulDraftData, shouldRestoreDraft } from '../../utils/peDraftUtils';
import StatCard from '../../components/ui/StatCard';
import { Download, Bell, Star, Users, Heart, CheckCircle, AlertCircle } from 'lucide-react';

const getStatValueColor = (title) => {
  const successStats = ['Active', 'Hired', 'Completed', 'Approved', 'Resolved', 'Passed', 'Submitted', 'Scheduled'];
  const dangerStats = ['Inactive', 'Rejected', 'Terminated', 'Missed', 'Errors', 'Skipped', 'Overdue', 'Unread', 'Failed'];
  const warningStats = ['Pending', 'In Progress', 'Under Review', 'Needs Scheduling', 'Awaiting', 'Due Soon', 'Pending Response', 'In Review'];
  
  if (successStats.includes(title)) return 'text-success-text';
  if (dangerStats.includes(title)) return 'text-danger-text';
  if (warningStats.includes(title)) return 'text-warning-text';
  return 'text-brand-primary';
};
import { PE_CRITERIA, FACTOR_KEYS, SCORING_FACTOR_KEYS, getSelfRateableKeys, GRADE_COLORS, GRADE_COLORS_8, GRADE_DESCRIPTIONS, getGradeWithDescription, getAllowedEvaluationTypes, TYPE_LABEL_MAP, EVALUATION_TYPES_BY_CLASSIFICATION, CLASSIFICATION_LABELS } from '../../constants/peCriteria';
import { getOriginalResolvedTotalScore } from '../../utils/peScoreUtils';

const BULK_DELIBERATION_COUNTRIES = ['Philippines', 'USA', 'Indonesia', 'China', 'Taiwan'];
const normalizeBulkDeliberationCountry = (value) => {
  const requested = typeof value === 'string' ? value.trim().toLocaleLowerCase() : '';
  return BULK_DELIBERATION_COUNTRIES.find((country) => country.toLocaleLowerCase() === requested) || '';
};

const getDisplayName = (user) => {
  const firstName = user?.personalInfo?.givenName || user?.personalInfo?.firstName || '';
  const lastName = user?.personalInfo?.lastName || '';
  const full = `${firstName} ${lastName}`.trim();
  return full || user?.name || user?.email || '—';
};

const formatEvaluationTypeLabel = (value) => {
  if (!value) return '—';
  return TYPE_LABEL_MAP[value] ?? String(value)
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
  if (normalizedFullName && !placeholderNames.includes(normalizedFullName.toLowerCase())) return normalizedFullName;
  if (fullName) return fullName;
  if (positionTitle && !placeholderNames.includes(positionTitle.toLowerCase())) return positionTitle;
  return employee?.name || employee?.email || '—';
};

const getEmployeeDepartment = (employee) => {
  return employee?.department || employee?.employmentInfo?.department || '';
};

const getEmployeePosition = (employee) => {
  return employee?.positionTitle || employee?.employmentInfo?.position || '';
};


const isManagerOrSupervisor = (employee) => {
  const position = String(getEmployeePosition(employee) || '').toLowerCase();
  return /manager|supervisor/.test(position);
};

const getEvaluatorRoleLabel = (evaluator) => {
  if (!evaluator) return '';
  if (['admin', 'super-admin'].includes(evaluator.role)) return 'Admin';
  if (evaluator.role === 'hr') return 'HR';

  const position = String(getEmployeePosition(evaluator) || '').toLowerCase();
  if (position.includes('supervisor')) return 'Supervisor';
  if (position.includes('manager')) return 'Manager';

  return 'Employee';
};

const getEvaluatorTierLabel = (tier) => {
  if (tier === 'evaluator1') return 'Evaluator 1';
  if (tier === 'evaluator2') return 'Evaluator 2';
  if (tier === 'evaluator3') return 'Evaluator 3';
  return 'Evaluator';
};

const formatEvaluatorDisplay = (evaluator) => {
  if (!evaluator) return 'Not assigned';
  const name = getEmployeeDisplayName(evaluator);
  return name || 'Not assigned';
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

const resolveFactorScore = (row, key) => {
  const evaluatorCount = Math.min(3, Math.max(1, Number(row?.evaluatorCount) || 1))
  return evaluatorCount >= 3
    ? (row?.evaluator3Scores?.[key] ?? row?.evaluator2Scores?.[key] ?? row?.scores?.[key]?.hr ?? row?.scores?.[key]?.supervisor ?? 0)
    : evaluatorCount >= 2
      ? (row?.evaluator2Scores?.[key] ?? row?.scores?.[key]?.hr ?? row?.scores?.[key]?.supervisor ?? 0)
      : (row?.scores?.[key]?.hr ?? row?.scores?.[key]?.supervisor ?? 0)
}

const formatBulkEvaluationPeriod = (from, to) => {
  if (!from || !to) return 'Period unavailable';
  const formatPart = (value) => new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${formatPart(from)} – ${formatPart(to)}`;
};

const formatBulkEvaluationStatus = (value) => String(value || 'Unknown')
  .split('-')
  .map((part) => part ? `${part[0].toUpperCase()}${part.slice(1)}` : part)
  .join(' ');

const computeManagerTotal = (row) => {
  try {
    // If HR has set a deliberation score (override), use that instead of recalculating
    if (row?.deliberationScore != null) {
      return Number(row.deliberationScore);
    }

    const keys = row?.isLeadershipRole 
      ? SCORING_FACTOR_KEYS 
      : SCORING_FACTOR_KEYS.filter(key => key !== 'leadership')
    const evaluatorCount = Math.min(3, Math.max(1, Number(row?.evaluatorCount) || 1))
    return keys.reduce((s,k) => {
      const value = evaluatorCount >= 3
        ? (row?.evaluator3Scores?.[k] ?? row?.evaluator2Scores?.[k] ?? row?.scores?.[k]?.hr ?? row?.scores?.[k]?.supervisor ?? 0)
        : evaluatorCount >= 2
          ? (row?.evaluator2Scores?.[k] ?? row?.scores?.[k]?.hr ?? row?.scores?.[k]?.supervisor ?? 0)
          : (row?.scores?.[k]?.hr ?? row?.scores?.[k]?.supervisor ?? 0)
      return s + (Number(value) || 0)
    }, 0)
  } catch (e) {
    return row?.totalScore ?? null
  }
}

const computeGrade = (total) => {
  if (total >= 100) return 'S';
  if (total >= 95) return 'A+';
  if (total >= 90) return 'A-';
  if (total >= 85) return 'B+';
  if (total >= 80) return 'B-';
  if (total >= 75) return 'C';
  if (total >= 70) return 'D';
  return 'E';
}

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
  const classification = pe?.classification || pe?.employeeId?.classification;
  if (status === 'self-rating') return { text: 'Waiting for employee self-rating', color: 'text-gray-600' };
  if (status === 'supervisor-rating') return { text: 'Waiting for supervisor rating', color: 'text-gray-600' };
  // Show waiting for evaluator 2 message
  if (status === 'evaluator2-review') {
    return { text: 'Waiting for Evaluator 2', color: 'text-gray-600' };
  }
  // Show waiting for evaluator 3 message
  if (status === 'evaluator3-review') {
    return { text: 'Waiting for Evaluator 3', color: 'text-gray-600' };
  }
  // Show HR waiting message for under-review status
  if (status === 'under-review' && pe?.scores?.adherenceCRR?.hr == null) {
    return { text: 'Waiting for HR rating', color: 'text-gray-600' };
  }
  // For Regular employees (1st-half or 2nd-half evaluation types), show Management Deliberation message
  if (status === 'under-review' && pe?.scores?.adherenceCRR?.hr != null && (pe?.evaluationType === '1st-half' || pe?.evaluationType === '2nd-half')) {
    return { text: 'Waiting for Management Deliberation', color: 'text-gray-600' };
  }
  if (status === 'under-review' && pe?.scores?.adherenceCRR?.hr != null && !(pe?.evaluationType === '1st-half' || pe?.evaluationType === '2nd-half') && !pe?.discussionDoneAt) {
    return { text: 'Waiting for discussion', color: 'text-gray-600' };
  }
  if (status === 'under-review') return { text: 'Waiting for discussion to be scheduled and completed', color: 'text-gray-600' };
  if (status === 'deliberation') {
    if (!pe?.deliberationConfirmedAt) {
      return { text: 'Waiting for Management Deliberation', color: 'text-gray-600' };
    }
    if (pe?.deliberationConfirmedAt && !pe?.deliberationDiscussionRequestedAt) {
      return { text: 'Waiting for employee to request discussion', color: 'text-gray-600' };
    }
    if (pe?.deliberationDiscussionRequestedAt && !pe?.deliberationDiscussionDoneAt) {
      return { text: 'Waiting for discussion completion', color: 'text-gray-600' };
    }
    if (pe?.deliberationDiscussionDoneAt && !pe?.deliberationAcknowledgedAt) {
      return { text: 'Waiting for employee acknowledgment', color: 'text-gray-600' };
    }
  }
  if (status === 'acknowledged') {
    const isRegular = pe?.evaluationType === '1st-half' || pe?.evaluationType === '2nd-half';
    const isAcknowledged = !isRegular ? pe?.acknowledgedAt : pe?.deliberationAcknowledgedAt;
    if (!isAcknowledged) {
      return { text: 'Waiting for employee acknowledgment', color: 'text-gray-600' };
    }
  }
  if (status === 'completed') {
    return null; // Completed status means all steps including acknowledgement are done
  }
  return null;
};

const getNeedCreateBadge = (need) => {
  if (need?.urgency === 'overdue') {
    return {
      label: 'Overdue',
      className: 'bg-red-100 text-red-700 border-red-200',
    };
  }

  if (need?.urgency === 'due-soon') {
    return {
      label: 'Due Soon',
      className: 'bg-amber-100 text-amber-800 border-amber-200',
    };
  }

  const dueBy = need?.dueBy ? new Date(need.dueBy) : null;
  if (!dueBy || Number.isNaN(dueBy.getTime())) {
    return {
      label: 'Upcoming',
      className: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }

  const diffDays = Math.ceil((dueBy.getTime() - new Date().getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays < 0) {
    return {
      label: 'Overdue',
      className: 'bg-red-100 text-red-700 border-red-200',
    };
  }

  if (diffDays <= 3) {
    return {
      label: 'Due Soon',
      className: 'bg-amber-100 text-amber-800 border-amber-200',
    };
  }

  return {
    label: 'Upcoming',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
};

const getSectionGroups = (isLeadershipRole) => [
  {
    id: 'productivity',
    label: 'A1 — Productivity',
    subtitle: isLeadershipRole ? 'Individual KPIs + Leadership + Teamwork KPI' : 'Individual KPIs + Teamwork KPI',
    icon: Star,
    color: 'blue',
    factors: isLeadershipRole ? ['kpi1', 'leadership', 'teamKpi'] : ['kpi1', 'kpi2', 'kpi3', 'teamKpi'],
  },
  {
    id: 'quality',
    label: 'A2 — Quality',
    subtitle: 'Quality of work · Accuracy · Customer satisfaction',
    icon: Users,
    color: 'emerald',
    factors: ['qualityOfWork', 'accuracy', 'customerSatisfaction'],
  },
  {
    id: 'values',
    label: 'A3 — Core Values & Conduct',
    subtitle: 'MVV Embrace · Human Relations · CR&R Adherence',
    icon: Heart,
    color: 'purple',
    factors: ['mvvEmbrace', 'humanRelations', 'adherenceCRR'],
  },
];

const GROUP_PALETTE = {
  blue: {
    header: 'from-gray-600 to-gray-800',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    subtotal: 'bg-blue-50 border-blue-200 text-blue-900',
    subtotalLabel: 'text-blue-600',
    progress: 'bg-blue-500',
    progressTrack: 'bg-blue-100',
    commentBg: 'bg-blue-50 border-blue-200',
    commentLabel: 'text-blue-700',
  },
  emerald: {
    header: 'from-gray-600 to-gray-800',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    subtotal: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    subtotalLabel: 'text-emerald-600',
    progress: 'bg-emerald-500',
    progressTrack: 'bg-emerald-100',
    commentBg: 'bg-emerald-50 border-emerald-200',
    commentLabel: 'text-emerald-700',
  },
  purple: {
    header: 'from-gray-600 to-gray-800',
    badge: 'bg-purple-100 text-purple-800 border-purple-200',
    subtotal: 'bg-purple-50 border-purple-200 text-purple-900',
    subtotalLabel: 'text-purple-600',
    progress: 'bg-purple-500',
    progressTrack: 'bg-purple-100',
    commentBg: 'bg-purple-50 border-purple-200',
    commentLabel: 'text-purple-700',
  },
};

function SectionGroup({ group, children, subtotalCurrent, subtotalMax }) {
  const pal = GROUP_PALETTE[group.color];
  const Icon = group.icon;
  const pct = subtotalMax > 0 ? Math.min(100, Math.round((subtotalCurrent / subtotalMax) * 100)) : 0;

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden shadow-sm">
      <div className="bg-gradient-to-r from-gray-600 to-gray-800 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center">
            <Icon size={15} className="text-white" />
          </div>
          <div>
            <p className="text-[14px] font-bold text-white">{group.label}</p>
            <p className="text-[11px] text-white/60 mt-0.5">{group.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="text-[13px] font-bold text-white">
            {subtotalCurrent}
            <span className="text-white/50 font-normal text-[11px]"> / {subtotalMax} pts</span>
          </span>
          <div className="w-24 h-1.5 rounded-full bg-white/20">
            <div
              className="h-1.5 rounded-full bg-white transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="p-4 flex flex-col gap-3 bg-gray-50/50">
        {children}
      </div>
    </div>
  );
}

export default function AdminPerformance() {
  const { user } = useAuthStore();
  const isHRAdmin = ['super-admin', 'admin', 'hr'].includes(user?.role);
  const currentUserId = String(user?.id ?? user?._id ?? '');
  const canManageDiscussion = isHRAdmin;
  const { setFormDirty } = useUiStore();
  const location = useLocation();
  const [pes, setPes] = useState([]);
  const [allPes, setAllPes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshingPEs, setRefreshingPEs] = useState(false);
  const hasLoadedPEsRef = useRef(false);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [peCountry, setPeCountry] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [fetchingDetail, setFetchingDetail] = useState(false);
  const detailLoadIdRef = useRef(0);
  const [showSelfRatingModal, setShowSelfRatingModal] = useState(false);
  const [selectedPE, setSelectedPE] = useState(null);
  const [editingSupervisorRating, setEditingSupervisorRating] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [evaluators, setEvaluators] = useState([]);
  const [evaluators2And3, setEvaluators2And3] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);
  const [reminderConfirm, setReminderConfirm] = useState(null);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [ratingSubmitConfirm, setRatingSubmitConfirm] = useState(null);
  const [evaluatorOverrideConfirm, setEvaluatorOverrideConfirm] = useState(null);
  const [evaluatorAgreeConfirm, setEvaluatorAgreeConfirm] = useState(null);
  const [remarksDraft, setRemarksDraft] = useState('');
  const [showRemarksEditor, setShowRemarksEditor] = useState(true);
  const [savingRemarks, setSavingRemarks] = useState(false);
  const [savingDevelopmentNotes, setSavingDevelopmentNotes] = useState(false);
  const [timelineDates, setTimelineDates] = useState({});
  const [schedulingDiscussion, setSchedulingDiscussion] = useState(false);
  const [markingDone, setMarkingDone] = useState(false);
  const [editingEvaluator1, setEditingEvaluator1] = useState(false);
  const [evaluator1Draft, setEvaluator1Draft] = useState('');
  const [savingEvaluator1, setSavingEvaluator1] = useState(false);
  const [editingEvaluator2, setEditingEvaluator2] = useState(false);
  const [evaluator2Draft, setEvaluator2Draft] = useState('');
  const [savingEvaluator2, setSavingEvaluator2] = useState(false);
  const [editingEvaluator3, setEditingEvaluator3] = useState(false);
  const [evaluator3Draft, setEvaluator3Draft] = useState('');
  const [savingEvaluator3, setSavingEvaluator3] = useState(false);
  const [reassignModal, setReassignModal] = useState({ show: false, passwordVerified: false });
  const [verifyingPassword, setVerifyingPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [savingReassignment, setSavingReassignment] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [deletingPE, setDeletingPE] = useState(false);
  const [deletePasswordVerified, setDeletePasswordVerified] = useState(false);
  const [discussionForm, setDiscussionForm] = useState({
    scheduledAt: '',
    location: '',
    notes: '',
  });

  const [createForm, setCreateForm] = useState({
    employeeId: '',
    evaluator1Id: '',
    evaluator2Id: '',
    evaluator3Id: '',
    evaluatorCount: 1,
    evaluationType: '1st-month',
    periodFrom: '',
    periodTo: '',
  });
  const [createDepartment, setCreateDepartment] = useState('');
  const [createMode, setCreateMode] = useState('all');

  const [scoreForm, setScoreForm] = useState({
    kpi1: '',
    kpi2: '',
    teamKpi: '',
    mvvEmbrace: '',
    adherenceCRR: '',
    humanRelations: '',
    quality: '',
  });

  const [sections, setSections] = useState({
    strengths: '',
    progress: '',
    mistakes: '',
    corrections: '',
    overallComment: '',
  });
  const [supervisorComments, setSupervisorComments] = useState({
    kpi1: '',
    kpi2: '',
    teamKpi: '',
    mvvEmbrace: '',
    adherenceCRR: '',
    humanRelations: '',
    quality: '',
  });

  const [developmentNotesDraft, setDevelopmentNotesDraft] = useState('');
  const [showBulkDeliberationCountryPicker, setShowBulkDeliberationCountryPicker] = useState(false);
  const [confirmBulkDeliberation, setConfirmBulkDeliberation] = useState(false);
  const [eligiblePECount, setEligiblePECount] = useState(0);
  const [bulkDeliberationCountry, setBulkDeliberationCountry] = useState('');
  const [reviewedBulkDeliberationCountry, setReviewedBulkDeliberationCountry] = useState('');
  const [bulkDeliberationBlockers, setBulkDeliberationBlockers] = useState([]);
  const [bulkDeliberationBlockerMessage, setBulkDeliberationBlockerMessage] = useState('');
  const [checkingBulkDeliberation, setCheckingBulkDeliberation] = useState(false);
  const [isFormDirty, setIsFormDirty] = useState(false);

  // Auto-save state for supervisor rating draft functionality
  const [hasUserInput, setHasUserInput] = useState(false);
  const [lastAutoSaveAt, setLastAutoSaveAt] = useState(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [isClosingModal, setIsClosingModal] = useState(false); // X pressed, flushing draft before close
  const isSavingRef = useRef(false); // Guard against concurrent save requests
  const deliberationPanelRef = useRef(null);
  const evaluator2PanelRef = useRef(null);
  const evaluator3PanelRef = useRef(null);

  // Create debounced save function ONCE using useRef
  const debouncedSaveRef = useRef(
    debounce(async (peId, formType, data) => {
      if (isSavingRef.current) return; // Skip if save already in progress
      isSavingRef.current = true;
      setAutoSaveStatus('saving');
      try {
        const res = await api.patch(`/performance/${peId}/draft`, { formType, data });
        if (res.data?.warning) {
          setToast({ message: res.data.warning, type: 'warning' });
          setAutoSaveStatus('error');
        } else {
          setAutoSaveStatus('saved');
          setLastAutoSaveAt(new Date());
        }
      } catch (err) {
        setAutoSaveStatus('error');
      } finally {
        isSavingRef.current = false;
      }
    }, 2000)
  );

  // Immediate (non-debounced) save function for flush-on-close
  const immediateSave = useCallback(async (formType, data) => {
    if (!selectedPE?._id) return false;
    if (isSavingRef.current) return false; // Skip if save already in progress
    isSavingRef.current = true;
    setAutoSaveStatus('saving');
    try {
      const res = await api.patch(`/performance/${selectedPE._id}/draft`, { formType, data });
      if (res.data?.warning) {
        setToast({ message: res.data.warning, type: 'warning' });
        setAutoSaveStatus('error');
        return false;
      } else {
        setAutoSaveStatus('saved');
        setLastAutoSaveAt(new Date());
        return true;
      }
    } catch (err) {
      setAutoSaveStatus('error');
      return false;
    } finally {
      isSavingRef.current = false;
    }
  }, [selectedPE?._id]);

  // Trigger auto-save by calling the stable debounced function
  const triggerAutoSave = useCallback((formType, data) => {
    if (!selectedPE?._id) return;
    // Check if current status allows draft saving for this form type
    const allowedStatuses = {
      'self-rating': ['self-rating'],
      'supervisor-rating': ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review'],
      'evaluator2-rating': ['evaluator2-review'],
      'evaluator3-rating': ['evaluator3-review'],
      'deliberation': ['deliberation'],
    };
    const currentStatus = selectedPE?.status;
    if (!allowedStatuses[formType]?.includes(currentStatus)) {
      // Status changed, don't attempt to save draft
      return;
    }
    debouncedSaveRef.current(selectedPE._id, formType, data);
  }, [selectedPE?._id, selectedPE?.status]);

  const [updatingDisposition, setUpdatingDisposition] = useState(false);
  const [activeTab, setActiveTab] = useState('evaluations');
  const [peSearch, setPeSearch] = useState('');
  const [peDepartment, setPeDepartment] = useState('');
  const [peRole, setPeRole] = useState('');
  const [peClassification, setPeClassification] = useState('');
  const [allEmployees, setAllEmployees] = useState([]);
  const [allEmployeesLoading, setAllEmployeesLoading] = useState(false);
  const [allEmployeesSearch, setAllEmployeesSearch] = useState('');
  const [allEmployeesDepartment, setAllEmployeesDepartment] = useState('');
  const [allEmployeesStatus, setAllEmployeesStatus] = useState('');
  const [allEmployeesRole, setAllEmployeesRole] = useState('');
  const [allEmployeesClassification, setAllEmployeesClassification] = useState('');
  const [allEmployeesPage, setAllEmployeesPage] = useState(1);
  const [employeeDrawer, setEmployeeDrawer] = useState(null);
  const [employeeEvalHistory, setEmployeeEvalHistory] = useState([]);
  const [employeeEvalLoading, setEmployeeEvalLoading] = useState(false);
  const [needsCreateItems, setNeedsCreateItems] = useState([]);
  const [needsCreateSummary, setNeedsCreateSummary] = useState({
    total: 0,
    byClassification: {
      Probationary: 0,
      Contractual: 0,
      'Fixed Term': 0,
      Regular: 0,
    },
  });
  const [needsCreateLoading, setNeedsCreateLoading] = useState(false);
  const [filterNeedsPE, setFilterNeedsPE] = useState(false);
  const [onboardingGate, setOnboardingGate] = useState({
    loading: false,
    allowed: true,
    message: '',
  });

  const factors = [
    { key: 'kpi1', label: 'KPI 1', max: 40 },
    { key: 'kpi2', label: 'KPI 2', max: 10 },
    { key: 'kpi3', label: 'KPI 3', max: 10 },
    { key: 'teamKpi', label: 'Teamwork / Team KPI', max: 10 },
    { key: 'qualityOfWork', label: 'Quality of Work', max: 10 },
    { key: 'accuracy', label: 'Accuracy', max: 10 },
    { key: 'customerSatisfaction', label: 'Customer Satisfaction', max: 10 },
    { key: 'mvvEmbrace', label: 'Core Values (MVP)', max: 10 },
    { key: 'humanRelations', label: 'Human Relations', max: 10 },
    { key: 'adherenceCRR', label: 'Compliance (CR&R)', max: 10 },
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

  const getHireDateForEvaluation = (employee) => (
    employee?.dateOfEmployment?.$date
    || employee?.dateOfEmployment
    || employee?.hireDate?.$date
    || employee?.hireDate
    || employee?.employmentInfo?.hireDate?.$date
    || employee?.employmentInfo?.hireDate
    || employee?.employmentInfo?.dateOfEmployment?.$date
    || employee?.employmentInfo?.dateOfEmployment
    || employee?.employmentInfo?.dateHired?.$date
    || employee?.employmentInfo?.dateHired
    || null
  );

  const toDateInputValue = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  };

  const filteredPes = React.useMemo(() => {
    // Determine source data based on filters
    const hasRoleFilter = !!peRole;
    const hasClassFilter = !!peClassification;
    let sourceData;
    if (peDepartment || peCountry || hasRoleFilter || hasClassFilter || peSearch) {
      // Client-side filters (department, role, classification, search) need
      // the full record set to filter over.
      sourceData = allPes;
    } else {
      // No filters, use paginated data
      sourceData = pes;
    }

    // Apply search filter if active
    const q = String(peSearch).toLowerCase().trim();
    return sourceData.filter((p) => {
      const emp = p.employeeId?.personalInfo?.fullName || p.employeeId?.name || p.employeeId?.email || '';
      const evaluator = p.evaluatorId?.personalInfo?.fullName || p.evaluatorId?.name || p.evaluatorId?.email || '';
      const type = formatEvaluationTypeLabel(p.evaluationType || '');
      const matchesSearch = !q || [emp, evaluator, type].some((s) => String(s || '').toLowerCase().includes(q));

      const empRecord = p.employeeId || {};
      const roleLevel = getPositionLevelForEmployee(
        empRecord,
        empRecord.positionTitle || empRecord.employmentInfo?.position || ''
      );
      const matchesRole = !peRole || roleLevel === peRole;

      const classification = String(p.classification || empRecord.classification || empRecord.employmentInfo?.classification || '');
      const matchesClassification =
        !peClassification
        || (peClassification === 'Regular' ? classification === 'Regular' : classification !== 'Regular');
      const country = String(empRecord.countryOfEmployment || empRecord.employmentInfo?.countryOfEmployment || '').trim().toLocaleLowerCase();
      const matchesCountry = !peCountry || country === peCountry.toLocaleLowerCase();

      return matchesSearch && matchesRole && matchesClassification && matchesCountry;
    });
  }, [pes, allPes, peSearch, peDepartment, peCountry, peRole, peClassification]);

  // Get allowed evaluation types based on employee classification

  // Format date for input without timezone conversion
  const formatDateForInput = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const formatDateForUSDisplay = (value) => {
    if (!value) return 'mm/dd/yyyy';
    const [year, month, day] = String(value).split('-');
    if (!year || !month || !day) return 'mm/dd/yyyy';
    return `${month}/${day}/${year}`;
  };

  const formatShortDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const autoSetDates = (typeValue, hireDate) => {
    const base = new Date(
      hireDate && typeof hireDate === 'object' && hireDate['$date']
        ? hireDate['$date']
        : hireDate
    );
    if (!base || isNaN(base.getTime())) return;

    const addDays = (n) => {
      const d = new Date(base);
      d.setDate(d.getDate() + n);
      return formatDateForInput(d);
    };

    const year = new Date().getFullYear();
    const periodFrom = formatDateForInput(base);

    const ranges = {
      '1st-month': [periodFrom, addDays(29)],
      '2nd-month': [periodFrom, addDays(59)],
      '3rd-month': [periodFrom, addDays(89)],
      '4th-month': [periodFrom, addDays(119)],
      '5th-month': [periodFrom, addDays(149)],
      '1st-half': [`${year}-01-01`, `${year}-06-30`],
      '2nd-half': [`${year}-07-01`, `${year}-12-31`],
      'annual': [`${year}-01-01`, `${year}-12-31`],
    };

    const range = ranges[typeValue];
    if (!range) return;

    setCreateForm(prev => ({
      ...prev,
      periodFrom: range[0],
      periodTo: range[1],
    }));
  };

  // Mark the application dirty while an evaluation modal is open — this pauses
  // the inactivity auto-logout so a long-open modal never bounces the user to
  // /login (which reads as a full page reload) when they click Close.
  const isEvalModalOpen = showDetailModal || showSelfRatingModal;
  useEffect(() => {
    setFormDirty(isEvalModalOpen);
    return () => setFormDirty(false); // always clear on unmount
  }, [isEvalModalOpen, setFormDirty]);

  // Intercept detail modal close — show confirm if user has entered scores/comments
  const handleDetailCloseRequest = async () => {
    if (fetchingDetail) {
      detailLoadIdRef.current += 1;
      setFetchingDetail(false);
      setShowDetailModal(false);
      return;
    }
    // Prevent re-entry while a flush is already in progress
    if (isClosingModal) return;
    const activeStatuses = ['self-rating', 'supervisor-rating', 'under-review', 'evaluator2-review', 'evaluator3-review', 'deliberation'];
    const isActivelyEditing = activeStatuses.includes(selectedPEStatus);
    const shouldFlushDraftOnClose = ['supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'deliberation'].includes(selectedPEStatus);

    // For supervisor-rating, evaluator review states, and deliberation overrides, flush pending save before closing
    if (shouldFlushDraftOnClose) {
      // Show a loading state on the close button while the draft is flushed
      setIsClosingModal(true);
      if (selectedPEStatus === 'deliberation') {
        const success = await deliberationPanelRef.current?.flushDraft?.();
        if (success) {
          setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
        } else if (isFormDirty) {
          setToast({ message: 'Closed without saving your last changes.', type: 'warning' });
        }
        setIsClosingModal(false);
        setShowDetailModal(false);
        return;
      }
      if (selectedPEStatus === 'evaluator2-review') {
        const success = await evaluator2PanelRef.current?.flushDraft?.();
        if (success === true) {
          setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
        } else if (isFormDirty) {
          setToast({ message: 'Closed without saving your last changes.', type: 'warning' });
        }
        setIsClosingModal(false);
        setShowDetailModal(false);
        return;
      }
      if (selectedPEStatus === 'evaluator3-review') {
        const success = await evaluator3PanelRef.current?.flushDraft?.();
        if (success === true) {
          setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
        } else if (isFormDirty) {
          setToast({ message: 'Closed without saving your last changes.', type: 'warning' });
        }
        setIsClosingModal(false);
        setShowDetailModal(false);
        return;
      }
      // Cancel pending debounce timer
      if (debouncedSaveRef.current?.cancel) {
        debouncedSaveRef.current.cancel();
      }

      // If there are unsaved changes, flush immediately before closing
      if (isFormDirty) {
        const formType = 'supervisor-rating';
        const data = { scores: scoreForm, factorComments: supervisorComments, sections };

        // Show saving state if this might take time
        const savingTimeout = setTimeout(() => {
          if (autoSaveStatus !== 'saved') {
            setAutoSaveStatus('saving');
          }
        }, 300);

        // Save immediately (not debounced)
        const success = await immediateSave(formType, data);
        clearTimeout(savingTimeout);

        if (!success) {
          // Immediate save failed - show warning and still close
          setToast({ message: 'Closed without saving your last changes.', type: 'warning' });
        } else {
          // Immediate save succeeded - show success message
          setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
        }
      } else if (autoSaveStatus === 'saved' && lastAutoSaveAt) {
        // No new changes, but previous save exists
        setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
      }
      // If not dirty and no saved state, close silently

      setIsClosingModal(false);
      setShowDetailModal(false);
      return;
    }

    setShowDetailModal(false);
  };

  const fetchAllEmployees = async () => {
    try {
      setAllEmployeesLoading(true);
      const rows = await fetchEmployeeDirectory(api);
      setAllEmployees(rows);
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

  const fetchNeedsCreate = async () => {
    try {
      setNeedsCreateLoading(true);
      const res = await api.get('/performance/needs-create');
      const data = res.data?.data || {};
      setNeedsCreateItems(Array.isArray(data.items) ? data.items : []);
      setNeedsCreateSummary(data.summary || {
        total: 0,
        byClassification: {
          Probationary: 0,
          Contractual: 0,
          'Fixed Term': 0,
          Regular: 0,
        },
      });
    } catch {
      setNeedsCreateItems([]);
      setNeedsCreateSummary({
        total: 0,
        byClassification: {
          Probationary: 0,
          Contractual: 0,
          'Fixed Term': 0,
          Regular: 0,
        },
      });
    } finally {
      setNeedsCreateLoading(false);
    }
  };

  const openCreateModalForNeed = (need, employeeOverride = null) => {
    const employeeId = need?.employeeId || employeeOverride?._id || '';
    if (!employeeId) return;

    const nextType = need?.nextEvaluationType || need?.evaluationType;
    setCreateForm((prev) => ({
      ...prev,
      employeeId,
      evaluator1Id: '',
      evaluator2Id: '',
      evaluator3Id: '',
      evaluatorCount: 1,
      evaluationType: nextType || prev.evaluationType,
      periodFrom: need?.periodFrom ? formatDateForInput(new Date(need.periodFrom)) : prev.periodFrom,
      periodTo: need?.periodTo ? formatDateForInput(new Date(need.periodTo)) : prev.periodTo,
    }));
    setShowCreateModal(true);
  };

  const handlePasswordVerify = async () => {
    try {
      setVerifyingPassword(true);
      await api.post('/auth/verify-password', { password: passwordInput });
      
      // Password verified, show evaluator selection
      setReassignModal({ show: true, passwordVerified: true });
      setPasswordInput('');
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Password verification failed',
        type: 'error',
      });
    } finally {
      setVerifyingPassword(false);
    }
  };

  const handleSaveReassignment = async () => {
    try {
      setSavingReassignment(true);

      // Validation: Evaluator 3 requires Evaluator 2
      if (evaluator3Draft && evaluator3Draft !== 'none' && evaluator3Draft !== '' && (!evaluator2Draft || evaluator2Draft === 'none' || evaluator2Draft === '')) {
        setToast({
          message: 'Evaluator 2 must be assigned before assigning Evaluator 3',
          type: 'error',
        });
        setSavingReassignment(false);
        return;
      }

      // Save all evaluator changes
      const updates = [];
      const e1Current = String(selectedPE.evaluator1Id?._id || selectedPE.evaluator1Id || selectedPE.evaluatorId?._id || selectedPE.evaluatorId || '');
      const e2Current = String(selectedPE.evaluator2Id?._id || selectedPE.evaluator2Id || '');
      const e3Current = String(selectedPE.evaluator3Id?._id || selectedPE.evaluator3Id || '');

      // Handle Evaluator 1 (required, but can be cleared to none)
      if (evaluator1Draft !== e1Current) {
        updates.push(api.patch(`/performance/${selectedPE._id}/evaluator1`, { evaluator1Id: evaluator1Draft }));
      }
      // Handle Evaluator 2 (optional, can be set to none)
      if (evaluator2Draft !== e2Current) {
        updates.push(api.patch(`/performance/${selectedPE._id}/evaluator2`, { evaluator2Id: evaluator2Draft }));
      }
      // Handle Evaluator 3 (optional, can be set to none)
      if (evaluator3Draft !== e3Current) {
        updates.push(api.patch(`/performance/${selectedPE._id}/evaluator3`, { evaluator3Id: evaluator3Draft }));
      }

      await Promise.all(updates);
      
      const updated = await api.get(`/performance/${selectedPE._id}`);
      syncPerformanceEvaluation(updated.data?.data || {});
      setScoreForm({});
      setSupervisorComments({});
      setSections({
        strengths: '',
        progress: '',
        mistakes: '',
        corrections: '',
        overallComment: '',
      });
      
      setReassignModal({ show: false, passwordVerified: false });
      setToast({
        message: 'Evaluators reassigned successfully',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to reassign evaluators',
        type: 'error',
      });
    } finally {
      setSavingReassignment(false);
    }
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

    setAllPes((prev) => prev.map((row) => (
      row._id === updatedPE._id
        ? { ...row, ...updatedPE }
        : row
    )));
  };

  const fetchPEs = async () => {
    const isInitialLoad = !hasLoadedPEsRef.current;
    try {
      if (isInitialLoad) setLoading(true);
      else setRefreshingPEs(true);
      const res = await api.get('/performance', {
        params: {
          status: statusFilter || undefined,
          evaluationType: typeFilter || undefined,
          department: peDepartment || undefined,
          countryOfEmployment: peCountry || undefined,
          page,
          limit: 20,
        },
      });
      const rows = res.data?.evaluations ?? [];
      setPes(rows);

      // Fetch all PEs for stats and search (without pagination)
      try {
        const allRes = await api.get('/performance', {
          params: {
            status: statusFilter || undefined,
            evaluationType: typeFilter || undefined,
            department: peDepartment || undefined,
            countryOfEmployment: peCountry || undefined,
            limit: 10000, // Get all records
          },
        });
        const allRows = allRes.data?.evaluations ?? [];
        setAllPes(allRows);
      } catch (allErr) {
        console.error('Failed to fetch all PEs for stats:', allErr);
        setAllPes(rows); // Fallback to current page data
      }

      // Update selectedPE if it's in the refreshed list
      if (selectedPE?._id) {
        const fresh = rows.find((row) => row._id === selectedPE._id);
        if (fresh) {
          setSelectedPE(fresh);
        }
      }

      const apiPagination = res.data?.pagination ?? res.data?.data?.pagination ?? null;
      if (apiPagination) {
        setPagination(apiPagination);
      } else {
        const total = Array.isArray(rows) ? rows.length : 0;
        setPagination({
          page,
          limit: 20,
          total,
          totalPages: Math.max(1, Math.ceil(total / 20)),
          hasPrevPage: page > 1,
          hasNextPage: page < Math.max(1, Math.ceil(total / 20)),
        });
      }
    } catch (err) {
      setToast({
        message: 'Failed to load performance evaluations',
        type: 'error',
      });
      setPes([]);
      setAllPes([]);
    } finally {
      hasLoadedPEsRef.current = true;
      if (isInitialLoad) setLoading(false);
      else setRefreshingPEs(false);
    }
  };

  const fetchEmployees = async () => {
    try {
      const rows = await fetchEmployeeDirectory(api);
      setEmployees(rows);
    } catch {
      setEmployees([]);
    }
  };

  const fetchEvaluators = async () => {
    try {
      const res = await api.get('/evaluators')
      setEvaluators(res.data ?? [])
    } catch {
      setEvaluators([])
    }

    try {
      const res = await api.get('/admins/evaluators?role=evaluator2')
      setEvaluators2And3(res.data ?? [])
    } catch {
      setEvaluators2And3([])
    }
  };

  useEffect(() => {
    fetchPEs();
  }, [page, statusFilter, typeFilter, peDepartment, peCountry]);

  useEffect(() => {
    fetchEmployees();
  }, []);

  useEffect(() => {
    fetchEvaluators();
  }, []);

  useEffect(() => {
    if (!isHRAdmin) return;
    fetchNeedsCreate();
  }, [isHRAdmin]);

  useEffect(() => {
    if (!showCreateModal) return;
    fetchEmployees();
    fetchEvaluators();
  }, [showCreateModal]);

  useEffect(() => {
    if (activeTab !== 'employees') return;
    fetchAllEmployees();
  }, [activeTab]);

  useEffect(() => {
    setAllEmployeesPage(1);
  }, [filterNeedsPE]);

  useEffect(() => {
    if (activeTab !== 'employees') {
      setFilterNeedsPE(false);
    }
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

      // Check if any evaluator slots are empty based on evaluator count
      const evaluatorIds = [
        createForm.evaluator1Id,
        createForm.evaluator2Id,
        createForm.evaluator3Id,
      ].filter(Boolean);
      
      const expectedCount = createForm.evaluatorCount;
      const actualCount = evaluatorIds.length;
      
      if (actualCount === 0) {
        setToast({
          message: 'At least one evaluator is required. Please assign evaluators in the Evaluator Assignments page.',
          type: 'error',
        });
        return;
      }
      
      // Validate that slots are filled in order (slot1 must be filled before slot2, etc.)
      if (!createForm.evaluator1Id) {
        setToast({
          message: 'Evaluator 1 (Slot 1) is required. Please assign an evaluator in the Evaluator Assignments page.',
          type: 'error',
        });
        return;
      }

      if (createForm.evaluatorCount >= 2 && !createForm.evaluator2Id) {
        setToast({
          message: 'Evaluator 2 (Slot 2) is required when evaluator count is 2 or 3.',
          type: 'error',
        });
        return;
      }

      if (createForm.evaluatorCount === 3 && !createForm.evaluator3Id) {
        setToast({
          message: 'Evaluator 3 (Slot 3) is required when evaluator count is 3.',
          type: 'error',
        });
        return;
      }

      // Validate that employee is not evaluating themselves
      if (evaluatorIds.includes(createForm.employeeId)) {
        setToast({
          message: 'An employee cannot evaluate themselves. Please select different evaluators.',
          type: 'error',
        });
        return;
      }

      // Validate that all evaluator IDs are distinct (no duplicates)
      const uniqueEvaluatorIds = new Set(evaluatorIds);
      if (uniqueEvaluatorIds.size !== evaluatorIds.length) {
        setToast({
          message: 'Each evaluator must be unique. Please remove duplicate evaluators.',
          type: 'error',
        });
        return;
      }

      // Validate that all assigned evaluator IDs exist in the evaluators array
      const evaluatorIdSet = new Set(evaluators.map(ev => ev._id));
      const missingEvaluatorIds = evaluatorIds.filter(id => !evaluatorIdSet.has(id));
      if (missingEvaluatorIds.length > 0) {
        setToast({
          message: 'One or more assigned evaluators are invalid or no longer marked as evaluators. Please fix their assignments in Evaluator Assignments page.',
          type: 'error',
        });
        return;
      }

      // Validate that all assigned evaluators are active
      const assignedEvaluators = evaluators.filter(ev => evaluatorIds.includes(ev._id));
      const inactiveEvaluators = assignedEvaluators.filter(ev => !ev.isActive);
      if (inactiveEvaluators.length > 0) {
        const inactiveNames = inactiveEvaluators.map(ev => {
          const firstName = ev.personalInfo?.firstName || ev.personalInfo?.givenName || '';
          const lastName = ev.personalInfo?.lastName || '';
          return `${firstName} ${lastName}`.trim() || ev.email;
        }).join(', ');
        setToast({
          message: `Cannot create PE: The following evaluators are inactive - ${inactiveNames}. Please fix their assignments in Evaluator Assignments page.`,
          type: 'error',
        });
        return;
      }

      // Validate distinct evaluator IDs
      const uniqueIds = new Set(evaluatorIds);
      if (uniqueIds.size !== evaluatorIds.length) {
        setToast({
          message: 'Each evaluator must be different',
          type: 'error',
        });
        return;
      }

      // Build submission payload
      const submitPayload = {
        ...createForm,
        evaluatorCount: createForm.evaluatorCount,
      };

      setSubmitting(true);
      await api.post('/performance', submitPayload);
      setToast({
        message: 'Performance evaluation created successfully',
        type: 'success',
      });
      setShowCreateModal(false);
      setCreateForm({
        employeeId: '',
        evaluator1Id: '',
        evaluator2Id: '',
        evaluator3Id: '',
        evaluatorCount: 1,
        evaluationType: '1st-month',
        periodFrom: '',
        periodTo: '',
      });
      await fetchPEs();
      await fetchNeedsCreate();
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

  const handleStartDeliberation = async () => {
    try {
      await api.post(`/performance/${selectedPE._id}/start-deliberation`);
      setToast({
        message: 'Deliberation started successfully',
        type: 'success',
      });
      // Refresh the PE to get the updated status
      const peRes = await api.get(`/performance/${selectedPE._id}`);
      const fresh = peRes.data?.data ?? peRes.data;
      setSelectedPE(fresh);
      setPes((prev) => prev.map((row) =>
        row._id === fresh._id ? fresh : row
      ));
      setAllPes((prev) => prev.map((row) =>
        row._id === fresh._id ? fresh : row
      ));
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.error || 'Failed to start deliberation';
      setToast({
        message: errMsg,
        type: 'error',
      });
    }
  };

  const handleDeletePE = async () => {
    try {
      setDeletingPE(true);
      await api.delete(`/performance/${deleteConfirm._id}`);
      setToast({
        message: 'Performance evaluation deleted successfully',
        type: 'success',
      });
      setDeleteConfirm(null);
      setDeletePasswordVerified(false);
      setPasswordInput('');
      setSelectedPE(null);
      setShowDetailModal(false);
      await fetchPEs();
      await fetchNeedsCreate();
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.error || 'Failed to delete performance evaluation';
      setToast({
        message: errMsg,
        type: 'error',
      });
    } finally {
      setDeletingPE(false);
    }
  };

  const handleDeletePasswordVerify = async () => {
    try {
      setVerifyingPassword(true);
      await api.post('/auth/verify-password', { password: passwordInput });

      // Password verified, show delete confirmation
      setDeletePasswordVerified(true);
      setPasswordInput('');
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Password verification failed',
        type: 'error',
      });
    } finally {
      setVerifyingPassword(false);
    }
  };

  const handleBulkStartDeliberation = async () => {
    setBulkDeliberationCountry('');
    setReviewedBulkDeliberationCountry('');
    setBulkDeliberationBlockers([]);
    setBulkDeliberationBlockerMessage('');
    setShowBulkDeliberationCountryPicker(true);
  };

  const handleCheckBulkDeliberationCountry = async () => {
    const selectedCountry = normalizeBulkDeliberationCountry(bulkDeliberationCountry);
    if (!selectedCountry) {
      setToast({ message: 'Choose a country of employment before reviewing evaluations.', type: 'error' });
      return;
    }
    setBulkDeliberationCountry(selectedCountry);

    try {
      setCheckingBulkDeliberation(true);
      const res = await api.get('/performance/bulk-deliberation-count', {
        params: { countryOfEmployment: selectedCountry },
      });
      const result = res.data?.data ?? res.data;
      setBulkDeliberationBlockers([]);
      setBulkDeliberationBlockerMessage('');
      
      if (result.count === 0) {
        setToast({
          message: result.reason || `No eligible evaluations found for ${selectedCountry}. All ratings and HR review must be complete first.`,
          type: 'error',
        });
        return;
      }
      
      setEligiblePECount(result.count);
      setReviewedBulkDeliberationCountry(selectedCountry);
      setShowBulkDeliberationCountryPicker(false);
      setConfirmBulkDeliberation(true);
    } catch (err) {
      const errMsg = err?.response?.data?.error || err?.response?.data?.message || 'Failed to check eligible PEs for deliberation';
      const blockingEvaluations = err?.response?.data?.details?.blockingEvaluations;
      if (Array.isArray(blockingEvaluations) && blockingEvaluations.length) {
        setBulkDeliberationBlockers(blockingEvaluations);
        setBulkDeliberationBlockerMessage(errMsg);
      } else {
        setToast({ message: errMsg, type: 'error' });
      }
    } finally {
      setCheckingBulkDeliberation(false);
    }
  };

  const handleConfirmBulkDeliberation = async () => {
    const selectedCountry = normalizeBulkDeliberationCountry(reviewedBulkDeliberationCountry);
    if (!selectedCountry) {
      setConfirmBulkDeliberation(false);
      setShowBulkDeliberationCountryPicker(true);
      setToast({ message: 'Choose a country of employment before continuing.', type: 'error' });
      return;
    }
    setConfirmBulkDeliberation(false);

    try {
      const res = await api.post('/performance/bulk-start-deliberation', {
        countryOfEmployment: selectedCountry,
      });
      const result = res.data?.data ?? res.data;
      setToast({
        message: `Deliberation started for ${result.count} ${selectedCountry} performance evaluation(s)`,
        type: 'success',
      });
      // Refresh the PE list
      fetchPEs();
    } catch (err) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.error || 'Failed to start bulk deliberation';
      setToast({
        message: errMsg,
        type: 'error',
      });
    }
  };

  const handleSubmitSupervisorRating = async ({
    closeModal = true,
    successMessage = 'Supervisor rating submitted successfully',
  } = {}) => {
    try {
      const missingSupervisorScoreKey = visibleSupervisorFactors.find((key) => {
        if (!canEditFactor(key)) return false;
        return scoreForm?.[key] === '' || scoreForm?.[key] == null;
      });
      if (missingSupervisorScoreKey) {
        const factor = PE_CRITERIA[missingSupervisorScoreKey];
        setToast({
          message: `Rating required for ${factor?.label || 'this factor'}`,
          type: 'error',
        });
        return;
      }

      // Only require comments for factors that the current user can rate
      const missingSupervisorCommentKey = visibleSupervisorFactors.find((key) => {
        if (!canEditFactor(key)) return false;
        return !String(supervisorComments?.[key] ?? '').trim();
      });
      if (missingSupervisorCommentKey) {
        const factor = PE_CRITERIA[missingSupervisorCommentKey];
        setToast({
          message: `Comment required for ${factor?.label || 'this factor'}`,
          type: 'error',
        });
        return;
      }

      if (selectedIsEvaluator) {
        const requiredSectionLabels = {
          strengths: 'Job Strengths and Superior Performance',
          progress: 'Progress Achieved',
          mistakes: 'Areas for Improvement',
          corrections: 'Plan Moving Forward',
          overallComment: "Direct Supervisor's Notes",
        };
        const missingSectionKey = Object.keys(requiredSectionLabels).find(
          (key) => !String(sections?.[key] ?? '').trim()
        );
        if (missingSectionKey) {
          setToast({
            message: `${requiredSectionLabels[missingSectionKey]} is required`,
            type: 'error',
          });
          return;
        }
      }

      const supervisorScores = visibleSupervisorFactors.reduce((acc, key) => {
        if (!canEditFactor(key)) return acc;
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
      setIsFormDirty(false);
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
      const res = await api.patch(`/performance/${selectedPE._id}/deliberation/discussion-done`);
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

  const handleDownloadTemplate = async (type) => {
    try {
      const res = await api.get(`/performance/template/download?type=${type}`, {
        responseType: 'blob',
      });
      const filename = type === 'leadership'
        ? 'PE-Form-Leadership-Template.pdf'
        : 'PE-Form-Regular-Template.pdf';
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to download template',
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
      setAllPes((prev) => prev.map((row) => (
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
    try {
      setSavingRemarks(true);
      await api.patch(`/performance/${selectedPE._id}/remarks`, {
        remarks: remarksDraft,
      });
      // Re-fetch full PE to get populated fields and latest state
      const fresh = await api.get(`/performance/${selectedPE._id}`);
      const updated = fresh.data?.data || {};
      const remarks = updated.remarks ?? remarksDraft;
      setSelectedPE(updated);
      setShowRemarksEditor(false);
      setPes((prev) => prev.map((row) => (
        row._id === selectedPE._id
          ? { ...row, ...updated }
          : row
      )));
      setAllPes((prev) => prev.map((row) => (
        row._id === selectedPE._id
          ? { ...row, ...updated }
          : row
      )));
      setToast({ message: 'Remarks saved successfully', type: 'success' });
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
      await api.patch(`/performance/${selectedPE._id}/remarks`, {
        developmentNotes: developmentNotesDraft,
      });
      const fresh = await api.get(`/performance/${selectedPE._id}`);
      const updated = fresh.data?.data || {};
      setSelectedPE(updated);
      setPes((prev) => prev.map((row) => (
        row._id === selectedPE._id
          ? { ...row, ...updated }
          : row
      )));
      setAllPes((prev) => prev.map((row) => (
        row._id === selectedPE._id
          ? { ...row, ...updated }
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
          acknowledgedAt: selectedPE.acknowledgedAt || selectedPE.deliberationAcknowledgedAt || acknowledgedLog?.createdAt || null,
        });
      } catch {
        setTimelineDates({
          selfRatedAt: selectedPE.selfRatedAt || null,
          supervisorRatedAt: selectedPE.supervisorRatedAt || null,
          acknowledgedAt: selectedPE.acknowledgedAt || selectedPE.deliberationAcknowledgedAt || null,
        });
      }
    };

    loadTimelineDates();
  }, [showDetailModal, selectedPE?._id, selectedPE?.selfRatedAt, selectedPE?.supervisorRatedAt, selectedPE?.acknowledgedAt, selectedPE?.deliberationAcknowledgedAt]);

  const openReminderConfirm = (row, target) => {
    setReminderConfirm({
      evaluationId: row._id,
      target,
      status: row.status,
      hasRemarks: Boolean(String(row.remarks ?? '').trim()),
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
  const selectedEvaluator1Id = selectedPE?.evaluator1Id?._id ?? selectedPE?.evaluator1Id ?? selectedPE?.evaluatorId?._id ?? selectedPE?.evaluatorId ?? '';
  const selectedIsEvaluator = String(selectedEvaluator1Id) === currentUserId;
  const selectedIsEvaluator2 = String(selectedPE?.evaluator2Id?._id ?? selectedPE?.evaluator2Id ?? '') === currentUserId;
  const selectedIsEvaluator3 = String(selectedPE?.evaluator3Id?._id ?? selectedPE?.evaluator3Id ?? '') === currentUserId;
  const showEvaluator2Panel = selectedPEStatus === 'evaluator2-review' && selectedIsEvaluator2;
  const showEvaluator3Panel = selectedPEStatus === 'evaluator3-review' && selectedIsEvaluator3;
  const selectedIsSecondaryEvaluator = selectedIsEvaluator2 || selectedIsEvaluator3;
  const selectedEvaluatorCount = Math.min(
    3,
    Math.max(1, Number(selectedPE?.evaluatorCount) || 1)
  );

  // Status-based column visibility - show columns based on PE status progression
  // Updated for Regular flow: deliberation comes before acknowledged
  const PE_STATUSES_ORDERED = [
    'draft', 'self-rating', 'supervisor-rating',
    'evaluator2-review', 'evaluator3-review',
    'under-review', 'deliberation', 'acknowledged',
    'completed'
  ];
  const currentStatusIndex = PE_STATUSES_ORDERED.indexOf(selectedPEStatus);

  const selectedHasEvaluator2 =
    selectedEvaluatorCount >= 2 &&
    currentStatusIndex > PE_STATUSES_ORDERED.indexOf('evaluator2-review');

  const selectedHasEvaluator3 =
    selectedEvaluatorCount >= 3 &&
    currentStatusIndex > PE_STATUSES_ORDERED.indexOf('evaluator3-review');

  const canRateHrOnly = !selectedIsEvaluator && !selectedIsSecondaryEvaluator && isHRAdmin;
  const hrCrrPending = selectedPE?.scores?.adherenceCRR?.hr == null;
  const crrPending = canRateHrOnly
    && hrCrrPending;

  // Check if all conditions are met for Conduct Deliberation button (Regular/Rank & File employees only)
  const canStartDeliberation = selectedPEStatus === 'under-review'
    && (selectedPE?.classification === 'Regular' || selectedPE?.classification === 'Rank & File')
    && isHRAdmin
    && !hrCrrPending
    && (() => {
      // Check all evaluators have rated based on evaluatorCount
      const evaluatorCount = selectedEvaluatorCount;
      if (evaluatorCount === 1) {
        return selectedPE?.supervisorRatedAt != null;
      } else if (evaluatorCount === 2) {
        return selectedPE?.supervisorRatedAt != null && selectedPE?.evaluator2RatedAt != null;
      } else if (evaluatorCount === 3) {
        return selectedPE?.supervisorRatedAt != null && selectedPE?.evaluator2RatedAt != null && selectedPE?.evaluator3RatedAt != null;
      }
      return false;
    })();

  const isEmployee = user?.role === 'employee';
  const canViewScores = isHRAdmin || selectedIsEvaluator || (isEmployee && ['completed', 'acknowledged'].includes(selectedPEStatus));
  const scoresLocked = Boolean(selectedPE?.scoresLockedAt) || ['completed', 'acknowledged', 'administratively-closed'].includes(selectedPEStatus);
  const crrEditOnly = ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review'].includes(selectedPEStatus) && crrPending && canRateHrOnly;
  // Consolidated visibility and edit rules:
  // - Assigned evaluator: sees all NON-HR factors (editable)
  // - HR/admin (not evaluator): sees ALL factors; HR-only factors are editable, non-HR factors are read-only
  // - crrEditOnly (special under-review): only 'adherenceCRR' is visible/editable
  // - futureOnly factors: visible but always disabled (reserved for next eval period)
  const canEditFactor = (key) => {
    const factor = PE_CRITERIA[key];
    if (!factor) return false; // Skip if factor not found
    if (factor.futureOnly) return false; // futureOnly factors are always disabled
    if (crrEditOnly) return key === 'adherenceCRR' && hrCrrPending;
    if (selectedIsEvaluator) return !factor.hrOnly;
    if (canRateHrOnly) return Boolean(factor.hrOnly) && hrCrrPending;
    return false;
  };

  let visibleSupervisorFactors = [];
  if (crrEditOnly) {
    visibleSupervisorFactors = ['adherenceCRR'];
  } else if (selectedIsEvaluator) {
    visibleSupervisorFactors = selectedPE?.isLeadershipRole ? FACTOR_KEYS.slice() : FACTOR_KEYS.filter(key => key !== 'leadership');
  } else if (canRateHrOnly) {
    visibleSupervisorFactors = selectedPE?.isLeadershipRole ? FACTOR_KEYS.slice() : FACTOR_KEYS.filter(key => key !== 'leadership');
  } else {
    visibleSupervisorFactors = selectedPE?.isLeadershipRole ? FACTOR_KEYS.slice() : FACTOR_KEYS.filter(key => key !== 'leadership');
  }
  const showSupervisorEditor = (selectedIsEvaluator || canRateHrOnly) && (
    ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review'].includes(selectedPEStatus)
    || (selectedPEStatus === 'under-review' && (editingSupervisorRating || crrEditOnly) && !scoresLocked)
  );
  const selectedHasRemarks = Boolean(String(selectedPE?.remarks ?? '').trim());
  const showLockedScores = ['evaluator2-review', 'evaluator3-review', 'under-review', 'completed', 'acknowledged', 'deliberation'].includes(selectedPEStatus);
  const canToggleSupervisorEdit = selectedPEStatus === 'under-review' && !scoresLocked && (
    selectedIsEvaluator
    || (canRateHrOnly && hrCrrPending)
  );
  const schedulerDisplayName = getSchedulerDisplayName(selectedPE?.discussionScheduledBy, user);

  const getEvaluationUrgency = (row) => {
    if (!row) return null;
    const status = String(row.status || '').toLowerCase();
    if (['acknowledged', 'completed', 'regularized'].includes(status)) return null;
    const dueVal = row.dueDate || row.periodTo || row.periodEnd || (row.period && row.period.to) || null;
    if (!dueVal) return null;
    const due = new Date(dueVal);
    if (Number.isNaN(due.getTime())) return null;
    const diffDays = Math.ceil((due.getTime() - new Date().getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays < 0) return 'overdue';
    if (diffDays <= 3) return 'due-soon';
    return null;
  };

  const getDispositionBadgeClass = (disposition) => {
    if (disposition === 'pass' || disposition === 'regularize') return 'bg-green-100 text-green-800';
    if (disposition === 'next-pe') return 'bg-blue-100 text-blue-800';
    if (disposition === 'fail') return 'bg-red-100 text-red-800';
    return 'bg-gray-100 text-gray-700';
  };

  const getStandardLabel = (overallGrade, totalScore, disposition) => {
    // Return grade description instead of PASS/FAIL
    if (disposition === 'fail') return GRADE_DESCRIPTIONS['E'];
    if (disposition === 'pass' || disposition === 'regularize') return GRADE_DESCRIPTIONS[overallGrade] || overallGrade;

    const g = String(overallGrade || '').trim().toUpperCase();
    const score = Number(totalScore) || 0;
    
    // Return description for the grade
    return GRADE_DESCRIPTIONS[g] || g;
  };

  const renderScoreSummaryCards = ({ totalScore, equivalentRank, standard }) => {
    const gradeColor = GRADE_COLORS_8[equivalentRank];

    return (
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 bg-info-bg border border-blue-200 rounded-lg text-center min-h-[80px] flex flex-col justify-center">
          <div className="text-[10px] font-semibold uppercase text-blue-700 mb-1">
            Total Score
          </div>
          <div className="text-[20px] font-bold text-blue-900">
            {totalScore ?? '—'}
          </div>
        </div>

        <div className="p-3 bg-purple-50 border border-purple-200 rounded-lg text-center min-h-[80px] flex flex-col justify-center">
          <div className="text-[10px] font-semibold uppercase text-purple-700 mb-1">
            EQUIVALENT RANK
          </div>
          <div
            className="text-[20px] font-bold px-2 py-0.5 rounded-lg inline-flex justify-center mx-auto"
            style={{
              background: 'transparent',
              color: gradeColor?.text,
            }}
          >
            {equivalentRank || '—'}
          </div>
        </div>

        <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-center min-h-[80px] flex flex-col justify-center">
          <div className="text-[10px] font-semibold uppercase text-green-700 mb-1">
            Standard
          </div>
          <div className="text-[12px] font-bold text-green-900 leading-tight">
            {standard || '—'}
          </div>
        </div>
      </div>
    );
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

  // Header label for Section A: Supervisor Rating for assigned evaluators,
  // HR Review for HR/admins who are not the assigned evaluator.
  const sectionALabel = selectedIsEvaluator
    ? 'Section A — Supervisor Rating'
    : 'Section A — HR Review';
  const isHRSummaryView = canRateHrOnly;

  const needsCreateByEmployeeId = React.useMemo(() => {
    const entries = needsCreateItems.map((item) => [String(item.employeeId), item]);
    return new Map(entries);
  }, [needsCreateItems]);

  const needsCreateUrgentByEmployeeId = React.useMemo(() => {
    return new Set(
      needsCreateItems
        .filter((item) => ['due-soon', 'overdue'].includes(item?.urgency))
        .map((item) => String(item.employeeId))
    );
  }, [needsCreateItems]);

  const needsCreateUrgentItems = React.useMemo(() => (
    needsCreateItems.filter((item) => ['due-soon', 'overdue'].includes(item?.urgency))
  ), [needsCreateItems]);

  const needsCreateUrgentSummary = React.useMemo(() => ({
    total: needsCreateSummary?.actionableTotal ?? needsCreateUrgentItems.length,
    byClassification: needsCreateSummary?.actionableByClassification || needsCreateUrgentItems.reduce((acc, item) => {
      acc[item.classificationLabel] = (acc[item.classificationLabel] || 0) + 1;
      return acc;
    }, {}),
  }), [needsCreateSummary, needsCreateUrgentItems]);

  const needsCreateBreakdown = React.useMemo(() => {
    return Object.entries(
      needsCreateUrgentItems.reduce((acc, item) => {
        const label = item.classificationLabel || item.classification || 'Regular';
        acc[label] = (acc[label] || 0) + 1;
        return acc;
      }, {})
    )
      .filter(([, count]) => count > 0)
      .map(([label, count]) => `${label}: ${count}`)
      .join(' · ');
  }, [needsCreateUrgentItems]);

  const allEmployeesDepartments = Array.from(
    new Set(
      allEmployees
        .map((emp) => emp.department || emp.employmentInfo?.department || '')
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  // Get unique departments from performance evaluations
  const peDepartments = Array.from(
    new Set(
      allPes
        .map((pe) => pe.employeeId?.department || pe.employeeId?.employmentInfo?.department || '')
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const createDepartments = Array.from(
    new Set(
      employees
        .map((emp) => getEmployeeDepartment(emp))
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const filteredCreateEmployees = employees.filter((emp) => {
    const department = getEmployeeDepartment(emp);
    if (createDepartment && department !== createDepartment) return false;
    if (createMode === 'employee') return !isManagerOrSupervisor(emp);
    if (createMode === 'manager-supervisor') return isManagerOrSupervisor(emp);
    return true;
  });

  const filteredCreateEvaluators = (() => {
    const selectedEmployeeId = String(createForm.employeeId || '');
    const evaluatorAdmins = evaluators.filter((ev) => ['admin', 'super-admin'].includes(ev.role));
    const evaluatorsByDepartment = evaluators.filter((ev) => {
      const department = getEmployeeDepartment(ev);
      return ev.role !== 'hr' && (!createDepartment || department === createDepartment);
    });

    if (createMode === 'employee') {
      return employees.filter((emp) => {
        const department = getEmployeeDepartment(emp);
        const id = String(emp._id || emp.id || '');
        return isManagerOrSupervisor(emp)
          && (!createDepartment || department === createDepartment)
          && id !== selectedEmployeeId;
      });
    }

    if (createMode === 'manager-supervisor') {
      const managerEmployees = employees.filter((emp) => {
        const department = getEmployeeDepartment(emp);
        const id = String(emp._id || emp.id || '');
        return isManagerOrSupervisor(emp)
          && (!createDepartment || department === createDepartment)
          && id !== selectedEmployeeId;
      });

      const uniqueEvaluators = [];
      const seenIds = new Set();

      evaluatorAdmins.forEach((ev) => {
        const id = String(ev._id || ev.id || '');
        if (id && !seenIds.has(id) && id !== selectedEmployeeId) {
          seenIds.add(id);
          uniqueEvaluators.push(ev);
        }
      });

      managerEmployees.forEach((emp) => {
        const id = String(emp._id || emp.id || '');
        if (id && !seenIds.has(id)) {
          seenIds.add(id);
          uniqueEvaluators.push(emp);
        }
      });

      return uniqueEvaluators;
    }

    // createMode === 'all' — include both admins and department managers/supervisors
    const managerEmployees = employees.filter((emp) => {
      const department = getEmployeeDepartment(emp);
      const id = String(emp._id || emp.id || '');
      return isManagerOrSupervisor(emp)
        && (!createDepartment || department === createDepartment)
        && id !== selectedEmployeeId;
    });

    const uniqueEvaluators = [];
    const seenIds = new Set();

    evaluatorAdmins.forEach((ev) => {
      const id = String(ev._id || ev.id || '');
      if (id && !seenIds.has(id) && id !== selectedEmployeeId) {
        seenIds.add(id);
        uniqueEvaluators.push(ev);
      }
    });

    managerEmployees.forEach((emp) => {
      const id = String(emp._id || emp.id || '');
      if (id && !seenIds.has(id)) {
        seenIds.add(id);
        uniqueEvaluators.push(emp);
      }
    });

    return uniqueEvaluators;
  })();

  const filteredAllEmployees = allEmployees
    .filter((emp) => {
      const displayName = String(getEmployeeDisplayName(emp) || '').toLowerCase();
      const email = String(emp.email || '').toLowerCase();
      const search = allEmployeesSearch.trim().toLowerCase();
      const department = emp.department || emp.employmentInfo?.department || '';
      const status = String(emp.status || emp.employmentStatus || (emp.isActive ? 'active' : 'inactive') || '').toLowerCase();

      const matchesSearch = !search || displayName.includes(search) || email.includes(search);
      const matchesDepartment = !allEmployeesDepartment || department === allEmployeesDepartment;
      const matchesStatus = !allEmployeesStatus || status === allEmployeesStatus;

      const roleLevel = getPositionLevelForEmployee(emp, emp.positionTitle || emp.employmentInfo?.position);
      const matchesRole = !allEmployeesRole || roleLevel === allEmployeesRole;

      const classification = String(emp.classification || emp.employmentInfo?.classification || '');
      const matchesClassification =
        !allEmployeesClassification
        || (allEmployeesClassification === 'Regular' ? classification === 'Regular' : classification !== 'Regular');

      const matchesNeedsPE = !filterNeedsPE || needsCreateUrgentByEmployeeId.has(String(emp._id));

      return matchesSearch && matchesDepartment && matchesStatus && matchesRole && matchesClassification && matchesNeedsPE;
    })
    .map((emp) => {
      const resolvedHireDate = getEmploymentStartDateValue(emp);
      const resolvedPosition =
        emp.positionTitle ||
        emp.employmentInfo?.position ||
        emp.position ||
        emp.jobTitle ||
        null;

      return {
        ...emp,
        positionTitle: resolvedPosition || emp.positionTitle,
        dateOfEmployment: resolvedHireDate || emp.dateOfEmployment,
      };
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
      key: 'evaluators',
      label: 'Evaluators',
      render: (row) => {
        const evaluator1 = row.evaluator1Id || row.evaluatorId || null;
        return (
          <div className="space-y-1">
            <div className="text-[12px] text-gray-700">
              <span className="font-semibold">E1:</span> {formatEvaluatorDisplay(evaluator1) || '—'}
            </div>
            {row.evaluatorCount >= 2 ? (
              <div className="text-[12px] text-gray-700">
                <span className="font-semibold">E2:</span> {formatEvaluatorDisplay(row.evaluator2Id) || 'Not assigned'}
              </div>
            ) : null}
            {row.evaluatorCount >= 3 ? (
              <div className="text-[12px] text-gray-700">
                <span className="font-semibold">E3:</span> {formatEvaluatorDisplay(row.evaluator3Id) || 'Not assigned'}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'evaluationType',
      label: 'Type',
      render: (row) => formatEvaluationTypeLabel(row.evaluationType),
    },
    {
      key: 'department',
      label: 'Department',
      render: (row) => row.employeeId?.department || row.employeeId?.employmentInfo?.department || '—',
    },
    {
      key: 'roleType',
      label: 'Role',
      render: (row) => {
        const level = getPositionLevelForEmployee(
          row.employeeId,
          row.employeeId?.positionTitle ||
          row.employeeId?.employmentInfo?.position ||
          row.positionTitle ||
          ''
        );
        return (
          <span className={`px-2 py-1 rounded-full text-[11px] font-medium ${
            level === 'Managerial'
              ? 'bg-purple-100 text-purple-700'
              : 'bg-gray-100 text-gray-700'
          }`}>
            {level}
          </span>
        );
      },
    },
    {
      key: 'evaluationTypeLabel',
      label: 'Evaluation Type',
      render: (row) => formatEvaluationTypeLabel(row.evaluationType),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => (
        <div>
          <div className="flex items-center gap-2">
            <StatusBadge status={row.status} size="sm" />
            {(() => {
              const u = getEvaluationUrgency(row);
              if (!u) return null;
              const cls = u === 'overdue' ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-amber-100 text-amber-800 border border-amber-200';
              return (
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${cls}`}>
                  {u === 'overdue' ? 'Overdue' : 'Due Soon'}
                </span>
              );
            })()}
          </div>
          {(() => {
            const note = getAttentionMessage ? getAttentionMessage(row.status, row) : null;
            return note ? <div className={`text-[11px] mt-0.5 ${note.color}`}>{note.text}</div> : null;
          })()}
        </div>
      ),
    },
    {
      key: 'discussion',
      label: 'Discussion',
      render: (row) => {
        if (row.discussionDoneAt) {
          return (
            <div className="flex items-center gap-2">
              <span className="text-gray-700 text-xs">
                {formatDiscussionDate(row.discussionScheduledAt)}
              </span>
              <span className="bg-green-100 text-green-700 text-[10px] px-2 py-0.5 rounded-full font-medium">
                Completed
              </span>
            </div>
          );
        }
        if (row.discussionScheduledAt) {
          return (
            <div className="flex items-center gap-2">
              <span className="text-gray-700 text-xs">
                {formatDiscussionDate(row.discussionScheduledAt)}
              </span>
              <span className="bg-blue-100 text-blue-700 text-[10px] px-2 py-0.5 rounded-full font-medium">
                Scheduled
              </span>
            </div>
          );
        }
        return '—';
      },
    },
    {
      key: 'totalScore',
      label: 'Score',
      render: (row) => {
        const computed = computeManagerTotal(row)
        const display = computed != null ? computed : (row.totalScore != null ? row.totalScore : null)
        const grade = display != null ? computeGrade(display) : (row.overallRating ?? '—')
        return display != null ? (
          <span className="font-medium text-brand-primary">
            {display}
            <span className="text-[11px] text-gray-400 font-normal ml-1">
              ({grade})
            </span>
          </span>
        ) : (
          '—'
        )
      }
    },
    {
      key: 'disposition',
      label: 'Disposition',
      render: (row) => {
        // Only show Pending Deliberation for actual deliberation status AND no disposition set
        if (row.status === 'deliberation' && !row.disposition) {
          return <span className="text-gray-500 text-xs">Pending Deliberation</span>;
        }
        // Show actual disposition value if it exists and is valid
        if (row.disposition && ['pass', 'fail', 'next-pe', 'regularize'].includes(row.disposition)) {
          return (
            <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${getDispositionBadgeClass(row.disposition)}`}>
              {row.disposition}
            </span>
          );
        }
        // Default to dash for all other cases (including evaluator2-review, evaluator3-review, etc.)
        return '—';
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => {
        const openDetail = async () => {
          const loadId = ++detailLoadIdRef.current;
          setSelectedPE(row);
          setFetchingDetail(true);
          setShowDetailModal(true);
          let peData = row;
          try {
            const detailRes = await api.get(`/performance/${row._id}`);
            peData = detailRes.data?.data || row;
          } catch {
            peData = row;
          }

          // Ignore a response from an older click if another PE was opened.
          if (loadId !== detailLoadIdRef.current) return;

          const rowIsEvaluator = String(peData.evaluatorId?._id ?? peData.evaluatorId ?? '') === currentUserId;
          const rowIsHRReviewer = isHRAdmin && !rowIsEvaluator;
          const rowHrCRRPending = peData?.scores?.adherenceCRR?.hr == null;
          setSelectedPE(peData);
          setRemarksDraft(peData?.remarks ?? '');
          setShowRemarksEditor(!String(peData?.remarks ?? '').trim());
          setDevelopmentNotesDraft(peData?.developmentNotes ?? '');
          setEditingSupervisorRating(
            (peData.status === 'supervisor-rating' && rowIsEvaluator)
            || (peData.status === 'under-review' && rowIsHRReviewer && rowHrCRRPending)
            || (peData.status === 'self-rating' && rowIsHRReviewer && rowHrCRRPending)
          );
          const scores = {};
          factors.forEach((f) => {
            const key = f.key;
            const factor = PE_CRITERIA[key];
            if (!factor) return; // Skip if factor not found in PE_CRITERIA
            if (rowIsEvaluator) {
              scores[key] = peData.scores?.[key]?.supervisor ?? '';
            } else if (isHRAdmin && !rowIsEvaluator) {
              // HR reviewers should see HR-saved values for HR-only factors,
              // but see supervisor values for non-HR factors (read-only)
              scores[key] = factor.hrOnly
                ? (peData.scores?.[key]?.hr ?? '')
                : (peData.scores?.[key]?.supervisor ?? '');
            } else {
              scores[key] = peData.scores?.[key]?.supervisor ?? '';
            }
          });
          
          // Only restore drafts while the evaluation is still in the active supervisor review stage.
          // HR reviewers can restore their adherence draft in every stage where the server permits
          // an HR draft save (self-rating through evaluator3-review, and under-review).
          const canRestoreSupervisorDraft =
            (peData.status === 'supervisor-rating' && rowIsEvaluator) ||
            (rowIsHRReviewer && rowHrCRRPending && [
              'self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review'
            ].includes(peData.status));

          // HR re-editing during under-review or self-rating should restore their draft (adherenceCRR)
          // Supervisor during supervisor-rating should restore their draft if not yet submitted
          const shouldNotRestoreForSupervisor = rowIsEvaluator && peData?.supervisorRatedAt;
          
          // HR-only factors (adherenceCRR) are excluded from the supervisor draft check so an
          // adherence-only draft can't masquerade as a supervisor draft (with its restore toast)
          // for the assigned evaluator. HR reviewers keep the full draft, since adherenceCRR is
          // the only factor they can rate in this view.
          const isSupervisorRestore = rowIsEvaluator;
          const supervisorDraftScores = Object.fromEntries(
            Object.entries(peData?.draftSupervisorScores || {}).filter(
              ([key]) => !isSupervisorRestore || !PE_CRITERIA[key]?.hrOnly
            )
          );
          const supervisorDraftComments = Object.fromEntries(
            Object.entries(peData?.draftSupervisorFactorComments || {}).filter(
              ([key]) => !isSupervisorRestore || !PE_CRITERIA[key]?.hrOnly
            )
          );
          const shouldRestore = canRestoreSupervisorDraft && !shouldNotRestoreForSupervisor && hasMeaningfulDraftData(
            supervisorDraftScores,
            supervisorDraftComments,
            peData?.draftSupervisorSections
          ) && shouldRestoreDraft({
            pe: peData,
            formType: 'supervisor-rating',
            draftSavedAt: peData?.draftSupervisorSavedAt,
            // HR reviewers gate on their own submission; the supervisor's submission
            // timestamp must not suppress an older adherence draft HR is still editing.
            finalSavedAt: rowIsHRReviewer ? peData?.hrReviewedAt : peData?.supervisorRatedAt,
          });


          if (shouldRestore) {
            // Restore from draft - merge draft scores with existing scores to preserve HR-only factors
            const draftScores = peData.draftSupervisorScores || {};
            const restoredScores = { ...scores };
            Object.keys(draftScores).forEach(key => {
              if (draftScores[key] !== undefined && draftScores[key] !== null && draftScores[key] !== '') {
                restoredScores[key] = draftScores[key];
              }
            });
            setScoreForm(restoredScores);
            setSections(peData.draftSupervisorSections || {
              strengths: peData.strengths ?? '',
              progress: peData.progress ?? '',
              mistakes: peData.mistakes ?? '',
              corrections: peData.corrections ?? '',
              overallComment: peData.overallComment ?? '',
            });
            setSupervisorComments(peData.draftSupervisorFactorComments || {
              kpi1: peData.supervisorFactorComments?.kpi1 ?? '',
              kpi2: peData.supervisorFactorComments?.kpi2 ?? '',
              teamKpi: peData.supervisorFactorComments?.teamKpi ?? '',
              mvvEmbrace: peData.supervisorFactorComments?.mvvEmbrace ?? '',
              qualityOfWork: peData.supervisorFactorComments?.qualityOfWork ?? '',
              accuracy: peData.supervisorFactorComments?.accuracy ?? '',
              customerSatisfaction: peData.supervisorFactorComments?.customerSatisfaction ?? '',
              humanRelations: peData.supervisorFactorComments?.humanRelations ?? '',
              adherenceCRR: rowIsHRReviewer
                ? (peData.hrFactorComments?.adherenceCRR ?? '')
                : (peData.supervisorFactorComments?.adherenceCRR ?? ''),
              quality: peData.supervisorFactorComments?.quality ?? peData.supervisorFactorComments?.qualityOfWork ?? '',
            });
            setToast({
              message: rowIsHRReviewer
                ? `Restored adherence draft from ${formatDateTime(peData?.draftSupervisorSavedAt)} — not yet submitted`
                : `Restored unsaved draft from ${formatDateTime(peData?.draftSupervisorSavedAt)} — not yet submitted`,
              type: 'info'
            });
          } else {
            // Initialize with existing data only if supervisor has already submitted
            // Otherwise start with empty scores for fresh rating
            if (peData?.supervisorRatedAt) {
              setScoreForm(scores);
            } else {
              setScoreForm({});
            }
            setSections({
              strengths: peData.strengths ?? '',
              progress: peData.progress ?? '',
              mistakes: peData.mistakes ?? '',
              corrections: peData.corrections ?? '',
              overallComment: peData.overallComment ?? '',
            });
            setSupervisorComments({
              kpi1: peData.supervisorFactorComments?.kpi1 ?? '',
              kpi2: peData.supervisorFactorComments?.kpi2 ?? '',
              teamKpi: peData.supervisorFactorComments?.teamKpi ?? '',
              mvvEmbrace: peData.supervisorFactorComments?.mvvEmbrace ?? '',
              qualityOfWork: peData.supervisorFactorComments?.qualityOfWork ?? '',
              accuracy: peData.supervisorFactorComments?.accuracy ?? '',
              customerSatisfaction: peData.supervisorFactorComments?.customerSatisfaction ?? '',
              humanRelations: peData.supervisorFactorComments?.humanRelations ?? '',
              adherenceCRR: rowIsHRReviewer
                ? (peData.hrFactorComments?.adherenceCRR ?? '')
                : (peData.supervisorFactorComments?.adherenceCRR ?? ''),
              quality: peData.supervisorFactorComments?.quality ?? peData.supervisorFactorComments?.qualityOfWork ?? '',
            });
          }

          setDiscussionForm({
            scheduledAt: toDateTimeLocalValue(peData.discussionScheduledAt),
            location: peData.discussionLocation ?? '',
            notes: peData.discussionNotes ?? '',
          });
          setIsFormDirty(false);
          setHasUserInput(false);
          setAutoSaveStatus('idle');
          setLastAutoSaveAt(null);
          setIsClosingModal(false);
          setFetchingDetail(false);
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
                PDF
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
              <img src={emp.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" loading="lazy" />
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
      key: 'neededEvaluation',
      label: 'PE Needed',
      render: (emp) => {
        const need = needsCreateByEmployeeId.get(String(emp._id));
        if (!need) {
          return <span className="text-gray-400 text-[12px]">-</span>;
        }

        const badge = getNeedCreateBadge(need);

        return (
          <div className="flex flex-col gap-0.5">
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border w-fit ${badge.className}`}>
              {badge.label}
            </span>
            <span className="text-[11px] text-gray-400">
              {need.nextEvaluationTypeLabel} · Due by {formatShortDate(need.dueBy)}
            </span>
          </div>
        );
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

  // Filter allPes by department if selected for stats calculation
  const statsSourceData = peDepartment 
    ? allPes.filter((pe) => {
        const empDepartment = pe.employeeId?.department || pe.employeeId?.employmentInfo?.department || '';
        return empDepartment === peDepartment;
      })
    : allPes;

  const totalPE = statsSourceData.length;
  const completedPE = statsSourceData.filter((row) => row.status === 'completed' || row.status === 'acknowledged').length;
  const pendingPE = statsSourceData.filter((row) => ['draft', 'self-rating', 'supervisor-rating', 'under-review', 'deliberation', 'pending', 'in-progress'].includes(row.status)).length;
  const underReviewPE = statsSourceData.filter((row) => row.status === 'under-review').length;
  const passPE = statsSourceData.filter((row) => row.disposition === 'pass').length;
  const attentionItems = statsSourceData.filter((p) => {
    if (['self-rating', 'supervisor-rating', 'under-review', 'deliberation'].includes(p.status)) return true;
    if (p.status === 'completed') {
      // Only include completed PEs that haven't been acknowledged yet
      const isAcknowledged = p.acknowledgedAt || p.deliberationAcknowledgedAt;
      return !isAcknowledged;
    }
    return false;
  });
  const activePathname = typeof window !== 'undefined' ? window.location.pathname : location.pathname;
  const showPEAttentionBanner =
    /^\/admin\/performance(?:\/|$)/.test(activePathname)
    && !/^\/admin\/onboarding(?:\/|$)/.test(activePathname);

  

  return (
    <div className="w-full max-w-none px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Performance Evaluations"
        subtitle="Manage employee performance evaluations"
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => handleDownloadTemplate('regular')}>
              <Download size={14} className="mr-1" /> Regular Template
            </Button>
            <Button variant="secondary" onClick={() => handleDownloadTemplate('leadership')}>
              <Download size={14} className="mr-1" /> Leadership Template
            </Button>
            <Button variant="primary" onClick={() => setShowCreateModal(true)}>
              + New Evaluation
            </Button>
          </div>
        }
      /> 
      {/* eslint-disable-next-line no-constant-condition -- Legacy banner intentionally disabled pending product approval. */}
      {false && showPEAttentionBanner && attentionItems.length > 0 ? (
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
              const message = getAttentionMessage(status, p).text.toLowerCase();
              return `${name} · ${typeLabel} · ${message}`;
            })()
            : 'Review the evaluations below, complete required steps, and send reminders as needed.'}
          </span>
        </div>
      ) : null}

      {/* eslint-disable-next-line no-constant-condition -- Legacy banner intentionally disabled pending product approval. */}
      {false && showPEAttentionBanner && !needsCreateLoading && needsCreateUrgentSummary.total > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-[13px] font-semibold text-amber-900">
                {needsCreateUrgentSummary.total} employee{needsCreateUrgentSummary.total === 1 ? '' : 's'} need a new performance evaluation created
              </p>
              {needsCreateBreakdown ? (
                <p className="mt-1 text-[11px] text-amber-800">
                  {needsCreateBreakdown}
                </p>
              ) : null}
              <p className="hidden mt-1 text-[11px] text-amber-800">
                Probationary: {needsCreateUrgentSummary.byClassification?.Probationary || 0} · Contractual: {needsCreateUrgentSummary.byClassification?.Contractual || 0} · Fixed Term: {needsCreateUrgentSummary.byClassification?.['Fixed Term'] || 0} · Regular: {needsCreateUrgentSummary.byClassification?.Regular || 0}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setActiveTab('employees');
                  setFilterNeedsPE(true);
                }}
              >
                View Needed Employees
              </Button>
            </div>
          </div>
        </div>
      ) : null}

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
              const message = getAttentionMessage(status, p).text.toLowerCase();
              return `${name} · ${typeLabel} · ${message}`;
            })()
            : 'Review the evaluations below, complete required steps, and send reminders as needed.'}
          </span>
        </div>
      ) : null}

      {isHRAdmin && (needsCreateSummary?.actionableTotal || needsCreateUrgentSummary.total) > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <p className="text-[13px] font-semibold text-amber-900 whitespace-nowrap">
              {needsCreateUrgentSummary.total} employee{needsCreateUrgentSummary.total === 1 ? '' : 's'} need{needsCreateUrgentSummary.total === 1 ? 's' : ''} a new Performance Evaluation · {Object.entries(
                needsCreateUrgentSummary.byClassification
              )
                .filter(([, count]) => count > 0)
                .map(([label, count], idx, arr) => (
                  <span key={label} className="inline-flex items-center px-2 py-0.5 rounded border border-amber-300 text-[11px] font-semibold bg-white text-amber-800">
                    {label}: {count}
                  </span>
                ))}
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveTab('employees');
                setFilterNeedsPE(true);
              }}
              className="flex-shrink-0 px-3 py-1 rounded-lg border border-amber-300 bg-white text-[11px] leading-4 font-medium text-amber-800 hover:bg-amber-50 transition-colors whitespace-nowrap"
            >
              View Employees →
            </button>
          </div>
        </div>
      ) : null}

      {['hr', 'super-admin'].includes(user?.role) && <AdministrativeCloseout onChanged={fetchPEs} />}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <StatCard title="Total" value={totalPE} subtitle="All evaluations" valueClassName={getStatValueColor('Total')} isLoading={loading} />
        <StatCard title="Pending" value={pendingPE} subtitle="Awaiting submission" valueClassName={getStatValueColor('Pending')} isLoading={loading} />
        <StatCard title="Under Review" value={underReviewPE} subtitle="Being evaluated" valueClassName={getStatValueColor('Under Review')} isLoading={loading} />
        <StatCard title="Completed" value={completedPE} subtitle="Finished" valueClassName={getStatValueColor('Completed')} isLoading={loading} />
        <StatCard title="Passed" value={passPE} subtitle="Approved" valueClassName={getStatValueColor('Passed')} isLoading={loading} />
      </div>


      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setActiveTab('evaluations');
            setFilterNeedsPE(false);
          }}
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
        compact
        onReset={() => {
          setStatusFilter('');
          setTypeFilter('');
          setPeDepartment('');
          setPeCountry('');
          setPeRole('');
          setPeClassification('');
          setPage(1);
        }}
        onRefresh={() => fetchPEs()}
        isLoading={loading || refreshingPEs}
        leftContent={
          <Button variant="primary" size="sm" className="px-2" onClick={handleBulkStartDeliberation}>
            Start Bulk Deliberation
          </Button>
        }
      >
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-gray-500 flex-shrink-0">Search</span>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="m13 13 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Search employee or evaluator..."
              value={peSearch}
              onChange={(e) => setPeSearch(e.target.value)}
              className="w-48 h-8 pl-9 pr-2 py-1 text-xs border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-gray-500">Status</span>
          <Select
            label=""
            name="peStatus"
            value={statusFilter}
            className="w-[106px] !h-8 !text-xs !px-2 !pr-6"
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'draft', label: 'Draft' },
              { value: 'self-rating', label: 'Self Rating' },
              { value: 'supervisor-rating', label: 'Supervisor Rating' },
              { value: 'evaluator2-review', label: 'Evaluator 2 Review' },
              { value: 'evaluator3-review', label: 'Evaluator 3 Review' },
              { value: 'under-review', label: 'Under Review' },
              { value: 'deliberation', label: 'Deliberation' },
              { value: 'acknowledged', label: 'Acknowledged' },
              { value: 'completed', label: 'Completed' },
              { value: 'administratively-closed', label: 'Administratively Closed' },
            ]}
          />
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-gray-500">Department</span>
          <Select
            label=""
            name="peDepartment"
            value={peDepartment}
            className="w-[138px] !h-8 !text-xs !px-2 !pr-6"
            onChange={(e) => {
              setPeDepartment(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Departments' },
              ...peDepartments.map((d) => ({ value: d, label: d })),
            ]}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-gray-500">Location</span>
          <Select
            label=""
            name="peCountryOfEmployment"
            value={peCountry}
            className="w-[112px] !h-8 !text-xs !px-2 !pr-6"
            onChange={(e) => {
              setPeCountry(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Locations' },
              ...BULK_DELIBERATION_COUNTRIES.map((country) => ({ value: country, label: country })),
            ]}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-gray-500">Role</span>
          <Select
            label=""
            name="peRole"
            value={peRole}
            className="w-[92px] !h-8 !text-xs !px-2 !pr-6"
            onChange={(e) => {
              setPeRole(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Roles' },
              { value: 'Managerial', label: 'Managerial' },
              { value: 'Rank & File', label: 'Rank & File' },
            ]}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-gray-500">Classification</span>
          <Select
            label=""
            name="peClassification"
            value={peClassification}
            className="w-[124px] !h-8 !text-xs !px-2 !pr-6"
            onChange={(e) => {
              setPeClassification(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Classifications' },
              { value: 'Regular', label: 'Regular' },
              { value: 'Non-Regular', label: 'Non-Regular' },
            ]}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-xs text-gray-500">Type</span>
          <Select
            label=""
            name="peType"
            value={typeFilter}
            className="w-[98px] !h-8 !text-xs !px-2 !pr-6"
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All Types' },
              { value: '1st-month', label: '1st Month' },
              { value: '2nd-month', label: '2nd Month' },
              { value: '3rd-month', label: '3rd Month' },
              { value: '4th-month', label: '4th Month' },
              { value: '5th-month', label: '5th Month' },
              { value: '1st-half', label: '1st Half (Jan-Jun)' },
              { value: '2nd-half', label: '2nd Half (Jul-Dec)' },
              { value: 'annual', label: 'Annual' },
            ]}
          />
        </div>
      </FiltersBar>

      {/* Table */}
      <Table columns={columns} data={filteredPes} isLoading={loading} />

      {/* Pagination */}
      <PaginationBar
        pagination={{
          ...(pagination || {}),
          page: pagination?.page || page,
          limit: pagination?.limit || 20,
          total: pagination?.total ?? filteredPes.length,
          totalPages: Math.max(1, pagination?.totalPages || Math.ceil((pagination?.total ?? filteredPes.length) / (pagination?.limit || 20))),
          hasPrevPage: pagination?.hasPrevPage ?? ((pagination?.page || page) > 1),
          hasNextPage: pagination?.hasNextPage ?? ((pagination?.page || page) < Math.max(1, pagination?.totalPages || Math.ceil((pagination?.total ?? filteredPes.length) / (pagination?.limit || 20)))),
        }}
        onPageChange={setPage}
        compact
      />
      </>
      )}

      {activeTab === 'employees' && (
        <>
          <FiltersBar
            onReset={() => {
              setAllEmployeesSearch('');
              setAllEmployeesDepartment('');
              setAllEmployeesStatus('');
              setAllEmployeesRole('');
              setAllEmployeesClassification('');
              setFilterNeedsPE(false);
              setAllEmployeesPage(1);
            }}
            onRefresh={() => fetchAllEmployees()}
            isLoading={allEmployeesLoading}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
              <input
                type="text"
                name="allEmployeesSearch"
                placeholder="Search name or email..."
                value={allEmployeesSearch}
                onChange={(e) => setAllEmployeesSearch(e.target.value)}
                className="w-64 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Department</span>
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

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Status</span>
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

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Role</span>
              <Select
                label=""
                name="allEmpRole"
                value={allEmployeesRole}
                onChange={(e) => {
                  setAllEmployeesRole(e.target.value);
                  setAllEmployeesPage(1);
                }}
                options={[
                  { value: '', label: 'All Roles' },
                  { value: 'Managerial', label: 'Managerial' },
                  { value: 'Rank & File', label: 'Rank & File' },
                ]}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Classification</span>
              <Select
                label=""
                name="allEmpClass"
                value={allEmployeesClassification}
                onChange={(e) => {
                  setAllEmployeesClassification(e.target.value);
                  setAllEmployeesPage(1);
                }}
                options={[
                  { value: '', label: 'All Classifications' },
                  { value: 'Regular', label: 'Regular' },
                  { value: 'Non-Regular', label: 'Non-Regular' },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => setFilterNeedsPE((prev) => !prev)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-md border transition-colors ${
                filterNeedsPE
                  ? 'bg-brand-primary text-white border-brand-primary'
                  : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
              }`}
            >
              {filterNeedsPE ? '✓ Needs PE' : 'Filter Needed PE'}
            </button>
          </FiltersBar>

          <div className="w-full space-y-4">
            <Table
              columns={allEmployeesColumns}
              data={paginatedAllEmployees}
              isLoading={allEmployeesLoading}
              emptyMessage={filterNeedsPE ? 'No employees currently need a new performance evaluation.' : 'No employees found'}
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

            {(() => {
              const need = needsCreateItems.find((n) => String(n.employeeId) === String(employeeDrawer?._id));
              if (!need) return null;
              const badge = getNeedCreateBadge(need);
              return (
                <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border w-fit ${badge.className}`}>
                    {badge.label}
                  </span>
                  <span className="ml-2 font-semibold">Next required PE:</span>{' '}
                  {need.nextEvaluationTypeLabel}
                  <span className="ml-1 text-amber-600">({need.classificationLabel})</span>
                  {need.dueBy ? (
                    <span className="ml-2 text-amber-500">
                      · Due by {new Date(need.dueBy).toLocaleDateString('en-PH')}
                    </span>
                  ) : null}
                </div>
              );
            })()}
            <div className="flex justify-end mb-4">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  const need = needsCreateItems.find((n) => String(n.employeeId) === String(employeeDrawer?._id));
                  const hireDate = employeeDrawer?.dateOfEmployment?.$date ?? employeeDrawer?.dateOfEmployment ?? getEmploymentStartDateValue(employeeDrawer);
                  const allowedTypes = getAllowedEvaluationTypes(employeeDrawer);
                  const firstType = need?.nextEvaluationType ?? allowedTypes[0]?.value ?? '1st-month';
                  setCreateForm((prev) => ({
                    ...prev,
                    employeeId: String(employeeDrawer._id),
                    evaluatorId: '',
                    evaluationType: firstType,
                  }));
                  if (hireDate) autoSetDates(firstType, hireDate);
                  setShowCreateModal(true);
                }}
              >
                {needsCreateByEmployeeId.has(String(employeeDrawer?._id)) ? 'Create Needed Evaluation' : 'Create Evaluation'}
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
                        <div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={row.status} size="sm" />
                            {(() => {
                              const u = getEvaluationUrgency(row);
                              if (!u) return null;
                              const cls = u === 'overdue' ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-amber-100 text-amber-800 border border-amber-200';
                              return (
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${cls}`}>
                                  {u === 'overdue' ? 'Overdue' : 'Due Soon'}
                                </span>
                              );
                            })()}
                          </div>
                          {(() => {
                            const note = getAttentionMessage ? getAttentionMessage(row.status, row) : null;
                            return note ? <div className={`text-[11px] mt-0.5 ${note.color}`}>{note.text}</div> : null;
                          })()}
                        </div>
                        {(row.status === 'completed' || row.status === 'acknowledged') && row.disposition ? (
                          <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${getDispositionBadgeClass(row.disposition)}`}>{row.disposition}</span>
                        ) : null}
                      </div>
                      {row.acknowledgedAt || row.deliberationAcknowledgedAt ? (
                        <div className="mt-1 text-[11px] text-gray-500">
                          Acknowledged on {new Date(row.acknowledgedAt || row.deliberationAcknowledgedAt).toLocaleDateString('en-PH')}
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
        closeOnBackdropClick={false}
        title="Create Performance Evaluation"
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
                Department
              </label>
              <select
                value={createDepartment}
                onChange={(e) => {
                  setCreateDepartment(e.target.value);
                  setCreateForm((prev) => ({
                    ...prev,
                    employeeId: '',
                    evaluatorId: '',
                  }));
                }}
                className="w-full h-[40px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
              >
                <option value="">All Departments</option>
                {createDepartments.map((department) => (
                  <option key={department} value={department}>
                    {department}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
                Role Mode
              </label>
              <div className="mt-2 grid gap-2">
                {[
                  { value: 'all', label: 'All' },
                  { value: 'employee', label: 'Employee' },
                  { value: 'manager-supervisor', label: 'Manager or Supervisor' },
                ].map((option) => {
                  const selected = createMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        setCreateMode(option.value);
                        setCreateForm((prev) => ({
                          ...prev,
                          employeeId: '',
                          evaluatorId: '',
                        }));
                      }}
                      className={`w-full rounded-md border px-3 py-3 text-left text-[13px] transition ${selected ? 'border-brand-primary bg-brand-primary/10 text-brand-primary shadow-sm' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'}`}
                      aria-pressed={selected}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
              Employee
            </label>
            <select
              value={createForm.employeeId}
              onChange={async (e) => {
                const employeeId = e.target.value;
                const selectedEmployee = allEmployees.find((emp) => emp._id === employeeId) || employees.find((emp) => emp._id === employeeId);
                const hireDate = getHireDateForEvaluation(selectedEmployee);
                const allowedTypes = getAllowedEvaluationTypes(selectedEmployee);
                const firstType = allowedTypes[0]?.value ?? '1st-month';
                
                // Auto-populate evaluators from employee's assignment
                let evaluator1Id = '';
                let evaluator2Id = '';
                let evaluator3Id = '';
                let evaluatorCount = 1;
                
                if (selectedEmployee?.evaluatorAssignment) {
                  const assignment = selectedEmployee.evaluatorAssignment;
                  // Create a map of active evaluators
                  const activeEvaluatorMap = new Map(evaluators.map(ev => [ev._id, ev]));
                  
                  // Only auto-populate if the evaluator is in the evaluator pool AND active
                  if (assignment.slot1 && activeEvaluatorMap.has(assignment.slot1)) {
                    const evaluator = activeEvaluatorMap.get(assignment.slot1);
                    if (evaluator.isActive) {
                      evaluator1Id = assignment.slot1;
                    }
                  }
                  if (assignment.slot2 && activeEvaluatorMap.has(assignment.slot2)) {
                    const evaluator = activeEvaluatorMap.get(assignment.slot2);
                    if (evaluator.isActive) {
                      evaluator2Id = assignment.slot2;
                    }
                  }
                  if (assignment.slot3 && activeEvaluatorMap.has(assignment.slot3)) {
                    const evaluator = activeEvaluatorMap.get(assignment.slot3);
                    if (evaluator.isActive) {
                      evaluator3Id = assignment.slot3;
                    }
                  }
                  
                  // Count non-null slots
                  const filledSlots = [evaluator1Id, evaluator2Id, evaluator3Id].filter(Boolean).length;
                  evaluatorCount = filledSlots > 0 ? filledSlots : 1;
                  
                  // Respect the current evaluator count setting if user manually changed it
                  // Only auto-set count if it's the initial selection (count is still 1 but slots are filled)
                  if (createForm.evaluatorCount !== 1 && filledSlots >= createForm.evaluatorCount) {
                    evaluatorCount = createForm.evaluatorCount;
                    // Clear slots beyond the selected count
                    if (evaluatorCount < 3) evaluator3Id = '';
                    if (evaluatorCount < 2) evaluator2Id = '';
                  }
                }
                
                setCreateForm((prev) => ({ 
                  ...prev, 
                  employeeId, 
                  evaluationType: firstType,
                  evaluator1Id,
                  evaluator2Id,
                  evaluator3Id,
                  evaluatorCount
                }));
                if (hireDate) autoSetDates(firstType, hireDate);
              }}
              className="w-full h-[40px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
            >
              <option value="">Select employee</option>
              {[...filteredCreateEmployees].sort((a, b) => {
                const getDisplayName = (emp) => {
                  const firstName = (emp.personalInfo?.firstName || emp.personalInfo?.givenName || '').trim();
                  const lastName = (emp.personalInfo?.lastName || '').trim();
                  const removeEmail = (text) => text.split(/\s+/).filter(w => !w.includes('@')).join(' ').trim();
                  const cleanFirstName = removeEmail(firstName);
                  const cleanLastName = removeEmail(lastName);
                  return [cleanFirstName, cleanLastName].filter(Boolean).join(' ').trim().toLowerCase();
                };
                return getDisplayName(a).localeCompare(getDisplayName(b));
              }).map((emp) => (
                <option key={emp._id} value={emp._id}>
                  {(() => {
                    const firstName = (emp.personalInfo?.firstName || emp.personalInfo?.givenName || '').trim();
                    const lastName = (emp.personalInfo?.lastName || '').trim();
                    const removeEmail = (text) => text.split(/\s+/).filter(w => !w.includes('@')).join(' ').trim();
                    const cleanFirstName = removeEmail(firstName);
                    const cleanLastName = removeEmail(lastName);
                    const displayName = [cleanFirstName, cleanLastName].filter(Boolean).join(' ').trim();
                    const baseName = displayName || 'Unknown Employee';
                    return resolveLeadershipKPI(emp) ? `${baseName} (Managerial)` : baseName;
                  })()}
                </option>
              ))}
            </select>
            {(() => {
              const selectedEmployee = allEmployees.find((emp) => emp._id === createForm.employeeId) || employees.find((emp) => emp._id === createForm.employeeId);
              if (resolveLeadershipKPI(selectedEmployee)) {
                return (
                  <div className="mt-2 rounded-md border border-purple-200 bg-purple-50 px-3 py-2 text-[12px] text-purple-700">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">Managerial Role:</span>
                      <span>This evaluation will include Leadership KPI (20 points) and use Individual KPI 1 (10 points) instead of KPI 1-3.</span>
                    </div>
                  </div>
                );
              }
              return null;
            })()}
            {!onboardingGate.allowed && createForm.employeeId ? (
              <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-700">
                {onboardingGate.message || 'Employee is not eligible for evaluation yet due to onboarding gate requirements.'}
              </div>
            ) : null}
          </div>

          <div>
            <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
              Evaluator Count
            </label>
            <div className="mt-2 grid gap-2">
              {[1, 2, 3].map((count) => {
                const selected = createForm.evaluatorCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      setCreateForm((prev) => ({
                        ...prev,
                        evaluatorCount: count,
                        evaluator2Id: count >= 2 ? prev.evaluator2Id : '',
                        evaluator3Id: count >= 3 ? prev.evaluator3Id : '',
                      }));
                    }}
                    className={`w-full rounded-md border px-3 py-3 text-left text-[13px] transition ${selected ? 'border-brand-primary bg-brand-primary/10 text-brand-primary shadow-sm' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'}`}
                    aria-pressed={selected}
                  >
                    {count} Evaluator{count > 1 ? 's' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Evaluator validation error */}
          {(() => {
            const evaluatorIds = [
              createForm.evaluator1Id,
              createForm.evaluator2Id,
              createForm.evaluator3Id,
            ].filter(Boolean);
            const uniqueIds = new Set(evaluatorIds);
            const hasDuplicate = uniqueIds.size !== evaluatorIds.length;
            return hasDuplicate ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
                Each evaluator must be different
              </div>
            ) : null;
          })()}

          {/* Evaluator 1 - always visible */}
          <EvaluatorDropdown
            value={createForm.evaluator1Id}
            onChange={(id) => setCreateForm((prev) => ({ ...prev, evaluator1Id: id }))}
            evaluators={evaluators.filter((ev) => {
              // Exclude inactive evaluators
              if (!ev.isActive) return false;
              
              // Include all evaluators from the evaluator pool (isEvaluator flag)
              // Fall back to position-based filtering for backward compatibility
              const isEvaluatorPool = ev.isEvaluator === true;
              const position = String(ev.positionTitle || ev.employmentInfo?.positionTitle || ev.employmentInfo?.position || ev.personalInfo?.positionTitle || ev.personalInfo?.position || '').toLowerCase();
              
              // If in evaluator pool, include them regardless of position or department
              if (isEvaluatorPool) return true;
              
              // Otherwise, use position-based filtering (manager, supervisor, president, vice president, or chief)
              const isEligible = /manager|supervisor|president|vice president|chief/.test(position);
              if (!isEligible) return false;
              // Respect department filter when set (only for non-evaluator-pool members)
              const dept = ev.department || ev.employmentInfo?.department || ev.personalInfo?.department || '';
              if (createDepartment && String(dept) !== String(createDepartment)) return false;
              return true;
            })}
            disabledIds={[createForm.evaluator2Id, createForm.evaluator3Id].filter(Boolean)}
            placeholder="Select Evaluator 1"
            label="Evaluator 1"
            isLoading={false}
            error={null}
          />

          {/* Evaluator 2 (Manager) - visible when count >= 2 */}
            {createForm.evaluatorCount >= 2 && (
            <EvaluatorDropdown
              value={createForm.evaluator2Id}
              onChange={(id) => setCreateForm((prev) => ({ ...prev, evaluator2Id: id }))}
                evaluators={evaluators.filter((ev) => {
                  // Exclude inactive evaluators
                  if (!ev.isActive) return false;
                  
                  // Include all evaluators from the evaluator pool (isEvaluator flag)
                  const isEvaluatorPool = ev.isEvaluator === true;
                  
                  // If in evaluator pool, include them regardless of position, department, or mode
                  if (isEvaluatorPool) return true;
                  
                  // Otherwise, use position-based filtering (managers, presidents, vice presidents, chiefs, or admins)
                  const role = (String(ev.role || '')).toLowerCase();
                  const position = String(ev.positionTitle || ev.employmentInfo?.positionTitle || ev.employmentInfo?.position || ev.personalInfo?.positionTitle || ev.personalInfo?.position || '').toLowerCase();
                  const isManager = /manager|president|vice president|chief/.test(position) || ['admin', 'super-admin'].includes(role);
                  if (!isManager) return false;
                  if (createMode === 'employee' && isManager) return false;
                  if (createMode === 'manager-supervisor' && !isManager) return false;
                  // Department match when set (only for non-evaluator-pool members)
                  const dept = ev.department || ev.employmentInfo?.department || ev.personalInfo?.department || '';
                  if (createDepartment && String(dept) !== String(createDepartment)) return false;
                  return true;
                })}
              disabledIds={[createForm.evaluator1Id, createForm.evaluator3Id].filter(Boolean)}
              placeholder="Select Evaluator 2"
                label="Evaluator 2"
              isLoading={false}
              error={null}
            />
          )}

          {/* Evaluator 3 - visible when count === 3 */}
          {createForm.evaluatorCount === 3 && (
            <EvaluatorDropdown
              value={createForm.evaluator3Id}
              onChange={(id) => setCreateForm((prev) => ({ ...prev, evaluator3Id: id }))}
              evaluators={evaluators.filter((ev) => {
                // Exclude inactive evaluators
                if (!ev.isActive) return false;
                
                // Include all evaluators from the evaluator pool (isEvaluator flag)
                // Fall back to position-based filtering for backward compatibility
                const isEvaluatorPool = ev.isEvaluator === true;
                const role = (String(ev.role || '')).toLowerCase();
                const position = String(ev.positionTitle || ev.employmentInfo?.positionTitle || ev.employmentInfo?.position || ev.personalInfo?.positionTitle || ev.personalInfo?.position || '').toLowerCase();
                
                // If in evaluator pool, include them regardless of position or department
                if (isEvaluatorPool) return true;
                
                // Otherwise, use position-based filtering (managers, presidents, vice presidents, chiefs, or admins)
                if (/supervisor/.test(position)) return false;
                const isManager = /manager|president|vice president|chief/.test(position) || ['admin', 'super-admin'].includes(role);
                if (!isManager) return false;
                if (createMode === 'employee' && isManager) return false;
                if (createMode === 'manager-supervisor' && !isManager) return false;
                const dept = ev.department || ev.employmentInfo?.department || ev.personalInfo?.department || '';
                if (createDepartment && String(dept) !== String(createDepartment)) return false;
                return true;
              })}
              disabledIds={[createForm.evaluator1Id, createForm.evaluator2Id].filter(Boolean)}
              placeholder="Select Evaluator 3"
              label="Evaluator 3"
              isLoading={false}
              error={null}
            />
          )}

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
                const hireDate = getHireDateForEvaluation(selectedEmp);
                setCreateForm((prev) => ({ ...prev, evaluationType: newType }));
                const exceptionWindow = newType === '2nd-half' ? getSecondHalfExceptionWindow(selectedEmp) : null;
                if (exceptionWindow) setCreateForm(prev => ({ ...prev, ...exceptionWindow }));
                else if (hireDate) autoSetDates(newType, hireDate);
              }}
              className="w-full h-[40px] mt-1 px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
            >
              {createForm.employeeId ? (() => {
                const selectedEmp = allEmployees.find((emp) => emp._id === createForm.employeeId)
                  || employees.find((emp) => emp._id === createForm.employeeId);
                const classification = selectedEmp?.classification 
                  ?? selectedEmp?.employmentInfo?.classification 
                  ?? 'Regular';
                
                return (
                  <optgroup label={CLASSIFICATION_LABELS[classification] || 'REGULAR / FTE'}>
                    {getAllowedEvaluationTypes(selectedEmp).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })() : (
                <option value="">Select employee first</option>
              )}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
                Period From <span className="text-gray-500 font-normal text-[11px]">(MM/DD/YYYY)</span>
              </label>
              <div className="relative mt-1">
                <input
                  type="date"
                  value={createForm.periodFrom}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, periodFrom: e.target.value })
                  }
                  className="w-full h-[40px] px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                  style={{ color: 'transparent', caretColor: 'transparent' }}
                />
                <span className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] ${createForm.periodFrom ? 'text-gray-900' : 'text-gray-400'}`}>
                  {formatDateForUSDisplay(createForm.periodFrom)}
                </span>
              </div>
            </div>

            <div>
              <label className="text-[12px] font-semibold uppercase tracking-wider text-gray-700">
                Period To <span className="text-gray-500 font-normal text-[11px]">(MM/DD/YYYY)</span>
              </label>
              <div className="relative mt-1">
                <input
                  type="date"
                  value={createForm.periodTo}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, periodTo: e.target.value })
                  }
                  className="w-full h-[40px] px-3 border border-gray-200 rounded-md text-[13px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                  style={{ color: 'transparent', caretColor: 'transparent' }}
                />
                <span className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] ${createForm.periodTo ? 'text-gray-900' : 'text-gray-400'}`}>
                  {formatDateForUSDisplay(createForm.periodTo)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex gap-2 justify-end pt-2">
            <button
              onClick={() => setShowCreateModal(false)}
              className="h-[40px] px-4 border border-gray-200 rounded-md text-[13px] bg-white hover:bg-gray-50"
            >
              Cancel
            </button>
            <Button
              onClick={handleCreatePE}
              isLoading={submitting}
              isDisabled={
                submitting || 
                onboardingGate.loading || 
                !onboardingGate.allowed ||
                (() => {
                  const evaluatorIds = [
                    createForm.evaluator1Id,
                    createForm.evaluator2Id,
                    createForm.evaluator3Id,
                  ].filter(Boolean);
                  const uniqueIds = new Set(evaluatorIds);
                  return uniqueIds.size !== evaluatorIds.length;
                })()
              }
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
        onCloseRequest={handleDetailCloseRequest}
        title={`Performance Evaluation — ${
          getEmployeeDisplayName(selectedPE?.employeeId) ??
          selectedPE?.employeeId?.email ??
          ''
        }`}
        size="3xl"
        bodyClassName=""
        closeOnBackdropClick={false}
        closing={isClosingModal}
        headerRight={
          ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review', 'deliberation'].includes(selectedPE?.status) && !isClosingModal ? (
            // Hidden while closing — the close-button spinner is the single loading indicator
            <>
              {autoSaveStatus === 'saving' && (
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <LoadingSpinner size="sm" />
                  <span>Saving...</span>
                </div>
              )}
              {autoSaveStatus === 'saved' && lastAutoSaveAt && (
                <div className="flex items-center gap-2 text-sm text-green-600">
                  <CheckCircle size={16} />
                  <span>Saved {formatDateTime(lastAutoSaveAt)}</span>
                </div>
              )}
              {autoSaveStatus === 'error' && (
                <div className="flex items-center gap-2 text-sm text-red-500">
                  <AlertCircle size={16} />
                  <span>Save failed</span>
                </div>
              )}
            </>
          ) : null
        }
      >
        {fetchingDetail ? (
          <EvaluationDetailSkeleton />
        ) : selectedPE ? (
          <div className="h-full space-y-6 overflow-y-auto pr-1 text-[14px] leading-relaxed text-gray-700">
            {selectedPEStatus === 'administratively-closed' && <div className="rounded border border-gray-300 bg-gray-50 p-4" role="status">
              <strong>Administratively closed — not employee-acknowledged</strong>
              <p>Ratings and approvals were preserved. This is not a pass/fail or regularization decision.</p>
              <p>{selectedPE.administrativeCloseout?.reason}</p>
              <p>Audit batch: {selectedPE.administrativeCloseout?.batchId}</p>
            </div>}
            {/* ── Compact header strip (SLA visible for monitoring) ── */}
            <EvaluationHeaderStrip
              key={selectedPE?._id}
              steps={buildPESteps(selectedPE)}
              status={selectedPE.status}
              typeLabel={formatEvaluationTypeLabel(selectedPE.evaluationType)}
              periodText={selectedPE.periodFrom && selectedPE.periodTo
                ? `${new Date(selectedPE.periodFrom).toLocaleDateString('en-US')} - ${new Date(selectedPE.periodTo).toLocaleDateString('en-US')}`
                : '—'}
              sla={(() => {
                // Admins/HR can see all SLA stages for monitoring purposes
                let slaStatus = null;
                let slaDueDate = null;
                let slaStartDate = null;
                let remainingHours = null;
                let overdueHours = null;

                const deriveSla = (due, start) => {
                  if (!due || !start) return;
                  const now = new Date();
                  const dueDate = new Date(due);
                  const diffMs = dueDate.getTime() - now.getTime();
                  remainingHours = diffMs > 0 ? diffMs / (60 * 60 * 1000) : null;
                  overdueHours = diffMs <= 0 ? Math.abs(diffMs) / (60 * 60 * 1000) : null;
                };

                if (selectedPE.status === 'self-rating') {
                  slaStatus = selectedPE.slaStatusSelfRating;
                  slaDueDate = selectedPE.slaDueSelfRating;
                  slaStartDate = selectedPE.slaStartSelfRating;
                  deriveSla(slaDueDate, slaStartDate);
                } else if (selectedPE.status === 'supervisor-rating') {
                  slaStatus = selectedPE.slaStatusSupervisorRating;
                  slaDueDate = selectedPE.slaDueSupervisorRating;
                  slaStartDate = selectedPE.slaStartSupervisorRating;
                  deriveSla(slaDueDate, slaStartDate);
                } else if (selectedPE.status === 'evaluator2-review') {
                  slaStatus = selectedPE.slaStatusEvaluator2;
                  slaDueDate = selectedPE.slaDueEvaluator2;
                  slaStartDate = selectedPE.slaStartEvaluator2;
                  deriveSla(slaDueDate, slaStartDate);
                } else if (selectedPE.status === 'evaluator3-review') {
                  slaStatus = selectedPE.slaStatusEvaluator3;
                  slaDueDate = selectedPE.slaDueEvaluator3;
                  slaStartDate = selectedPE.slaStartEvaluator3;
                  deriveSla(slaDueDate, slaStartDate);
                }

                return slaStatus
                  ? { status: slaStatus, dueDate: slaDueDate, remainingHours, overdueHours }
                  : null;
              })()}
            />

            {/* Evaluators Section */}
            <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-[14px] font-semibold text-brand-primary">Assigned Evaluators</h4>
                <div className="flex gap-2">
                  {canManageDiscussion && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const e1Id = selectedPE.evaluator1Id?._id || selectedPE.evaluator1Id || selectedPE.evaluatorId?._id || selectedPE.evaluatorId ? String(selectedPE.evaluator1Id?._id || selectedPE.evaluator1Id || selectedPE.evaluatorId?._id || selectedPE.evaluatorId) : '';
                        const e2Id = selectedPE.evaluator2Id?._id || selectedPE.evaluator2Id ? String(selectedPE.evaluator2Id?._id || selectedPE.evaluator2Id) : '';
                        const e3Id = selectedPE.evaluator3Id?._id || selectedPE.evaluator3Id ? String(selectedPE.evaluator3Id?._id || selectedPE.evaluator3Id) : '';

                        setEvaluator1Draft(e1Id);
                        setEvaluator2Draft(e2Id);
                        setEvaluator3Draft(e3Id);
                        setReassignModal({ show: true, passwordVerified: false });
                      }}
                    >
                      Reassign
                    </Button>
                  )}
                  {canManageDiscussion && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setDeleteConfirm(selectedPE);
                        setDeletePasswordVerified(false);
                        setPasswordInput('');
                      }}
                    >
                      Delete PE
                    </Button>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                {/* Evaluator 1 */}
                <div className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      Evaluator 1
                    </p>
                    <p className="text-[13px] font-medium text-gray-800 mt-0.5">
                      {formatEvaluatorDisplay(selectedPE.evaluator1Id || selectedPE.evaluatorId)}
                    </p>
                  </div>
                </div>

                {/* Evaluator 2 (Manager) */}
                <div className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      Evaluator 2
                    </p>
                    <p className="text-[13px] font-medium text-gray-800 mt-0.5">
                      {formatEvaluatorDisplay(selectedPE.evaluator2Id)}
                    </p>
                  </div>
                </div>

                {/* Evaluator 3 */}
                <div className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      Evaluator 3
                    </p>
                    <p className="text-[13px] font-medium text-gray-800 mt-0.5">
                      {formatEvaluatorDisplay(selectedPE.evaluator3Id)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {canManageDiscussion && !selectedIsEvaluator && ['under-review', 'completed'].includes(selectedPEStatus) ? (
              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[14px] font-semibold text-gray-800">Discussion PDF Export</p>
                    <p className="text-[12px] text-gray-500 mt-1">Generate the discussion-ready evaluation PDF for review and sign-off.</p>
                  </div>
                  <Button
                    size="lg"
                    variant="action-blue"
                    leftIcon={<Download size={14} />}
                    onClick={() => handleDownloadPDF(selectedPE._id)}
                  >
                    Export PDF for Discussion
                  </Button>
                </div>
              </div>
            ) : null}


            {(selectedPEStatus === 'acknowledged' || (selectedPEStatus === 'under-review' && selectedPE.discussionDoneAt)) && !selectedPE.acknowledgedAt && !selectedPE.deliberationAcknowledgedAt ? (
              <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 flex items-center justify-between gap-3">
                <p className="text-[13px] text-green-800">
                  ✅ Discussion complete. Waiting for employee acknowledgment.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openReminderConfirm(selectedPE, 'employee')}
                >
                  Remind Employee to Acknowledge
                </Button>
              </div>
            ) : null}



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
                  <h4 className="text-[15px] font-semibold text-brand-primary mb-3">{sectionALabel}</h4>
                  {crrEditOnly ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
                  Adherence to Employee Handbook / CR&R is required before scheduling discussion. Only this factor is editable at this stage.
                </div>
              ) : null}
              <div className="space-y-4">
                    {getSectionGroups(selectedPE?.isLeadershipRole).map((group) => {
                      const groupFactorKeys = group.factors.filter((key) => visibleSupervisorFactors.includes(key));
                      if (!groupFactorKeys.length) return null;

                      const subtotalCurrent = groupFactorKeys.reduce((sum, key) => {
                        const factor = PE_CRITERIA[key];
                        if (factor?.futureOnly) return sum;
                        // Live-edited value wins only when it differs from the loaded
                        // score (scoreForm is pre-loaded with the supervisor's scores);
                        // otherwise use the latest resolved score (evaluator 3 →
                        // evaluator 2 → HR → supervisor) so the group subtotals
                        // reconcile with the overall total.
                        const edited = Number(scoreForm[key]);
                        const loaded = Number(selectedPE?.scores?.[key]?.hr ?? selectedPE?.scores?.[key]?.supervisor ?? 0);
                        const currentValue = (edited && edited !== loaded)
                          ? edited
                          : (Number(resolveFactorScore(selectedPE, key)) || 0);
                        return sum + currentValue;
                      }, 0);
                      const subtotalMax = groupFactorKeys.reduce((sum, key) => {
                        const factor = PE_CRITERIA[key];
                        if (factor?.futureOnly) return sum;
                        return sum + (factor?.max || 0);
                      }, 0);

                      return (
                        <SectionGroup
                          key={group.id}
                          group={group}
                          subtotalCurrent={subtotalCurrent}
                          subtotalMax={subtotalMax}
                        >
                          {groupFactorKeys.map((key) => {
                            const factor = PE_CRITERIA[key];
                            if (!factor) return null; // Skip if factor not found
                            const selfVal = selectedPE?.scores?.[key]?.self ?? null;
                            const hrVal = selectedPE?.scores?.[key]?.hr ?? null;
                            const supervisorVal = selectedPE?.scores?.[key]?.supervisor ?? null;
                            if (isHRSummaryView && !factor.hrOnly && !factor.futureOnly) {
                              return (
                                <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                                  <div className="grid grid-cols-2 gap-4 items-start bg-brand-primary px-4 py-3">
                                    <div>
                                      <p className="text-[14px] font-semibold text-white">{factor.label}</p>
                                      <p className="text-[12px] text-blue-200 mt-0.5">{factor.description}</p>
                                    </div>
                                    <div className="flex justify-end items-center">
                                      <span className="text-[12px] font-semibold text-white bg-white/20 px-3 py-1 rounded">Max {factor.max} pts</span>
                                    </div>
                                  </div>
                                  <div className="px-4 py-3 bg-gray-50 border-t border-gray-100 flex flex-wrap gap-2">
                                    <span className="text-[12px] font-semibold text-blue-700 bg-blue-100 px-2 py-1 rounded">
                                      Employee: {selfVal ?? '—'}
                                    </span>
                                    <span className="text-[12px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-1 rounded">
                                      Supervisor: {supervisorVal ?? '—'}
                                    </span>
                                    {factor.hrOnly ? (
                                      <span className="text-[12px] font-semibold text-purple-700 bg-purple-100 px-2 py-1 rounded">
                                        HR: {hrVal ?? '—'}
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            }
                            const selected = scoreForm[key] === '' || scoreForm[key] == null ? null : Number(scoreForm[key]);
                            const editable = canEditFactor(key);
                            const cannotRateHrFactor = factor.hrOnly && !canRateHrOnly;
                            if (factor.futureOnly) {
                              return (
                                <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                                  <div className="bg-gray-100 px-4 py-2 flex items-center justify-between">
                                    <div>
                                      <p className="text-[14px] font-semibold text-gray-700">{factor.label}</p>
                                      <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
                                    </div>
                                    <span className="text-[11px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium flex-shrink-0">Max {factor.max} pts</span>
                                  </div>
                                  <div className="px-4 py-4 bg-blue-50 border-t border-blue-100">
                                    <div className="flex items-center gap-2 mb-2">
                                      <span className="text-[14px]">🔄</span>
                                      <p className="text-[13px] text-blue-700 font-medium">Next Evaluation Period</p>
                                    </div>
                                    <p className="text-[13px] text-blue-600">
                                      This KPI will be specified for the next evaluation period.
                                    </p>
                                  </div>
                                </div>
                              );
                            }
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
                                <div className="grid grid-cols-2 gap-4 items-start bg-brand-primary px-4 py-3">
                                  <div>
                                    <p className="text-[14px] font-semibold text-white">{factor.label}</p>
                                    <p className="text-[12px] text-blue-200 mt-0.5">{factor.description}</p>
                                  </div>
                                  <div className="flex flex-col items-end">
                                    <div className="flex items-center justify-end gap-3">
                                      <span className="text-[12px] font-semibold text-white bg-white/20 px-3 py-1 rounded">Max {factor.max} pts</span>
                                      {(canRateHrOnly && factor.hrOnly && Number(scoreForm[key]) > 0) ? (
                                        <span className="text-[12px] font-semibold text-white bg-purple-600 px-3 py-1 rounded">HR: {scoreForm[key]} pts</span>
                                      ) : selfVal && Number(selfVal) > 0 ? (
                                        <span className="text-[12px] font-semibold text-white bg-blue-600 px-3 py-1 rounded">Employee: {selfVal} pts</span>
                                      ) : (
                                        <span className="text-[12px] font-semibold text-gray-300 bg-gray-100 px-3 py-1 rounded">—</span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-gray-200 mt-2">
                                      {(canRateHrOnly && factor.hrOnly)
                                        ? ((Number(scoreForm[key]) > 0 || Number(hrVal) > 0) ? 'HR rating submitted' : 'Not yet submitted')
                                        : (selfVal && Number(selfVal) > 0 ? 'Self-rating submitted' : 'Not yet submitted')}
                                    </div>
                                  </div>
                                </div>
                                <div className="divide-y divide-gray-100">
                                  {factor.options.map((opt) => {
                                    const isSelected = selected === opt.score;
                                    const gc = GRADE_COLORS[opt.grade] || GRADE_COLORS_8[opt.grade];
                                    return (
                                      <label
                                        key={opt.score}
                                        className={`flex items-start gap-3 px-4 py-2.5 transition-colors ${isSelected ? 'bg-blue-50' : 'bg-white hover:bg-gray-50'} ${!editable ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
                                        onClick={() => {
                                          if (editable) {
                                            const updatedScores = { ...scoreForm, [key]: opt.score };
                                            setScoreForm(updatedScores);
                                            setIsFormDirty(true);
                                            setHasUserInput(true);
                                            triggerAutoSave('supervisor-rating', { scores: updatedScores, factorComments: supervisorComments, sections });
                                          }
                                        }}
                                      >
                                        <input
                                          type="radio"
                                          name={`supervisor-${key}`}
                                          value={opt.score}
                                          checked={isSelected}
                                          onChange={() => {
                                            if (editable) {
                                              const updatedScores = { ...scoreForm, [key]: opt.score };
                                              setScoreForm(updatedScores);
                                              setIsFormDirty(true);
                                              setHasUserInput(true);
                                              triggerAutoSave('supervisor-rating', { scores: updatedScores, factorComments: supervisorComments, sections });
                                            }
                                          }}
                                          className="mt-0.5 flex-shrink-0 accent-brand-accent"
                                          disabled={!editable}
                                        />
                                        <div className="flex items-start gap-2 flex-1 min-w-0">
                                          <span
                                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold flex-shrink-0 border"
                                            style={{ background: gc.bg, color: gc.text, borderColor: gc.border }}
                                          >
                                            {opt.grade}
                                          </span>
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">
                                            {opt.score} pts
                                          </span>
                                          <span className={`text-[13px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>
                                            {opt.text}
                                          </span>
                                        </div>
                                      </label>
                                    );
                                  })}
                                </div>
                                <div className="border-t border-gray-100 px-4 py-3 bg-gray-50">
                                  <label className="block text-[12px] font-semibold text-gray-600 mb-1.5 uppercase tracking-wider">
                                    Comment <span className="text-red-500">*</span>
                                  </label>
                                  <textarea
                                    value={supervisorComments[key] || ''}
                                    onChange={(e) => {
                                      const updatedComments = { ...supervisorComments, [key]: e.target.value };
                                      setSupervisorComments(updatedComments);
                                      setIsFormDirty(true);
                                      setHasUserInput(true);
                                      triggerAutoSave('supervisor-rating', { scores: scoreForm, factorComments: updatedComments, sections });
                                    }}
                                    placeholder={`Provide specific examples that justify your rating for ${factor.label}...`}
                                    disabled={!canEditFactor(key)}
                                    className={`w-full px-3 py-2 border rounded-lg text-[13px] resize-none focus:outline-none focus:ring-1 focus:ring-brand-accent transition-colors ${
                                      supervisorComments[key] && supervisorComments[key].trim() !== ''
                                        ? 'border-gray-200 bg-white'
                                        : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'
                                    } ${!canEditFactor(key) ? 'bg-gray-100 text-gray-500 cursor-not-allowed' : ''}`}
                                    rows={3}
                                  />
                                  {(!supervisorComments[key] || supervisorComments[key].trim() === '') && canEditFactor(key) ? (
                                    <p className="text-[12px] text-red-500 mt-1 flex items-center gap-1">
                                      <span>⚠</span> Comment is required
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </SectionGroup>
                      );
                    })}

{(() => {
                      if (isHRSummaryView) {
                        const scoringKeysToUse = selectedPE?.isLeadershipRole 
                          ? FACTOR_KEYS 
                          : FACTOR_KEYS.filter(key => key !== 'leadership');
                        const comparisonKeys = scoringKeysToUse.filter((k) => !PE_CRITERIA[k]?.hrOnly && !PE_CRITERIA[k]?.futureOnly);
                        const employeeTotal = comparisonKeys.reduce(
                          (sum, k) => sum + (Number(selectedPE?.scores?.[k]?.self) || 0),
                          0
                        );
                        const supervisorTotal = comparisonKeys.reduce(
                          (sum, k) => sum + (Number(selectedPE?.scores?.[k]?.supervisor) || 0),
                          0
                        );
                        const evaluator2Total = comparisonKeys.reduce((sum, k) => {
                          const evaluator2Score = selectedPE?.evaluator2Scores?.[k];
                          const fallbackScore = selectedPE?.scores?.[k]?.supervisor;
                          return sum + (Number(evaluator2Score ?? fallbackScore) || 0);
                        }, 0);
                        const evaluator3Total = comparisonKeys.reduce((sum, k) => {
                          const evaluator3Score = selectedPE?.evaluator3Scores?.[k];
                          const evaluator2Score = selectedPE?.evaluator2Scores?.[k];
                          const fallbackScore = selectedPE?.scores?.[k]?.supervisor;
                          return sum + (Number(evaluator3Score ?? evaluator2Score ?? fallbackScore) || 0);
                        }, 0);
                        const maxScore = comparisonKeys.reduce((sum, k) => {
                          const factor = PE_CRITERIA[k];
                          if (factor?.futureOnly) return sum;
                          // Use getMaxForRole if available, otherwise use max
                          const maxForRole = factor?.getMaxForRole?.(selectedPE?.isLeadershipRole);
                          return sum + ((maxForRole ?? factor?.max) || 0);
                        }, 0) + 10; // Add HR factor (adherenceCRR) to max
                        const hrCrr = selectedPE?.scores?.adherenceCRR?.hr;

                        return (
                          <div className="bg-brand-primary rounded-lg px-4 py-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[15px] font-semibold text-white">Score Summary</span>
                              <span className="text-[12px] text-blue-100">Based on supervisor-rated factors (max {maxScore})</span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <span className="text-[12px] font-semibold text-blue-800 bg-blue-100 px-2 py-1 rounded">Employee Total: {employeeTotal}</span>
                              <span className="text-[12px] font-semibold text-emerald-800 bg-emerald-100 px-2 py-1 rounded">Supervisor Total: {supervisorTotal}</span>
                              {selectedHasEvaluator2 ? (
                                <span className="text-[12px] font-semibold text-teal-800 bg-teal-100 px-2 py-1 rounded">Evaluator 2 Total: {evaluator2Total}</span>
                              ) : null}
                              {selectedHasEvaluator3 ? (
                                <span className="text-[12px] font-semibold text-orange-800 bg-orange-100 px-2 py-1 rounded">Evaluator 3 Total: {evaluator3Total}</span>
                              ) : null}
                              <span className="text-[12px] font-semibold text-purple-800 bg-purple-100 px-2 py-1 rounded">HR CR&R: {hrCrr ?? '—'}</span>
                            </div>
                          </div>
                        );
                      }
                      const rateableFactorKeys = crrEditOnly
                        ? visibleSupervisorFactors
                        : FACTOR_KEYS.filter((key) => {
                          const factor = PE_CRITERIA[key];
                          if (!factor) return false;
                          if (factor.hrOnly && !canRateHrOnly) return false;
                          return true;
                        });
                      const totalScore = rateableFactorKeys.reduce((sum, k) => sum + (Number(scoreForm[k]) || 0), 0);
                      const maxScore = rateableFactorKeys.reduce((sum, k) => {
                        const factor = PE_CRITERIA[k];
                        if (factor?.futureOnly) return sum;
                        return sum + (factor?.max || 0);
                      }, 0);
                      // 8-grade threshold mapping (0-100 percentage)
                      // totalScore is pts; convert using computed max for this view.
                      const score100 = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;
                      // Legend:
                      // S: 100, A+: 95-99, A-: 90-94, B+: 85-89,
                      // B-: 80-84, C: 75-79, D: 70-74, E: 69 & below
                      const grade = score100 >= 100 ? 'S'
                        : score100 >= 95 ? 'A+'
                        : score100 >= 90 ? 'A-'
                        : score100 >= 85 ? 'B+'
                        : score100 >= 80 ? 'B-'
                        : score100 >= 75 ? 'C'
                        : score100 >= 70 ? 'D'
                        : 'E';
                      return (
                        <div className="bg-brand-primary rounded-lg px-4 py-3 flex items-center justify-between">
                          <span className="text-[15px] font-semibold text-white">Total Score</span>
                          <div className="flex items-center gap-3">
                            <span className="text-[24px] font-bold text-white">{totalScore}</span>
                            <span className="text-[15px] font-bold px-2 py-1 rounded" style={{
                              background: GRADE_COLORS[grade]?.bg || GRADE_COLORS_8[grade]?.bg,
                              color: GRADE_COLORS[grade]?.text || GRADE_COLORS_8[grade]?.text,
                            }}>
                              {grade}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {!crrEditOnly && !isHRSummaryView ? (
                  <>
                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">SECTION B — Progress Achieved</h4>
                      <textarea
                        value={sections.progress}
                        onChange={(e) => {
                          const updatedSections = { ...sections, progress: e.target.value };
                          setSections(updatedSections);
                          setIsFormDirty(true);
                          setHasUserInput(true);
                          triggerAutoSave('supervisor-rating', { scores: scoreForm, factorComments: supervisorComments, sections: updatedSections });
                        }}
                        placeholder="Describe progress achieved..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>

                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">SECTION C — Job Strengths and Superior Performance</h4>
                      <textarea
                        value={sections.strengths}
                        onChange={(e) => {
                          const updatedSections = { ...sections, strengths: e.target.value };
                          setSections(updatedSections);
                          setIsFormDirty(true);
                          setHasUserInput(true);
                          triggerAutoSave('supervisor-rating', { scores: scoreForm, factorComments: supervisorComments, sections: updatedSections });
                        }}
                        placeholder="Describe job strengths and superior performance..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>

                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">SECTION D — Areas for Improvement</h4>
                      <textarea
                        value={sections.mistakes}
                        onChange={(e) => {
                          const updatedSections = { ...sections, mistakes: e.target.value };
                          setSections(updatedSections);
                          setIsFormDirty(true);
                          setHasUserInput(true);
                          triggerAutoSave('supervisor-rating', { scores: scoreForm, factorComments: supervisorComments, sections: updatedSections });
                        }}
                        placeholder="Describe areas for improvement..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>

                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">SECTION E — Plan Moving Forward</h4>
                      <textarea
                        value={sections.corrections}
                        onChange={(e) => {
                          const updatedSections = { ...sections, corrections: e.target.value };
                          setSections(updatedSections);
                          setIsFormDirty(true);
                          setHasUserInput(true);
                          triggerAutoSave('supervisor-rating', { scores: scoreForm, factorComments: supervisorComments, sections: updatedSections });
                        }}
                        placeholder="Describe corrections and goals for next period..."
                        className="w-full h-[120px] px-3 py-2 border border-gray-200 rounded-md text-[14px] focus:outline-none focus:ring-1 focus:ring-brand-accent"
                      />
                    </div>

                    <div>
                      <h4 className="text-[15px] font-semibold text-brand-primary mb-3">Supervisor Overall Comment</h4>
                      <textarea
                        value={sections.overallComment}
                        onChange={(e) => {
                          const updatedSections = { ...sections, overallComment: e.target.value };
                          setSections(updatedSections);
                          setIsFormDirty(true);
                          setHasUserInput(true);
                          triggerAutoSave('supervisor-rating', { scores: scoreForm, factorComments: supervisorComments, sections: updatedSections });
                        }}
                        placeholder="Add an overall comment for the evaluation..."
                        rows={5}
                        className="w-full px-3 py-2 border border-gray-200 rounded-md text-[14px] resize-none focus:outline-none focus:ring-1 focus:ring-brand-accent"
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
                  {(!isHRSummaryView || (canRateHrOnly && hrCrrPending)) ? (
                    <Button
                      onClick={() => setRatingSubmitConfirm({
                        closeModal: selectedPEStatus !== 'under-review',
                        successMessage: selectedPEStatus === 'under-review'
                          ? (isHRSummaryView ? 'HR CR&R updated successfully' : 'Scores updated successfully')
                          : (isHRSummaryView ? 'HR review submitted successfully' : 'Supervisor rating submitted successfully'),
                      })}
                      isLoading={submitting}
                      isDisabled={submitting}
                    >
                      {selectedPEStatus === 'under-review' ? 'Update Scores' : 'Submit Rating'}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {showLockedScores ? (
              <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-[15px] font-semibold text-brand-primary">Section A — Evaluation Scores & Details</h4>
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
                <div className="space-y-3">
                  {getSectionGroups(selectedPE?.isLeadershipRole).map((group) => {
                    const pal = GROUP_PALETTE[group.color];
                    const Icon = group.icon;
                    return (
                      <div key={group.id} className="rounded-xl border border-gray-200 overflow-hidden">
                        <div className="bg-gradient-to-r from-gray-600 to-gray-800 px-4 py-2.5 flex items-center gap-3">
                          <Icon size={14} className="text-white/70 flex-shrink-0" />
                          <div>
                            <p className="text-[13px] font-bold text-white">{group.label}</p>
                            <p className="text-[11px] text-white/50">{group.subtitle}</p>
                          </div>
                        </div>

                        <div className="divide-y divide-gray-100">
                          {group.factors.map((key) => {
                            const factor = PE_CRITERIA[key];
                            if (!factor) return null; // Skip if factor not found
                            // Future-only KPIs are not scored this period — show a
                            // placeholder instead of rendering fake "Max X pts" rows
                            // with inherited dash columns that inflate the scale.
                            if (factor.futureOnly) {
                              return (
                                <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                                  <div className="bg-gray-100 px-4 py-2 flex items-center justify-between">
                                    <div>
                                      <p className="text-[14px] font-semibold text-gray-700">{factor.label}</p>
                                      <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
                                    </div>
                                    <span className="text-[11px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium flex-shrink-0">Next Evaluation Period</span>
                                  </div>
                                  <div className="px-4 py-4 bg-blue-50 border-t border-blue-100">
                                    <div className="flex items-center gap-2 mb-2">
                                      <span className="text-[14px]">🔄</span>
                                      <p className="text-[13px] text-blue-700 font-medium">Next Evaluation Period</p>
                                    </div>
                                    <p className="text-[13px] text-blue-600">
                                      This KPI will be specified for the next evaluation period.
                                    </p>
                                  </div>
                                </div>
                              );
                            }
                            const scores = selectedPE.scores?.[key];
                            const selfScore = scores?.self;
                            const supervisorScore = factor.hrOnly ? (scores?.hr ?? scores?.supervisor) : scores?.supervisor;
                            const hrScore = scores?.hr;
                            const isLeadershipRole = selectedPE?.isLeadershipRole || false;
                            const roleOptions = factor.getOptionsForRole ? factor.getOptionsForRole(isLeadershipRole) : factor.options;
                            const evaluator2Score = selectedPE?.evaluator2Scores?.[key];
                            const evaluator3Score = selectedPE?.evaluator3Scores?.[key];
                            // Fallback to supervisor score for display when E2/E3 didn't explicitly rate
                            const displayEvaluator2Score = evaluator2Score != null ? evaluator2Score : supervisorScore;
                            const displayEvaluator3Score = evaluator3Score != null ? evaluator3Score : (evaluator2Score != null ? evaluator2Score : supervisorScore);
                            const isEvaluator2Inherited = evaluator2Score == null;
                            const isEvaluator3Inherited = evaluator3Score == null;
                            const selfOption = roleOptions.find((o) => o.score === selfScore);
                            const supervisorOption = roleOptions.find((o) => o.score === supervisorScore);
                            const hrOption = roleOptions.find((o) => o.score === hrScore);
                            const evaluator2Option = roleOptions.find((o) => o.score === displayEvaluator2Score);
                            const evaluator3Option = roleOptions.find((o) => o.score === displayEvaluator3Score);
                            const selfGradeCfg = selfOption ? (GRADE_COLORS[selfOption.grade] || GRADE_COLORS_8[selfOption.grade]) : null;
                            const supGradeCfg = supervisorOption ? (GRADE_COLORS[supervisorOption.grade] || GRADE_COLORS_8[supervisorOption.grade]) : null;
                            const hrGradeCfg = hrOption ? (GRADE_COLORS[hrOption.grade] || GRADE_COLORS_8[hrOption.grade]) : null;
                            const evaluator2GradeCfg = evaluator2Option ? (GRADE_COLORS[evaluator2Option.grade] || GRADE_COLORS_8[evaluator2Option.grade]) : null;
                            const evaluator3GradeCfg = evaluator3Option ? (GRADE_COLORS[evaluator3Option.grade] || GRADE_COLORS_8[evaluator3Option.grade]) : null;
                            const scoreColumnCount = (2 - (factor.hrOnly ? 1 : 0)) + ((selectedHasEvaluator2 && !factor.hrOnly) ? 1 : 0) + ((selectedHasEvaluator3 && !factor.hrOnly) ? 1 : 0);

                            return (
                              <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                                <div className="bg-brand-primary px-4 py-2">
                                  <div className="flex items-start justify-between gap-3">
                                    <p className="text-[12px] font-semibold text-white">
                                      {factor.label}
                                      {factor.futureOnly ? (
                                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                          Future KPI
                                        </span>
                                      ) : factor.hrOnly ? (
                                        <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                          HR-rated
                                        </span>
                                      ) : factor.supervisorOnly ? (
                                      <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                          Supervisor-rated
                                        </span>
                                      ) : null}
                                    </p>
                                    <span className="text-[11px] text-white/70">Max {factor.max} pts</span>
                                  </div>
                                  <p className="text-[10px] text-white/70 mt-0.5">{factor.description}</p>
                                </div>
                                <div
                                  className="grid items-stretch gap-2 p-3 bg-gray-50"
                                  style={{ gridTemplateColumns: `repeat(${scoreColumnCount}, minmax(0, 1fr))` }}
                                >
                                  {!factor.hrOnly && (
                                    <div className="flex min-w-0 h-full flex-col">
                                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                        Employee Rating
                                      </div>
                                      {selfScore !== null && selfScore !== undefined && selfScore !== '' ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className="text-[24px] font-bold text-brand-primary mb-1">
                                            {selfScore}<span className="text-[14px] text-gray-500"> pts</span>
                                          </div>
                                          {selfOption ? (
                                            <div className="flex min-h-0 flex-1 flex-col">
                                              <div className="flex items-center gap-1.5 mb-2">
                                                <span
                                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                                  style={{
                                                    background: selfGradeCfg.bg,
                                                    color: selfGradeCfg.text,
                                                    borderColor: selfGradeCfg.border,
                                                  }}
                                                >
                                                  {selfOption.grade}
                                                </span>
                                              </div>
                                              <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                                {selfOption.text}
                                              </p>
                                              {selectedPE?.factorComments?.[key] ? (
                                                <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                    Employee Comment
                                                  </div>
                                                  <p className="text-[11px] text-gray-700 italic break-words text-justify">
                                                    "{selectedPE.factorComments[key]}"
                                                  </p>
                                                </div>
                                              ) : null}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : (
                                        <p className="text-[12px] text-gray-500">—</p>
                                      )}
                                    </div>
                                  )}

                                  {factor.hrOnly ? (
                                    <div className="flex min-w-0 h-full flex-col">
                                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                        HR Rating
                                      </div>
                                      {hrScore !== null && hrScore !== undefined && hrScore !== '' ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className="text-[24px] font-bold text-brand-primary mb-1">
                                            {hrScore}<span className="text-[14px] text-gray-500"> pts</span>
                                          </div>
                                          {hrOption ? (
                                            <div className="flex min-h-0 flex-1 flex-col">
                                              <div className="flex items-center gap-1.5 mb-2">
                                                <span
                                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                                  style={{
                                                    background: hrGradeCfg.bg,
                                                    color: hrGradeCfg.text,
                                                    borderColor: hrGradeCfg.border,
                                                  }}
                                                >
                                                  {hrOption.grade}
                                                </span>
                                              </div>
                                              <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                                {hrOption.text}
                                              </p>
                                              {selectedPE?.hrFactorComments?.[key] ? (
                                                <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                    HR Comment
                                                  </div>
                                                  <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                                    "{selectedPE.hrFactorComments[key]}"
                                                  </p>
                                                </div>
                                              ) : null}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : (
                                        <p className="text-[12px] text-gray-500">—</p>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="flex min-w-0 h-full flex-col">
                                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                        Supervisor Rating
                                      </div>
                                      {supervisorScore !== null && supervisorScore !== undefined && supervisorScore !== '' ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className="text-[24px] font-bold text-brand-primary mb-1">
                                            {supervisorScore}<span className="text-[14px] text-gray-500"> pts</span>
                                          </div>
                                          {supervisorOption ? (
                                            <div className="flex min-h-0 flex-1 flex-col">
                                              <div className="flex items-center gap-1.5 mb-2">
                                                <span
                                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                                  style={{
                                                    background: supGradeCfg.bg,
                                                    color: supGradeCfg.text,
                                                    borderColor: supGradeCfg.border,
                                                  }}
                                                >
                                                  {supervisorOption.grade}
                                                </span>
                                              </div>
                                              <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                                {supervisorOption.text}
                                              </p>
                                              {selectedPE?.supervisorFactorComments?.[key] ? (
                                                <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                    Supervisor Comment
                                                  </div>
                                                  <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                                    "{selectedPE.supervisorFactorComments[key]}"
                                                  </p>
                                                </div>
                                              ) : null}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : (
                                        <p className="text-[12px] text-gray-500">—</p>
                                      )}
                                    </div>
                                  )}
                                  {!factor.hrOnly && selectedHasEvaluator2 ? (
                                    <div className="flex min-w-0 h-full flex-col">
                                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                        Evaluator 2
                                        {isEvaluator2Inherited && <span className="ml-1 text-[9px] text-gray-400">(S)</span>}
                                      </div>
                                      {displayEvaluator2Score !== null && displayEvaluator2Score !== undefined && displayEvaluator2Score !== '' ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className={`text-[24px] font-bold mb-1 ${isEvaluator2Inherited ? 'text-gray-400' : 'text-brand-primary'}`}>
                                            {displayEvaluator2Score}<span className="text-[14px] text-gray-500"> pts</span>
                                          </div>
                                          {evaluator2Option ? (
                                            <div className="flex min-h-0 flex-1 flex-col">
                                              <div className="flex items-center gap-1.5 mb-2">
                                                <span
                                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${isEvaluator2Inherited ? 'opacity-50' : ''}`}
                                                  style={{
                                                    background: evaluator2GradeCfg.bg,
                                                    color: evaluator2GradeCfg.text,
                                                    borderColor: evaluator2GradeCfg.border,
                                                  }}
                                                >
                                                  {evaluator2Option.grade}
                                                </span>
                                              </div>
                                              <p className={`text-[11px] bg-white border border-gray-200 rounded px-2 py-1.5 ${isEvaluator2Inherited ? 'text-gray-400' : 'text-gray-700'}`}>
                                                {evaluator2Option.text}
                                              </p>
                                              {selectedPE?.evaluator2FactorComments?.[key] ? (
                                                <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                    Evaluator 2 Comment
                                                  </div>
                                                  <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                                    "{selectedPE.evaluator2FactorComments[key]}"
                                                  </p>
                                                </div>
                                              ) : null}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : (
                                        <p className="text-[12px] text-gray-500">—</p>
                                      )}
                                    </div>
                                  ) : null}

                                  {!factor.hrOnly && selectedHasEvaluator3 ? (
                                    <div className="flex min-w-0 h-full flex-col">
                                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                        Evaluator 3
                                        {isEvaluator3Inherited && <span className="ml-1 text-[9px] text-gray-400">(S)</span>}
                                      </div>
                                      {displayEvaluator3Score !== null && displayEvaluator3Score !== undefined && displayEvaluator3Score !== '' ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className={`text-[24px] font-bold mb-1 ${isEvaluator3Inherited ? 'text-gray-400' : 'text-brand-primary'}`}>
                                            {displayEvaluator3Score}<span className="text-[14px] text-gray-500"> pts</span>
                                          </div>
                                          {evaluator3Option ? (
                                            <div className="flex min-h-0 flex-1 flex-col">
                                              <div className="flex items-center gap-1.5 mb-2">
                                                <span
                                                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${isEvaluator3Inherited ? 'opacity-50' : ''}`}
                                                  style={{
                                                    background: evaluator3GradeCfg.bg,
                                                    color: evaluator3GradeCfg.text,
                                                    borderColor: evaluator3GradeCfg.border,
                                                  }}
                                                >
                                                  {evaluator3Option.grade}
                                                </span>
                                              </div>
                                              <p className={`text-[11px] bg-white border border-gray-200 rounded px-2 py-1.5 ${isEvaluator3Inherited ? 'text-gray-400' : 'text-gray-700'}`}>
                                                {evaluator3Option.text}
                                              </p>
                                              {selectedPE?.evaluator3FactorComments?.[key] ? (
                                                <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                    Evaluator 3 Comment
                                                  </div>
                                                  <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                                    "{selectedPE.evaluator3FactorComments[key]}"
                                                  </p>
                                                </div>
                                              ) : null}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : (
                                        <p className="text-[12px] text-gray-500">—</p>
                                      )}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {(() => {
                  if (!selectedPE) return null;
                      const computedTotal = computeManagerTotal(selectedPE);
                      const computedGrade = computeGrade(computedTotal);

                      // Compute standard dynamically based on grade and score
                      const standard = (() => {
                        const grade = computedGrade;
                        const score = computedTotal;
                        return GRADE_DESCRIPTIONS[grade] || grade;
                      })();

                      return renderScoreSummaryCards({
                        totalScore: computedTotal,
                        equivalentRank: computedGrade,
                        standard,
                      });
                })()}

                {selectedPE.strengths || selectedPE.progress || selectedPE.mistakes || selectedPE.corrections || selectedPE.overallComment ? (
                  <div className="space-y-4">
                    {selectedPE.progress ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">SECTION B — Progress Achieved</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.progress}</p>
                      </div>
                    ) : null}
                    {selectedPE.strengths ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">SECTION C — Job Strengths and Superior Performance</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.strengths}</p>
                      </div>
                    ) : null}
                    {selectedPE.mistakes ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">SECTION D — Areas for Improvement</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.mistakes}</p>
                      </div>
                    ) : null}
                    {selectedPE.corrections ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">SECTION E — Plan Moving Forward</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.corrections}</p>
                      </div>
                    ) : null}
                    {selectedPE.overallComment ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Supervisor Overall Comment</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.overallComment}</p>
                      </div>
                    ) : null}

                    {selectedPE.evaluator2OverallComment ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Evaluator 2 Overall Comment</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.evaluator2OverallComment}</p>
                      </div>
                    ) : null}
                    {selectedPE.evaluator3OverallComment ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Evaluator 3 Overall Comment</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.evaluator3OverallComment}</p>
                      </div>
                    ) : null}
                    {selectedPE.employeeComment ? (
                      <div className="rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Employee's Overall Comment</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.employeeComment}</p>
                      </div>
                    ) : null}
                    {selectedPE.acknowledgmentComment ? (
                      <div>
                        <h4 className="text-[15px] font-semibold text-brand-primary mb-2">Acknowledge Comment</h4>
                        <p className="text-[14px] text-gray-700 whitespace-pre-wrap break-words text-justify">{selectedPE.acknowledgmentComment}</p>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Evaluator 2 Rating Panel */}
            {selectedPEStatus === 'evaluator2-review' && (String(selectedPE.evaluator2Id?._id ?? selectedPE.evaluator2Id ?? '') === currentUserId) ? (
              <Evaluator2RatingPanel
                ref={evaluator2PanelRef}
                pe={selectedPE}
                onRequestOverrideConfirm={() => setEvaluatorOverrideConfirm('evaluator2')}
                onRequestAgreeConfirm={() => setEvaluatorAgreeConfirm('evaluator2')}
                onUpdate={(updated) => {
                  setSelectedPE(updated);
                  setPes((prev) => prev.map((row) => (
                    row._id === updated._id ? updated : row
                  )));
                  setAllPes((prev) => prev.map((row) => (
                    row._id === updated._id ? updated : row
                  )));
                }}
                onError={(message) => {
                  setToast({
                    message,
                    type: 'error',
                  });
                }}
                onSuccess={(message) => {
                  setToast({
                    message,
                    type: 'success',
                  });
                  // Re-fetch to ensure UI updates and renders Task 13.5 comparison section if user navigates
                  fetchPEs();
                }}
                onDirtyChange={setIsFormDirty}
              />
            ) : null}

            {showEvaluator3Panel ? (
              <Evaluator3RatingPanel
                ref={evaluator3PanelRef}
                pe={selectedPE}
                onRequestOverrideConfirm={() => setEvaluatorOverrideConfirm('evaluator3')}
                onRequestAgreeConfirm={() => setEvaluatorAgreeConfirm('evaluator3')}
                onUpdate={(updated) => {
                  setSelectedPE(updated);
                  setPes((prev) => prev.map((row) => (
                    row._id === updated._id ? updated : row
                  )));
                  setAllPes((prev) => prev.map((row) => (
                    row._id === updated._id ? updated : row
                  )));
                }}
                onError={(message) => {
                  setToast({
                    message,
                    type: 'error',
                  });
                }}
                onSuccess={(message) => {
                  setToast({
                    message,
                    type: 'success',
                  });
                  fetchPEs();
                }}
                onDirtyChange={setIsFormDirty}
              />
            ) : null}

            {/* Deliberation Panel - HR/Admin only */}
            {selectedPEStatus === 'deliberation' && isHRAdmin && selectedPE?.deliberationScore == null ? (
              <DeliberationPanel
                ref={deliberationPanelRef}
                pe={selectedPE}
                onUpdate={(updated) => {
                  setSelectedPE(updated);
                  setPes((prev) => prev.map((row) => (
                    row._id === updated._id ? updated : row
                  )));
                  setAllPes((prev) => prev.map((row) => (
                    row._id === updated._id ? updated : row
                  )));
                }}
                onError={(message) => {
                  setToast({
                    message,
                    type: 'error',
                  });
                }}
                onSuccess={async (message) => {
                  setToast({
                    message,
                    type: 'success',
                  });
                  // Re-fetch the PE to get the latest status
                  try {
                    const peRes = await api.get(`/performance/${selectedPE._id}`);
                    const fresh = peRes.data?.data ?? peRes.data;
                    setSelectedPE(fresh);
                    setPes((prev) => prev.map((row) =>
                      row._id === fresh._id ? fresh : row
                    ));
                    setAllPes((prev) => prev.map((row) =>
                      row._id === fresh._id ? fresh : row
                    ));
                    // Don't close modal for deliberation status - let HR see the result
                    // Only close if it's completed or acknowledged
                    if (fresh.status === 'completed' || fresh.status === 'acknowledged') {
                      setShowDetailModal(false);
                    }
                  } catch (err) {
                    // Ignore fetch error, keep current state
                  }
                  fetchPEs();
                }}
                onDirtyChange={setIsFormDirty}
                onAutoSaveStatusChange={(status, timestamp) => {
                  setAutoSaveStatus(status);
                  setLastAutoSaveAt(timestamp || null);
                }}
              />
            ) : null}

            {/* Deliberation Discussion Done - HR/Admin or assigned evaluators */}
            {selectedPEStatus === 'deliberation' && selectedPE?.deliberationDiscussionRequestedAt && !selectedPE?.deliberationDiscussionDoneAt && (isHRAdmin || selectedIsEvaluator || selectedIsSecondaryEvaluator) ? (
              <div className="rounded-xl border border-green-200 bg-green-50 p-5 shadow-sm">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <p className="text-[13px] font-bold text-brand-primary mb-1">Mark Discussion as Done</p>
                      <p className="text-[12px] text-gray-600 leading-relaxed">
                        Employee requested a deliberation discussion on {formatDateTime(selectedPE.deliberationDiscussionRequestedAt)}. Mark it as completed to allow acknowledgment.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        try {
                          await api.patch(`/performance/${selectedPE._id}/deliberation/discussion-done`);
                          setToast({
                            message: 'Discussion marked as done',
                            type: 'success',
                          });
                          const peRes = await api.get(`/performance/${selectedPE._id}`);
                          const fresh = peRes.data?.data ?? peRes.data;
                          setSelectedPE(fresh);
                          setPes((prev) => prev.map((row) =>
                            row._id === fresh._id ? fresh : row
                          ));
                          setAllPes((prev) => prev.map((row) =>
                            row._id === fresh._id ? fresh : row
                          ));
                        } catch (err) {
                          const errMsg = err?.response?.data?.message || err?.response?.data?.error || 'Failed to mark discussion as done';
                          setToast({
                            message: errMsg,
                            type: 'error',
                          });
                        }
                      }}
                    >
                      Mark Done
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* eslint-disable-next-line no-constant-condition -- Legacy discussion panel intentionally disabled pending product approval. */}
            {false && selectedPEStatus === 'under-review' && canManageDiscussion && !selectedIsEvaluator ? (
                  <div className="space-y-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
                <h4 className="text-[13px] font-semibold text-brand-primary">Schedule Discussion Meeting</h4>
                {selectedPE.discussionDoneAt ? (
                  <div className="space-y-2 text-[13px] text-gray-700">
                    <p>Discussion completed on {formatDateTime(selectedPE.discussionDoneAt)}</p>
                  </div>
                ) : selectedPE.discussionScheduledAt ? (
                  <div className="space-y-3 text-[13px] text-gray-700">
                    <p><strong>Discussion scheduled:</strong> {formatDateTime(selectedPE.discussionScheduledAt)} at {selectedPE.discussionLocation || '—'}</p>
                    {selectedPE.discussionNotes ? <p className="whitespace-pre-wrap break-words">{selectedPE.discussionNotes}</p> : null}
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
                    {crrPending ? (
                      <div className="rounded-md bg-red-50 border border-red-200 p-3 text-[13px] text-red-700">
                        Adherence to Employee Handbook / CR&R must be rated before scheduling discussion.
                      </div>
                    ) : null}
                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        onClick={handleScheduleDiscussion}
                        isLoading={schedulingDiscussion}
                        isDisabled={schedulingDiscussion || crrPending}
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
                    <h4 className="text-[13px] font-semibold text-brand-primary">HR Remarks History</h4>
                    <div className="rounded-md bg-gray-50 border border-gray-200 px-3 py-2">
                      <p className="text-[12px] text-gray-700 whitespace-pre-wrap break-words">{selectedPE?.remarks || 'No HR remarks recorded.'}</p>
                    </div>

                    <h4 className="text-[13px] font-semibold text-brand-primary">HR Remarks</h4>
                    <p className="text-[12px] text-gray-500">Required before employee can acknowledge.</p>
                    {showRemarksEditor ? (
                      <>
                        <textarea
                          value={remarksDraft}
                          onChange={(e) => { setRemarksDraft(e.target.value); setIsFormDirty(true); }}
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
                      </>
                    ) : (
                      <div className="flex justify-end">
                        <Button
                          variant="secondary"
                          onClick={() => setShowRemarksEditor(true)}
                        >
                          Edit Remarks
                        </Button>
                      </div>
                    )}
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
                    <h4 className="text-[15px] font-semibold text-brand-primary mb-3">
                      Section A — Evaluation Scores & Details
                    </h4>
                    <div className="space-y-3">
                      {FACTOR_KEYS.map((key) => {
                        const factor = PE_CRITERIA[key];
                        if (!factor) return null;
                        // Future-only KPIs are not scored this period — show a
                        // placeholder instead of inherited dash columns.
                        if (factor.futureOnly) {
                          return (
                            <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                              <div className="bg-gray-100 px-4 py-2 flex items-center justify-between">
                                <div>
                                  <p className="text-[14px] font-semibold text-gray-700">{factor.label}</p>
                                  <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
                                </div>
                                <span className="text-[11px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium flex-shrink-0">Next Evaluation Period</span>
                              </div>
                              <div className="px-4 py-4 bg-blue-50 border-t border-blue-100">
                                <div className="flex items-center gap-2 mb-2">
                                  <span className="text-[14px]">🔄</span>
                                  <p className="text-[13px] text-blue-700 font-medium">Next Evaluation Period</p>
                                </div>
                                <p className="text-[13px] text-blue-600">
                                  This KPI will be specified for the next evaluation period.
                                </p>
                              </div>
                            </div>
                          );
                        }
                        const scores = selectedPE.scores?.[key];
                        const selfScore = scores?.self;
                        const supervisorScore = factor.hrOnly ? (scores?.hr ?? scores?.supervisor) : scores?.supervisor;
                        const evaluator2Score = selectedPE?.evaluator2Scores?.[key];
                        const evaluator3Score = selectedPE?.evaluator3Scores?.[key];
                        const displayEvaluator2Score = evaluator2Score != null ? evaluator2Score : supervisorScore;
                        const displayEvaluator3Score = evaluator3Score != null ? evaluator3Score : (evaluator2Score != null ? evaluator2Score : supervisorScore);
                        const isEvaluator2Inherited = evaluator2Score == null;
                        const isEvaluator3Inherited = evaluator3Score == null;
                        const leftLabel = 'Employee Rating';
                        const rightLabel = 'Supervisor Rating';
                        const leftCommentLabel = 'Employee Comment';
                        const rightCommentLabel = 'Supervisor Comment';
                        const selfOption = factor.options.find((o) => o.score === selfScore);
                        const supervisorOption = factor.options.find((o) => o.score === supervisorScore);
                        const evaluator2Option = factor.options.find((o) => o.score === evaluator2Score);
                        const evaluator3Option = factor.options.find((o) => o.score === evaluator3Score);
                        const selfGradeCfg = selfOption ? (GRADE_COLORS[selfOption.grade] || GRADE_COLORS_8[selfOption.grade]) : null;
                        const supGradeCfg = supervisorOption ? (GRADE_COLORS[supervisorOption.grade] || GRADE_COLORS_8[supervisorOption.grade]) : null;
                        const evaluator2GradeCfg = evaluator2Option ? (GRADE_COLORS[evaluator2Option.grade] || GRADE_COLORS_8[evaluator2Option.grade]) : null;
                        const evaluator3GradeCfg = evaluator3Option ? (GRADE_COLORS[evaluator3Option.grade] || GRADE_COLORS_8[evaluator3Option.grade]) : null;
                        const scoreColumnCount = (2 - (factor.hrOnly ? 1 : 0)) + ((selectedHasEvaluator2 && !factor.hrOnly) ? 1 : 0) + ((selectedHasEvaluator3 && !factor.hrOnly) ? 1 : 0);

                        return (
                          <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                            <div className="bg-brand-primary px-4 py-2">
                              <p className="text-[12px] font-semibold text-white">
                                {factor.label}
                                {factor.futureOnly ? (
                                  <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                    Future KPI
                                  </span>
                                ) : factor.hrOnly ? (
                                  <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                    HR-rated
                                  </span>
                                ) : factor.supervisorOnly ? (
                                  <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                    Supervisor-rated
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-[10px] text-white/70 mt-0.5">{factor.description}</p>
                            </div>
                            <div
                              className="grid items-stretch gap-2 p-3 bg-gray-50"
                              style={{ gridTemplateColumns: `repeat(${scoreColumnCount}, minmax(0, 1fr))` }}
                            >
                              {!factor.hrOnly && (
                                <div className="flex min-w-0 h-full flex-col">
                                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                    {leftLabel}
                                  </div>
                                  {selfScore ? (
                                    <div className="flex min-h-0 flex-1 flex-col">
                                      <div className="text-[24px] font-bold text-brand-primary mb-1">
                                        {selfScore}<span className="text-[14px] text-gray-500"> pts</span>
                                      </div>
                                      {selfOption ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className="flex items-center gap-1.5 mb-2">
                                            <span
                                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                              style={{
                                                background: selfGradeCfg.bg,
                                                color: selfGradeCfg.text,
                                                borderColor: selfGradeCfg.border,
                                              }}
                                            >
                                              {selfOption.grade}
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                            {selfOption.text}
                                          </p>
                                          {selectedPE?.factorComments?.[key] ? (
                                            <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                {leftCommentLabel}
                                              </div>
                                              <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                                "{selectedPE.factorComments[key]}"
                                              </p>
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <p className="text-[12px] text-gray-500">—</p>
                                  )}
                                </div>
                              )}

                              <div className="flex min-w-0 h-full flex-col">
                                <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                                  {rightLabel}
                                </div>
                                {supervisorScore !== null && supervisorScore !== undefined && supervisorScore !== '' ? (
                                  <div className="flex min-h-0 flex-1 flex-col">
                                    <div className="text-[24px] font-bold text-brand-primary mb-1">
                                      {supervisorScore}<span className="text-[14px] text-gray-500"> pts</span>
                                    </div>
                                    {supervisorOption ? (
                                      <div className="flex min-h-0 flex-1 flex-col">
                                        <div className="flex items-center gap-1.5 mb-2">
                                          <span
                                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                            style={{
                                              background: supGradeCfg.bg,
                                              color: supGradeCfg.text,
                                              borderColor: supGradeCfg.border,
                                            }}
                                          >
                                            {supervisorOption.grade}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                          {supervisorOption.text}
                                        </p>
                                        {selectedPE?.supervisorFactorComments?.[key] ? (
                                          <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                            <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mb-1">
                                              {rightCommentLabel}
                                            </div>
                                            <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                              "{selectedPE.supervisorFactorComments[key]}"
                                            </p>
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : (
                                  <p className="text-[12px] text-gray-500">—</p>
                                )}
                              </div>

                              {!factor.hrOnly && selectedHasEvaluator2 ? (
                                <div className="flex min-w-0 h-full flex-col">
                                  <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                    Evaluator 2
                                    {isEvaluator2Inherited && <span className="ml-1 text-[9px] text-gray-400">(S)</span>}
                                  </div>
                                  {displayEvaluator2Score !== null && displayEvaluator2Score !== undefined && displayEvaluator2Score !== '' ? (
                                    <div className="flex min-h-0 flex-1 flex-col">
                                      <div className={`text-[24px] font-bold mb-1 ${isEvaluator2Inherited ? 'text-gray-400' : 'text-brand-primary'}`}>
                                        {displayEvaluator2Score}<span className="text-[14px] text-gray-500"> pts</span>
                                      </div>
                                      {evaluator2Option ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className="flex items-center gap-1.5 mb-2">
                                            <span
                                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${isEvaluator2Inherited ? 'opacity-50' : ''}`}
                                              style={{
                                                background: evaluator2GradeCfg.bg,
                                                color: evaluator2GradeCfg.text,
                                                borderColor: evaluator2GradeCfg.border,
                                              }}
                                            >
                                              {evaluator2Option.grade}
                                            </span>
                                          </div>
                                          <p className={`text-[11px] bg-white border border-gray-200 rounded px-2 py-1.5 ${isEvaluator2Inherited ? 'text-gray-400' : 'text-gray-700'}`}>
                                            {evaluator2Option.text}
                                          </p>
                                          {selectedPE?.evaluator2FactorComments?.[key] ? (
                                            <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                              <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                Evaluator 2 Comment
                                              </div>
                                            <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                                "{selectedPE.evaluator2FactorComments[key]}"
                                              </p>
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <p className="text-[12px] text-gray-500">—</p>
                                  )}
                                </div>
                              ) : null}

                              {!factor.hrOnly && selectedHasEvaluator3 ? (
                                <div className="flex min-w-0 h-full flex-col">
                                  <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                                    Evaluator 3
                                    {isEvaluator3Inherited && <span className="ml-1 text-[9px] text-gray-400">(S)</span>}
                                  </div>
                                  {displayEvaluator3Score !== null && displayEvaluator3Score !== undefined && displayEvaluator3Score !== '' ? (
                                    <div className="flex min-h-0 flex-1 flex-col">
                                      <div className={`text-[24px] font-bold mb-1 ${isEvaluator3Inherited ? 'text-gray-400' : 'text-brand-primary'}`}>
                                        {displayEvaluator3Score}<span className="text-[14px] text-gray-500"> pts</span>
                                      </div>
                                      {evaluator3Option ? (
                                        <div className="flex min-h-0 flex-1 flex-col">
                                          <div className="flex items-center gap-1.5 mb-2">
                                            <span
                                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${isEvaluator3Inherited ? 'opacity-50' : ''}`}
                                              style={{
                                                background: evaluator3GradeCfg.bg,
                                                color: evaluator3GradeCfg.text,
                                                borderColor: evaluator3GradeCfg.border,
                                              }}
                                            >
                                              {evaluator3Option.grade}
                                            </span>
                                          </div>
                                          <p className={`text-[11px] bg-white border border-gray-200 rounded px-2 py-1.5 ${isEvaluator3Inherited ? 'text-gray-400' : 'text-gray-700'}`}>
                                            {evaluator3Option.text}
                                          </p>
                                          {selectedPE?.evaluator3FactorComments?.[key] ? (
                                            <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                              <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mb-1">
                                                Evaluator 3 Comment
                                              </div>
                                            <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">
                                                "{selectedPE.evaluator3FactorComments[key]}"
                                              </p>
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <p className="text-[12px] text-gray-500">—</p>
                                  )}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {(() => {
                      const computedTotal = computeManagerTotal(selectedPE);
                      const computedGrade = computeGrade(computedTotal);

                      // Task 13.7: Handle deliberation score display logic
                      const isCompleted = selectedPEStatus === 'completed';
                      const deliberationScore = selectedPE?.deliberationScore;
                      const originalTotal = getOriginalResolvedTotalScore(selectedPE);
                      const hasDeliberation = isCompleted && deliberationScore != null && deliberationScore !== originalTotal;

                      // When status is NOT 'completed': Show only totalScore
                      // When status IS 'completed' AND deliberationScore === totalScore: Show only totalScore
                      // When status IS 'completed' AND deliberationScore !== totalScore: Show both scores
                      if (!isCompleted) {
                        // Non-completed: simple display
                        const standard = (() => {
                          const grade = computedGrade;
                          const score = computedTotal;
                          return GRADE_DESCRIPTIONS[grade] || grade;
                        })();
                        return renderScoreSummaryCards({
                          totalScore: computedTotal,
                          equivalentRank: computedGrade,
                          standard,
                        });
                      }

                      if (!hasDeliberation) {
                        // Completed but no deliberation change: simple display
                        const standard = (() => {
                          const grade = computedGrade;
                          const score = computedTotal;
                          return GRADE_DESCRIPTIONS[grade] || grade;
                        })();
                        return renderScoreSummaryCards({
                          totalScore: computedTotal,
                          equivalentRank: computedGrade,
                          standard,
                        });
                      }

                      // Completed AND deliberationScore differs: show both side-by-side
                      const evaluatedGrade = computeGrade(computedTotal);
                      const finalGrade = computeGrade(deliberationScore);
                      const evaluatedStandard = (() => {
                        const grade = evaluatedGrade;
                        const score = computedTotal;
                        return GRADE_DESCRIPTIONS[grade] || grade;
                      })();
                      const finalStandard = (() => {
                        const grade = finalGrade;
                        const score = deliberationScore;
                        return GRADE_DESCRIPTIONS[grade] || grade;
                      })();

                      return (
                        <div className="mt-4 space-y-3">
                          {/* Score Changed Message */}
                          <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3">
                            <p className="text-[13px] text-amber-800">
                              ✓ Your final score was updated after management review.
                            </p>
                          </div>

                          {/* Side-by-side score display */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Left: Evaluated Total Score */}
                            <div className="p-3 bg-info-bg border border-blue-200 rounded-lg">
                              <div className="text-[11px] font-semibold uppercase text-blue-700 mb-2">
                                Evaluated Total Score
                              </div>
                              <div className="text-[24px] font-bold text-blue-900 mb-2">
                                {computedTotal}
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold"
                                  style={{
                                    background: GRADE_COLORS[evaluatedGrade]?.bg || GRADE_COLORS_8[evaluatedGrade]?.bg,
                                    color: GRADE_COLORS[evaluatedGrade]?.text || GRADE_COLORS_8[evaluatedGrade]?.text,
                                  }}
                                >
                                  {evaluatedGrade}
                                </span>
                                <span className="text-[11px] text-gray-600">
                                  {evaluatedStandard}
                                </span>
                              </div>
                            </div>

                            {/* Right: Final Deliberation Score (Bold) */}
                            <div className="p-3 bg-green-50 border border-green-300 rounded-lg shadow-sm">
                              <div className="text-[11px] font-semibold uppercase text-green-700 mb-2">
                                Final Score
                              </div>
                              <div className="text-[24px] font-bold text-green-900 mb-2">
                                {deliberationScore}
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold"
                                  style={{
                                    background: GRADE_COLORS[finalGrade]?.bg || GRADE_COLORS_8[finalGrade]?.bg,
                                    color: GRADE_COLORS[finalGrade]?.text || GRADE_COLORS_8[finalGrade]?.text,
                                  }}
                                >
                                  {finalGrade}
                                </span>
                                <span className="text-[11px] text-gray-600">
                                  {finalStandard}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : null}

                <div className="rounded-xl border border-gray-200 overflow-hidden shadow-sm">
                  <div className="bg-brand-primary px-4 py-3 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-200">
                        Section F — Overall Comment
                      </p>
                      <p className="text-[11px] text-blue-100 mt-0.5">
                        Admin overall evaluation comment
                      </p>
                    </div>
                  </div>
                  <div className="px-4 py-4 bg-white">
                      <p className="text-[13px] text-gray-700 leading-relaxed italic whitespace-pre-wrap break-words">
                        {sections.overallComment || selectedPE?.overallComment || '—'}
                      </p>
                    </div>
                </div>

                {canManageDiscussion && !selectedIsEvaluator ? (
                  <div className="space-y-3 border-t border-gray-200 pt-4">
                    <h4 className="text-[13px] font-semibold text-brand-primary">HR Remarks History</h4>
                    <div className="rounded-md bg-gray-50 border border-gray-200 px-3 py-2">
                      <p className="text-[12px] text-gray-700 whitespace-pre-wrap break-words">{selectedPE?.remarks || 'No HR remarks recorded.'}</p>
                    </div>
                  </div>
                ) : null}

                {canManageDiscussion && !selectedIsEvaluator ? (
                  <div className="space-y-4 border-t border-gray-200 pt-4">
                    <h4 className="text-[13px] font-semibold text-brand-primary">Disposition</h4>
                    <p className="text-[12px] text-gray-500">Set Disposition after the employee acknowledges the evaluation.</p>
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
                        onChange={(e) => { setDevelopmentNotesDraft(e.target.value); setIsFormDirty(true); }}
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
            {!['supervisor-rating', 'completed', 'acknowledged', 'administratively-closed'].includes(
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

      {/* Confirm bulk deliberation dialog */}
      <Modal
        isOpen={showBulkDeliberationCountryPicker}
        onClose={() => setShowBulkDeliberationCountryPicker(false)}
        title="Choose Country of Employment"
        size="sm"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowBulkDeliberationCountryPicker(false)} isDisabled={checkingBulkDeliberation}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleCheckBulkDeliberationCountry} isLoading={checkingBulkDeliberation} isDisabled={!bulkDeliberationCountry || checkingBulkDeliberation}>
              Review Eligible Evaluations
            </Button>
          </div>
        )}
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-600">Select one country. Only eligible Regular/Rank &amp; File evaluations for employees mapped to that country will be included.</p>
          <Select
            label="Country of Employment"
            name="bulkDeliberationCountry"
            value={bulkDeliberationCountry}
            onChange={(event) => {
              setBulkDeliberationCountry(event.target.value);
              setBulkDeliberationBlockers([]);
              setBulkDeliberationBlockerMessage('');
            }}
            placeholder="Select a country"
            isRequired
            options={BULK_DELIBERATION_COUNTRIES.map((country) => ({ value: country, label: country }))}
          />
          {bulkDeliberationBlockers.length > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3" role="alert">
              <div className="mb-2">
                <p className="text-sm font-semibold text-amber-950">Deliberation is blocked</p>
                <p className="mt-1 text-xs leading-5 text-amber-900">{bulkDeliberationBlockerMessage}</p>
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {bulkDeliberationBlockers.map((evaluation) => (
                  <div key={evaluation.id} className="rounded-md border border-amber-200/80 bg-white px-3 py-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <div>
                        <p className="text-[13px] font-semibold text-slate-900">{evaluation.employeeName}</p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {formatEvaluationTypeLabel(evaluation.evaluationType)} · {formatBulkEvaluationPeriod(evaluation.periodFrom, evaluation.periodTo)}
                        </p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {formatBulkEvaluationStatus(evaluation.status)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-4 text-amber-900">{evaluation.reason}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-amber-900">Complete the listed steps, then review the country again.</p>
            </div>
          ) : null}
        </div>
      </Modal>
      <ConfirmDialog
        isOpen={confirmBulkDeliberation}
        onClose={() => setConfirmBulkDeliberation(false)}
        onConfirm={handleConfirmBulkDeliberation}
        title="Start Bulk Deliberation"
        message={`Start deliberation for ${eligiblePECount} Regular/Rank & File evaluation(s) in ${reviewedBulkDeliberationCountry}? Only this country's eligible evaluations will be changed. Employees and evaluators will receive the existing email and in-app notifications.`}
        confirmLabel="Start Deliberation"
      />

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
                  {getSelfRateableKeys(selectedPE?.isLeadershipRole).map((key) => {
                    const factor = PE_CRITERIA[key];
                    const selfVal = selectedPE.scores?.[key]?.self;
                    const selfOpt = factor.options.find((o) => o.score === selfVal);
                    const gc = selfOpt ? (GRADE_COLORS[selfOpt.grade] || GRADE_COLORS_8[selfOpt.grade]) : null;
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
                        <p className="text-[11px] text-gray-700 leading-relaxed italic">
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
                      {reminderConfirm.target === 'employee' && reminderConfirm.status === 'completed'
                        ? 'This will notify the employee that acknowledgment is pending.'
                        : reminderConfirm.target === 'employee'
                          ? 'This will notify the employee that their rating is pending.'
                          : 'This will notify the supervisor that their rating is pending.'}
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

      {/* Reassign Evaluators Modal */}
      {reassignModal.show && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 p-6">
            {!reassignModal.passwordVerified ? (
              <>
                <h3 className="text-[16px] font-semibold text-gray-800 mb-4">
                  Confirm Your Password
                </h3>
                <p className="text-[13px] text-gray-600 mb-4">
                  Please enter your password to reassign evaluators.
                </p>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-[40px] px-3 border border-gray-300 rounded-md text-[14px] text-gray-700 bg-white outline-none focus:border-brand-accent mb-4"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handlePasswordVerify();
                    }
                  }}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setReassignModal({ show: false, passwordVerified: false });
                      setPasswordInput('');
                    }}
                    isDisabled={verifyingPassword}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handlePasswordVerify}
                    isLoading={verifyingPassword}
                    isDisabled={!passwordInput || verifyingPassword}
                  >
                    Confirm
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-[16px] font-semibold text-gray-800 mb-4">
                  Reassign Evaluators
                </h3>
                <p className="text-[13px] text-gray-600 mb-4">
                  Select new evaluators for this performance evaluation. Note: Setting evaluators to "None" may affect the evaluation workflow and status transitions.
                </p>
                <div className="space-y-4">
                  <div>
                    <label className="text-[12px] font-semibold text-gray-700 mb-1 block">Evaluator 1 (Supervisor)</label>
                    <EvaluatorDropdown
                      value={evaluator1Draft}
                      onChange={(id) => setEvaluator1Draft(id)}
                      evaluators={evaluators}
                      disabledIds={[String(selectedPE.evaluator2Id?._id || selectedPE.evaluator2Id), String(selectedPE.evaluator3Id?._id || selectedPE.evaluator3Id)].filter(Boolean)}
                      placeholder="Select Evaluator 1"
                      isLoading={false}
                      error={null}
                      allowNone={false}
                    />
                    <p className="text-[10px] text-gray-500 mt-1">Required. Cannot be cleared if other evaluators are assigned.</p>
                  </div>
                  <div>
                    <label className="text-[12px] font-semibold text-gray-700 mb-1 block">Evaluator 2</label>
                    <EvaluatorDropdown
                      value={evaluator2Draft}
                      onChange={(id) => {
                        setEvaluator2Draft(id);
                        // Auto-clear Evaluator 3 if Evaluator 2 is set to none
                        if (id === 'none' || id === '') {
                          setEvaluator3Draft('');
                        }
                      }}
                      evaluators={evaluators}
                      disabledIds={[String(selectedPE.evaluator1Id?._id || selectedPE.evaluator1Id || selectedPE.evaluatorId?._id || selectedPE.evaluatorId), String(selectedPE.evaluator3Id?._id || selectedPE.evaluator3Id)].filter(Boolean)}
                      placeholder="Select Evaluator 2"
                      isLoading={false}
                      error={null}
                      allowNone={true}
                    />
                    <p className="text-[10px] text-gray-500 mt-1">Optional. Required if Evaluator 3 is assigned.</p>
                  </div>
                  <div>
                    <label className="text-[12px] font-semibold text-gray-700 mb-1 block">Evaluator 3</label>
                    <EvaluatorDropdown
                      value={evaluator3Draft}
                      onChange={(id) => setEvaluator3Draft(id)}
                      evaluators={evaluators}
                      disabledIds={[String(selectedPE.evaluator1Id?._id || selectedPE.evaluator1Id || selectedPE.evaluatorId?._id || selectedPE.evaluatorId), String(selectedPE.evaluator2Id?._id || selectedPE.evaluator2Id)].filter(Boolean)}
                      placeholder="Select Evaluator 3 (Optional)"
                      isLoading={false}
                      error={(evaluator3Draft && evaluator3Draft !== 'none' && evaluator3Draft !== '') && (!evaluator2Draft || evaluator2Draft === 'none' || evaluator2Draft === '') ? 'Evaluator 2 must be assigned first' : null}
                      allowNone={true}
                    />
                    <p className="text-[10px] text-gray-500 mt-1">Optional. Requires Evaluator 2 to be assigned.</p>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-6">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setReassignModal({ show: false, passwordVerified: false });
                      setPasswordInput('');
                    }}
                    isDisabled={savingReassignment}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handleSaveReassignment}
                    isLoading={savingReassignment}
                    isDisabled={savingReassignment}
                  >
                    Save Changes
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Rating Submit Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!ratingSubmitConfirm}
        onClose={() => setRatingSubmitConfirm(null)}
        onConfirm={() => {
          if (ratingSubmitConfirm) {
            handleSubmitSupervisorRating(ratingSubmitConfirm);
            setRatingSubmitConfirm(null);
          }
        }}
        title="Submit Rating"
        message="Are you sure you want to submit this rating? This action cannot be undone."
        confirmLabel="Submit"
        isLoading={submitting}
        tone="success"
      />

      {/* Evaluator Override Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!evaluatorOverrideConfirm}
        onClose={() => setEvaluatorOverrideConfirm(null)}
        onConfirm={() => {
          if (evaluatorOverrideConfirm === 'evaluator2') {
            evaluator2PanelRef.current?.enterEditMode?.();
          } else if (evaluatorOverrideConfirm === 'evaluator3') {
            evaluator3PanelRef.current?.enterEditMode?.();
          }
          setEvaluatorOverrideConfirm(null);
        }}
        title="Override Scores"
        message="Are you sure you want to override the current scores? This will replace the existing ratings with your own."
        confirmLabel="Override"
        variant="danger"
        tone="warning"
      />

      {/* Evaluator Agree Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!evaluatorAgreeConfirm}
        onClose={() => setEvaluatorAgreeConfirm(null)}
        onConfirm={() => {
          if (evaluatorAgreeConfirm === 'evaluator2') {
            evaluator2PanelRef.current?.submitAgree?.();
          } else if (evaluatorAgreeConfirm === 'evaluator3') {
            evaluator3PanelRef.current?.submitAgree?.();
          }
          setEvaluatorAgreeConfirm(null);
        }}
        title="Agree with Scores"
        message="Are you sure you want to agree with the current scores? This will accept the existing ratings without changes."
        confirmLabel="Agree"
        tone="success"
      />

      {/* Delete PE Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 p-6">
            {!deletePasswordVerified ? (
              <>
                <h3 className="text-[16px] font-semibold text-gray-800 mb-4">
                  Confirm Your Password
                </h3>
                <p className="text-[13px] text-gray-600 mb-4">
                  Please enter your password to delete this performance evaluation.
                </p>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-[40px] px-3 border border-gray-300 rounded-md text-[14px] text-gray-700 bg-white outline-none focus:border-brand-accent mb-4"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleDeletePasswordVerify();
                    }
                  }}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setDeleteConfirm(null);
                      setPasswordInput('');
                    }}
                    isDisabled={verifyingPassword}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handleDeletePasswordVerify}
                    isLoading={verifyingPassword}
                    isDisabled={!passwordInput || verifyingPassword}
                  >
                    Confirm
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-[16px] font-semibold text-gray-800 mb-4">
                  Delete Performance Evaluation
                </h3>
                <p className="text-[13px] text-gray-600 mb-4">
                  Are you sure you want to delete this {deleteConfirm?.evaluationType} performance evaluation for {getEmployeeDisplayName(deleteConfirm?.employeeId)}? This will also delete all related notifications and logs. This action cannot be undone.
                </p>
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setDeleteConfirm(null);
                      setDeletePasswordVerified(false);
                      setPasswordInput('');
                    }}
                    isDisabled={deletingPE}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={handleDeletePE}
                    isLoading={deletingPE}
                    isDisabled={deletingPE}
                  >
                    Delete
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

