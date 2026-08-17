import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Toast, FileUpload, Card, LoadingSpinner, PageHeader, PageSkeleton } from '../../components/ui';

const maskValue = (value) => {
  if (!value) return '—';
  const strVal = String(value);
  return strVal.length > 4 ? `****-${strVal.slice(-4)}` : '****';
};

const extractErrorMessage = (error) => {
  if (typeof error?.response?.data?.error === 'string') return error.response.data.error;
  if (typeof error?.response?.data?.message === 'string') return error.response.data.message;
  return 'An error occurred';
};

// Document slots — each employee can upload one of each type
const DOC_SLOTS = [
  { key: 'government-id',  label: 'Government ID',        note: 'Passport, driver\'s license, or national ID' },
  { key: 'nbi',            label: 'NBI Clearance',         note: 'Must be within 6 months validity' },
  { key: 'medical',        label: 'Medical Certificate',   note: 'Pre-employment medical exam result' },
  { key: 'clearance',      label: 'Clearance',             note: 'Police or barangay clearance' },
  { key: 'contract',       label: 'Employment Contract',   note: 'Signed copy of your employment contract' },
  { key: 'other',          label: 'Other Documents',       note: 'Any other supporting documents' },
];

export default function EmployeeDocuments() {
  const { user } = useAuthStore();
  const [employee, setEmployee] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [uploadingKey, setUploadingKey] = useState('');

  const fetchDocs = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get(`/employees/${user?.id}`);
      const data = res.data?.data || {};
      setEmployee(data);

      const raw = Array.isArray(data.documents) ? data.documents : [];
      const normalized = raw.map((doc, idx) => {
        if (typeof doc === 'string') {
          return { id: `doc-${idx}`, url: doc, fileName: doc.split('/').pop() || `Document ${idx + 1}`, mimeType: '', docType: 'other', label: null, uploadedAt: null };
        }
        return {
          id: doc._id || `doc-${idx}`,
          url: doc.url || doc.filePath || '',
          fileName: doc.fileName || doc.originalName || doc.url?.split('/').pop() || `Document ${idx + 1}`,
          mimeType: doc.mimeType || doc.contentType || '',
          docType: doc.docType || 'other',
          label: doc.label || null,
          uploadedAt: doc.uploadedAt || doc.createdAt || null,
        };
      }).filter(d => Boolean(d.url));

      setDocuments(normalized);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.id) fetchDocs();
  }, [user?.id]);

  const handleUpload = async (docType, file) => {
    if (!file) return;
    try {
      setUploadingKey(docType);
      const formData = new FormData();
      formData.append('file', file);
      formData.append('docType', docType);

      await api.post('/employees/me/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setToast({ message: 'Document uploaded successfully.', type: 'success' });
      await fetchDocs();
    } catch (err) {
      setToast({ message: extractErrorMessage(err), type: 'error' });
    } finally {
      setUploadingKey('');
    }
  };

  // Get the most recent uploaded doc for a given type
  const getDocForType = (key) =>
    documents.filter(d => d.docType === key).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))[0] || null;

  if (loading) return <PageSkeleton variant="documents" />;

  return (
    <div className="w-full px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-4">
      <PageHeader
        title="My Documents"
        subtitle="View and upload your employment documents."
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-[13px] text-danger-text">{error}</div>
      ) : null}

      {toast ? <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} /> : null}

      {/* Payroll Information */}
      <Card className="border border-gray-200 p-0 overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-brand-primary">Payroll Information</h2>
          <span className="text-[11px] text-gray-400 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-full">View only</span>
        </div>
        <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            { label: 'Bank Name', value: employee?.payrollInfo?.bankName || '—' },
            { label: 'Account Name', value: employee?.payrollInfo?.accountName || '—' },
            { label: 'Account Number', value: employee?.payrollInfo?.accountNumber ? maskValue(employee.payrollInfo.accountNumber) : '—', mono: true },
            { label: 'Basic Salary', value: null },
          ].map(({ label, value, mono }) => (
            <div key={label}>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">{label}</p>
              {value !== null ? (
                <p className={`text-[13px] text-gray-700 ${mono ? 'font-mono' : ''}`}>{value}</p>
              ) : (
                <p className="text-[13px] text-gray-400 italic">Contact HR to view salary information</p>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Document slots */}
      <div>
        <h2 className="text-[15px] font-semibold text-brand-primary mb-1">Employment Documents</h2>
        <p className="text-[13px] text-gray-500 mb-4">Upload each required document. HR will review and confirm receipt.</p>

        <div className="grid gap-4">
          {DOC_SLOTS.map((slot) => {
            const existing = getDocForType(slot.key);
            const isUploading = uploadingKey === slot.key;

            return (
              <Card key={slot.key} className="border border-gray-200">
                {/* Header */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">{slot.label}</h3>
                    <p className="text-xs text-gray-400 mt-0.5">{slot.note}</p>
                  </div>
                  {existing ? (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-success-bg text-success-text border border-success-border flex-shrink-0">
                      Uploaded
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200 flex-shrink-0">
                      Not uploaded
                    </span>
                  )}
                </div>

                {/* Existing file info + view link */}
                {existing ? (
                  <div className="flex flex-wrap items-center gap-3 mb-3 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg">
                    <div className="w-8 h-8 rounded-md bg-info-bg flex items-center justify-center flex-shrink-0 text-[10px] font-bold text-brand-accent">
                      {existing.mimeType?.includes('pdf') ? 'PDF' : existing.mimeType?.includes('image') ? 'IMG' : 'FILE'}
                    </div>
                    <div className="flex-1 min-w-[140px]">
                      <p className="text-[13px] font-medium text-gray-800 truncate">{existing.fileName}</p>
                      {existing.uploadedAt ? (
                        <p className="text-[11px] text-gray-400">Uploaded {new Date(existing.uploadedAt).toLocaleDateString('en-PH')}</p>
                      ) : null}
                    </div>
                    <a
                      href={existing.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-shrink-0 h-[28px] px-3 border border-gray-200 rounded-md text-[12px] font-medium text-brand-accent bg-white hover:bg-gray-50 inline-flex items-center gap-1"
                    >
                      View
                    </a>
                    <a
                      href={existing.url}
                      target="_blank"
                      rel="noreferrer"
                      download={existing.fileName}
                      className="flex-shrink-0 h-[28px] px-3 border border-gray-200 rounded-md text-[12px] font-medium text-gray-600 bg-white hover:bg-gray-50 inline-flex items-center gap-1"
                    >
                      Download
                    </a>
                  </div>
                ) : null}

                {/* Upload area */}
                <FileUpload
                  name={slot.key}
                  status={isUploading ? 'uploading' : existing ? 'uploaded' : 'idle'}
                  fileName={existing?.fileName}
                  onUpload={(file) => handleUpload(slot.key, file)}
                  onRemove={existing ? undefined : undefined}
                />
                {existing ? (
                  <p className="text-[11px] text-gray-400 mt-2">You can replace this document by uploading a new file above.</p>
                ) : null}
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
