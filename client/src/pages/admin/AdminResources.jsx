import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../lib/api.js';
import {
  Button,
  Card,
  ConfirmDialog,
  Input,
  Modal,
  PageHeader,
  Select,
  StatCard,
  Table,
  Toast,
  FiltersBar,
} from '../../components/ui';

const getStatValueColor = (title) => {
  const successStats = ['Active', 'Hired', 'Completed', 'Approved', 'Resolved', 'Passed', 'Submitted', 'Scheduled'];
  const dangerStats = ['Inactive', 'Rejected', 'Terminated', 'Missed', 'Errors', 'Skipped', 'Overdue', 'Unread', 'Failed'];
  const warningStats = ['Pending', 'In Progress', 'Under Review', 'Needs Scheduling', 'Awaiting', 'Due Soon', 'Pending Response', 'In Review'];
  
  if (successStats.includes(title)) return 'text-success-text';
  if (dangerStats.includes(title)) return 'text-danger-text';
  if (warningStats.includes(title)) return 'text-warning-text';
  return 'text-brand-primary';
};

import {
  MoreVertical,
  FileText,
  Download,
  Edit2,
  Archive,
  Trash2,
  Plus,
  X,
  ExternalLink,
  Info,
} from 'lucide-react';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  return fallback;
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const toDateInputValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

const getUploadedByName = (user) => {
  if (!user) return '—';
  const firstName = user?.personalInfo?.firstName || '';
  const lastName = user?.personalInfo?.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim();
  return fullName || user?.email || '—';
};

const isExpired = (validUntil) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expireDate = new Date(validUntil);
  expireDate.setHours(0, 0, 0, 0);
  return expireDate < today;
};

const isDueSoon = (validUntil) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expireDate = new Date(validUntil);
  expireDate.setHours(0, 0, 0, 0);
  const daysUntilExpiry = Math.floor((expireDate - today) / (1000 * 60 * 60 * 24));
  return daysUntilExpiry >= 0 && daysUntilExpiry <= 7;
};

const CATEGORY_OPTIONS = [
  { value: '', label: 'Select a category' },
  { value: 'Policy', label: 'Policy' },
  { value: 'Form', label: 'Form' },
  { value: 'Handbook', label: 'Handbook' },
  { value: 'Memo', label: 'Memo' },
  { value: 'Announcement', label: 'Announcement' },
  { value: 'Other', label: 'Other' },
];

const VISIBILITY_ROLE_OPTIONS = [
  { value: 'all', label: 'All Employees' },
  { value: 'hr', label: 'HR' },
  { value: 'admin', label: 'Admin' },
  { value: 'it', label: 'IT' },
];

