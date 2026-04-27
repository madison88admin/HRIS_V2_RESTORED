import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import { Card, LoadingSpinner, Toast, FileUpload, StatusBadge } from '../../components/ui';

const extractErrorMessage = (error, fallback) => {
  if (typeof error?.response?.data?.error === 'string') return error.response.data.error;
  if (typeof error?.response?.data?.message === 'string') return error.response.data.message;
  if (typeof error?.message === 'string') return error.message;
  return fallback;
};

const REQUIREMENT_NOTES = {
  'unified-id': 'Optional if available. If not available, submit all three: SSS E1/ID, Pag-IBIG ID, and PhilHealth ID.',
  'sss-e1-or-id': 'Required when Unified ID is not provided.',
  'pag-ibig-id': 'Required when Unified ID is not provided.',
  'philhealth-id': 'Required when Unified ID is not provided.',
};

export default function ApplicantPreEmployment() {
  const [record, setRecord] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');
  const [uploadingKey, setUploadingKey] = useState('');

  const fetchRecord = useCallback(async () => {
    try {
      setIsLoading(true);
      setError('');
      const response = await api.get('/pre-employment/my');
      setRecord(response.data?.data || null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load pre-employment checklist'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecord();
  }, [fetchRecord]);

  const handleUpload = async (itemKey, file) => {
    if (!file) return;
    try {
      setUploadingKey(itemKey);
      const formData = new FormData();
      formData.append('document', file);
      formData.append('documentType', 'pre-employment');

      const uploadResponse = await api.post('/upload/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const documentUrl = uploadResponse.data?.data?.documentUrl;
      if (!documentUrl) throw new Error('Upload succeeded but no document URL was returned');

      const response = await api.patch(`/pre-employment/my/items/${itemKey}`, {
        documentUrl,
        originalName: file.name,
      });

      setRecord(response.data?.data || null);
      setToastType('success');
      setToastMessage('Document uploaded successfully');
    } catch (err) {
      setToastType('error');
      setToastMessage(extractErrorMessage(err, 'Failed to upload document'));
    } finally {
      setUploadingKey('');
    }
  };

  if (isLoading) return <LoadingSpinner />;

  const approvedCount = (record?.items || []).filter(i => i.status === 'approved').length;
  const totalCount = (record?.items || []).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-primary">Pre-Employment</h1>
        <p className="text-gray-500 mt-1 text-sm">Upload and track your pre-employment requirements.</p>
      </div>

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-danger-text text-sm">{error}</div>
      ) : null}

      {toastMessage ? (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      ) : null}

      {/* Summary card */}
      <Card className="border border-gray-200">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Overall Status</p>
            <StatusBadge status={record?.overallStatus || 'not-started'} />
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-brand-primary">{approvedCount}<span className="text-sm font-normal text-gray-400"> / {totalCount}</span></p>
            <p className="text-xs text-gray-500">documents approved</p>
          </div>
        </div>
      </Card>

      {/* Document items */}
      <div className="grid gap-4">
        {(record?.items || []).map((item) => (
          <Card key={item.key} className="border border-gray-200">
            {/* Item header */}
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex-1 min-w-0">
                <h2 className="text-sm font-semibold text-gray-900">{item.label}</h2>
                {REQUIREMENT_NOTES[item.key] ? (
                  <p className="text-xs text-gray-400 mt-0.5">{REQUIREMENT_NOTES[item.key]}</p>
                ) : null}
              </div>
              <StatusBadge status={item.status || 'pending'} size="sm" />
            </div>

            {/* Admin note */}
            {item.adminNote && item.status !== 'rejected' ? (
              <div className="mb-3 bg-info-bg border border-info-border rounded-lg px-3 py-2">
                <p className="text-xs font-semibold text-brand-accent mb-0.5">Admin Note</p>
                <p className="text-sm text-brand-primary">{item.adminNote}</p>
              </div>
            ) : null}

            {item.status === 'rejected' ? (
              <p className="mb-3 text-[12px] font-medium text-red-600">
                Reason: {item.adminNote || 'Document was rejected. Please re-upload.'}
                {item.rejectedBy || item.rejectedAt ? (
                  <span className="text-red-500">
                    {item.rejectedBy ? ` · Rejected by ${item.rejectedBy}` : ''}
                    {item.rejectedAt ? ` on ${new Date(item.rejectedAt).toLocaleString()}` : ''}
                  </span>
                ) : null}
              </p>
            ) : null}

            {/* View current file */}
            {item.documentUrl ? (
              <a
                href={item.documentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-brand-accent hover:underline mb-3"
              >
                View current file →
              </a>
            ) : null}

            {/* Upload — hidden when approved */}
            {item.status !== 'approved' ? (
              <FileUpload
                name={item.key}
                status={
                  uploadingKey === item.key ? 'uploading' :
                  item.status === 'submitted' ? 'uploaded' :
                  item.status === 'rejected' ? 'error' :
                  'idle'
                }
                fileName={item.originalName}
                error={item.status === 'rejected' ? (item.adminNote || 'Document was rejected. Please re-upload.') : undefined}
                onUpload={(file) => handleUpload(item.key, file)}
              />
            ) : (
              <div className="flex items-center gap-2 text-xs text-success-text bg-success-bg border border-success-border rounded-lg px-3 py-2">
                <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                Document approved — no further action needed
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
