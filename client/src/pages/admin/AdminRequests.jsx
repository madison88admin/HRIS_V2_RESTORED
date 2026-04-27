import { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  Users,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CheckCircle,
  XCircle,
  Eye,
} from 'lucide-react';
import api from '../../lib/api';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import { PageHeader, FiltersBar, Select, Button } from '../../components/ui';

const extractErrorMessage = (error) => {
  if (typeof error?.response?.data?.error === 'string') return error.response.data.error;
  if (typeof error?.response?.data?.message === 'string') return error.response.data.message;
  return 'Something went wrong. Please try again.';
};

const REQUEST_TYPES = [
  { key: 'all', label: 'All Requests', icon: MessageSquare },
  { key: 'meeting', label: 'Meeting Requests', icon: MessageSquare },
  { key: 'talent', label: 'Talent Acquisition', icon: Users },
  { key: 'incident', label: 'Incident Reports', icon: AlertTriangle },
];

const STATUS_STYLES = {
  pending: 'bg-yellow-100 text-yellow-800',
  approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  reviewed: 'bg-blue-100 text-blue-800',
};

const PRIORITY_STYLES = {
  urgent: 'bg-red-100 text-danger-text',
  normal: 'bg-gray-100 text-gray-600',
  low: 'bg-green-100 text-success-text',
};

const ROLE_LABELS = {
  admin: 'Admin',
  'super-admin': 'Super Admin',
  hr: 'HR Manager',
};

const formatApproverLabel = (name, role) => {
  if (!name) return '—';
  const roleLabel = ROLE_LABELS[String(role || '').toLowerCase()] || role || '—';
  return `${name} · ${roleLabel}`;
};

