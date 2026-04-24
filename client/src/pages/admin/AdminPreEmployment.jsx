import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../lib/api';
import {
  Button,
  Card,
  LoadingSpinner,
  Table,
  Toast,
  PageHeader,
  Input,
  Select,
  FiltersBar,
  PaginationBar,
  ConfirmDialog,
} from '../../components/ui';
import { Check, X } from 'lucide-react';

const STATUS_STYLES = {
  'not-started': 'bg-gray-100 text-gray-700',
  'in-progress': 'bg-yellow-100 text-yellow-800',
  'under-review': 'bg-amber-100 text-amber-800',
  submitted: 'bg-blue-100 text-blue-700',
  approved: 'bg-green-100 text-success-text',
  rejected: 'bg-red-100 text-danger-text',
};

const formatOverallStatus = (value) => {
  if (value === 'under-review') return 'Under Review';
  return value;
};

const extractErrorMessage = (error, fallback) => {
  if (typeof error?.response?.data?.error === 'string') return error.response.data.error;
  if (typeof error?.response?.data?.message === 'string') return error.response.data.message;
  if (typeof error?.message === 'string') return error.message;
  return fallback;
};

const REQUIREMENT_NOTES = {
  'unified-id': 'Optional if available. If missing, applicant must submit SSS E1/ID, Pag-IBIG ID, and PhilHealth ID.',
  'sss-e1-or-id': 'Required when Unified ID is not provided.',
  'pag-ibig-id': 'Required when Unified ID is not provided.',
  'philhealth-id': 'Required when Unified ID is not provided.',
};

const getApplicantName = (user) => {
  const firstName = user?.personalInfo?.givenName || '';
  const lastName = user?.personalInfo?.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim();
  return fullName || user?.email || 'Unknown Applicant';
};

