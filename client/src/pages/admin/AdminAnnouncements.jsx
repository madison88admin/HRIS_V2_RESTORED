import React, { useState, useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { Button, Modal, Table, Toast, StatusBadge, Input, Select, FiltersBar, PaginationBar, PageHeader } from '../../components/ui';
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
  if (typeof message?.message === 'string') return message.message;
  return fallback;
};

const PRIORITY_COLORS = {
  urgent: 'bg-red-100 text-red-800',
  high: 'bg-orange-100 text-orange-800',
  normal: 'bg-blue-100 text-blue-800',
  low: 'bg-gray-100 text-gray-700',
};

const AUDIENCE_LABELS = {
  all: 'All',
  employees: 'Employees Only',
  admins: 'Admin Only',
};

export default function Announcements() {
  const user = useAuthStore((state) => state.user);

  const [announcements, setAnnouncements] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    body: '',
    priority: 'normal',
    targetAudience: 'all',
    isActive: true,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [search, setSearch] = useState('');
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterAudience, setFilterAudience] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchAnnouncements = async () => {
    try {
      setIsLoading(true);
      setError('');
      let query = `/announcements?page=${page}&limit=20`;
      if (filterPriority !== 'all') query += `&priority=${filterPriority}`;
      if (filterAudience !== 'all') query += `&targetAudience=${filterAudience}`;
      if (search.trim()) query += `&search=${encodeURIComponent(search.trim())}`;

      const response = await api.get(query);
      const announcements = response.data?.data || [];
      setAnnouncements(announcements);
      const apiPagination = response.data?.pagination ?? response.data?.data?.pagination ?? null;
      if (apiPagination) {
        setTotalPages(apiPagination.totalPages || 1);
        setTotal(apiPagination.total || 0);
      } else {
        const total = response.data?.total ?? response.data?.data?.total ?? announcements.length;
        const totalPages = response.data?.totalPages ?? response.data?.data?.totalPages ?? Math.max(1, Math.ceil(total / 20));
        setTotalPages(totalPages);
        setTotal(total);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load announcements'));
      setAnnouncements([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAnnouncements();
  }, [filterPriority, filterAudience, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === 1) {
        fetchAnnouncements();
      } else {
        setPage(1);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [search]);

  const openModal = (announcement = null) => {
    if (announcement) {
      setEditingAnnouncement(announcement);
      setFormData({
        title: announcement.title,
        body: announcement.body,
        priority: announcement.priority,
        targetAudience: announcement.targetAudience,
        isActive: announcement.isActive,
      });
    } else {
      setEditingAnnouncement(null);
      setFormData({
        title: '',
        body: '',
        priority: 'normal',
        targetAudience: 'all',
        isActive: true,
      });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingAnnouncement(null);
    setFormData({
      title: '',
      body: '',
      priority: 'normal',
      targetAudience: 'all',
      isActive: true,
    });
  };

  const openDeleteModal = (announcement) => {
    setDeleteTarget(announcement);
    setIsDeleteOpen(true);
  };

  const closeDeleteModal = () => {
    setIsDeleteOpen(false);
    setDeleteTarget(null);
  };

  const handleSave = async () => {
    if (!formData.title || !formData.body) {
      setToastMessage('Title and body are required');
      setToastType('error');
      return;
    }

    try {
      setIsSaving(true);
      if (editingAnnouncement) {
        // Update
        await api.patch(`/announcements/${editingAnnouncement._id}`, formData);
        setToastMessage('Announcement updated successfully');
      } else {
        // Create
        await api.post('/announcements', formData);
        setToastMessage('Announcement created successfully');
      }
      setToastType('success');
      closeModal();
      fetchAnnouncements();
    } catch (err) {
      setToastMessage(extractErrorMessage(err, 'Failed to save announcement'));
      setToastType('error');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?._id) return;

    try {
      setIsDeleting(true);
      await api.delete(`/announcements/${deleteTarget._id}`);
      setToastMessage('Announcement deleted successfully');
      setToastType('success');
      closeDeleteModal();
      fetchAnnouncements();
    } catch (err) {
      setToastMessage(extractErrorMessage(err, 'Failed to delete announcement'));
      setToastType('error');
    } finally {
      setIsDeleting(false);
    }
  };

  const columns = [
    {
      key: 'title',
      label: 'Title',
      render: (row) => <div className="font-medium text-gray-900">{row.title}</div>,
    },
    {
      key: 'priority',
      label: 'Priority',
      render: (row) => (
        <StatusBadge status={row.priority} />
      ),
    },
    {
      key: 'targetAudience',
      label: 'Audience',
      render: (row) => <span className="text-[13px] text-gray-700">{AUDIENCE_LABELS[row.targetAudience]}</span>,
    },
    {
      key: 'isActive',
      label: 'Status',
      render: (row) => (
        <StatusBadge status={row.isActive ? 'active' : 'inactive'} />
      ),
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (row) => (
        <span className="text-[13px] text-gray-700">
          {new Date(row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => openModal(row)}>
            Edit
          </Button>
          {user?.role === 'super-admin' ? (
            <Button size="sm" variant="danger-outline" onClick={() => openDeleteModal(row)}>
              Delete
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Announcements"
        subtitle="Create and manage company-wide announcements."
        action={(
          <Button onClick={() => openModal()} variant="primary">
            <Bell size={18} className="mr-2" />
            New Announcement
          </Button>
        )}
      />

      {/* Error */}
      {error ? (
        <div className="p-4 bg-red-50 border border-red-200 rounded text-danger-text">
          {typeof error === 'string' ? error : error?.message || 'An error occurred'}
        </div>
      ) : null}

      {/* Toast */}
      {toastMessage ? (
        <Toast
          message={toastMessage}
          type={toastType}
          onClose={() => setToastMessage('')}
        />
      ) : null}

      {/* Table */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <StatCard title="Total" value={total} subtitle="All announcements" valueClassName={getStatValueColor('Total')} isLoading={isLoading} />
        <StatCard
          title="Active"
          value={announcements.filter((a) => a.isActive).length}
          subtitle="Currently published"
          valueClassName={getStatValueColor('Active')}
          isLoading={isLoading}
        />
        <StatCard
          title="Urgent"
          value={announcements.filter((a) => a.priority === 'urgent').length}
          subtitle="High priority"
          valueClassName={getStatValueColor('Urgent')}
          isLoading={isLoading}
        />
      </div>

      <FiltersBar
        onReset={() => {
          setSearch('');
          setFilterPriority('all');
          setFilterAudience('all');
          setPage(1);
        }}
        onRefresh={() => fetchAnnouncements()}
        isLoading={isLoading}
      >
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="m13 13 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
            <input
              type="text"
              placeholder="Search title or body..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
className="w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Priority</span>
          <Select
            label=""
            name="priorityFilter"
            value={filterPriority}
            onChange={(e) => {
              setFilterPriority(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All Priorities' },
              { value: 'low', label: 'Low' },
              { value: 'normal', label: 'Normal' },
              { value: 'high', label: 'High' },
              { value: 'urgent', label: 'Urgent' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Audience</span>
          <Select
            label=""
            name="audienceFilter"
            value={filterAudience}
            onChange={(e) => {
              setFilterAudience(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All Audiences' },
              { value: 'employees', label: 'Employees' },
              { value: 'admins', label: 'Admins' },
            ]}
          />
        </div>
      </FiltersBar>

      {isLoading ? (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full" >
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className="px-6 py-3 text-left text-[11px] font-semibold uppercase tracking-widest text-gray-500"
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-6 py-4">
                      <div className="h-4 bg-gray-100 rounded animate-pulse"></div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : announcements.length > 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full" >
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className="px-6 py-3 text-left text-[11px] font-semibold uppercase tracking-widest text-gray-500"
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {announcements.map((announcement, idx) => (
                <tr
                  key={announcement._id}
                  className="border-b border-gray-100 hover:bg-gray-50 transition-colors last:border-b-0"
                >
                  {columns.map((col) => (
                    <td key={col.key} className="px-6 py-4 text-[13px] text-gray-700">
                      {col.render(announcement)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="text-center py-12">
          <Bell size={48} className="mx-auto text-gray-400 mb-4" />
          <p className="text-[13px] text-gray-700">No announcements yet</p>
        </div>
      )}

      <PaginationBar
        pagination={{
          page,
          limit: 20,
          total,
          totalPages: Math.max(1, totalPages),
          hasPrevPage: page > 1,
          hasNextPage: page < Math.max(1, totalPages),
        }}
        onPageChange={setPage}
        compact
      />

      {/* Modal */}
      {isModalOpen ? (
        <Modal
          isOpen={isModalOpen}
          onClose={closeModal}
          title={editingAnnouncement ? 'Edit Announcement' : 'Create Announcement'}
        >
          <div className="space-y-4">
            {/* Title */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
                Title *
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                placeholder="Announcement title"
              />
            </div>

            {/* Body */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
                Body *
              </label>
              <textarea
                value={formData.body}
                onChange={(e) => setFormData({ ...formData, body: e.target.value })}
                rows={4}
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                placeholder="Announcement content"
              />
            </div>

            {/* Priority */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
                Priority
              </label>
              <select
                value={formData.priority}
                onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            {/* Target Audience */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
                Target Audience
              </label>
              <select
                value={formData.targetAudience}
                onChange={(e) => setFormData({ ...formData, targetAudience: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-accent"
              >
                <option value="all">All</option>
                <option value="employees">Employees Only</option>
                <option value="admins">Admins Only</option>
              </select>
            </div>

            {/* Active Checkbox */}
            <div className="flex items-center">
              <input
                type="checkbox"
                id="isActive"
                checked={formData.isActive}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                className="w-4 h-4 text-brand-accent border-gray-300 rounded focus:ring-2 focus:ring-brand-accent"
              />
              <label htmlFor="isActive" className="ml-2 text-sm text-gray-700">
                Active
              </label>
            </div>

            {/* Buttons */}
            <div className="flex gap-3 justify-end pt-4">
              <Button
                onClick={closeModal}
                variant="secondary"
                isDisabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                variant="primary"
                isDisabled={isSaving}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      <Modal
        isOpen={isDeleteOpen}
        onClose={closeDeleteModal}
        title="Delete Announcement"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Delete <strong>"{deleteTarget?.title}"</strong>? This cannot be undone.
          </p>
          <div className="flex gap-2 justify-end">
            <Button variant="secondary" onClick={closeDeleteModal}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={confirmDelete}
              isLoading={isDeleting}
              isDisabled={isDeleting}
            >
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