export default function AdminRequests() {
  const [activeTab, setActiveTab] = useState('all');
  const [requests, setRequests] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);
  const [adminNote, setAdminNote] = useState({});
  const [statusFilter, setStatusFilter] = useState('');

  const fetchRequests = useCallback(async () => {
    try {
      setIsLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (activeTab !== 'all') params.set('type', activeTab);
      if (statusFilter) params.set('status', statusFilter);
      const res = await api.get(`/requests?${params.toString()}`);
      setRequests(res.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, statusFilter]);

  useEffect(() => {
    fetchRequests();
    setExpandedId(null);
  }, [fetchRequests]);

  const handleUpdateStatus = async (requestId, status) => {
    try {
      setUpdatingId(requestId);
      await api.patch(`/requests/${requestId}`, {
        status,
        adminNote: adminNote[requestId] || '',
      });
      setRequests((prev) =>
        prev.map((r) =>
          r._id === requestId
            ? { ...r, status, adminNote: adminNote[requestId] || r.adminNote }
            : r
        )
      );
      setExpandedId(null);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const reviewedCount = requests.filter((r) => r.status === 'reviewed').length;
  const resolvedCount = requests.filter((r) => r.status === 'approved' || r.status === 'rejected').length;

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Requests"
        subtitle="Review and manage employee requests and approvals."
        action={pendingCount > 0 ? (
          <span className="bg-red-100 text-danger-text text-xs font-semibold px-3 py-1 rounded-full">
            {pendingCount} pending
          </span>
        ) : null}
      />

      <div className="flex flex-wrap gap-3">
        <div className="flex gap-2 border-b border-gray-200 flex-1">
          {REQUEST_TYPES.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 px-3 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === key
                  ? 'border-brand-accent text-brand-accent'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Total</div>
          <div className="text-2xl font-bold text-brand-primary">{requests.length}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Pending</div>
          <div className="text-2xl font-bold text-brand-primary">{pendingCount}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Reviewed</div>
          <div className="text-2xl font-bold text-brand-primary">{reviewedCount}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Resolved</div>
          <div className="text-2xl font-bold text-brand-primary">{resolvedCount}</div>
        </div>
      </div>

      <FiltersBar
        onReset={() => setStatusFilter('')}
      >
        <div className="min-w-[180px]">
          <Select
            label=""
            name="requestStatus"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All Statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'reviewed', label: 'Reviewed' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
            ]}
          />
        </div>
      </FiltersBar>

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-danger-text text-sm">
          {error}
          <button onClick={fetchRequests} className="ml-3 underline">Retry</button>
        </div>
      ) : null}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : requests.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <MessageSquare size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium">No requests found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => {
            const employeeName = req.userId?.personalInfo?.givenName
              ? `${req.userId.personalInfo.givenName} ${req.userId.personalInfo.surname || ''}`.trim()
              : req.userId?.email || 'Unknown';

            return (
              <div
                key={req._id}
                className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm"
              >
                <div
                  className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50"
                  onClick={() => setExpandedId(expandedId === req._id ? null : req._id)}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`text-xs font-semibold px-2 py-1 rounded-full ${
                        STATUS_STYLES[req.status] || STATUS_STYLES.pending
                      }`}
                    >
                      {req.status}
                    </span>
                    <span
                      className={`text-xs font-medium px-2 py-1 rounded-full ${
                        PRIORITY_STYLES[req.priority] || PRIORITY_STYLES.normal
                      }`}
                    >
                      {req.priority}
                    </span>
                    <div>
                      <p className="text-[14px] font-medium text-brand-primary">{req.subject}</p>
                      <p className="text-xs text-gray-400">
                        {employeeName} - {req.type} - {new Date(req.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  {expandedId === req._id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>

                {expandedId === req._id ? (
                  <div className="px-4 pb-5 border-t border-gray-100 pt-4 space-y-4">
                    <p className="text-[13px] text-gray-700 whitespace-pre-wrap">{req.message}</p>

                    {req.date ? (
                      <p className="text-[13px] text-gray-700">
                        Preferred date: {new Date(req.date).toLocaleDateString()}
                      </p>
                    ) : null}

                    {req.adminNote ? (
                      <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
                        <p className="text-[14px] font-medium text-brand-primary mb-1">Previous HR Response</p>
                        <p className="text-[13px] text-gray-700">{req.adminNote}</p>
                      </div>
                    ) : null}

                    {req.status === 'approved' && req.approvedBy ? (
                      <div className="bg-green-50 border border-green-100 rounded-lg p-3">
                        <p className="text-[14px] font-medium text-green-800 mb-1">Approved by:</p>
                        <p className="text-[13px] text-green-800">
                          {formatApproverLabel(req.approvedBy, req.approvedByRole)}
                          {req.approvedAt ? ` · ${new Date(req.approvedAt).toLocaleString()}` : ''}
                        </p>
                      </div>
                    ) : req.status === 'approved' ? (
                      <div className="bg-green-50 border border-green-100 rounded-lg p-3">
                        <p className="text-[14px] font-medium text-green-800 mb-1">Approved by:</p>
                        <p className="text-[13px] text-green-800">—</p>
                      </div>
                    ) : null}

                    {req.status === 'pending' || req.status === 'reviewed' ? (
                      <div className="space-y-3 pt-2 border-t border-gray-100">
                        <textarea
                          rows={3}
                          placeholder="Add a response note (optional)..."
                          value={adminNote[req._id] || ''}
                          onChange={(e) => setAdminNote((prev) => ({ ...prev, [req._id]: e.target.value }))}
                          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-accent resize-none"
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleUpdateStatus(req._id, 'reviewed')}
                            disabled={updatingId === req._id}
                          >
                            <Eye size={14} /> Mark Reviewed
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleUpdateStatus(req._id, 'approved')}
                            disabled={updatingId === req._id}
                          >
                            <CheckCircle size={14} /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => handleUpdateStatus(req._id, 'rejected')}
                            disabled={updatingId === req._id}
                          >
                            <XCircle size={14} /> Reject
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
