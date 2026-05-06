import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../lib/api.js';
import {
  Button,
  Card,
  ConfirmDialog,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  Select,
  StatCard,
  StatusBadge,
  Table,
  Toast,
  FiltersBar,
  PaginationBar,
} from '../../components/ui';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  return fallback;
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const toDateInputValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

const getEmployeeName = (employee) => {
  const firstName = employee?.personalInfo?.firstName || employee?.personalInfo?.givenName || '';
  const lastName = employee?.personalInfo?.lastName || employee?.personalInfo?.surname || '';
  const fullName = `${firstName} ${lastName}`.trim();
  return fullName || employee?.email || 'Employee';
};

const getReviewerName = (reviewer) => {
  if (!reviewer) return '—';
  const firstName = reviewer?.personalInfo?.firstName || reviewer?.personalInfo?.givenName || '';
  const lastName = reviewer?.personalInfo?.lastName || reviewer?.personalInfo?.surname || '';
  const fullName = `${firstName} ${lastName}`.trim();
  return fullName || reviewer?.email || '—';
};

const toBadgeStatus = (status) => {
  if (status === 'not-submitted') return 'not-started';
  if (status === 'compliant') return 'approved';
  if (status === 'rejected') return 'rejected';
  return 'pending';
};

const getEmployeeLifecycleStatus = (employee) => {
  const rawStatus = String(
    employee?.status
    || employee?.employmentStatus
    || (employee?.isActive === false ? 'inactive' : 'active')
    || ''
  ).toLowerCase();

  if (rawStatus === 'terminated') return 'terminated';
  if (rawStatus === 'inactive') return 'inactive';
  return employee?.isActive === false ? 'inactive' : 'active';
};

const isEmployeeVisibleInDetail = (employee) => {
  if (!employee) return false;
  if (employee?.terminatedAt) return false;
  const lifecycleStatus = getEmployeeLifecycleStatus(employee);
  return lifecycleStatus !== 'inactive' && lifecycleStatus !== 'terminated';
};

const getAssignmentLastUpdated = (assignment) => (
  assignment?.latestSubmission?.reviewedAt
  || assignment?.latestSubmission?.updatedAt
  || assignment?.latestSubmission?.submittedAt
  || assignment?.updatedAt
  || assignment?.createdAt
  || assignment?.dueDate
  || null
);

const getAssignmentUrgencyRank = (assignment) => {
  const now = Date.now();
  const dueTime = assignment?.dueDate ? new Date(assignment.dueDate).getTime() : Number.POSITIVE_INFINITY;
  const isOverdue = Number.isFinite(dueTime) && dueTime < now && assignment?.status !== 'compliant';
  const isDueSoon = Number.isFinite(dueTime) && dueTime >= now && dueTime - now <= 7 * 24 * 60 * 60 * 1000 && assignment?.status !== 'compliant';

  if (assignment?.status === 'rejected') return 0;
  if (isOverdue) return 1;
  if (assignment?.status === 'pending') return 2;
  if (assignment?.status === 'not-submitted') return isDueSoon ? 3 : 4;
  if (isDueSoon) return 5;
  if (assignment?.status === 'compliant') return 7;
  return 6;
};

const getAssignmentTimingStatus = (assignment) => {
  const dueTime = assignment?.dueDate ? new Date(assignment.dueDate).getTime() : Number.NaN;
  if (Number.isNaN(dueTime) || assignment?.status === 'compliant') return '';
  const now = Date.now();
  if (dueTime < now) return 'overdue';
  if (dueTime - now <= 7 * 24 * 60 * 60 * 1000) return 'due-soon';
  return '';
};

const isSameDay = (valueA, valueB) => {
  if (!valueA || !valueB) return false;
  const a = new Date(valueA);
  const b = new Date(valueB);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false;
  return a.toDateString() === b.toDateString();
};

const getRequirementStatus = (requirement) => {
  return requirement?.isActive === false ? 'inactive' : 'active';
};

