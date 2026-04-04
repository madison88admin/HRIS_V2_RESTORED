import React, { useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import { PageHeader, Card, LoadingSpinner, Toast, Input, Select, Button, FiltersBar, PaginationBar, StepperProgress } from '../../components/ui';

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
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [department, setDepartment] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [updatingChecklistKey, setUpdatingChecklistKey] = useState('');
  const [showCompletedItems, setShowCompletedItems] = useState(false);
  const searchTimeout = useRef(null);

  const [departments, setDepartments] = useState([]);

  const buildParams = () => ({
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    ...(department ? { department } : {}),
    page,
    limit: 10,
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
    setShowCompletedItems(false);
  };

  const closeChecklist = () => {
    setSelectedEmployee(null);
    setShowCompletedItems(false);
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
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-[13px] text-danger-text">
          {error}
        </div>
      ) : (
        null
      )}

      {summary ? (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Total</p>
            <p className="text-[22px] font-semibold text-brand-primary">{summary.total || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Pending</p>
            <p className="text-[22px] font-semibold text-brand-primary">{summary.pending || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">In Progress</p>
            <p className="text-[22px] font-semibold text-brand-primary">{summary.inProgress || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Completed</p>
            <p className="text-[22px] font-semibold text-brand-primary">{summary.completed || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Completion Rate</p>
            <p className="text-[22px] font-semibold text-brand-primary">{summary.completionRate || 0}%</p>
          </Card>
        </div>
      ) : (
        null
      )}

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
        rightContent={(
          <Button size="sm" variant="primary" onClick={fetchOverview}>Refresh</Button>
        )}
      >
        <div className="min-w-[240px]">
          <Input
            label=""
            name="onboardingSearch"
            value={searchInput}
            onChange={handleSearchChange}
            placeholder="Search employee, email, role"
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

      <Card className="border border-gray-200 overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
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
                            <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                              <div className={`bg-brand-accent h-2 ${getProgressClass(progressPercent || 0)}`} />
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

      {selectedEmployee ? (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg w-full max-w-2xl border border-gray-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-[16px] font-semibold text-brand-primary">{selectedEmployee.fullName}</h3>
                <p className="text-[12px] text-gray-500">Onboarding checklist details</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowCompletedItems((prev) => !prev)}
                >
                  {showCompletedItems ? 'Show Needed Only' : 'Show Completed'}
                </Button>
                <button onClick={closeChecklist} className="text-gray-500 hover:text-gray-700 text-[14px]">Close</button>
              </div>
            </div>
            <div className="p-5 space-y-3 max-h-[65vh] overflow-auto">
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
                return <StepperProgress steps={phaseSteps} orientation="horizontal" />;
              })()}

              {Array.isArray(selectedEmployee.checklist) && selectedEmployee.checklist.length > 0 ? (
                PHASE_ORDER.map((phaseKey) => {
                  const phaseItems = selectedEmployee.checklist.filter((item) => item.phase === phaseKey);
                  if (phaseItems.length === 0) return null;

                  const visibleItems = showCompletedItems
                    ? phaseItems
                    : phaseItems.filter((item) => item.status !== 'completed');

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
                              <div className="flex items-center justify-between">
                                <p className="text-[13px] font-medium text-gray-900">{item.title}</p>
                                <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${item.status === 'completed' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                                  {item.status}
                                </span>
                              </div>
                              {getStepTagMeta(item.key) ? (
                                <div className="mt-2">
                                  <span className={`inline-block px-2 py-1 rounded text-[10px] font-medium border ${getStepTagMeta(item.key).className}`}>
                                    {getStepTagMeta(item.key).label}
                                  </span>
                                </div>
                              ) : null}
                              <p className="text-[12px] text-gray-500 mt-1">Owner: {item.ownerRole}</p>
                              <p className="text-[12px] text-gray-500">{item.dueLabel || `Due in ${item.dueInDays} day(s)`}</p>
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
                                    onClick={() => updateChecklistStatus(selectedEmployee._id, item.key, 'pending')}
                                  >
                                    Mark Pending
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    isLoading={updatingChecklistKey === `${selectedEmployee._id}:${item.key}:completed`}
                                    isDisabled={updatingChecklistKey.length > 0 || item.isTenureBlocked}
                                    onClick={() => updateChecklistStatus(selectedEmployee._id, item.key, 'completed')}
                                  >
                                    Mark Done
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))
                        ) : (
                          <p className="text-[12px] text-gray-500">No pending checklist items in this phase.</p>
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
