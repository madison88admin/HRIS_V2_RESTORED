import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../lib/api.js';
import {
  Button,
  Card,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Table,
  Toast,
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

const mapSubmissionStatus = (submission) => {
  if (!submission?.fileUrl && submission?.status === 'pending') return 'not-started';
  if (submission?.status === 'compliant') return 'approved';
  if (submission?.status === 'rejected') return 'rejected';
  return 'pending';
};

export default function AdminCompliance() {
  const [requirements, setRequirements] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [selectedRequirement, setSelectedRequirement] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewStatus, setReviewStatus] = useState('compliant');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    dueDate: '',
    isRecurring: 'false',
    recurrenceMonths: '0',
    assignmentType: 'all',
    assignedTo: [],
  });

  const fetchRequirements = useCallback(async () => {
    try {
      setIsLoading(true);
      setError('');
      const res = await api.get('/compliance/requirements');
      const list = res.data?.data || [];
      setRequirements(Array.isArray(list) ? list : []);
      setSelectedRequirement((prev) => {
        if (prev?._id) {
          const matched = list.find((item) => item._id === prev._id);
          return matched || list[0] || null;
        }
        return list[0] || null;
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load compliance requirements'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchEmployees = useCallback(async () => {
    try {
      const res = await api.get('/employees', { params: { page: 1, limit: 500 } });
      const list = res.data?.data?.employees || [];
      setEmployees(Array.isArray(list) ? list : []);
    } catch (err) {
      setEmployees([]);
    }
  }, []);

  const fetchSubmissions = useCallback(async (requirementId) => {
    if (!requirementId) {
      setSubmissions([]);
      return;
    }

    try {
      setIsLoadingSubmissions(true);
      const res = await api.get(`/compliance/requirements/${requirementId}/submissions`);
      const list = res.data?.data || [];
      setSubmissions(Array.isArray(list) ? list : []);
    } catch (err) {
      setSubmissions([]);
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to load submissions'));
    } finally {
      setIsLoadingSubmissions(false);
    }
  }, []);

  useEffect(() => {
    fetchRequirements();
    fetchEmployees();
  }, [fetchRequirements, fetchEmployees]);

  useEffect(() => {
    if (selectedRequirement?._id) {
      fetchSubmissions(selectedRequirement._id);
    } else {
      setSubmissions([]);
    }
  }, [selectedRequirement, fetchSubmissions]);

  const requirementColumns = useMemo(
    () => [
      {
        key: 'title',
        label: 'Requirement',
        render: (row) => (
          <div>
            <div className="font-medium text-gray-900">{row.title}</div>
            <div className="text-xs text-gray-500">{row.isRecurring ? `Recurring every ${row.recurrenceMonths} month(s)` : 'One-time'}</div>
          </div>
        ),
      },
      {
        key: 'dueDate',
        label: 'Due Date',
        render: (row) => <span>{formatDate(row.dueDate)}</span>,
      },
      {
        key: 'compliant',
        label: 'Compliant',
        render: (row) => <span className="text-success-text font-semibold">{row?.counts?.compliant || 0}</span>,
      },
      {
        key: 'pending',
        label: 'Pending',
        render: (row) => <span className="text-amber-700 font-semibold">{row?.counts?.pending || 0}</span>,
      },
      {
        key: 'rejected',
        label: 'Rejected',
        render: (row) => <span className="text-danger-text font-semibold">{row?.counts?.rejected || 0}</span>,
      },
      {
        key: 'total',
        label: 'Assigned',
        render: (row) => <span>{row?.counts?.total || 0}</span>,
      },
    ],
    []
  );

  const submissionColumns = useMemo(
    () => [
      {
        key: 'employee',
        label: 'Employee',
        render: (row) => (
          <div>
            <div className="font-medium text-gray-900">{getEmployeeName(row.employeeId)}</div>
            <div className="text-xs text-gray-500">{row.employeeId?.email || '—'}</div>
          </div>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        render: (row) => <StatusBadge status={mapSubmissionStatus(row)} size="sm" />,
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
        label: 'Submitted',
        render: (row) => <span>{formatDate(row.submittedAt)}</span>,
      },
      {
        key: 'review',
        label: 'Reviewed By / Date',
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
        render: (row) => (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="action-blue"
              isDisabled={!row.fileUrl}
              onClick={() => {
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
              onClick={() => {
                setReviewTarget(row);
                setReviewStatus('rejected');
                setRejectionReason('');
              }}
            >
              Reject
            </Button>
          </div>
        ),
      },
    ],
    []
  );

  const toggleEmployeeSelection = (id) => {
    setForm((prev) => {
      const has = prev.assignedTo.includes(id);
      return {
        ...prev,
        assignedTo: has ? prev.assignedTo.filter((value) => value !== id) : [...prev.assignedTo, id],
      };
    });
  };

  const resetCreateForm = () => {
    setForm({
      title: '',
      description: '',
      dueDate: '',
      isRecurring: 'false',
      recurrenceMonths: '0',
      assignmentType: 'all',
      assignedTo: [],
    });
  };

  const handleCreateRequirement = async () => {
    if (!form.title.trim()) {
      setToastType('error');
      setToastMessage('Title is required');
      return;
    }

    if (!form.dueDate) {
      setToastType('error');
      setToastMessage('Due date is required');
      return;
    }

    if (form.isRecurring === 'true' && Number(form.recurrenceMonths) <= 0) {
      setToastType('error');
      setToastMessage('Recurrence months must be greater than 0 for recurring requirements');
      return;
    }

    if (form.assignmentType === 'selected' && form.assignedTo.length === 0) {
      setToastType('error');
      setToastMessage('Select at least one employee');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.post('/compliance/requirements', {
        title: form.title.trim(),
        description: form.description.trim(),
        dueDate: form.dueDate,
        isRecurring: form.isRecurring === 'true',
        recurrenceMonths: form.isRecurring === 'true' ? Number(form.recurrenceMonths) : 0,
        assignedTo: form.assignmentType === 'all' ? 'all' : form.assignedTo,
      });

      setIsCreateModalOpen(false);
      resetCreateForm();
      setToastType('success');
      setToastMessage('Compliance requirement created');
      fetchRequirements();
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to create requirement'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReviewSubmission = async () => {
    if (!reviewTarget?._id || String(reviewTarget._id).startsWith('virtual-')) {
      setToastType('error');
      setToastMessage('Cannot review a submission that has not been uploaded');
      return;
    }

    if (reviewStatus === 'rejected' && !rejectionReason.trim()) {
      setToastType('error');
      setToastMessage('Rejection reason is required');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.patch(`/compliance/submissions/${reviewTarget._id}/review`, {
        status: reviewStatus,
        rejectionReason: rejectionReason.trim(),
      });

      setReviewTarget(null);
      setRejectionReason('');
      setToastType('success');
      setToastMessage(`Submission ${reviewStatus === 'compliant' ? 'approved' : 'rejected'}`);
      fetchSubmissions(selectedRequirement?._id);
      fetchRequirements();
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to review submission'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="w-full flex flex-col gap-4">
      <PageHeader
        title="Compliance"
        subtitle="Manage manual compliance documents and review employee submissions."
        action={(
          <Button onClick={() => setIsCreateModalOpen(true)}>New Requirement</Button>
        )}
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-danger-text">{error}</div>
      ) : null}

      {toastMessage ? (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card className="border border-gray-200">
          <h2 className="text-base font-semibold text-brand-primary mb-3">Requirements</h2>
          <Table
            columns={requirementColumns}
            data={requirements}
            emptyMessage="No compliance requirements yet"
            onRowClick={(row) => setSelectedRequirement(row)}
          />
        </Card>

        <Card className="border border-gray-200">
          <h2 className="text-base font-semibold text-brand-primary mb-3">
            {selectedRequirement ? `${selectedRequirement.title} Submissions` : 'Submissions'}
          </h2>

          {isLoadingSubmissions ? (
            <div className="py-12"><LoadingSpinner /></div>
          ) : (
            <Table
              columns={submissionColumns}
              data={submissions}
              emptyMessage="No submissions found"
            />
          )}
        </Card>
      </div>

      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Create Compliance Requirement"
        size="xl"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setIsCreateModalOpen(false)} isDisabled={isSubmitting}>Cancel</Button>
            <Button onClick={handleCreateRequirement} isLoading={isSubmitting}>Create Requirement</Button>
          </>
        )}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input
            label="Title"
            name="title"
            value={form.title}
            onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
            placeholder="e.g., BIR 2316"
            isRequired
          />
          <Input
            label="Due Date"
            name="dueDate"
            type="date"
            value={form.dueDate}
            onChange={(event) => setForm((prev) => ({ ...prev, dueDate: event.target.value }))}
            isRequired
          />
        </div>

        <div className="mt-3">
          <Input
            label="Description"
            name="description"
            value={form.description}
            onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
            placeholder="Optional details for employees"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
          <Select
            label="Recurring"
            name="isRecurring"
            value={form.isRecurring}
            onChange={(event) => setForm((prev) => ({ ...prev, isRecurring: event.target.value }))}
            options={[
              { value: 'false', label: 'No (one-time)' },
              { value: 'true', label: 'Yes' },
            ]}
          />

          <Input
            label="Recurrence (months)"
            name="recurrenceMonths"
            type="number"
            value={form.recurrenceMonths}
            onChange={(event) => setForm((prev) => ({ ...prev, recurrenceMonths: event.target.value }))}
            isDisabled={form.isRecurring !== 'true'}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
          <Select
            label="Assign To"
            name="assignmentType"
            value={form.assignmentType}
            onChange={(event) => setForm((prev) => ({ ...prev, assignmentType: event.target.value }))}
            options={[
              { value: 'all', label: 'All Employees' },
              { value: 'selected', label: 'Specific Employees' },
            ]}
          />
        </div>

        {form.assignmentType === 'selected' ? (
          <div className="mt-3 border border-gray-200 rounded-lg p-3 max-h-56 overflow-auto">
            {employees.length === 0 ? (
              <p className="text-sm text-gray-500">No employees available</p>
            ) : (
              employees.map((employee) => (
                <label key={employee._id} className="flex items-center gap-2 py-1.5 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={form.assignedTo.includes(employee._id)}
                    onChange={() => toggleEmployeeSelection(employee._id)}
                  />
                  <span>{getEmployeeName(employee)} ({employee.email})</span>
                </label>
              ))
            )}
          </div>
        ) : null}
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
    </div>
  );
}
