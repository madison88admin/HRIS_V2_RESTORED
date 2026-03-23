import React, { useEffect, useState } from 'react';
import { Mail, Archive, Inbox, Eye } from 'lucide-react';
import api from '../../lib/api';
import { Button, LoadingSpinner, PageHeader, Toast } from '../../components/ui';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  return fallback;
};

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
  { value: 'archived', label: 'Archived' },
];

const STATUS_STYLES = {
  unread: 'bg-amber-50 text-amber-700 border border-amber-200',
  read: 'bg-blue-50 text-blue-700 border border-blue-200',
  archived: 'bg-gray-100 text-gray-600 border border-gray-200',
};

export default function AdminInquiries() {
  const [inquiries, setInquiries] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchInquiries = async () => {
    try {
      setIsLoading(true);
      setError('');

      let query = `/inquiries?page=${page}&limit=20`;
      if (statusFilter !== 'all') query += `&status=${statusFilter}`;
      if (search.trim()) query += `&search=${encodeURIComponent(search.trim())}`;

      const res = await api.get(query);
      const list = res.data?.data || res.data || [];
      setInquiries(Array.isArray(list) ? list : []);
      setTotalPages(res.data?.totalPages || 1);
      setTotal(res.data?.total || (Array.isArray(list) ? list.length : 0));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load inquiries'));
      setInquiries([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInquiries();
  }, [statusFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === 1) {
        fetchInquiries();
      } else {
        setPage(1);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [search]);

  const handleUpdateStatus = async (id, status) => {
    try {
      setIsUpdating(id + status);
      await api.patch(`/inquiries/${id}`, { status });

      setInquiries((prev) =>
        prev.map((item) => (item._id === id ? { ...item, status } : item))
      );
      setToast({ type: 'success', message: `Inquiry marked as ${status}.` });
    } catch (err) {
      setToast({
        type: 'error',
        message: extractErrorMessage(err, 'Failed to update inquiry status'),
      });
    } finally {
      setIsUpdating('');
    }
  };

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader title="Inquiries" subtitle={`${total} ${total === 1 ? 'inquiry' : 'inquiries'} total`} />

      {toast ? (
        <Toast
          type={toast.type}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      ) : null}

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700 text-sm">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Unread</div>
          <div className="text-2xl font-bold text-[#223B5B]">
            {inquiries.filter((x) => x.status === 'unread').length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Read</div>
          <div className="text-2xl font-bold text-[#223B5B]">
            {inquiries.filter((x) => x.status === 'read').length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Archived</div>
          <div className="text-2xl font-bold text-[#223B5B]">
            {inquiries.filter((x) => x.status === 'archived').length}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <input
          type="text"
          placeholder="Search name, email, subject..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 w-72"
        />

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {search.trim() || statusFilter !== 'all' ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
              setPage(1);
            }}
          >
            Clear
          </Button>
        ) : null}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : inquiries.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Mail size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium">No inquiries found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {inquiries.map((item) => (
            <div key={item._id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${STATUS_STYLES[item.status] || STATUS_STYLES.unread}`}>
                      {item.status}
                    </span>
                    <span className="text-[11px] text-gray-400">
                      {new Date(item.createdAt).toLocaleDateString()} {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <h3 className="text-[15px] font-semibold text-[#1a3a5c] break-words">{item.subject}</h3>
                  <p className="text-[13px] text-gray-600 mt-0.5 break-words">
                    {item.name} · {item.email}
                  </p>
                  <p className="text-[13px] text-gray-700 mt-3 whitespace-pre-wrap break-words">
                    {item.message}
                  </p>
                </div>

                <div className="flex flex-row md:flex-col gap-2 md:w-[180px]">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleUpdateStatus(item._id, 'read')}
                    isLoading={isUpdating === item._id + 'read'}
                    isDisabled={item.status === 'read' || item.status === 'archived'}
                    className="justify-center"
                  >
                    <Eye size={14} />
                    Mark Read
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleUpdateStatus(item._id, 'unread')}
                    isLoading={isUpdating === item._id + 'unread'}
                    isDisabled={item.status === 'unread'}
                    className="justify-center"
                  >
                    <Inbox size={14} />
                    Mark Unread
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleUpdateStatus(item._id, 'archived')}
                    isLoading={isUpdating === item._id + 'archived'}
                    isDisabled={item.status === 'archived'}
                    className="justify-center"
                  >
                    <Archive size={14} />
                    Archive
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPage((prev) => prev - 1)}
            isDisabled={page <= 1}
          >
            Previous
          </Button>
          <span className="text-sm text-gray-600 px-1">
            Page {page} of {totalPages}
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPage((prev) => prev + 1)}
            isDisabled={page >= totalPages}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
