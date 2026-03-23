import React, { useState, useEffect } from 'react';
import { Bell, Edit2, Trash2, X } from 'lucide-react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import { LoadingSpinner, Button, Badge, Modal, Table, Toast, StatusBadge } from '../../components/ui';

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
      setAnnouncements(response.data?.data || []);
      setTotalPages(response.data?.totalPages || 1);
      setTotal(response.data?.total || 0);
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
          <button
            onClick={() => openModal(row)}
            className="text-blue-600 hover:text-blue-800 p-1"
            title="Edit"
          >
            <Edit2 size={18} />
          </button>
          {user?.role === 'super-admin' ? (
            <button
              onClick={() => openDeleteModal(row)}
              className="text-red-600 hover:text-red-800 p-1"
              title="Delete"
            >
              <Trash2 size={18} />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[20px] font-semibold text-[#1a3a5c]">Announcements</h1>
          <p className="text-[13px] text-gray-500 mt-0.5">Create and manage company-wide announcements.</p>
        </div>
        <Button onClick={() => openModal()} variant="primary">
          <Bell size={18} className="mr-2" />
          New Announcement
        </Button>
      </div>

      {/* Error */}
      {error ? (
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700">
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
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Total</div>
          <div className="text-2xl font-bold text-[#223B5B]">{total}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Active</div>
          <div className="text-2xl font-bold text-[#223B5B]">
            {announcements.filter((a) => a.isActive).length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Urgent</div>
          <div className="text-2xl font-bold text-[#223B5B]">
            {announcements.filter((a) => a.priority === 'urgent').length}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <input
          type="text"
          placeholder="Search title or body..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 w-64"
        />

        <select
          value={filterPriority}
          onChange={(e) => {
            setFilterPriority(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
        >
          <option value="all">All Priorities</option>
          <option value="low">Low</option>
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </select>

        <select
          value={filterAudience}
          onChange={(e) => {
            setFilterAudience(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
        >
          <option value="all">All Audiences</option>
          <option value="employees">Employees</option>
          <option value="admins">Admins</option>
        </select>

        {(search.trim() || filterPriority !== 'all' || filterAudience !== 'all') ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSearch('');
              setFilterPriority('all');
              setFilterAudience('all');
              setPage(1);
            }}
          >
            Clear
          </Button>
        ) : null}
      </div>

      {announcements.length > 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full">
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

      {totalPages > 1 ? (
        <div className="flex justify-center gap-2 mt-4">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            isDisabled={page === 1}
          >
            Previous
          </Button>
          <span className="px-3 py-1 text-sm text-gray-600">
            Page {page} of {totalPages}
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
            isDisabled={page === totalPages}
          >
            Next
          </Button>
        </div>
      ) : null}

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
                className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5]"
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
                className="w-full px-3 py-2 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5]"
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
                className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-[#185FA5]"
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
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-2 focus:ring-blue-500"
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
