import React, { useEffect, useState } from 'react';
import { Mail, Archive, Inbox, Eye } from 'lucide-react';
import api from '../../lib/api';
import { Button, LoadingSpinner, PageHeader, Toast, Input, Select, FiltersBar, PaginationBar } from '../../components/ui';
import StatCard from '../../components/ui/StatCard';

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
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-danger-text text-sm">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
        <StatCard title="Unread" value={inquiries.filter((x) => x.status === 'unread').length} subtitle="Awaiting attention" valueClassName={getStatValueColor('Unread')} />
        <StatCard title="Read" value={inquiries.filter((x) => x.status === 'read').length} subtitle="Reviewed messages" valueClassName={getStatValueColor('Read')} />
        <StatCard title="Archived" value={inquiries.filter((x) => x.status === 'archived').length} subtitle="Stored inquiries" valueClassName={getStatValueColor('Archived')} />
      </div>

      <FiltersBar
        onReset={() => {
          setSearch('');
          setStatusFilter('all');
          setPage(1);
        }}
        onRefresh={() => fetchInquiries()}
      >
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
          <input
            type="text"
            name="inquiriesSearch"
            placeholder="Search name, email, subject..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-80 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Status</span>
          <Select
            label=""
            name="inquiriesStatus"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={STATUS_OPTIONS}
          />
        </div>
      </FiltersBar>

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
                  <h3 className="text-[15px] font-semibold text-brand-primary break-words">{item.subject}</h3>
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
        <PaginationBar
          pagination={{
            page,
            limit: 20,
            total,
            totalPages,
            hasPrevPage: page > 1,
            hasNextPage: page < totalPages,
          }}
          onPageChange={setPage}
          compact
        />
      ) : null}
    </div>
  );
}