export default function AdminCompliance() {
  const [requirements, setRequirements] = useState([]);
  const [requirementsPage, setRequirementsPage] = useState(1);
  const [requirementsPagination, setRequirementsPagination] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [openMenuId, setOpenMenuId] = useState(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, right: 0 });
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedDetailRequirement, setSelectedDetailRequirement] = useState(null);
  const [detailAssignments, setDetailAssignments] = useState([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailFilter, setDetailFilter] = useState('all');
  const [reminderConfirm, setReminderConfirm] = useState(null);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [lastReminderSentAtByAssignment, setLastReminderSentAtByAssignment] = useState({});

  const fetchDetailAssignments = useCallback(async (requirementId) => {
    if (!requirementId) return;
    try {
      setIsLoadingDetail(true);
      const res = await api.get(`/compliance/requirements/${requirementId}/assignments`);
      const list = res.data?.data || [];
      setDetailAssignments(Array.isArray(list) ? list : []);
    } catch (err) {
      setDetailAssignments([]);
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  const [assignments, setAssignments] = useState([]);
  const [recentSubmissions, setRecentSubmissions] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingAssignments, setIsLoadingAssignments] = useState(false);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState(false);

  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);

  const [editingRequirement, setEditingRequirement] = useState(null);
  const [assignTargetRequirement, setAssignTargetRequirement] = useState(null);
  const [reviewTarget, setReviewTarget] = useState(null);

  const [reviewStatus, setReviewStatus] = useState('compliant');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState('requirements');

  const [requirementsSearch, setRequirementsSearch] = useState('');
  const [requirementsTypeFilter, setRequirementsTypeFilter] = useState('all');

  const [submissionsSearch, setSubmissionsSearch] = useState('');
  const [submissionsStatusFilter, setSubmissionsStatusFilter] = useState('all');
  const [submissionsRequirementFilter, setSubmissionsRequirementFilter] = useState('all');

  const [templateForm, setTemplateForm] = useState({
    title: '',
    description: '',
    isRecurring: 'false',
    recurrenceMonths: '0',
  });

  const [assignDefaultDueDate, setAssignDefaultDueDate] = useState('');
  const [assignEmployeeSearch, setAssignEmployeeSearch] = useState('');
  const [assignSelections, setAssignSelections] = useState({});

  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    action: '',
    requirement: null,
  });

  const fetchRequirements = useCallback(async (includeInactive = false) => {
    const params = includeInactive ? { showInactive: true } : {};
    params.page = requirementsPage;
    params.limit = 20;
    const res = await api.get('/compliance/requirements', { params });
    const list = res.data?.data || res.data?.requirements || [];
    setRequirements(Array.isArray(list) ? list : []);
    const apiPagination = res.data?.pagination ?? res.data?.data?.pagination ?? null;
    if (apiPagination) {
      setRequirementsPagination(apiPagination);
    } else if (typeof res.data?.total === 'number' || typeof res.data?.data?.total === 'number' || typeof res.data?.totalPages === 'number' || typeof res.data?.data?.totalPages === 'number') {
      const total = res.data?.total ?? res.data?.data?.total ?? list.length;
      const totalPages = res.data?.totalPages ?? res.data?.data?.totalPages ?? Math.max(1, Math.ceil(total / params.limit));
      setRequirementsPagination({ page: params.page, limit: params.limit, total, totalPages });
    } else if (list.length > 0) {
      setRequirementsPagination({ page: params.page, limit: params.limit, total: list.length, totalPages: 1 });
    } else {
      setRequirementsPagination(null);
    }
  }, [requirementsPage]);

  const fetchEmployees = useCallback(async () => {
    const res = await api.get('/employees', { params: { page: 1, limit: 500 } });
    const list = res.data?.data?.employees || [];
    setEmployees(Array.isArray(list) ? list : []);
  }, []);

  const fetchAssignments = useCallback(async () => {
    try {
      setIsLoadingAssignments(true);
      const res = await api.get('/compliance/assignments');
      const list = res.data?.data || [];
      setAssignments(Array.isArray(list) ? list : []);
    } finally {
      setIsLoadingAssignments(false);
    }
  }, []);

  const fetchRecentSubmissions = useCallback(async () => {
    try {
      setIsLoadingSubmissions(true);
      const res = await api.get('/compliance/submissions/recent');
      const list = res.data?.data || [];
      setRecentSubmissions(Array.isArray(list) ? list : []);
    } finally {
      setIsLoadingSubmissions(false);
    }
  }, []);

  const refreshAdminData = useCallback(async () => {
    await Promise.all([fetchRequirements(true), fetchAssignments(), fetchRecentSubmissions()]);
  }, [fetchRequirements, fetchAssignments, fetchRecentSubmissions]);

  useEffect(() => {
    const load = async () => {
      try {
        setIsLoading(true);
        setError('');
        await Promise.all([
          fetchRequirements(true),
          fetchEmployees(),
          fetchAssignments(),
        ]);
      } catch (err) {
        setError(extractErrorMessage(err, 'Failed to load compliance data'));
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [fetchRequirements, fetchEmployees, fetchAssignments]);

  useEffect(() => { setRequirementsPage(1); }, [requirementsSearch, requirementsTypeFilter, statusFilter]);

  useEffect(() => {
    if (activeTab === 'submissions') {
      fetchRecentSubmissions().catch((err) => {
        setToastType('error');
        setToastMessage(extractErrorMessage(err, 'Failed to load recent submissions'));
      });
    }
  }, [activeTab, fetchRecentSubmissions]);

  useEffect(() => {
    if (!openMenuId) return;
    const handleClick = () => setOpenMenuId(null);
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, [openMenuId]);

  const assignmentLookupByRequirementAndEmployee = useMemo(() => {
    const map = new Map();
    assignments.forEach((assignment) => {
      const requirementId = String(assignment?.complianceDocumentId?._id || assignment?.complianceDocumentId || '');
      const employeeId = String(assignment?.employeeId?._id || assignment?.employeeId || '');
      if (!requirementId || !employeeId) return;
      map.set(`${requirementId}:${employeeId}`, assignment);
    });
    return map;
  }, [assignments]);

  const summaryStats = useMemo(() => {
    const totalTemplates = requirements.length;
    const totalAssigned = assignments.length;
    const totalCompliant = assignments.filter((item) => item.status === 'compliant').length;
    const totalPending = assignments.filter((item) => item.status === 'pending').length;
    return { totalTemplates, totalAssigned, totalCompliant, totalPending };
  }, [requirements, assignments]);

  const filteredRequirements = useMemo(() => {
    const q = requirementsSearch.trim().toLowerCase();
    return requirements.filter((requirement) => {
      const status = getRequirementStatus(requirement);
      const matchesStatus = statusFilter === 'all' || status === statusFilter;
      const matchesSearch = !q
        || requirement.title?.toLowerCase().includes(q)
        || requirement.description?.toLowerCase().includes(q);
      const matchesType = requirementsTypeFilter === 'all'
        || (requirementsTypeFilter === 'one-time' && !requirement.isRecurring)
        || (requirementsTypeFilter === 'recurring' && requirement.isRecurring);
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [requirements, requirementsSearch, requirementsTypeFilter, statusFilter]);

  const submissionRows = useMemo(() => {
    const assignmentById = new Map(
      assignments.map((assignment) => [String(assignment._id), assignment])
    );

    const submittedRows = recentSubmissions.map((submission) => {
      const assignmentId = String(submission?.complianceAssignmentId?._id || submission?.complianceAssignmentId || '');
      const assignment = assignmentById.get(assignmentId);
      const requirement = submission?.complianceDocumentId || assignment?.complianceDocumentId || null;
      const employee = submission?.employeeId || assignment?.employeeId || null;
      const dueDate = submission?.complianceAssignmentId?.dueDate || assignment?.dueDate || null;

      return {
        key: String(submission._id),
        submissionId: submission._id,
        assignmentId,
        requirement,
        employee,
        status: submission.status || 'pending',
        fileUrl: submission.fileUrl || '',
        submittedAt: submission.submittedAt || null,
        dueDate,
        reviewedBy: submission.reviewedBy || null,
        reviewedAt: submission.reviewedAt || null,
        rejectionReason: submission.rejectionReason || '',
      };
    });

    const recentAssignmentIds = new Set(
      submittedRows.map((row) => row.assignmentId).filter(Boolean)
    );

    const notSubmittedRows = assignments
      .filter((assignment) => {
        const assignmentId = String(assignment._id);
        const hasRecent = recentAssignmentIds.has(assignmentId);
        const hasUploadedFile = Boolean(assignment?.latestSubmission?.fileUrl);
        return !hasRecent && !hasUploadedFile;
      })
      .map((assignment) => ({
        key: `not-submitted-${assignment._id}`,
        submissionId: '',
        assignmentId: String(assignment._id),
        requirement: assignment.complianceDocumentId || null,
        employee: assignment.employeeId || null,
        status: 'not-submitted',
        fileUrl: '',
        submittedAt: null,
        dueDate: assignment.dueDate || null,
        reviewedBy: null,
        reviewedAt: null,
        rejectionReason: '',
      }));

    return [...submittedRows, ...notSubmittedRows];
  }, [recentSubmissions, assignments]);

  const filteredSubmissionRows = useMemo(() => {
    const q = submissionsSearch.trim().toLowerCase();
    return submissionRows.filter((row) => {
      const employeeName = getEmployeeName(row.employee).toLowerCase();
      const requirementTitle = String(row.requirement?.title || '').toLowerCase();
      const matchesSearch = !q || employeeName.includes(q) || requirementTitle.includes(q);

      const matchesStatus = submissionsStatusFilter === 'all' || row.status === submissionsStatusFilter;

      const requirementId = String(row.requirement?._id || '');
      const matchesRequirement = submissionsRequirementFilter === 'all'
        || requirementId === submissionsRequirementFilter;

      return matchesSearch && matchesStatus && matchesRequirement;
    });
  }, [submissionRows, submissionsSearch, submissionsStatusFilter, submissionsRequirementFilter]);

  const requirementsPaginationView = useMemo(() => ({
    page: requirementsPagination?.page || requirementsPage,
    limit: requirementsPagination?.limit || 20,
    total: requirementsPagination?.total ?? filteredRequirements.length,
    totalPages: Math.max(1, requirementsPagination?.totalPages || Math.ceil((requirementsPagination?.total ?? filteredRequirements.length) / (requirementsPagination?.limit || 20))),
    hasPrevPage: requirementsPagination?.hasPrevPage ?? ((requirementsPagination?.page || requirementsPage) > 1),
    hasNextPage: requirementsPagination?.hasNextPage ?? ((requirementsPagination?.page || requirementsPage) < Math.max(1, requirementsPagination?.totalPages || Math.ceil((requirementsPagination?.total ?? filteredRequirements.length) / (requirementsPagination?.limit || 20)))),
  }), [requirementsPagination, requirementsPage, filteredRequirements.length]);

  const submissionsPaginationView = useMemo(() => ({
    page: 1,
    limit: 20,
    total: filteredSubmissionRows.length,
    totalPages: Math.max(1, Math.ceil(filteredSubmissionRows.length / 20)),
    hasPrevPage: false,
    hasNextPage: false,
  }), [filteredSubmissionRows.length]);

  const visibleDetailAssignments = useMemo(() => {
    return detailAssignments
      .filter((assignment) => isEmployeeVisibleInDetail(assignment.employeeId))
      .sort((a, b) => {
        const rankDiff = getAssignmentUrgencyRank(a) - getAssignmentUrgencyRank(b);
        if (rankDiff !== 0) return rankDiff;

        const dueA = a?.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
        const dueB = b?.dueDate ? new Date(b.dueDate).getTime() : Number.POSITIVE_INFINITY;
        if (dueA !== dueB) return dueA - dueB;

        return getEmployeeName(a.employeeId).localeCompare(getEmployeeName(b.employeeId));
      });
  }, [detailAssignments]);

  const hiddenInactiveDetailCount = useMemo(() => {
    return detailAssignments.length - visibleDetailAssignments.length;
  }, [detailAssignments, visibleDetailAssignments]);

  const detailSummary = useMemo(() => {
    return visibleDetailAssignments.reduce((acc, assignment) => {
      const timingStatus = getAssignmentTimingStatus(assignment);
      acc.assigned += 1;
      if (assignment.status === 'compliant') {
        acc.completed += 1;
      } else {
        acc.attention += 1;
      }
      if (timingStatus === 'overdue') acc.overdue += 1;
      if (timingStatus === 'due-soon') acc.dueSoon += 1;
      return acc;
    }, {
      assigned: 0,
      attention: 0,
      completed: 0,
      overdue: 0,
      dueSoon: 0,
    });
  }, [visibleDetailAssignments]);

  const filteredDetailAssignments = useMemo(() => {
    if (detailFilter === 'attention') {
      return visibleDetailAssignments.filter((assignment) => assignment.status !== 'compliant');
    }
    if (detailFilter === 'completed') {
      return visibleDetailAssignments.filter((assignment) => assignment.status === 'compliant');
    }
    return visibleDetailAssignments;
  }, [visibleDetailAssignments, detailFilter]);

  const detailFilterOptions = useMemo(() => ([
    { key: 'all', label: 'All Employees' },
    { key: 'attention', label: 'Needs Attention' },
    { key: 'completed', label: 'Completed' },
  ]), []);

  const detailRequirementStatus = useMemo(() => {
    if (!selectedDetailRequirement) return 'active';
    return selectedDetailRequirement.isActive === false ? 'inactive' : 'active';
  }, [selectedDetailRequirement]);

  const requirementColumns = useMemo(
    () => [
      {
        key: 'title',
        label: 'Requirement',
        render: (row) => <span className="font-medium text-gray-900">{row.title}</span>,
      },
      {
        key: 'type',
        label: 'Type',
        render: (row) => (
          <span className="text-sm">{row.isRecurring ? `Recurring (${row.recurrenceMonths} months)` : 'One-time'}</span>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        render: (row) => {
          const requirementStatus = getRequirementStatus(row);
          if (requirementStatus === 'inactive') {
            return (
              <span className="inline-flex items-center gap-1.5 rounded-full font-medium border px-2 py-0.5 text-[10px] bg-amber-50 text-amber-700 border-amber-200">
                Inactive
              </span>
            );
          }
          return <StatusBadge status="active" size="sm" />;
        },
      },
      {
        key: 'description',
        label: 'Description',
        render: (row) => <span className="text-sm text-gray-600">{row.description || 'No description'}</span>,
      },
      {
        key: 'actions',
        label: 'Actions',
        render: (row) => (
          <div className="flex gap-2 items-center">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelectedDetailRequirement(row);
                setIsDetailOpen(true);
                setDetailFilter('all');
                fetchDetailAssignments(row._id);
              }}
            >
              View
            </Button>
            <Button
              size="sm"
              variant="action-blue"
              onClick={() => {
                setAssignTargetRequirement(row);
                setAssignDefaultDueDate('');
                setAssignEmployeeSearch('');
                const nextSelections = {};
                employees.forEach((employee) => {
                  const employeeId = String(employee._id);
                  const existing = assignmentLookupByRequirementAndEmployee.get(`${row._id}:${employeeId}`);
                  nextSelections[employeeId] = {
                    selected: Boolean(existing),
                    dueDate: existing ? toDateInputValue(existing.dueDate) : '',
                  };
                });
                setAssignSelections(nextSelections);
                setIsAssignModalOpen(true);
              }}
            >
              Assign Employees
            </Button>
            <div>
              <Button
                size="sm"
                variant="secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  setMenuPosition({ top: rect.bottom + window.scrollY, right: window.innerWidth - rect.right });
                  setOpenMenuId(openMenuId === row._id ? null : row._id);
                }}
              >
                …
              </Button>
              {openMenuId === row._id ? (
                <div
                  className="fixed w-40 bg-white border border-gray-200 rounded-md shadow-lg z-50"
                  style={{ top: menuPosition.top, right: menuPosition.right }}
                >
                  <button
                    className="w-full text-left px-4 py-2 text-sm hover:bg-gray-100"
                    onClick={() => {
                      setEditingRequirement(row);
                      setTemplateForm({
                        title: row.title || '',
                        description: row.description || '',
                        isRecurring: row.isRecurring ? 'true' : 'false',
                        recurrenceMonths: String(row.recurrenceMonths || 0),
                      });
                      setIsTemplateModalOpen(true);
                      setOpenMenuId(null);
                    }}
                  >
                    Edit
                  </button>
                  {row.isActive === false ? (
                    <button
                      className="w-full text-left px-4 py-2 text-sm hover:bg-gray-100"
                      onClick={() => {
                        setConfirmDialog({ isOpen: true, action: 'reactivate', requirement: row });
                        setOpenMenuId(null);
                      }}
                    >
                      Reactivate
                    </button>
                  ) : (
                    <button
                      className="w-full text-left px-4 py-2 text-sm hover:bg-gray-100"
                      onClick={() => {
                        setConfirmDialog({ isOpen: true, action: 'deactivate', requirement: row });
                        setOpenMenuId(null);
                      }}
                    >
                      Deactivate
                    </button>
                  )}
                  <button
                    className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-gray-100"
                    onClick={() => {
                      setConfirmDialog({ isOpen: true, action: 'delete', requirement: row });
                      setOpenMenuId(null);
                    }}
                  >
                    Delete
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ),
      },
    ],
    [employees, assignmentLookupByRequirementAndEmployee, openMenuId]
  );

  const submissionColumns = useMemo(
    () => [
      {
        key: 'requirement',
        label: 'Requirement',
        render: (row) => <span className="font-medium text-gray-900">{row.requirement?.title || 'Unknown'}</span>,
      },
      {
        key: 'employee',
        label: 'Employee',
        render: (row) => (
          <div>
            <div className="font-medium text-gray-900">{getEmployeeName(row.employee)}</div>
            <div className="text-xs text-gray-500">{row.employee?.email || '—'}</div>
          </div>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        render: (row) => <StatusBadge status={toBadgeStatus(row.status)} size="sm" />,
      },
      {
        key: 'file',
        label: 'File',
        render: (row) => (
          row.fileUrl ? (
            <a href={row.fileUrl} target="_blank" rel="noreferrer" className="text-brand-accent hover:underline text-xs">
              View File
            </a>
          ) : (
            <span className="text-xs text-gray-500">No File</span>
          )
        ),
      },
      {
        key: 'submittedAt',
        label: 'Submitted Date',
        render: (row) => <span>{formatDate(row.submittedAt)}</span>,
      },
      {
        key: 'dueDate',
        label: 'Due Date',
        render: (row) => <span>{formatDate(row.dueDate)}</span>,
      },
      {
        key: 'reviewedBy',
        label: 'Reviewed By',
        render: (row) => (
          row.reviewedAt ? (
            <div>
              <div className="text-sm text-gray-800 font-medium">{getReviewerName(row.reviewedBy)}</div>
              <div className="text-xs text-gray-500">{formatDateTime(row.reviewedAt)}</div>
            </div>
          ) : (
            <span className="text-xs text-gray-500">Not reviewed</span>
          )
        ),
      },
      {
        key: 'rejectionReason',
        label: 'Rejection Note',
        render: (row) => (
          row.status === 'rejected' ? (
            <span className="text-xs text-danger-text">{row.rejectionReason || '—'}</span>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          )
        ),
      },
      {
        key: 'actions',
        label: 'Actions',
        render: (row) => {
          const isReviewable = Boolean(row.submissionId && row.fileUrl);
          return (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="action-blue"
                isDisabled={!isReviewable}
                onClick={() => {
                  if (!isReviewable) return;
                  setReviewTarget(row);
                  setReviewStatus('compliant');
                  setRejectionReason('');
                }}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger-outline"
                isDisabled={!isReviewable}
                onClick={() => {
                  if (!isReviewable) return;
                  setReviewTarget(row);
                  setReviewStatus('rejected');
                  setRejectionReason('');
                }}
              >
                Reject
              </Button>
            </div>
          );
        },
      },
    ],
    []
  );

  const filteredAssignEmployees = useMemo(() => {
    const q = assignEmployeeSearch.trim().toLowerCase();
    return employees.filter((employee) => {
      const name = getEmployeeName(employee).toLowerCase();
      const email = String(employee?.email || '').toLowerCase();
      return !q || name.includes(q) || email.includes(q);
    });
  }, [employees, assignEmployeeSearch]);

  const existingAssignmentsForTarget = useMemo(() => {
    if (!assignTargetRequirement?._id) return new Map();
    const map = new Map();
    assignments.forEach((assignment) => {
      const requirementId = String(assignment?.complianceDocumentId?._id || assignment?.complianceDocumentId || '');
      if (requirementId !== String(assignTargetRequirement._id)) return;
      const employeeId = String(assignment?.employeeId?._id || assignment?.employeeId || '');
      map.set(employeeId, assignment);
    });
    return map;
  }, [assignTargetRequirement, assignments]);

  const selectedAssignEntries = useMemo(() => (
    Object.entries(assignSelections).filter(([, value]) => Boolean(value?.selected))
  ), [assignSelections]);

  const selectedAssignCount = selectedAssignEntries.length;

  const visibleSelectedAssignCount = useMemo(() => (
    filteredAssignEmployees.reduce((count, employee) => {
      const employeeId = String(employee._id);
      return count + (assignSelections[employeeId]?.selected ? 1 : 0);
    }, 0)
  ), [filteredAssignEmployees, assignSelections]);

  const allVisibleAssignSelected = filteredAssignEmployees.length > 0
    && visibleSelectedAssignCount === filteredAssignEmployees.length;

  const handleSaveTemplate = async () => {
    const title = String(templateForm.title || '').trim();
    const description = String(templateForm.description || '').trim();
    const isRecurring = templateForm.isRecurring === 'true';
    const recurrenceMonths = Number(templateForm.recurrenceMonths || 0);

    if (!title) {
      setToastType('error');
      setToastMessage('Title is required');
      return;
    }

    if (isRecurring && recurrenceMonths <= 0) {
      setToastType('error');
      setToastMessage('Recurrence months must be greater than 0 for recurring requirements');
      return;
    }

    try {
      setIsSubmitting(true);
      if (editingRequirement?._id) {
        await api.patch(`/compliance/requirements/${editingRequirement._id}`, {
          title,
          description,
          isRecurring,
          recurrenceMonths,
        });
        setToastType('success');
        setToastMessage('Requirement updated');
      } else {
        await api.post('/compliance/requirements', {
          title,
          description,
          isRecurring,
          recurrenceMonths,
        });
        setToastType('success');
        setToastMessage('Requirement created');
      }

      setIsTemplateModalOpen(false);
      setEditingRequirement(null);
      setTemplateForm({
        title: '',
        description: '',
        isRecurring: 'false',
        recurrenceMonths: '0',
      });

      await fetchRequirements(true);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to save requirement'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAssignEmployees = async () => {
    if (!assignTargetRequirement?._id) return;

    const selectedEmployees = Object.entries(assignSelections)
      .filter(([, value]) => Boolean(value?.selected))
      .map(([employeeId, value]) => ({
        employeeId,
        dueDate: String(value?.dueDate || '').trim() || undefined,
      }));

    if (selectedEmployees.length === 0) {
      setToastType('error');
      setToastMessage('Select at least one employee to assign');
      return;
    }

    const hasInvalidDueDate = selectedEmployees.some((item) => !item.dueDate) && !assignDefaultDueDate;
    if (hasInvalidDueDate) {
      setToastType('error');
      setToastMessage('Provide a default due date or per-employee due dates');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.post(`/compliance/requirements/${assignTargetRequirement._id}/assign`, {
        defaultDueDate: assignDefaultDueDate || undefined,
        employees: selectedEmployees,
      });

      setToastType('success');
      setToastMessage('Employees assigned successfully');
      setIsAssignModalOpen(false);
      setAssignTargetRequirement(null);
      setAssignDefaultDueDate('');
      setAssignEmployeeSearch('');
      setAssignSelections({});

      await refreshAdminData();
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to assign employees'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReviewSubmission = async () => {
    if (!reviewTarget?.submissionId) {
      setToastType('error');
      setToastMessage('Cannot review a submission that has not been uploaded');
      return;
    }

    if (reviewStatus === 'rejected' && !String(rejectionReason || '').trim()) {
      setToastType('error');
      setToastMessage('Rejection reason is required');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.patch(`/compliance/submissions/${reviewTarget.submissionId}/review`, {
        status: reviewStatus,
        rejectionReason: String(rejectionReason || '').trim(),
      });

      setReviewTarget(null);
      setRejectionReason('');
      setToastType('success');
      setToastMessage(`Submission ${reviewStatus === 'compliant' ? 'approved' : 'rejected'}`);

      await refreshAdminData();
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to review submission'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const openReminderConfirm = useCallback((assignment) => {
    setReminderConfirm({
      assignmentId: assignment._id,
      employeeName: getEmployeeName(assignment.employeeId),
      requirementTitle: selectedDetailRequirement?.title || 'this requirement',
      lastReminderSentAt: lastReminderSentAtByAssignment[assignment._id] || null,
    });
  }, [lastReminderSentAtByAssignment, selectedDetailRequirement]);

  const closeReminderConfirm = useCallback(() => {
    setReminderConfirm(null);
  }, []);

  const handleSendAssignmentReminder = useCallback(async (assignmentId) => {
    try {
      setSendingReminder(true);
      await api.post(`/compliance/assignments/${assignmentId}/remind`);
      const reminderSentAt = new Date().toISOString();
      setLastReminderSentAtByAssignment((prev) => ({
        ...prev,
        [assignmentId]: reminderSentAt,
      }));
      setToastType('success');
      setToastMessage('Reminder sent successfully');
      setReminderConfirm(null);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to send reminder'));
    } finally {
      setSendingReminder(false);
    }
  }, []);

  const confirmReminderSend = useCallback(async () => {
    if (!reminderConfirm?.assignmentId) return;
    const isBlockedToday = reminderConfirm.lastReminderSentAt
      ? isSameDay(reminderConfirm.lastReminderSentAt, new Date())
      : false;
    if (isBlockedToday) return;
    await handleSendAssignmentReminder(reminderConfirm.assignmentId);
  }, [handleSendAssignmentReminder, reminderConfirm]);

  const handleConfirmAction = async () => {
    const { action, requirement } = confirmDialog;
    if (!requirement?._id || !action) return;

    try {
      setIsSubmitting(true);
      if (action === 'delete') {
        await api.delete(`/compliance/requirements/${requirement._id}`);
        setToastType('success');
        setToastMessage('Requirement deleted');
      } else if (action === 'deactivate') {
        await api.patch(`/compliance/requirements/${requirement._id}/deactivate`);
        setToastType('success');
        setToastMessage('Requirement deactivated');
      } else if (action === 'reactivate') {
        await api.patch(`/compliance/requirements/${requirement._id}/reactivate`);
        setToastType('success');
        setToastMessage('Requirement reactivated');
      }
      setConfirmDialog({ isOpen: false, action: '', requirement: null });
      await fetchRequirements(true);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, `Failed to ${action} requirement`));
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDialogConfig = useMemo(() => {
    const { action, requirement } = confirmDialog;
    if (action === 'delete') {
      return {
        title: 'Delete Requirement?',
        message: `Are you sure you want to delete "${requirement?.title || 'this requirement'}"? This action cannot be undone.`,
        confirmLabel: 'Delete',
        variant: 'danger',
        tone: 'danger',
      };
    }
    if (action === 'deactivate') {
      return {
        title: 'Deactivate Requirement?',
        message: `Deactivate "${requirement?.title || 'this requirement'}"? It will no longer be assignable to employees.`,
        confirmLabel: 'Deactivate',
        variant: 'danger',
        tone: 'warning',
      };
    }
    if (action === 'reactivate') {
      return {
        title: 'Reactivate Requirement?',
        message: `Reactivate "${requirement?.title || 'this requirement'}"? It will become assignable to employees again.`,
        confirmLabel: 'Reactivate',
        variant: 'primary',
        tone: 'success',
      };
    }
    return { title: '', message: '', confirmLabel: 'Confirm', variant: 'primary', tone: 'warning' };
  }, [confirmDialog]);

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Compliance"
        subtitle="Manage compliance requirements, employee assignments, and submissions."
        action={(
          <Button
            onClick={() => {
              setEditingRequirement(null);
              setTemplateForm({
                title: '',
                description: '',
                isRecurring: 'false',
                recurrenceMonths: '0',
              });
              setIsTemplateModalOpen(true);
            }}
          >
            New Requirement
          </Button>
        )}
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-danger-text">{error}</div>
      ) : null}

      {toastMessage ? (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total Templates"
          value={summaryStats.totalTemplates}
          valueClassName="text-brand-primary"
          isLoading={isLoading}
        />
        <StatCard
          title="Total Assigned"
          value={summaryStats.totalAssigned}
          valueClassName="text-brand-primary"
          isLoading={isLoading}
        />
        <StatCard
          title="Total Compliant"
          value={summaryStats.totalCompliant}
          valueClassName="text-green-600"
          isLoading={isLoading}
        />
        <StatCard
          title="Total Pending"
          value={summaryStats.totalPending}
          valueClassName="text-amber-600"
          isLoading={isLoading}
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('requirements')}
          className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${activeTab === 'requirements' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
        >
          Requirements
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('submissions')}
          className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${activeTab === 'submissions' ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
        >
          Submissions
        </button>
      </div>

      {activeTab === 'requirements' ? (
        <>
          <FiltersBar
            onReset={() => {
              setRequirementsSearch('');
              setRequirementsTypeFilter('all');
              setStatusFilter('all');
            }}
            onRefresh={() => fetchRequirements()}
            isLoading={isLoading}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
              <input
                type="text"
                placeholder="Search requirements..."
                value={requirementsSearch}
                onChange={(e) => setRequirementsSearch(e.target.value)}
                className="w-80 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Type</span>
              <Select
                label=""
                name="requirementsType"
                value={requirementsTypeFilter}
                onChange={(e) => setRequirementsTypeFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Types' },
                  { value: 'one-time', label: 'One-time' },
                  { value: 'recurring', label: 'Recurring' },
                ]}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Status</span>
              <Select
                label=""
                name="statusFilter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ]}
              />
            </div>
          </FiltersBar>

          <Table
            columns={requirementColumns}
            data={filteredRequirements}
            isLoading={isLoading}
            emptyMessage="No compliance requirements found"
            rowClassName={row => row.isActive === false ? 'opacity-60 bg-gray-50' : ''}
          />
          <div className="mt-3">
            <PaginationBar pagination={requirementsPaginationView} onPageChange={setRequirementsPage} compact />
          </div>
        </>
      ) : (
        <>
          <FiltersBar
            onReset={() => {
              setSubmissionsSearch('');
              setSubmissionsStatusFilter('all');
              setSubmissionsRequirementFilter('all');
            }}
            onRefresh={() => fetchAssignments()}
            isLoading={isLoadingAssignments || isLoadingSubmissions}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
              <input
                type="text"
                placeholder="Search employee or requirement..."
                value={submissionsSearch}
                onChange={(e) => setSubmissionsSearch(e.target.value)}
                className="w-64 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Status</span>
              <Select
                label=""
                name="submissionsStatus"
                value={submissionsStatusFilter}
                onChange={(e) => setSubmissionsStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'compliant', label: 'Compliant' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'rejected', label: 'Rejected' },
                  { value: 'not-submitted', label: 'Not Submitted' },
                ]}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Requirement</span>
              <Select
                label=""
                name="submissionsRequirement"
                value={submissionsRequirementFilter}
                onChange={(e) => setSubmissionsRequirementFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Requirements' },
                  ...requirements.map((requirement) => ({
                    value: requirement._id,
                    label: requirement.title,
                  })),
                ]}
              />
            </div>
          </FiltersBar>

          <Table
            columns={submissionColumns}
            data={filteredSubmissionRows}
            isLoading={isLoadingSubmissions}
            emptyMessage="No submissions found"
          />
          <div className="mt-3">
            <PaginationBar pagination={submissionsPaginationView} onPageChange={() => {}} compact />
          </div>
        </>
      )}

      <Modal
        isOpen={isTemplateModalOpen}
        onClose={() => {
          setIsTemplateModalOpen(false);
          setEditingRequirement(null);
        }}
        title={editingRequirement ? 'Edit Requirement' : 'Create Compliance Requirement'}
        size="xl"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setIsTemplateModalOpen(false)} isDisabled={isSubmitting}>Cancel</Button>
            <Button onClick={() => handleSaveTemplate()} isLoading={isSubmitting}>
              {editingRequirement ? 'Save Changes' : 'Create Requirement'}
            </Button>
          </>
        )}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input
            label="Title"
            name="templateTitle"
            value={templateForm.title}
            onChange={(event) => setTemplateForm((prev) => ({ ...prev, title: event.target.value }))}
            placeholder="e.g., BIR 2316"
            isRequired
          />
          <Select
            label="Recurring"
            name="templateRecurring"
            value={templateForm.isRecurring}
            onChange={(event) => setTemplateForm((prev) => ({ ...prev, isRecurring: event.target.value }))}
            options={[
              { value: 'false', label: 'No (one-time)' },
              { value: 'true', label: 'Yes' },
            ]}
          />
        </div>

        <div className="mt-3">
          <Input
            label="Description"
            name="templateDescription"
            value={templateForm.description}
            onChange={(event) => setTemplateForm((prev) => ({ ...prev, description: event.target.value }))}
            placeholder="Optional details for employees"
          />
        </div>

        <div className="mt-3">
          <Input
            label="Recurrence (months)"
            name="templateRecurrenceMonths"
            type="number"
            value={templateForm.recurrenceMonths}
            onChange={(event) => setTemplateForm((prev) => ({ ...prev, recurrenceMonths: event.target.value }))}
            isDisabled={templateForm.isRecurring !== 'true'}
          />
        </div>
      </Modal>

      <Modal
        isOpen={isAssignModalOpen}
        onClose={() => {
          setIsAssignModalOpen(false);
          setAssignTargetRequirement(null);
        }}
        title={`Assign ${assignTargetRequirement?.title || 'Requirement'}`}
        size="2xl"
        footer={(
          <div className="flex w-full items-center justify-between gap-3">
            <p className="text-sm text-gray-500">
              {selectedAssignCount} employee{selectedAssignCount === 1 ? '' : 's'} selected
            </p>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => setIsAssignModalOpen(false)} isDisabled={isSubmitting}>Cancel</Button>
              <Button onClick={handleAssignEmployees} isLoading={isSubmitting} isDisabled={selectedAssignCount === 0}>Assign</Button>
            </div>
          </div>
        )}
      >
        <div className="space-y-4">
          <div className="sticky top-0 z-10 -mx-6 border-b border-gray-100 bg-white px-6 pb-4">
            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-gray-900">Assignment Settings</p>
                <p className="mt-1 text-sm text-gray-500">
                  Set a default due date, then select employees and override dates only when necessary.
                </p>
              </div>

              <div className="grid gap-3 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
                <Input
                  label="Default Due Date"
                  name="assignDefaultDueDate"
                  type="date"
                  value={assignDefaultDueDate}
                  onChange={(event) => setAssignDefaultDueDate(event.target.value)}
                  helperText="Used when a selected employee has no override date."
                />

                <Input
                  label="Search Employees"
                  name="assignEmployeeSearch"
                  value={assignEmployeeSearch}
                  onChange={(event) => setAssignEmployeeSearch(event.target.value)}
                  placeholder="Search by name or email"
                  helperText={`${filteredAssignEmployees.length} employee${filteredAssignEmployees.length === 1 ? '' : 's'} shown`}
                  className="w-full max-w-[480px]"
                />
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={filteredAssignEmployees.length === 0 || allVisibleAssignSelected}
                    onClick={() => {
                      setAssignSelections((prev) => {
                        const next = { ...prev };
                        filteredAssignEmployees.forEach((employee) => {
                          const employeeId = String(employee._id);
                          const existing = existingAssignmentsForTarget.get(employeeId);
                          next[employeeId] = {
                            selected: true,
                            dueDate: prev[employeeId]?.dueDate || (existing ? toDateInputValue(existing.dueDate) : ''),
                          };
                        });
                        return next;
                      });
                    }}
                  >
                    Select Visible
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    isDisabled={visibleSelectedAssignCount === 0}
                    onClick={() => {
                      setAssignSelections((prev) => {
                        const next = { ...prev };
                        filteredAssignEmployees.forEach((employee) => {
                          const employeeId = String(employee._id);
                          next[employeeId] = {
                            ...next[employeeId],
                            selected: false,
                          };
                        });
                        return next;
                      });
                    }}
                  >
                    Clear Visible
                  </Button>
                </div>
                <p className="text-xs text-gray-500">
                  {visibleSelectedAssignCount} of {filteredAssignEmployees.length} visible selected
                </p>
              </div>
            </div>
          </div>

          <div className="max-h-96 overflow-auto rounded-xl border border-gray-200 bg-white">
            {filteredAssignEmployees.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-gray-700">No employees found</p>
                <p className="mt-1 text-sm text-gray-500">Try another name or email.</p>
              </div>
            ) : (
              filteredAssignEmployees.map((employee) => {
                const employeeId = String(employee._id);
                const current = assignSelections[employeeId] || { selected: false, dueDate: '' };
                const existing = existingAssignmentsForTarget.get(employeeId);
                const effectiveDueDate = current.dueDate || existing?.dueDate || assignDefaultDueDate;
                return (
                  <div
                    key={employeeId}
                    className={`border-b border-gray-100 px-4 py-4 last:border-b-0 ${current.selected ? 'bg-brand-accent/5' : 'bg-white'}`}
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <label className="flex min-w-0 flex-1 items-start gap-3 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={Boolean(current.selected)}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setAssignSelections((prev) => ({
                              ...prev,
                              [employeeId]: {
                                selected: checked,
                                dueDate: prev[employeeId]?.dueDate || (existing ? toDateInputValue(existing.dueDate) : ''),
                              },
                            }));
                          }}
                          className="mt-1"
                        />
                        <span className="min-w-0">
                          <span className="block font-medium text-gray-900">{getEmployeeName(employee)}</span>
                          <span className="block truncate text-sm text-gray-500">{employee.email || 'No email'}</span>
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                        {existing ? <StatusBadge status="in-progress" size="sm" /> : null}
                        {effectiveDueDate ? (
                          <span className="text-xs text-gray-500">
                            Effective due date: {formatDate(effectiveDueDate)}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-700">No due date yet</span>
                        )}
                      </div>
                    </div>

                    {current.selected ? (
                      <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3">
                        <div className="grid gap-3 md:grid-cols-[minmax(0,240px)_1fr] md:items-end">
                          <Input
                            label="Override Due Date"
                            id={`overrideDueDate-${employeeId}`}
                            name={`overrideDueDate-${employeeId}`}
                            type="date"
                            value={current.dueDate || ''}
                            onChange={(event) => {
                              const value = event.target.value;
                              setAssignSelections((prev) => ({
                                ...prev,
                                [employeeId]: {
                                  selected: true,
                                  dueDate: value,
                                },
                              }));
                            }}
                            helperText="Leave blank to use the default due date."
                          />
                          <div className="text-xs text-gray-500 md:pb-2">
                            {current.dueDate
                              ? `Custom due date set for this employee: ${formatDate(current.dueDate)}`
                              : assignDefaultDueDate
                                ? `Using the default due date: ${formatDate(assignDefaultDueDate)}`
                                : existing?.dueDate
                                  ? `Using the current assigned due date: ${formatDate(existing.dueDate)}`
                                  : 'Add a default due date or set a custom date for this employee.'}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title="Review Submission"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setReviewTarget(null)} isDisabled={isSubmitting}>Cancel</Button>
            <Button onClick={handleReviewSubmission} isLoading={isSubmitting}>Submit Review</Button>
          </>
        )}
      >
        <div className="space-y-3">
          <Select
            label="Decision"
            name="reviewStatus"
            value={reviewStatus}
            onChange={(event) => setReviewStatus(event.target.value)}
            options={[
              { value: 'compliant', label: 'Approve (Compliant)' },
              { value: 'rejected', label: 'Reject' },
            ]}
          />

          {reviewStatus === 'rejected' ? (
            <div>
              <label htmlFor="rejectionReason" className="block text-sm font-medium text-gray-700 mb-1">
                Rejection Reason <span className="text-danger-text">*</span>
              </label>
              <textarea
                id="rejectionReason"
                name="rejectionReason"
                rows={4}
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                placeholder="Provide the reason for rejection"
                className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-accent focus:border-brand-accent resize-none"
              />
            </div>
          ) : null}
        </div>
      </Modal>

      {reminderConfirm ? (
        (() => {
          const isBlockedToday = reminderConfirm.lastReminderSentAt
            ? isSameDay(reminderConfirm.lastReminderSentAt, new Date())
            : false;
          const messageSecondary = !reminderConfirm.lastReminderSentAt
            ? 'No reminder has been sent yet in this session.'
            : isBlockedToday
              ? `A reminder was already sent today at ${new Date(reminderConfirm.lastReminderSentAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.`
              : `Last reminder sent: ${formatDateTime(reminderConfirm.lastReminderSentAt)}`;

          return (
            <Modal
              isOpen
              onClose={closeReminderConfirm}
              title="Send Reminder?"
              size="md"
              footer={(
                <>
                  <Button variant="secondary" onClick={closeReminderConfirm} isDisabled={sendingReminder}>
                    Cancel
                  </Button>
                  <Button
                    onClick={confirmReminderSend}
                    isLoading={sendingReminder}
                    isDisabled={isBlockedToday || sendingReminder}
                  >
                    Yes, Send Reminder
                  </Button>
                </>
              )}
            >
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                  <p className="text-sm font-semibold text-brand-primary">Send Reminder?</p>
                  <p className="mt-1 text-sm text-gray-700">
                    This will notify <span className="font-medium">{reminderConfirm.employeeName}</span> that
                    <span className="font-medium"> {reminderConfirm.requirementTitle}</span> still needs attention.
                  </p>
                  <p className="mt-2 text-sm text-gray-700">Only 1 reminder can be sent per day in this session.</p>
                </div>
                <p className="text-xs text-gray-500">{messageSecondary}</p>
              </div>
            </Modal>
          );
        })()
      ) : null}

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog({ isOpen: false, action: '', requirement: null })}
        onConfirm={handleConfirmAction}
        title={confirmDialogConfig.title}
        message={confirmDialogConfig.message}
        confirmLabel={confirmDialogConfig.confirmLabel}
        variant={confirmDialogConfig.variant}
        tone={confirmDialogConfig.tone}
        isLoading={isSubmitting}
      />

      {/* STEP 3: Detail Slide-in Panel */}
      {isDetailOpen && selectedDetailRequirement ? (
        <div className="fixed inset-0 z-50 flex items-center justify-end">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            onClick={() => {
              setIsDetailOpen(false);
              setSelectedDetailRequirement(null);
              setDetailAssignments([]);
            }}
          />
          <div className={`relative h-full w-full max-w-[520px] bg-white shadow-2xl border-l border-gray-200 flex flex-col`}>
            <div className="border-b border-gray-200 px-5 py-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-brand-primary">{selectedDetailRequirement.title}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusBadge status={detailRequirementStatus} size="sm" />
                    <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5 text-[11px] font-medium text-gray-600">
                      {selectedDetailRequirement.isRecurring ? `Recurring (${selectedDetailRequirement.recurrenceMonths} months)` : 'One-time'}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-gray-600">{selectedDetailRequirement.description || 'No description'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsDetailOpen(false);
                    setSelectedDetailRequirement(null);
                    setDetailAssignments([]);
                  }}
                  className="text-gray-500 hover:text-gray-900"
                  aria-label="Close requirement detail panel"
                >
                  <span style={{fontSize:20}}>&times;</span>
                </button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Assigned</p>
                  <p className="mt-1 text-lg font-semibold text-gray-900">{detailSummary.assigned}</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">Needs Attention</p>
                  <p className="mt-1 text-lg font-semibold text-amber-800">{detailSummary.attention}</p>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-danger-text">Overdue</p>
                  <p className="mt-1 text-lg font-semibold text-danger-text">{detailSummary.overdue}</p>
                </div>
                <div className="rounded-xl border border-green-200 bg-green-50 px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-green-700">Completed</p>
                  <p className="mt-1 text-lg font-semibold text-green-700">{detailSummary.completed}</p>
                </div>
              </div>
            </div>

            <div className="border-b border-gray-100 px-5 pt-3 pb-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Assigned Employees</p>
                  <p className="text-xs text-gray-500">Shortcut view for active employees already added to this requirement.</p>
                </div>
                {hiddenInactiveDetailCount > 0 ? (
                  <span className="text-[11px] text-gray-500">{hiddenInactiveDetailCount} inactive hidden</span>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {detailFilterOptions.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setDetailFilter(option.key)}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-medium border ${detailFilter === option.key ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2.5">
              {isLoadingDetail ? (
                <div className="py-12"><LoadingSpinner /></div>
              ) : filteredDetailAssignments.length > 0 ? (
                filteredDetailAssignments.map((row) => (
                  <div key={row._id} className="rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-gray-900">{getEmployeeName(row.employeeId)}</div>
                        <div className="text-xs text-gray-500">{row.employeeId?.email || '—'}</div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <StatusBadge status={toBadgeStatus(row.status)} size="sm" />
                          {getAssignmentTimingStatus(row) ? <StatusBadge status={getAssignmentTimingStatus(row)} size="sm" /> : null}
                        </div>
                        {detailFilter === 'attention' ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openReminderConfirm(row)}
                          >
                            Remind Employee
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 border-t border-gray-100 pt-3 sm:grid-cols-3">
                      <div className="min-w-0">
                        <p className="text-[9px] font-semibold uppercase tracking-wide text-gray-500">Last Updated</p>
                        <p className="mt-0.5 text-[13px] font-medium text-gray-900">{formatDateTime(getAssignmentLastUpdated(row))}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] font-semibold uppercase tracking-wide text-gray-500">Due Date</p>
                        <p className="mt-0.5 text-[13px] font-medium text-gray-900">{formatDate(row.dueDate)}</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] font-semibold uppercase tracking-wide text-gray-500">Date Submitted</p>
                        <p className="mt-0.5 text-[13px] font-medium text-gray-900">{formatDateTime(row.latestSubmission?.submittedAt)}</p>
                      </div>
                    </div>
                    {row.status === 'rejected' ? (
                      <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-danger-text">{row.latestSubmission?.rejectionReason || 'Rejected submission'}</p>
                    ) : null}
                  </div>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-gray-300 bg-gray-50 px-4 py-10 text-center">
                  <p className="text-sm font-medium text-gray-700">No employees match this view.</p>
                  <p className="mt-1 text-xs text-gray-500">Try another filter or assign active employees to this requirement.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