export default function AdminResources() {
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState('success');
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal and menu states
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedResource, setSelectedResource] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, right: 0 });

  // Confirm dialogs
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [confirmUnarchive, setConfirmUnarchive] = useState(null);
  const [isActioning, setIsActioning] = useState(false);

  // Detail panel state
  const [detailResource, setDetailResource] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    title: '',
    category: 'Policy',
    customCategory: '',
    notes: '',
    file: null,
    fileUrl: '',
    fileName: '',
    validUntil: '',
    visibleTo: [],
  });
  const [formErrors, setFormErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch resources
  const fetchResources = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        status: statusFilter && statusFilter !== '' ? statusFilter : undefined,
        category: categoryFilter && categoryFilter !== '' ? categoryFilter : undefined,
        search: searchTerm || undefined,
      };

      const res = await api.get('/resources', { params });
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setResources(list);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to fetch resources');
      setToastType('error');
      setToastMessage(msg);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, searchTerm]);

  useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  // Calculate stat cards
  const stats = useMemo(() => {
    const total = resources.length;
    const active = resources.filter((r) => r.status === 'active').length;
    const expired = resources.filter((r) => r.status === 'expired').length;
    const archived = resources.filter((r) => r.status === 'archived').length;
    return { total, active, expired, archived };
  }, [resources]);

  // Handlers
  const handleSearch = (value) => {
    setSearchTerm(value);
  };

  const handleOpenCreateModal = () => {
    setSelectedResource(null);
    setFormData({
      title: '',
      category: 'Policy',
      customCategory: '',
      notes: '',
      file: null,
      fileUrl: '',
      fileName: '',
      validUntil: '',
      visibleTo: [],
    });
    setFormErrors({});
    setIsCreateModalOpen(true);
  };

  const handleOpenEditModal = (resource) => {
    setSelectedResource(resource);
    setFormData({
      title: resource.title || '',
      category: resource.category || 'Policy',
      customCategory: resource.customCategory || '',
      notes: resource.notes || '',
      file: null,
      fileUrl: resource.fileUrl || '',
      fileName: resource.fileName || '',
      validUntil: toDateInputValue(resource.validUntil),
      visibleTo: Array.isArray(resource.visibleTo) ? resource.visibleTo : [],
    });
    setFormErrors({});
    setIsEditModalOpen(true);
    setOpenMenuId(null);
  };

  const handleFormChange = (field, value) => {
    setFormData({ ...formData, [field]: value });
    if (formErrors[field]) {
      setFormErrors({ ...formErrors, [field]: null });
    }
  };

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0] || null;
    setFormData((prev) => ({
      ...prev,
      file: selectedFile,
      fileName: selectedFile?.name || prev.fileName,
      fileUrl: selectedFile ? '' : prev.fileUrl,
    }));
    if (formErrors.fileUrl) {
      setFormErrors({ ...formErrors, fileUrl: null });
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.title) errors.title = 'Title is required';
    if (!formData.validUntil) errors.validUntil = 'Valid Until date is required';
    if (!formData.fileUrl && !formData.file) errors.fileUrl = 'File is required';
    if (formData.category === 'Other' && !formData.customCategory) {
      errors.customCategory = 'Please specify custom category';
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      let fileUrl = formData.fileUrl;
      let fileName = formData.fileName;

      if (formData.file) {
        const uploadFormData = new FormData();
        uploadFormData.append('document', formData.file);
        uploadFormData.append('documentType', 'resource');

        const uploadRes = await api.post('/upload/documents', uploadFormData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });

        fileUrl = uploadRes.data?.data?.documentUrl || '';
        if (!fileUrl) {
          throw new Error('Upload completed but file URL is missing');
        }
        fileName = formData.file.name || fileName;
      }

      const payload = {
        title: formData.title,
        category: formData.category,
        customCategory: formData.category === 'Other' ? formData.customCategory : '',
        notes: formData.notes,
        fileUrl,
        fileName,
        validUntil: formData.validUntil,
        visibleTo: formData.visibleTo,
      };

      if (selectedResource) {
        await api.patch(`/resources/${selectedResource._id}`, payload);
        setToastType('success');
        setToastMessage('Resource updated successfully!');
      } else {
        await api.post('/resources', payload);
        setToastType('success');
        setToastMessage('Resource created successfully!');
      }

      setIsCreateModalOpen(false);
      setIsEditModalOpen(false);
      await fetchResources();
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to save resource');
      setToastType('error');
      setToastMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleArchive = async () => {
    if (!confirmArchive) return;

    setIsActioning(true);
    try {
      await api.patch(`/resources/${confirmArchive._id}/archive`);
      setToastType('success');
      setToastMessage('Resource archived successfully!');
      setConfirmArchive(null);
      await fetchResources();
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to archive resource');
      setToastType('error');
      setToastMessage(msg);
    } finally {
      setIsActioning(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;

    setIsActioning(true);
    try {
      await api.delete(`/resources/${confirmDelete._id}`);
      setToastType('success');
      setToastMessage('Resource deleted successfully!');
      setConfirmDelete(null);
      await fetchResources();
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to delete resource');
      setToastType('error');
      setToastMessage(msg);
    } finally {
      setIsActioning(false);
    }
  };

  const handleUnarchive = async () => {
    if (!confirmUnarchive) return;

    setIsActioning(true);
    try {
      await api.patch(`/resources/${confirmUnarchive._id}`, { status: 'active' });
      setToastType('success');
      setToastMessage('Resource unarchived successfully!');
      setConfirmUnarchive(null);
      await fetchResources();
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to unarchive resource');
      setToastType('error');
      setToastMessage(msg);
    } finally {
      setIsActioning(false);
    }
  };

  const handleMenuClick = (e, resource) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuPosition({
      top: `${rect.bottom + window.scrollY}px`,
      right: `${window.innerWidth - rect.right}px`,
    });
    setOpenMenuId(openMenuId === resource._id ? null : resource._id);
  };

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Resources"
        description="Manage company resources, policies, and documentation"
        action={
          <Button onClick={handleOpenCreateModal}>
            <Plus size={16} />
            Add Resource
          </Button>
        }
      />

      {/* Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total Resources"
          value={stats.total}
          subtitle="All files"
          valueClassName={getStatValueColor('Total Resources')}
          isLoading={loading}
        />
        <StatCard
          title="Active"
          value={stats.active}
          subtitle="Currently available"
          valueClassName={getStatValueColor('Active')}
          isLoading={loading}
        />
        <StatCard
          title="Expired"
          value={stats.expired}
          subtitle="Outdated files"
          valueClassName={getStatValueColor('Expired')}
          isLoading={loading}
        />
        <StatCard
          title="Archived"
          value={stats.archived}
          subtitle="Stored away"
          valueClassName={getStatValueColor('Archived')}
          isLoading={loading}
        />
      </div>

      {/* Filter Bar */}
      <FiltersBar
        onReset={() => {
          setSearchTerm('');
          setStatusFilter('');
          setCategoryFilter('');
        }}
        onRefresh={() => fetchResources()}
        isLoading={loading}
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
              placeholder="Search by title..."
              value={searchTerm}
              onChange={(e) => handleSearch(e.target.value)}
className="w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Status</span>
          <Select
            label=""
            name="statusFilter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            disabled={loading}
            placeholder="All Statuses"
            options={[
              { value: 'active', label: 'Active' },
              { value: 'expired', label: 'Expired' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Category</span>
          <Select
            label=""
            name="categoryFilter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            disabled={loading}
            placeholder="All Categories"
            options={[
              { value: 'Policy', label: 'Policy' },
              { value: 'Form', label: 'Form' },
              { value: 'Handbook', label: 'Handbook' },
              { value: 'Memo', label: 'Memo' },
              { value: 'Announcement', label: 'Announcement' },
              { value: 'Other', label: 'Other' },
            ]}
          />
        </div>
      </FiltersBar>

      {/* Table */}
      {loading ? (
        <Card elevation="sm" className="overflow-hidden rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Category</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Title</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Notes</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Uploaded By</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Visible To</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Valid Until</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Last Updated</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}>
                  <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse"></div></td>
                  <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse"></div></td>
                  <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse"></div></td>
                  <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse"></div></td>
                  <td className="px-4 py-3"><div className="h-6 bg-gray-100 rounded animate-pulse w-20"></div></td>
                  <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse"></div></td>
                  <td className="px-4 py-3"><div className="h-4 bg-gray-100 rounded animate-pulse"></div></td>
                  <td className="px-4 py-3"><div className="h-6 bg-gray-100 rounded animate-pulse w-16"></div></td>
                  <td className="px-4 py-3"><div className="h-8 bg-gray-100 rounded animate-pulse w-16"></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : resources.length === 0 ? (
        <Card elevation="sm" className="flex flex-col items-center justify-center py-12 px-4 rounded-xl">
          <FileText size={40} className="text-slate-400 mb-3" />
          <p className="text-slate-600 font-medium">No resources found</p>
          <p className="text-sm text-slate-500">Try adjusting your filters</p>
        </Card>
      ) : (
        <Card elevation="sm" className="overflow-hidden rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Category</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Title</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Notes</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Uploaded By</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Visible To</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Valid Until</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Last Updated</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Details</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-700 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody>
              {resources.map((resource) => (
                <tr key={resource._id} className="border-b hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3 text-sm">
                    <span className="inline-block text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                      {resource.category === 'Other' ? resource.customCategory : resource.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm font-medium text-slate-900">{resource.title}</td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {resource.notes ? (
                      <span title={resource.notes} className="truncate block max-w-xs">
                        {resource.notes}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm">{getUploadedByName(resource.uploadedBy)}</td>
                  <td className="px-4 py-3 text-sm">
                    <div className="flex flex-wrap gap-1">
                      {(Array.isArray(resource.visibleTo) ? resource.visibleTo : ['all']).map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {role === 'all' ? 'All Employees' : role.toUpperCase()}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {isExpired(resource.validUntil) ? (
                      <span className="text-red-600 font-medium">
                        {formatDate(resource.validUntil)}
                      </span>
                    ) : isDueSoon(resource.validUntil) ? (
                      <span className="text-amber-600 font-medium">
                        {formatDate(resource.validUntil)}
                      </span>
                    ) : (
                      formatDate(resource.validUntil)
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {formatDate(resource.updatedAt || resource.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {resource.status === 'active' ? (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-green-50 text-green-700 border border-green-200">Active</span>
                    ) : resource.status === 'expired' ? (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-red-50 text-red-700 border border-red-200">Expired</span>
                    ) : resource.status === 'archived' ? (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-gray-100 text-gray-500 border border-gray-200">Archived</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setDetailResource(resource);
                          setIsDetailOpen(true);
                        }}
                        className="p-1 hover:bg-slate-100 rounded transition-colors text-slate-600 hover:text-slate-900"
                        title="View Details"
                      >
                        <Info size={14} />
                      </button>
                      <a
                        href={resource.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 hover:bg-slate-100 rounded transition-colors text-slate-600 hover:text-slate-900"
                        title="Download File"
                      >
                        <Download size={14} />
                      </a>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right relative">
                    <button
                      onClick={(e) => handleMenuClick(e, resource)}
                      className="p-1 hover:bg-slate-200 rounded transition-colors"
                      title="More options"
                    >
                      <MoreVertical size={16} className="text-slate-600" />
                    </button>
                    {openMenuId === resource._id && (
                      <div
                        className="fixed bg-white border border-slate-200 rounded shadow-lg py-1 z-50"
                        style={menuPosition}
                      >
                        <button
                          onClick={() => {
                            handleOpenEditModal(resource);
                          }}
                          className="w-full text-left flex items-center gap-2 px-4 py-2 hover:bg-slate-100 text-slate-700 text-xs hover:text-slate-900"
                        >
                          <Edit2 size={13} />
                          Edit
                        </button>
                        {resource.status === 'archived' ? (
                          <button
                            onClick={() => {
                              setConfirmUnarchive(resource);
                              setOpenMenuId(null);
                            }}
                            className="w-full text-left flex items-center gap-2 px-4 py-2 hover:bg-slate-100 text-slate-700 text-xs hover:text-slate-900"
                          >
                            <Archive size={13} />
                            Unarchive
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setConfirmArchive(resource);
                              setOpenMenuId(null);
                            }}
                            className="w-full text-left flex items-center gap-2 px-4 py-2 hover:bg-slate-100 text-slate-700 text-xs hover:text-slate-900"
                          >
                            <Archive size={13} />
                            Archive
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setConfirmDelete(resource);
                            setOpenMenuId(null);
                          }}
                          className="w-full text-left flex items-center gap-2 px-4 py-2 hover:bg-red-50 text-red-600 text-xs hover:text-red-700"
                        >
                          <Trash2 size={13} />
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Create/Edit Modal */}
      {(isCreateModalOpen || isEditModalOpen) && (
        <Modal
          isOpen={isCreateModalOpen || isEditModalOpen}
          onClose={() => {
            setIsCreateModalOpen(false);
            setIsEditModalOpen(false);
          }}
          title={selectedResource ? 'Edit Resource' : 'Create Resource'}
          size="lg"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Title <span className="text-red-500">*</span>
              </label>
              <Input
                label=""
                value={formData.title}
                onChange={(e) => handleFormChange('title', e.target.value)}
                error={formErrors.title}
                disabled={isSubmitting}
              />
            </div>

            <Select
              label="Category"
              value={formData.category}
              onChange={(e) => handleFormChange('category', e.target.value)}
              disabled={isSubmitting}
              options={CATEGORY_OPTIONS}
            />

            {formData.category === 'Other' && (
              <Input
                label="Custom Category"
                value={formData.customCategory}
                onChange={(e) => handleFormChange('customCategory', e.target.value)}
                error={formErrors.customCategory}
                disabled={isSubmitting}
                placeholder="Enter custom category"
              />
            )}

            <Input
              label="Notes (Optional)"
              value={formData.notes}
              onChange={(e) => handleFormChange('notes', e.target.value)}
              disabled={isSubmitting}
              as="textarea"
              rows={3}
            />

            <Input
              label="Valid Until"
              type="date"
              value={formData.validUntil}
              onChange={(e) => handleFormChange('validUntil', e.target.value)}
              error={formErrors.validUntil}
              disabled={isSubmitting}
            />

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                File <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-col gap-2 rounded-md border border-gray-200 bg-white p-3">
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center rounded-md bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-accent">
                    Upload File
                    <input
                      type="file"
                      onChange={handleFileChange}
                      disabled={isSubmitting}
                      className="hidden"
                    />
                  </label>
                  <span className="text-sm text-slate-600">
                    {formData.fileName ? formData.fileName : 'No file chosen'}
                  </span>
                </div>
                {selectedResource && selectedResource.fileUrl && selectedResource.fileName ? (
                  <a
                    href={selectedResource.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-brand-primary hover:text-brand-accent"
                  >
                    Current file: {selectedResource.fileName}
                  </a>
                ) : null}
              </div>
              {formErrors.fileUrl ? <p className="mt-1 text-xs text-red-600">{formErrors.fileUrl}</p> : null}
            </div>

            <div className="space-y-3">
              <p className="text-sm font-medium text-slate-700">Visible To</p>
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                {VISIBILITY_ROLE_OPTIONS.map((option) => {
                  const allSelected = formData.visibleTo.includes('all');
                  const checked = allSelected || formData.visibleTo.includes(option.value);
                  const disabled = isSubmitting || (option.value !== 'all' && allSelected);

                  return (
                    <label
                      key={option.value}
                      className="flex items-center gap-3 rounded-md bg-white px-3 py-2 text-sm text-slate-700 border border-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => {
                          setFormData((prev) => {
                            const current = Array.isArray(prev.visibleTo) ? prev.visibleTo : [];
                            if (option.value === 'all') {
                              return {
                                ...prev,
                                visibleTo: current.includes('all') ? [] : ['all', 'hr', 'admin', 'it'],
                              };
                            }

                            if (current.includes('all')) {
                              return prev;
                            }

                            return {
                              ...prev,
                              visibleTo: current.includes(option.value)
                                ? current.filter((role) => role !== option.value)
                                : [...current, option.value],
                            };
                          });
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-brand-primary focus:ring-brand-primary"
                      />
                      <span className="flex-1 min-w-0">{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-4">
              <Button
                isLoading={isSubmitting}
                onClick={handleSubmit}
              >
                {selectedResource ? 'Update' : 'Create'}
              </Button>
              <Button
                onClick={() => {
                  setIsCreateModalOpen(false);
                  setIsEditModalOpen(false);
                }}
                isDisabled={isSubmitting}
              >
                Cancel
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Archive Confirm */}
      <ConfirmDialog
        isOpen={!!confirmArchive}
        onClose={() => setConfirmArchive(null)}
        onConfirm={handleArchive}
        title="Archive Resource?"
        message={confirmArchive ? `Are you sure you want to archive "${confirmArchive.title}"?` : ''}
        confirmLabel="Archive"
        variant="primary"
        tone="warning"
        isLoading={isActioning}
      />

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title="Delete Resource?"
        message={confirmDelete ? `Are you sure you want to permanently delete "${confirmDelete.title}"? This cannot be undone.` : ''}
        confirmLabel="Delete"
        variant="danger"
        tone="danger"
        isLoading={isActioning}
      />

      {/* Unarchive Confirm */}
      <ConfirmDialog
        isOpen={!!confirmUnarchive}
        onClose={() => setConfirmUnarchive(null)}
        onConfirm={handleUnarchive}
        title="Unarchive Resource?"
        message={confirmUnarchive ? `Are you sure you want to unarchive "${confirmUnarchive.title}"? It will become active again.` : ''}
        confirmLabel="Unarchive"
        variant="primary"
        tone="warning"
        isLoading={isActioning}
      />

      {toastMessage ? (
        <Toast message={toastMessage} type={toastType} onClose={() => setToastMessage('')} />
      ) : null}

      {/* Detail Panel */}
      {isDetailOpen && detailResource && (
        <div className="fixed inset-0 z-50 flex items-center justify-end">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            onClick={() => {
              setIsDetailOpen(false);
              setDetailResource(null);
            }}
          />
          <div className="relative h-full w-full max-w-[480px] border-l border-gray-200 bg-white shadow-lg overflow-y-auto">
            <div className="border-b border-gray-200 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-[0.18em]">Resource Details</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-brand-primary truncate">{detailResource.title}</h2>
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-700 border border-slate-200">
                      {detailResource.category === 'Other' ? detailResource.customCategory : detailResource.category}
                    </span>
                    {detailResource.status === 'active' ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                        Active
                      </span>
                    ) : detailResource.status === 'expired' ? (
                      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700 border border-rose-200">
                        Expired
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                        Archived
                      </span>
                    )}
                  </div>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-gray-600">Document details, access rules, and status for this resource.</p>
                </div>
                <button
                  onClick={() => {
                    setIsDetailOpen(false);
                    setDetailResource(null);
                  }}
                  className="text-gray-500 hover:text-gray-900"
                  aria-label="Close resource detail panel"
                >
                  <span className="text-[20px]">×</span>
                </button>
              </div>
            </div>

            <div className="px-4 py-4 space-y-3">
              <div className="rounded-sm border border-gray-200 bg-white p-4">
                <div className="flex items-center gap-2 mb-2">
                  <FileText size={18} className="text-gray-600" />
                  <div>
                    <p className="text-sm font-semibold text-gray-900">File information</p>
                    <p className="text-[12px] text-gray-500">Download and review the attached document.</p>
                  </div>
                </div>
                <div className="flex flex-col gap-3">
                  <div className="rounded-sm border border-gray-100 bg-gray-50 px-3 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-gray-500">File name:</span>
                      <span className="text-sm font-semibold text-gray-900 truncate">{detailResource.fileName}</span>
                    </div>
                  </div>
                  <div className="flex items-end justify-between gap-3 rounded-sm border border-gray-100 bg-gray-50 px-3 py-3">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-gray-500">Valid until:</p>
                      <p className={`text-sm font-semibold ${isExpired(detailResource.validUntil) ? 'text-rose-600' : isDueSoon(detailResource.validUntil) ? 'text-amber-600' : 'text-gray-900'}`}>
                        {formatDate(detailResource.validUntil)}
                      </p>
                    </div>
                    <a
                      href={detailResource.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-primary px-3.5 py-2 text-sm font-medium text-white transition hover:bg-brand-accent"
                    >
                      <Download size={14} />
                      Download file
                    </a>
                  </div>
                </div>
              </div>

              {detailResource.notes ? (
                <div className="rounded-sm border border-gray-200 bg-white p-4">
                  <p className="text-sm font-semibold text-gray-900 mb-2">Notes</p>
                  <p className="text-sm leading-6 text-gray-700">{detailResource.notes}</p>
                </div>
              ) : null}

              <div className="rounded-sm border border-gray-200 bg-white p-4">
                <p className="text-sm font-semibold text-gray-900 mb-3">Metadata</p>
                <div className="grid gap-3 text-sm text-gray-700">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Uploaded by:</span>
                    <span className="font-medium text-gray-900">{getUploadedByName(detailResource.uploadedBy)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Created:</span>
                    <span className="font-medium text-gray-900">{formatDate(detailResource.createdAt)}</span>
                  </div>
                  {detailResource.updatedAt && detailResource.updatedAt !== detailResource.createdAt ? (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-gray-500">Last updated:</span>
                      <span className="font-medium text-gray-900">{formatDate(detailResource.updatedAt)}</span>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="rounded-sm border border-gray-200 bg-white p-4">
                <p className="text-sm font-semibold text-gray-900 mb-2">Status overview</p>
                <div className="space-y-2">
                  <div className="rounded-sm border border-gray-200 bg-gray-50 px-3 py-3 flex items-center justify-between">
                    <span className="text-xs font-medium text-gray-500">Status:</span>
                    <span className="mt-2 text-sm font-semibold text-gray-900">
                      {detailResource.status === 'active' ? 'Active' : detailResource.status === 'expired' ? 'Expired' : 'Archived'}
                    </span >
                  </div>
                  <div className="rounded-sm border border-gray-200 bg-gray-50 px-3 py-3">
                    <p className="text-xs font-medium text-gray-500">Visibility</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(Array.isArray(detailResource.visibleTo) ? detailResource.visibleTo : ['all']).map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-gray-700"
                        >
                          {role === 'all' ? 'All Employees' : role.toUpperCase()}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
