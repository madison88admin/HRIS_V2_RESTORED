import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api.js';
import {
  Card,
  FileUpload,
  LoadingSpinner,
  PageHeader,
  PageSkeleton,
  StatusBadge,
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

const getBadgeStatus = (submission) => {
  if (!submission?.fileUrl && submission?.status === 'pending') return 'not-started';
  if (submission?.status === 'compliant') return 'approved';
  if (submission?.status === 'rejected') return 'rejected';
  return 'pending';
};

export default function EmployeeCompliance() {
  const [records, setRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [uploadingId, setUploadingId] = useState('');
  const [error, setError] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');

  const fetchRecords = useCallback(async () => {
    try {
      setIsLoading(true);
      setError('');
      const res = await api.get('/compliance/my');
      const list = res.data?.data || [];
      setRecords(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load compliance requirements'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const handleUpload = async (documentId, file) => {
    if (!file) return;

    try {
      setUploadingId(documentId);

      const formData = new FormData();
      formData.append('document', file);
      formData.append('documentType', 'compliance');

      const uploadRes = await api.post('/upload/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const fileUrl = uploadRes.data?.data?.documentUrl;
      if (!fileUrl) {
        throw new Error('Upload completed but file URL is missing');
      }

      await api.post(`/compliance/requirements/${documentId}/submit`, { fileUrl });
      setToastType('success');
      setToastMessage('Document submitted for review');
      fetchRecords();
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to upload compliance document'));
    } finally {
      setUploadingId('');
    }
  };

  if (isLoading) return <PageSkeleton variant="compliance" />;

  return (
    <div className="w-full px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-4">
      <PageHeader
        title="Compliance"
        subtitle="Upload required documents and track review status."
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-danger-text">{error}</div>
      ) : null}

      {toastMessage ? (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      ) : null}

      {records.length === 0 ? (
        <Card className="border border-gray-200">
          <p className="text-sm text-gray-500">No compliance requirements assigned to you yet.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {records.map((record) => {
            const submission = record.submission || {};
            const isCompliant = submission.status === 'compliant';
            const isRejected = submission.status === 'rejected';
            const uploadStatus = uploadingId === record.complianceDocumentId
              ? 'uploading'
              : submission.fileUrl
                ? 'uploaded'
                : isRejected
                  ? 'error'
                  : 'idle';

            return (
              <Card key={record.complianceDocumentId} className="border border-gray-200">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-brand-primary">{record.title}</h2>
                    <p className="text-sm text-gray-600 mt-1">{record.description || 'No additional description'}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-gray-500">
                      <span>Due: {formatDate(record.dueDate)}</span>
                      <span>•</span>
                      <span>{record.isRecurring ? `Recurring every ${record.recurrenceMonths} month(s)` : 'One-time requirement'}</span>
                    </div>
                    {submission.nextDueDate ? (
                      <p className="text-xs text-brand-accent mt-1">Next due: {formatDate(submission.nextDueDate)}</p>
                    ) : null}
                  </div>

                  <StatusBadge status={getBadgeStatus(submission)} />
                </div>

                {submission.fileUrl ? (
                  <a
                    href={submission.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex mt-3 text-xs text-brand-accent hover:underline"
                  >
                    View current file
                  </a>
                ) : null}

                {isRejected ? (
                  <p className="mt-2 text-xs text-danger-text">Rejected: {submission.rejectionReason || 'Please upload a corrected document.'}</p>
                ) : null}

                {isCompliant ? (
                  <div className="mt-3 bg-success-bg border border-success-border rounded-lg px-3 py-2 text-sm text-success-text">
                    Approved by HR/Admin. No further action needed.
                  </div>
                ) : (
                  <div className="mt-3">
                    <FileUpload
                      name={`compliance-${record.complianceDocumentId}`}
                      status={uploadStatus}
                      fileName={submission.fileUrl ? 'Current file uploaded' : ''}
                      error={isRejected ? (submission.rejectionReason || 'Please upload a corrected file.') : undefined}
                      onUpload={(file) => handleUpload(record.complianceDocumentId, file)}
                    />
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
