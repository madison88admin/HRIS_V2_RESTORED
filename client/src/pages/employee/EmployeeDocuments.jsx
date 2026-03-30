import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import Toast from '../../components/ui/Toast';

const DOC_TYPE_LABELS = {
  contract: 'Employment Contract',
  'government-id': 'Government ID',
  nbi: 'NBI Clearance',
  medical: 'Medical Certificate',
  clearance: 'Clearance',
  other: 'Other',
};

const extractErrorMessage = (error) => {
  if (typeof error?.response?.data?.error === 'string') {
    return error.response.data.error;
  }
  if (typeof error?.response?.data?.message === 'string') {
    return error.response.data.message;
  }
  return 'Failed to load employee data.';
};


const maskValue = (value) => {
  if (!value) return '****-****';
  const strVal = String(value);
  return strVal.length > 4 ? `****-${strVal.slice(-4)}` : '****-****';
};

export default function EmployeeDocuments() {
  const { user } = useAuthStore();
  const [employee, setEmployee] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadForm, setUploadForm] = useState({
    file: null,
    docType: 'government-id',
    label: '',
  });

  const fetchDocs = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get(`/employees/${user?.id}`);
      const data = res.data?.data || {};
      setEmployee(data);

      const rawDocuments =
        (Array.isArray(data.documents) ? data.documents : []) || [];

      const normalizedDocuments = rawDocuments.map((doc, idx) => {
        if (typeof doc === 'string') {
          return {
            id: `doc-${idx}`,
            url: doc,
            fileName: doc.split('/').pop() || `Document ${idx + 1}`,
            mimeType: '',
            docType: 'other',
          };
        }

        return {
          id: doc._id || `doc-${idx}`,
          url: doc.url || doc.filePath || '',
          fileName: doc.fileName || doc.originalName || doc.url?.split('/').pop() || `Document ${idx + 1}`,
          mimeType: doc.mimeType || doc.contentType || '',
          docType: doc.docType || 'other',
          label: doc.label,
          uploadedAt: doc.uploadedAt || doc.createdAt,
        };
      }).filter((doc) => Boolean(doc.url));

      setDocuments(normalizedDocuments);
    } catch (err) {
      setError(extractErrorMessage(err));
      setDocuments([]);
      setEmployee(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.id) fetchDocs();
  }, [user?.id]);

  const handleUpload = async () => {
    if (!uploadForm.file) {
      setToast({
        message: 'Please select a file to upload.',
        type: 'error',
      });
      return;
    }

    try {
      setUploading(true);

      const formData = new FormData();
      formData.append('file', uploadForm.file);
      formData.append('docType', uploadForm.docType);
      if (uploadForm.label.trim()) {
        formData.append('label', uploadForm.label.trim());
      }

      await api.post('/employees/me/documents', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setToast({
        message: 'Document uploaded successfully.',
        type: 'success',
      });
      setUploadForm({
        file: null,
        docType: 'government-id',
        label: '',
      });
      await fetchDocs();
    } catch (err) {
      setToast({
        message: extractErrorMessage(err),
        type: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <div>
        <h1 className="text-[20px] font-semibold text-[#1a3a5c]">
          My Documents
        </h1>
        <p className="text-[13px] text-gray-500 mt-0.5">
          View and download your employment documents and payroll details.
        </p>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#1a3a5c]">
            Payroll Information
          </h2>
          <span className="text-[11px] text-gray-400 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded-full">
            View only
          </span>
        </div>
        <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
              Bank name
            </p>
            <p className="text-[13px] text-gray-700">
              {employee?.payrollInfo?.bankName || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
              Account name
            </p>
            <p className="text-[13px] text-gray-700">
              {employee?.payrollInfo?.accountName || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
              Account number
            </p>
            <p className="text-[13px] text-gray-700 font-mono">
              {employee?.payrollInfo?.accountNumber
                ? maskValue(employee.payrollInfo.accountNumber)
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
              Basic salary
            </p>
            <p className="text-[13px] text-gray-400 italic">
              Contact HR to view salary information
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="text-[14px] font-semibold text-[#1a3a5c]">
            Upload Document
          </h2>
          <p className="text-[12px] text-gray-500 mt-1">
            Submit supporting documents for HR review.
          </p>
        </div>
        <div className="px-5 py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
              File
            </p>
            <input
              type="file"
              onChange={(e) =>
                setUploadForm((prev) => ({
                  ...prev,
                  file: e.target.files?.[0] || null,
                }))
              }
              className="w-full text-[13px] text-gray-700 file:mr-3 file:px-3 file:py-2 file:border-0 file:bg-blue-50 file:text-[#185FA5] file:rounded-md"
            />
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
              Document Type
            </p>
            <select
              value={uploadForm.docType}
              onChange={(e) =>
                setUploadForm((prev) => ({
                  ...prev,
                  docType: e.target.value,
                }))
              }
              className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5]"
            >
              <option value="government-id">Government ID</option>
              <option value="nbi">NBI Clearance</option>
              <option value="medical">Medical Certificate</option>
              <option value="clearance">Clearance</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
              Label
            </p>
            <input
              type="text"
              value={uploadForm.label}
              onChange={(e) =>
                setUploadForm((prev) => ({
                  ...prev,
                  label: e.target.value,
                }))
              }
              placeholder="Optional label"
              className="w-full h-[36px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 outline-none focus:border-[#185FA5]"
            />
          </div>
        </div>
        <div className="px-5 py-4 border-t border-gray-100 flex justify-end">
          <button
            onClick={handleUpload}
            disabled={uploading}
            className="h-[36px] px-4 bg-[#185FA5] text-white rounded-md text-[13px] font-medium hover:bg-[#0C447C] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-gray-200 rounded-lg p-10 text-center text-[13px] text-gray-400">
          Loading documents...
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-[13px] text-red-600">
          {error}
        </div>
      ) : documents.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-lg p-12 flex flex-col items-center justify-center text-center gap-3">
          <div className="text-[32px]">DOC</div>
          <p className="text-[14px] font-medium text-[#1a3a5c]">
            No documents yet
          </p>
          <p className="text-[13px] text-gray-500 max-w-sm">
            Your HR team will upload your employment documents here. Check back after onboarding.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {documents.map((doc, idx) => (
            <div
              key={doc.id || idx}
              className="bg-white border border-gray-200 rounded-lg px-4 py-3 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0 text-[11px] text-[#185FA5] font-semibold">
                  {doc.mimeType?.includes('pdf') ? 'PDF'
                    : doc.mimeType?.includes('image') ? 'IMG'
                    : 'FILE'}
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#1a3a5c] truncate">
                    {doc.label
                      ?? DOC_TYPE_LABELS[doc.docType]
                      ?? doc.docType
                      ?? 'Document'}
                  </p>
                  <p className="text-[11px] text-gray-400 mt-0.5 truncate">
                    {doc.fileName ?? ''}
                    {doc.uploadedAt ? ` · ${
                      new Date(doc.uploadedAt)
                        .toLocaleDateString('en-PH')
                    }` : ''}
                  </p>
                </div>
              </div>

              <a
                href={doc.url}
                target="_blank"
                rel="noreferrer"
                download={doc.fileName}
                className="flex-shrink-0 h-[30px] px-3 border border-gray-200 rounded-md text-[12px] font-medium text-[#185FA5] bg-white hover:bg-gray-50 inline-flex items-center gap-1 whitespace-nowrap"
              >
                Download
              </a>
            </div>
          ))}
        </div>
      )}

      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}
    </div>
  );
}
