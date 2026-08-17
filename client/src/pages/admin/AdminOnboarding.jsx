import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { PageHeader, Card, Toast, Input, Select, Button, FiltersBar, PaginationBar, StepperProgress, ConfirmDialog } from '../../components/ui';
import StatCard from '../../components/ui/StatCard';
import { Check } from 'lucide-react';
import { DUE_SOON_WINDOW_DAYS } from '@shared/dashboardWindows';

const getStatValueColor = (title) => {
  const successStats = ['Active', 'Hired', 'Completed', 'Approved', 'Resolved', 'Passed', 'Submitted', 'Scheduled'];
  const dangerStats = ['Inactive', 'Rejected', 'Terminated', 'Missed', 'Errors', 'Skipped', 'Overdue', 'Unread', 'Failed'];
  const warningStats = ['Pending', 'In Progress', 'Under Review', 'Needs Scheduling', 'Awaiting', 'Due Soon', 'Pending Response', 'In Review'];
  
  if (successStats.includes(title)) return 'text-success-text';
  if (dangerStats.includes(title)) return 'text-danger-text';
  if (warningStats.includes(title)) return 'text-warning-text';
  return 'text-brand-primary';
};

const extractErrorMessage = (err, fallback) => {
  const m = err?.response?.data?.error;
  if (typeof m === 'string') return m;
  return fallback;
};

const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-800',
  'in-progress': 'bg-blue-100 text-blue-800',
  completed: 'bg-green-100 text-green-800',
};

const PHASE_ORDER = ['pre-onboarding', 'onboarding', 'post-onboarding'];

const PHASE_META = {
  'pre-onboarding': {
    label: 'Pre-Onboarding',
    badge: 'bg-sky-100 text-sky-800',
  },
  onboarding: {
    label: 'Onboarding',
    badge: 'bg-indigo-100 text-indigo-800',
  },
  'post-onboarding': {
    label: 'Post-Onboarding',
    badge: 'bg-purple-100 text-purple-800',
  },
};

const PHASE_BLUEPRINT = {
  'pre-onboarding': [
    'Document requirements',
    'Government benefits registration',
    'IT email/computer request',
    'Workspace arrangement',
    'Attendance confirmation',
  ],
  onboarding: [
    'Employee intro + onsite team intro',
    'Contract/NDA/ATM/201 setup',
    'HR orientation + dept training',
    'Pre-joining + week-1 + month-1 check-in',
  ],
  'post-onboarding': [
    '30/90/120-day surveys',
    '1st/3rd/5th month PE gates',
    'PIP or regularization decision',
    'HMO/IDP/payroll-benefits update',
  ],
};

const DAY_MS = 24 * 60 * 60 * 1000;

const getDateOnlyTimestamp = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

const getStepTagMeta = (key = '') => {
  if (key === 'document-requirements') {
    return { label: 'Document Requirement', className: 'bg-amber-100 text-amber-800 border-amber-200' };
  }

  if (key.startsWith('pe-') || key.startsWith('survey-')) {
    return { label: 'PE Trigger', className: 'bg-cyan-100 text-cyan-800 border-cyan-200' };
  }

  if (key === 'pip-flow' || key === 'regularization-trigger') {
    return { label: 'Decision Gate', className: 'bg-red-100 text-red-800 border-red-200' };
  }

  return null;
};

const getProgressClass = (value) => {
  if (value >= 100) return 'w-full';
  if (value >= 75) return 'w-3/4';
  if (value >= 50) return 'w-1/2';
  if (value >= 25) return 'w-1/4';
  return 'w-0';
};