const formatReviewDateTime = (value) => {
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

export default function AdminPreEmployment() {
  const [records, setRecords] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isReviewing, setIsReviewing] = useState('');
  const [error, setError] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const limit = 10;
  const [pendingReviewAction, setPendingReviewAction] = useState(null);
  const [rejectionNote, setRejectionNote] = useState('');

  const fetchRecords = useCallback(async () => {
    try {
      setIsLoading(true);
      setError('');
      const response = await api.get('/pre-employment');
      const list = response.data?.data || [];
      setRecords(list);
      setSelectedRecord((prev) => prev ?? list[0] ?? null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load pre-employment records'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const handleReview = async (recordId, itemKey, status, adminNote = '') => {
    try {
      setIsReviewing(`${recordId}:${itemKey}:${status}`);
      const response = await api.patch(`/pre-employment/${recordId}/items/${itemKey}/review`, {
        status,
        adminNote,
      });
      const updated = response.data?.data;
      if (!updated?._id) {
        throw new Error('Unexpected review response');
      }
      setRecords((prev) =>
        prev.map((record) =>
          record._id === updated._id
            ? { ...record, ...updated, position: updated.position || record.position || '' }
            : record
        )
      );
      setSelectedRecord((prev) =>
        prev?._id === updated._id
          ? { ...prev, ...updated, position: updated.position || prev.position || '' }
          : prev
      );
      setToastType('success');
      setToastMessage(`Checklist item ${status}`);
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to review checklist item'));
    } finally {
      setIsReviewing('');
    }
  };

  const openReviewConfirmation = (recordId, itemKey, status) => {
    setPendingReviewAction({ recordId, itemKey, status });
    setRejectionNote('');
  };

  const closeReviewConfirmation = () => {
    setPendingReviewAction(null);
    setRejectionNote('');
  };

  const confirmReviewAction = async () => {
    if (!pendingReviewAction) return;
    const { recordId, itemKey, status } = pendingReviewAction;
    const note = rejectionNote.trim();

    if (status === 'rejected' && !note) {
      setToastType('error');
      setToastMessage('Rejection reason is required');
      return;
    }

    setPendingReviewAction(null);
    setRejectionNote('');
    await handleReview(recordId, itemKey, status, note);
  };

  const columns = useMemo(
    () => [
      {
        key: 'applicant',
        label: 'Applicant',
        render: (row) => (
          <div>
            <div className="font-medium text-gray-900">{getApplicantName(row.userId)}</div>
            <div className="text-xs text-gray-400">{row.userId?.email || '—'}</div>
          </div>
        ),
      },
      {
        key: 'overallStatus',
        label: 'Overall Status',
        render: (row) => (
          <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_STYLES[row.overallStatus] || STATUS_STYLES['not-started']}`}>
            {formatOverallStatus(row.overallStatus)}
          </span>
        ),
      },
      {
        key: 'position',
        label: 'Position',
        render: (row) => <span className="text-[13px] text-gray-700">{row.position || '—'}</span>,
      },
      {
        key: 'progress',
        label: 'Progress',
        render: (row) => {
          const approved = (row.items || []).filter((item) => item.status === 'approved').length;
          return <span className="text-[13px] text-gray-700">{approved} / {(row.items || []).length} approved</span>;
        },
      },
      {
        key: 'action',
        label: 'Action',
        render: (row) => (
          <Button size="sm" variant="action-blue" onClick={() => setSelectedRecord(row)}>
            Open
          </Button>
        ),
      },
    ],
    []
  );

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((record) => {
      const applicantName = getApplicantName(record.userId).toLowerCase();
      const applicantEmail = (record.userId?.email || '').toLowerCase();
      const position = (record.position || '').toLowerCase();
      const statusMatch = statusFilter === 'all' || record.overallStatus === statusFilter;
      const searchMatch =
        !q || applicantName.includes(q) || applicantEmail.includes(q) || position.includes(q);
      return statusMatch && searchMatch;
    });
  }, [records, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = filteredRecords.slice((safePage - 1) * limit, safePage * limit);
  const pagination = {
    page: safePage,
    limit,
    total: filteredRecords.length,
    totalPages,
    hasPrevPage: safePage > 1,
    hasNextPage: safePage < totalPages,
  };

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Pre-Employment"
        subtitle="Review applicant checklist submissions and approve requirements."
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-danger-text text-sm">
          {error}
        </div>
      ) : null}

      {toastMessage ? (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      ) : null}

      <ConfirmDialog
        isOpen={Boolean(pendingReviewAction)}
        onClose={closeReviewConfirmation}
        onConfirm={confirmReviewAction}
        title={pendingReviewAction?.status === 'approved' ? 'Approve Document?' : 'Reject Document?'}
        message={pendingReviewAction?.status === 'approved'
          ? "You're about to approve this document."
          : "You're about to reject this document."}
        messageSecondary={pendingReviewAction?.status === 'approved'
          ? 'Your name and timestamp will be recorded. This can be reversed by rejecting it later.'
          : 'Your name and timestamp will be recorded. The employee will need to resubmit.'}
        variant={pendingReviewAction?.status === 'approved' ? 'primary' : 'danger'}
        tone={pendingReviewAction?.status === 'approved' ? 'success' : 'danger'}
        confirmLabel={pendingReviewAction?.status === 'approved' ? 'Yes, Approve' : 'Yes, Reject'}
        cancelLabel="Cancel"
        confirmLeftIcon={pendingReviewAction?.status === 'approved' ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
        confirmDisabled={pendingReviewAction?.status === 'rejected' && !rejectionNote.trim()}
        isLoading={pendingReviewAction
          ? isReviewing === `${pendingReviewAction.recordId}:${pendingReviewAction.itemKey}:${pendingReviewAction.status}`
          : false}
      >
        {pendingReviewAction?.status === 'rejected' ? (
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700" htmlFor="rejectionNote">
              Rejection Reason *
            </label>
            <textarea
              id="rejectionNote"
              rows={4}
              value={rejectionNote}
              onChange={(e) => setRejectionNote(e.target.value)}
              placeholder="Type the reason for rejecting this item"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-accent resize-none"
            />
            <p className="text-xs text-gray-500">
              This note will be saved on the item and shown to the applicant.
            </p>
          </div>
        ) : null}
      </ConfirmDialog>

      <FiltersBar
        onReset={() => {
          setSearch('');
          setStatusFilter('all');
          setPage(1);
        }}
      >
        <div className="min-w-[240px]">
          <Input
            label=""
            name="preEmploymentSearch"
            placeholder="Search name, email, or position..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="min-w-[180px]">
          <Select
            label=""
            name="preEmploymentStatus"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'not-started', label: 'Not Started' },
              { value: 'in-progress', label: 'In Progress' },
              { value: 'under-review', label: 'Under Review' },
              { value: 'submitted', label: 'Submitted' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
            ]}
          />
        </div>
      </FiltersBar>

      <Card className="border border-gray-200 p-0 overflow-hidden">
        <Table data={pagedRecords} columns={columns} emptyMessage="No pre-employment records found." />
      </Card>

      {pagination.total > 0 ? (
        <PaginationBar pagination={pagination} onPageChange={setPage} />
      ) : null}

      {selectedRecord ? (
        <Card className="border border-gray-200">
          <div className="flex items-center justify-between gap-4 flex-wrap mb-4">
            <div>
              <h2 className="text-[14px] font-medium text-brand-primary">{getApplicantName(selectedRecord.userId)}</h2>
              <p className="text-[13px] text-gray-700">{selectedRecord.userId?.email || '—'}</p>
              <p className="text-[13px] text-gray-700">Position: {selectedRecord.position || '—'}</p>
            </div>
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_STYLES[selectedRecord.overallStatus] || STATUS_STYLES['not-started']}`}>
              {formatOverallStatus(selectedRecord.overallStatus)}
            </span>
          </div>

          <div className="space-y-4">
            {(selectedRecord.items || []).map((item) => (
              <div key={item.key} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-[14px] font-medium text-brand-primary">{item.label}</h3>
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_STYLES[item.status] || STATUS_STYLES.pending}`}>
                        {item.status}
                      </span>
                    </div>
                    {item.originalName ? (
                      <p className="text-[13px] text-gray-700 mt-1">{item.originalName}</p>
                    ) : (
                      <p className="text-[13px] text-gray-700 mt-1">No file uploaded</p>
                    )}
                    {item.status === 'approved' && item.approvedBy && item.approvedAt ? (
                      <p className="text-[11px] text-green-700 mt-1">
                        Approved by {item.approvedBy} on {formatReviewDateTime(item.approvedAt)}
                      </p>
                    ) : item.status === 'rejected' && item.rejectedBy && item.rejectedAt ? (
                      <p className="text-[11px] text-red-700 mt-1">
                        Rejected by {item.rejectedBy} on {formatReviewDateTime(item.rejectedAt)}
                      </p>
                    ) : null}
                    {REQUIREMENT_NOTES[item.key] ? (
                      <p className="text-xs text-gray-500 mt-2">{REQUIREMENT_NOTES[item.key]}</p>
                    ) : null}
                    {item.adminNote ? (
                      <p className="text-[13px] text-gray-700 mt-2">Note: {item.adminNote}</p>
                    ) : null}
                  </div>

                  <div className="flex gap-2 items-center flex-wrap">
                    {item.documentUrl ? (
                      <a
                        href={item.documentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="h-7 px-3 text-xs font-semibold rounded-md border border-gray-300 inline-flex items-center justify-center text-gray-700 bg-white hover:bg-gray-50"
                      >
                        View File
                      </a>
                    ) : (
                      <span
                        className="h-7 px-3 text-xs font-semibold rounded-md border border-gray-300 inline-flex items-center justify-center bg-white text-gray-400 cursor-not-allowed"
                        aria-disabled="true"
                      >
                        No File
                      </span>
                    )}
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => openReviewConfirmation(selectedRecord._id, item.key, 'approved')}
                      isLoading={isReviewing === `${selectedRecord._id}:${item.key}:approved`}
                      isDisabled={!item.documentUrl}
                      title={!item.documentUrl ? 'Upload required before approval' : ''}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger-outline"
                      onClick={() => openReviewConfirmation(selectedRecord._id, item.key, 'rejected')}
                      isDisabled={isReviewing.length > 0}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