export default function AdminOnboarding() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // Deep link from the dashboard's "Overdue Checklists" pending action
  // (?overdue=1) opens an employee-level drill-down of past-due checklist items.
  const overdueView = searchParams.get('overdue') === '1';
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [department, setDepartment] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [updatingChecklistKey, setUpdatingChecklistKey] = useState('');
  const [checklistView, setChecklistView] = useState('all');
  const [pendingChecklistAction, setPendingChecklistAction] = useState(null);
  const searchTimeout = useRef(null);

  const [departments, setDepartments] = useState([]);

  useEffect(() => {
    const timerId = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timerId);
  }, []);

  const getChecklistDaysRemaining = (item) => {
    if (Number.isFinite(item?.dueInDaysRemaining)) {
      return item.dueInDaysRemaining;
    }

    if (item?.dueDate) {
      const dueTimestamp = getDateOnlyTimestamp(item.dueDate);
      const todayTimestamp = getDateOnlyTimestamp(now);
      if (dueTimestamp !== null && todayTimestamp !== null) {
        return Math.floor((dueTimestamp - todayTimestamp) / DAY_MS);
      }
    }

    return null;
  };

  const getChecklistDueLabel = (item) => {
    if (item?.status === 'completed') return 'Completed';

    const dueDaysRemaining = getChecklistDaysRemaining(item);
    if (!Number.isFinite(dueDaysRemaining)) {
      return item?.dueLabel || `Due in ${item?.dueInDays || 0} day(s)`;
    }

    if (dueDaysRemaining > 0) {
      return `Due in ${dueDaysRemaining} day(s)`;
    }

    if (dueDaysRemaining === 0) {
      return 'Due today';
    }

    return `${Math.abs(dueDaysRemaining)} day(s) overdue`;
  };

  const attentionBreakdown = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;

    rows.forEach((row) => {
      const checklist = Array.isArray(row?.checklist) ? row.checklist : [];
      checklist.forEach((item) => {
        const normalizedStatus = String(item?.status || '').toLowerCase();
        if (normalizedStatus === 'completed' || normalizedStatus === 'done') return;

        const dueDaysRemaining = getChecklistDaysRemaining(item);
        if (!Number.isFinite(dueDaysRemaining) || dueDaysRemaining > DUE_SOON_WINDOW_DAYS) return;

        if (dueDaysRemaining <= 0) overdue += 1;
        else dueSoon += 1;
      });
    });

    return {
      overdue,
      dueSoon,
      total: overdue + dueSoon,
    };
  }, [rows, now]);

  // Employee-level drill-down for the dashboard's "Overdue Checklists" pending
  // action: which employees have at least one past-due checklist item, and
  // exactly which items are overdue. Mirrors the dashboard's own count logic
  // (non-completed item with dueInDaysRemaining <= 0) so the tallies agree.
  const overdueChecklistEmployees = useMemo(() => {
    return rows
      .map((row) => {
        const checklist = Array.isArray(row?.checklist) ? row.checklist : [];
        const overdueItems = checklist.filter((item) => {
          const normalizedStatus = String(item?.status || '').toLowerCase();
          if (normalizedStatus === 'completed' || normalizedStatus === 'done') return false;
          const dueDaysRemaining = getChecklistDaysRemaining(item);
          return Number.isFinite(dueDaysRemaining) && dueDaysRemaining <= 0;
        });
        return { row, overdueItems };
      })
      .filter((entry) => entry.overdueItems.length > 0);
  }, [rows, now]);

  const attentionSummaryText = useMemo(() => {
    const parts = [];
    if (attentionBreakdown.overdue > 0) {
      parts.push(`${attentionBreakdown.overdue} overdue`);
    }
    if (attentionBreakdown.dueSoon > 0) {
      parts.push(`${attentionBreakdown.dueSoon} due soon`);
    }
    return parts.join(' · ');
  }, [attentionBreakdown]);
  const showOnboardingAttentionBanner = /^\/admin\/onboarding(?:\/|$)/.test(location.pathname);

  const overviewSummary = useMemo(() => {
    const total = Number.isFinite(summary?.total) ? summary.total : rows.length;
    const pending = Number.isFinite(summary?.pending)
      ? summary.pending
      : rows.filter((row) => String(row?.onboardingStatus || '').toLowerCase() === 'pending').length;
    const inProgress = Number.isFinite(summary?.inProgress)
      ? summary.inProgress
      : rows.filter((row) => String(row?.onboardingStatus || '').toLowerCase() === 'in-progress').length;
    const completed = Number.isFinite(summary?.completed)
      ? summary.completed
      : rows.filter((row) => String(row?.onboardingStatus || '').toLowerCase() === 'completed').length;

    const checklistTotals = rows.reduce(
      (acc, row) => {
        const checklist = Array.isArray(row?.checklist) ? row.checklist : [];
        const rowTotal = Number.isFinite(row?.checklistTotal) ? row.checklistTotal : checklist.length;
        const rowCompleted = Number.isFinite(row?.checklistCompleted)
          ? row.checklistCompleted
          : checklist.filter((item) => String(item?.status || '').toLowerCase() === 'completed').length;
        return {
          total: acc.total + rowTotal,
          completed: acc.completed + rowCompleted,
        };
      },
      { total: 0, completed: 0 }
    );

    const checklistCompletionRate = checklistTotals.total > 0
      ? Math.round((checklistTotals.completed / checklistTotals.total) * 100)
      : 0;

    const summaryCompletionRate = Number.isFinite(summary?.completionRate)
      ? summary.completionRate
      : 0;

    const completionRate = checklistTotals.total > 0
      ? checklistCompletionRate
      : summaryCompletionRate;

    return {
      total,
      pending,
      inProgress,
      completed,
      completionRate,
    };
  }, [summary, rows]);

  const buildParams = () => ({
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    ...(department ? { department } : {}),
    page,
    // The overdue drill-down evaluates every employee, so pull the full set
    // (same as the dashboard does) instead of the paginated 10.
    limit: overdueView ? 1000 : 10,
  });

  const fetchOverview = async () => {
    try {
      setIsLoading(true);
      setError('');
      const params = buildParams();
      const [overviewRes, summaryRes] = await Promise.all([
        api.get('/onboarding', { params }),
        api.get('/onboarding/summary', {
          params: {
            ...(search ? { search } : {}),
            ...(department ? { department } : {}),
          },
        }),
      ]);

      const overviewData = overviewRes.data?.data || [];
      const safeRows = Array.isArray(overviewData) ? overviewData : [];

      setRows(safeRows);
      setSummary(summaryRes.data?.data || null);
      setTotalPages(overviewRes.data?.totalPages || 1);
      setTotal(overviewRes.data?.total || 0);

      const deptSet = new Set();
      safeRows.forEach((row) => {
        if (row?.department) deptSet.add(row.department);
      });
      setDepartments(Array.from(deptSet).sort());
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load onboarding overview');
      setError(msg);
      setToast({ message: msg, type: 'error' });
      setRows([]);
      setSummary(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [search, status, department, page]);

  useEffect(() => {
    setPage(1);
  }, [search, status, department]);

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchInput(value);

    if (searchTimeout.current) {
      clearTimeout(searchTimeout.current);
    }

    searchTimeout.current = setTimeout(() => {
      setSearch(value.trim());
    }, 500);
  };

  const openChecklist = (row) => {
    setSelectedEmployee(row);
    setChecklistView('all');
  };

  const closeChecklist = () => {
    setSelectedEmployee(null);
    setChecklistView('all');
    setPendingChecklistAction(null);
  };

  const requestMarkDoneConfirmation = (employeeId, item) => {
    setPendingChecklistAction({ employeeId, itemKey: item.key, itemTitle: item.title, nextStatus: 'completed' });
  };

  const requestMarkPendingConfirmation = (employeeId, item) => {
    setPendingChecklistAction({ employeeId, itemKey: item.key, itemTitle: item.title, nextStatus: 'pending' });
  };

  const closeMarkDoneConfirmation = () => {
    setPendingChecklistAction(null);
  };

  const confirmMarkDone = async () => {
    if (!pendingChecklistAction) return;
    const { employeeId, itemKey, nextStatus } = pendingChecklistAction;
    setPendingChecklistAction(null);
    await updateChecklistStatus(employeeId, itemKey, nextStatus);
  };

  const updateChecklistStatus = async (employeeId, itemKey, nextStatus) => {
    const requestKey = `${employeeId}:${itemKey}:${nextStatus}`;
    try {
      setUpdatingChecklistKey(requestKey);
      const res = await api.patch(`/onboarding/${employeeId}/checklist/${itemKey}`, {
        status: nextStatus,
      });

      const updated = res.data?.data || {};
      setSelectedEmployee((prev) => {
        if (!prev || prev._id !== employeeId) return prev;
        return {
          ...prev,
          onboardingStatus: updated.onboardingStatus || prev.onboardingStatus,
          checklist: Array.isArray(updated.checklist) ? updated.checklist : prev.checklist,
        };
      });

      setToast({
        message: `Checklist item updated to ${nextStatus}.`,
        type: 'success',
      });

      await fetchOverview();
    } catch (err) {
      setToast({
        message: extractErrorMessage(err, 'Failed to update checklist item'),
        type: 'error',
      });
    } finally {
      setUpdatingChecklistKey('');
    }
  };

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Onboarding Overview"
        subtitle="Monitor new hire onboarding status and checklist completion"
        compact
      />
      {showOnboardingAttentionBanner ? (
        attentionBreakdown.total > 0 ? (
          <div className="rounded-full border border-warning-border bg-warning-bg px-3 py-2 text-[11px] leading-4 text-warning-text flex items-center gap-2 overflow-hidden">
            <span className="font-semibold whitespace-nowrap">{attentionBreakdown.total} item{attentionBreakdown.total === 1 ? '' : 's'} need{attentionBreakdown.total === 1 ? 's' : ''} your attention</span>
            <span>-</span>
            <span className="truncate">{attentionSummaryText} - {attentionBreakdown.total} checklist item{attentionBreakdown.total === 1 ? '' : 's'} need attention.</span>
          </div>
        ) : (
          <div className="rounded-full border border-green-200 bg-green-50 px-3 py-2 text-[11px] leading-4 text-green-800 flex items-center gap-2 overflow-hidden">
            <span className="font-semibold whitespace-nowrap">Onboarding attention board is clear</span>
            <span>-</span>
            <span className="truncate">No overdue or due-soon checklist items across the current result set.</span>
          </div>
        )
      ) : null}
      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-[13px] text-danger-text">
          {error}
        </div>
      ) : (
        null
      )}

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        <StatCard title="Total" value={overviewSummary?.total || 0} subtitle="All employees" valueClassName={getStatValueColor('Total')} isLoading={isLoading} />
        <StatCard title="Pending" value={overviewSummary?.pending || 0} subtitle="Not started" valueClassName={getStatValueColor('Pending')} isLoading={isLoading} />
        <StatCard title="In Progress" value={overviewSummary?.inProgress || 0} subtitle="Currently onboarding" valueClassName={getStatValueColor('In Progress')} isLoading={isLoading} />
        <StatCard title="Completed" value={overviewSummary?.completed || 0} subtitle="Finished" valueClassName={getStatValueColor('Completed')} isLoading={isLoading} />
        <StatCard title="Completion Rate" value={`${overviewSummary?.completionRate || 0}%`} subtitle="Overall progress" valueClassName={getStatValueColor('Completion Rate')} isLoading={isLoading} />
      </div>


      <Card className="border border-gray-200">
        <div className="mb-3">
          <p className="text-[11px] uppercase tracking-wide text-gray-500">Lifecycle Alignment View</p>
          <p className="text-[13px] text-gray-600">Pre-Onboarding to Post-Onboarding mapped to the approved implementation blueprint.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {PHASE_ORDER.map((phaseKey) => (
            <div key={phaseKey} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${PHASE_META[phaseKey]?.badge || 'bg-gray-100 text-gray-800'}`}>
                  {PHASE_META[phaseKey]?.label || phaseKey}
                </span>
              </div>
              <ul className="space-y-1">
                {PHASE_BLUEPRINT[phaseKey].map((line) => (
                  <li key={`${phaseKey}:${line}`} className="text-[12px] text-gray-700 border border-gray-200 bg-white rounded px-2 py-1">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-gray-600">
          <span className="px-2 py-1 rounded border border-red-200 bg-red-50 text-danger-text">Decision Gate</span>
          <span className="px-2 py-1 rounded border border-amber-200 bg-amber-50 text-amber-700">Document Requirement</span>
          <span className="px-2 py-1 rounded border border-cyan-200 bg-cyan-50 text-cyan-700">PE Trigger</span>
        </div>
      </Card>

      <FiltersBar
        onReset={() => {
          setSearchInput('');
          setSearch('');
          setStatus('');
          setDepartment('');
          setPage(1);
        }}
        onRefresh={() => fetchOverview()}
        isLoading={isLoading}
      >
        <div className="min-w-[480px]">
          <Input
            label=""
            name="onboardingSearch"
            value={searchInput}
            onChange={handleSearchChange}
            placeholder="Search employee, email, role"
            className="w-full max-w-[480px]"
          />
        </div>
        <div className="min-w-[180px]">
          <Select
            label=""
            name="onboardingStatus"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'in-progress', label: 'In Progress' },
              { value: 'completed', label: 'Completed' },
            ]}
          />
        </div>
        <div className="min-w-[200px]">
          <Select
            label=""
            name="onboardingDepartment"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            options={[
              { value: '', label: 'All Departments' },
              ...departments.map((dept) => ({ value: dept, label: dept })),
            ]}
          />
        </div>
      </FiltersBar>

      {overdueView ? (
        <Card className="border border-gray-200 overflow-hidden">
          <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-gray-900">Overdue Checklist Drill-down</p>
                <p className="mt-0.5 text-sm text-gray-500">
                  Employees with at least one onboarding checklist item past its due date
                </p>
              </div>
              <span className="flex-shrink-0 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-[11px] font-semibold text-danger-text">
                {overdueChecklistEmployees.length} employee{overdueChecklistEmployees.length === 1 ? '' : 's'} affected
              </span>
            </div>
          </div>
          {isLoading ? (
            <div className="p-6 text-[13px] text-gray-500">Loading overdue checklist items...</div>
          ) : overdueChecklistEmployees.length === 0 ? (
            <div className="p-6 text-[13px] text-gray-500">
              No employees with overdue checklist items. All systems clear.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {overdueChecklistEmployees.map(({ row, overdueItems }) => (
                <div key={row._id} className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-brand-primary truncate">{row.fullName}</p>
                      <p className="text-[12px] text-gray-500 truncate">
                        {row.email} · {row.department || '—'}
                      </p>
                    </div>
                    <span className="flex-shrink-0 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-danger-text">
                      {overdueItems.length} overdue
                    </span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {overdueItems.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-3 rounded-md border border-red-100 bg-red-50/60 px-3 py-1.5"
                      >
                        <span className="text-[12px] text-gray-800">{item.title || item.key}</span>
                        <span className="flex-shrink-0 text-[11px] text-danger-text">
                          {item.dueLabel || 'Past due'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <Card className="border border-gray-200 overflow-hidden">
        {isLoading ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Employee</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Department</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Pre-employment</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Current Phase</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Status</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Progress</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-4 py-3">
                      <div className="h-4 bg-gray-100 rounded animate-pulse mb-1"></div>
                      <div className="h-3 bg-gray-100 rounded animate-pulse w-3/4"></div>
                    </td>
                    <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse"></div></td>
                    <td className="px-4 py-3"><div className="h-6 bg-gray-100 rounded animate-pulse w-20"></div></td>
                    <td className="px-4 py-3"><div className="h-6 bg-gray-100 rounded animate-pulse w-24"></div></td>
                    <td className="px-4 py-3"><div className="h-6 bg-gray-100 rounded animate-pulse w-16"></div></td>
                    <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse w-12"></div></td>
                    <td className="px-4 py-3"><div className="h-8 bg-gray-100 rounded animate-pulse w-16"></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Employee</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Department</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Pre-employment</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Current Phase</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Status</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Progress</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id} className="border-b border-gray-100">
                    <td className="px-4 py-3">
                      <p className="text-[13px] font-medium text-brand-primary">{row.fullName}</p>
                      <p className="text-[12px] text-gray-500">{row.email}</p>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-gray-700">{row.department || '-'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${row.preEmploymentApproved ? 'bg-green-100 text-green-800' : row.preEmploymentStatus === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}
                      >
                        {row.preEmploymentStatus || 'not-started'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${PHASE_META[row.onboardingPhase || row.currentPhase]?.badge || 'bg-gray-100 text-gray-700'}`}>
                        {PHASE_META[row.onboardingPhase || row.currentPhase]?.label || row.onboardingPhase || row.currentPhase || 'Pre-Onboarding'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${STATUS_STYLES[row.onboardingStatus] || STATUS_STYLES.pending}`}>
                        {row.onboardingStatus || 'pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {(() => {
                        const progressCompleted = Number.isFinite(row.phaseChecklistCompleted)
                          ? row.phaseChecklistCompleted
                          : row.checklistCompleted;
                        const progressTotal = Number.isFinite(row.phaseChecklistTotal)
                          ? row.phaseChecklistTotal
                          : row.checklistTotal;
                        const progressPercent = Number.isFinite(row.phaseCompletionPercent)
                          ? row.phaseCompletionPercent
                          : row.completionPercent;

                        return (
                          <>
                            <p className="text-[12px] text-gray-600 mb-1">
                              {progressCompleted}/{progressTotal} ({progressPercent}%)
                            </p>
                            <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                              <div className={`h-full bg-brand-primary ${getProgressClass(progressPercent)}`} />
                            </div>
                          </>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => openChecklist(row)}
                        className="text-[12px] text-brand-accent hover:underline"
                      >
                        View Checklist
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-[13px] text-gray-500">No onboarding records found.</div>
        )}
      </Card>
      )}

      {!overdueView && (
        <PaginationBar
          pagination={{
            page,
            limit: 10,
            total,
            totalPages,
            hasPrevPage: page > 1,
            hasNextPage: page < totalPages,
          }}
          onPageChange={setPage}
          compact
        />
      )}

      {selectedEmployee ? (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg w-full max-w-2xl border border-gray-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-[16px] font-semibold text-brand-primary">{selectedEmployee.fullName}</h3>
                <p className="text-[12px] text-gray-500">Onboarding checklist details</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={closeChecklist} className="text-gray-500 hover:text-gray-700 text-[14px]">Close</button>
              </div>
            </div>
            <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto overflow-x-hidden">
              {/* Onboarding Phase Stepper */}
              {Array.isArray(selectedEmployee.checklist) && (() => {
                const getPhaseStatus = (phaseKey, checklist, currentPhase) => {
                  const items = checklist.filter(i => i.phase === phaseKey);
                  const completed = items.filter(i => i.status === 'completed').length;
                  if (completed === items.length && items.length > 0) return 'completed';
                  if (phaseKey === currentPhase) return 'current';
                  return 'upcoming';
                };
                const phaseSteps = [
                  { key: 'pre-onboarding', label: 'Pre-Onboarding', status: getPhaseStatus('pre-onboarding', selectedEmployee.checklist, selectedEmployee.onboardingPhase) },
                  { key: 'onboarding', label: 'Onboarding', status: getPhaseStatus('onboarding', selectedEmployee.checklist, selectedEmployee.onboardingPhase) },
                  { key: 'post-onboarding', label: 'Post-Onboarding', status: getPhaseStatus('post-onboarding', selectedEmployee.checklist, selectedEmployee.onboardingPhase) },
                ];
                return (
                  <div className="overflow-visible px-2 [&_span]:text-xs [&_span]:text-center [&_span]:whitespace-nowrap">
                    <StepperProgress steps={phaseSteps} orientation="horizontal" />
                  </div>
                );
              })()}

              <div className="flex items-center justify-center gap-2">
                {['all', 'pending', 'completed'].map((viewKey) => {
                  const isActive = checklistView === viewKey;
                  const label = viewKey === 'all' ? 'All' : viewKey === 'pending' ? 'Pending' : 'Completed';

                  return (
                    <button
                      key={viewKey}
                      type="button"
                      onClick={() => setChecklistView(viewKey)}
                      className={`px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${isActive ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {Array.isArray(selectedEmployee.checklist) && selectedEmployee.checklist.length > 0 ? (
                PHASE_ORDER.map((phaseKey) => {
                  const phaseItems = selectedEmployee.checklist.filter((item) => item.phase === phaseKey);
                  if (phaseItems.length === 0) return null;
                  const isCompletedStatus = (value) => value === 'completed' || value === 'done';

                  const activePhaseKey = selectedEmployee.onboardingPhase || selectedEmployee.currentPhase || 'pre-onboarding';
                  const isCurrentPhase = phaseKey === activePhaseKey;
                  const visibleItems = checklistView === 'completed'
                    ? phaseItems.filter((item) => isCompletedStatus(item.status))
                    : (isCurrentPhase
                      ? (checklistView === 'all'
                        ? phaseItems
                        : phaseItems.filter((item) => !isCompletedStatus(item.status)))
                      : phaseItems);
                  if (checklistView === 'completed' && visibleItems.length === 0) return null;

                  const completedCount = phaseItems.filter((item) => item.status === 'completed').length;
                  const pendingCount = phaseItems.length - completedCount;

                  return (
                    <div key={phaseKey} className="border border-gray-200 rounded-lg">
                      <div className="px-3 py-2 border-b border-gray-200 flex items-center justify-between bg-gray-50">
                        <div className="flex items-center gap-2">
                          <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${PHASE_META[phaseKey]?.badge || 'bg-gray-100 text-gray-800'}`}>
                            {PHASE_META[phaseKey]?.label || phaseKey}
                          </span>
                          <span className="text-[11px] text-gray-500">
                            Needed: {pendingCount} | Done: {completedCount}
                          </span>
                        </div>
                      </div>

                      <div className="p-3 space-y-3">
                        {visibleItems.length > 0 ? (
                          visibleItems.map((item) => (
                            <div key={item.key} className="border border-gray-200 rounded-md p-3">
                              {(() => {
                                const dueDaysRemaining = getChecklistDaysRemaining(item);
                                const isOverdue = item.status !== 'completed'
                                  && Number.isFinite(dueDaysRemaining)
                                  && dueDaysRemaining <= 0;
                                const isDueSoon = item.status !== 'completed'
                                  && Number.isFinite(dueDaysRemaining)
                                  && dueDaysRemaining >= 1
                                  && dueDaysRemaining <= DUE_SOON_WINDOW_DAYS;
                                const isReadyForHR = item.ownerRole === 'hr' && (isDueSoon || isOverdue);

                                return (
                                  <div className="flex items-center justify-between">
                                    <p className="text-[13px] font-medium text-gray-900">{item.title}</p>
                                    <div className="flex items-center gap-2">
                                      {isOverdue ? (
                                        <span className="inline-block px-2 py-1 rounded text-[10px] font-medium bg-red-100 text-red-800">
                                          Overdue
                                        </span>
                                      ) : null}
                                      {isDueSoon ? (
                                        <span className="inline-block px-2 py-1 rounded text-[10px] font-medium bg-amber-100 text-amber-800">
                                          Due Soon
                                        </span>
                                      ) : null}
                                      {item.key === 'document-requirements' && isReadyForHR ? (
                                        <span className="inline-block px-2 py-1 rounded text-[10px] font-medium bg-green-100 text-green-800">
                                          Ready for HR
                                        </span>
                                      ) : null}
                                      <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${item.status === 'completed' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                                        {item.status}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })()}
                              {getStepTagMeta(item.key) ? (
                                <div className="mt-2">
                                  <span className={`inline-block px-2 py-1 rounded text-[10px] font-medium border ${getStepTagMeta(item.key).className}`}>
                                    {getStepTagMeta(item.key).label}
                                  </span>
                                </div>
                              ) : null}
                              {item.status === 'completed' && item.completionNote ? (
                                null
                              ) : null}
                              <p className="text-[12px] text-gray-500 mt-1">Owner: {item.ownerRole}</p>
                              {item.status === 'completed' && item.completionNote ? (
                                <p className="text-[12px] leading-5 text-green-700 mt-1">
                                  {item.completionNote}
                                </p>
                              ) : (
                                <p className="text-[12px] text-gray-500">{getChecklistDueLabel(item)}</p>
                              )}
                              {item.isTenureBlocked ? (
                                <p className="text-[12px] text-amber-700 mt-1">
                                  Available in {item.tenureDaysRemaining} day(s) (requires day {item.tenureRequiredDays}).
                                </p>
                              ) : null}
                              <div className="mt-3 flex items-center gap-2">
                                {item.status === 'completed' ? (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    isLoading={updatingChecklistKey === `${selectedEmployee._id}:${item.key}:pending`}
                                    isDisabled={updatingChecklistKey.length > 0}
                                    onClick={() => requestMarkPendingConfirmation(selectedEmployee._id, item)}
                                  >
                                    Mark Pending
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    isLoading={updatingChecklistKey === `${selectedEmployee._id}:${item.key}:completed`}
                                    isDisabled={updatingChecklistKey.length > 0 || item.isTenureBlocked}
                                    onClick={() => requestMarkDoneConfirmation(selectedEmployee._id, item)}
                                  >
                                    Mark Done
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))
                        ) : (
                          <p className="text-[12px] text-gray-500">No checklist items for this filter in this phase.</p>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-[13px] text-gray-500">No checklist available.</p>
              )}
            </div>
          </div>
        </div>
      ) : (
        null
      )}

      {pendingChecklistAction ? (
        <ConfirmDialog
          isOpen
          onClose={closeMarkDoneConfirmation}
          onConfirm={confirmMarkDone}
          title={pendingChecklistAction.nextStatus === 'pending' ? 'Mark as Pending?' : 'Mark as Completed?'}
          message={pendingChecklistAction.nextStatus === 'pending'
            ? "You're about to move this checklist item back to pending."
            : "You're about to mark this item as completed."}
          messageSecondary={pendingChecklistAction.nextStatus === 'pending'
            ? 'This will remove the completion timestamp and note for this item.'
            : 'A completion note with your name and timestamp will be saved. You can reverse this by marking it pending again.'}
          confirmLabel={pendingChecklistAction.nextStatus === 'pending' ? 'Yes, Mark Pending' : 'Yes, Mark Done'}
          cancelLabel="Cancel"
          variant={pendingChecklistAction.nextStatus === 'pending' ? 'secondary' : 'primary'}
          tone={pendingChecklistAction.nextStatus === 'pending' ? 'warning' : 'success'}
          confirmLeftIcon={pendingChecklistAction.nextStatus === 'pending' ? null : <Check className="h-3.5 w-3.5" />}
          isLoading={false}
        />
      ) : null}

      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : (
        null
      )}
    </div>
  );
}
