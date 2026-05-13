import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import {
  Button,
  Modal,
  Table,
  Toast,
  StatusBadge,
  PageHeader,
  Input,
  Select,
  FiltersBar,
  PaginationBar,
} from '../../components/ui';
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

export default function AdminList() {
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'super-admin';

  // Main data state
  const [admins, setAdmins] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('all');

  // Pagination
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [total, setTotal] = useState(0);

  // Create Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createForm, setCreateForm] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    role: 'admin',
    department: '',
    positionTitle: '',
  });
  const [formError, setFormError] = useState('');

  // Edit Modal
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editAdmin, setEditAdmin] = useState(null);
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);
  const [editRole, setEditRole] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editPositionTitle, setEditPositionTitle] = useState('');

  // Status Modal
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [statusAdmin, setStatusAdmin] = useState(null);
  const [isStatusSubmitting, setIsStatusSubmitting] = useState(false);

  // Helpers
  const getAdminName = (admin) => {
    const first = admin?.personalInfo?.firstName || admin?.personalInfo?.givenName || '';
    const last = admin?.personalInfo?.lastName || '';
    const full = `${first} ${last}`.trim();
    return full || admin?.email || 'Unknown';
  };

  const getRoleBadge = (role) => {
    if (role === 'super-admin') {
      return { label: 'Super Admin', class: 'bg-purple-100 text-purple-700' };
    }
    if (role === 'admin') {
      return { label: 'Admin', class: 'bg-blue-100 text-blue-700' };
    }
    if (role === 'hr') {
      return { label: 'HR', class: 'bg-teal-100 text-teal-700' };
    }
    return { label: role, class: 'bg-gray-100 text-gray-600' };
  };

  const resetCreateForm = () => {
    setCreateForm({
      email: '',
      password: '',
      confirmPassword: '',
      firstName: '',
      lastName: '',
      role: 'admin',
      department: '',
      positionTitle: '',
    });
    setFormError('');
  };

  // Fetch admins
  const fetchAdmins = async () => {
    if (!isSuperAdmin) {
      setError('Only super-admin accounts can access Admin List.');
      setAdmins([]);
      setTotal(0);
      setTotalPages(1);
      return;
    }

    try {
      setIsLoading(true);
      setError('');
      let query = `/admins?page=${page}&limit=20`;
      if (filterRole !== 'all') query += `&role=${filterRole}`;
      if (search.trim()) query += `&search=${encodeURIComponent(search.trim())}`;

      const res = await api.get(query);
      const list = res.data?.data || res.data || [];
      setAdmins(Array.isArray(list) ? list : []);
      const totalPages = res.data?.totalPages || 1;
      const tot = res.data?.total || list.length;
      setTotal(tot);
      setPagination({ page, limit: 20, total: tot, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 });
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load admins'));
      setAdmins([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Re-fetch when role filter or page changes
  useEffect(() => {
    fetchAdmins();
  }, [filterRole, page]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === 1) {
        fetchAdmins();
      } else {
        setPage(1);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [search]);

  // Create handler
  const handleCreate = async () => {
    setFormError('');
    if (
      !createForm.email ||
      !createForm.password ||
      !createForm.firstName ||
      !createForm.lastName ||
      !createForm.role
    ) {
      setFormError('Please fill in all required fields.');
      return;
    }
    if (createForm.password !== createForm.confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }
    if (createForm.password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }
    try {
      setIsSubmitting(true);
      await api.post('/admins', {
        email: createForm.email,
        password: createForm.password,
        role: createForm.role,
        department: createForm.department,
        positionTitle: createForm.positionTitle,
        personalInfo: {
          firstName: createForm.firstName,
          lastName: createForm.lastName,
        },
      });
      setIsCreateOpen(false);
      resetCreateForm();
      await fetchAdmins();
      setToast({ message: 'Admin account created.', type: 'success' });
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to create admin.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Edit handlers
  const openEdit = (admin) => {
    setEditAdmin(admin);
    setEditRole(admin.role);
    setEditDept(admin.department || '');
    setEditPositionTitle(admin.positionTitle || '');
    setIsEditOpen(true);
  };

  const handleEditSave = async () => {
    try {
      setIsEditSubmitting(true);
      await api.patch(`/admins/${editAdmin._id}`, {
        role: editRole,
        department: editDept,
        positionTitle: editPositionTitle,
      });
      setIsEditOpen(false);
      await fetchAdmins();
      setToast({ message: 'Admin updated.', type: 'success' });
    } catch (err) {
      setToast({
        message: extractErrorMessage(err, 'Failed to update admin.'),
        type: 'error',
      });
    } finally {
      setIsEditSubmitting(false);
    }
  };

  // Status modal handlers
  const openStatusModal = (admin) => {
    setStatusAdmin(admin);
    setIsStatusOpen(true);
  };

  const handleStatusToggle = async () => {
    try {
      setIsStatusSubmitting(true);
      const newStatus = !statusAdmin.isActive;
      await api.patch(`/admins/${statusAdmin._id}/status`, {
        isActive: newStatus,
      });
      setIsStatusOpen(false);
      await fetchAdmins();
      setToast({
        message: newStatus ? 'Admin activated.' : 'Admin deactivated.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: extractErrorMessage(err, 'Failed to update status.'),
        type: 'error',
      });
    } finally {
      setIsStatusSubmitting(false);
    }
  };

  // Table columns
  const columns = [
    {
      key: 'name',
      label: 'Admin',
      render: (row) => (
        <div>
          <div className="font-medium text-gray-900">{getAdminName(row)}</div>
          <div className="text-xs text-gray-400">{row.email}</div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role',
      render: (row) => {
        const roleColors = {
          'super-admin': { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff', label: 'Super Admin' },
          admin:         { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: 'Admin' },
          hr:            { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4', label: 'HR' },
        };
        const rc = roleColors[row.role] ?? { bg: '#f3f4f6', color: '#6b7280', border: '#e5e7eb', label: row.role };
        return (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border"
            style={{ background: rc.bg, color: rc.color, borderColor: rc.border }}
          >
            {rc.label}
          </span>
        );
      },
    },
    {
      key: 'department',
      label: 'Department',
      render: (row) => (
        <span className="text-sm text-gray-700">{row.department || '-'}</span>
      ),
    },
    {
      key: 'positionTitle',
      label: 'Position',
      render: (row) => (
        <span className="text-sm text-gray-700">{row.positionTitle || '-'}</span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.isActive ? 'active' : 'inactive'} />,
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (row) => (
        <span className="text-sm text-gray-500">
          {row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '-'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="flex gap-1 flex-wrap">
          {row.role !== 'super-admin' ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => openEdit(row)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant={row.isActive ? 'danger-outline' : 'action-blue'}
                onClick={() => openStatusModal(row)}
              >
                {row.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            </>
          ) : (
            <span className="text-xs text-gray-400 italic px-2">Protected</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Admin list"
        subtitle="Manage administrator accounts and permissions"
        action={(
          <Button variant="primary" onClick={() => setIsCreateOpen(true)} isDisabled={!isSuperAdmin}>
            + New Admin
          </Button>
        )}
      />

      {/* Stats Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <StatCard title="Total Admins" value={total} subtitle="All administrators" valueClassName={getStatValueColor('Total Admins')} isLoading={isLoading} />
        <StatCard title="Admins" value={admins.filter((a) => a.role === 'admin').length} subtitle="Admin role users" valueClassName={getStatValueColor('Admins')} isLoading={isLoading} />
        <StatCard title="HR Users" value={admins.filter((a) => a.role === 'hr').length} subtitle="HR role users" valueClassName={getStatValueColor('HR Users')} isLoading={isLoading} />
      </div>

      {/* Filters */}
      <FiltersBar
        onReset={() => {
          setSearch('');
          setFilterRole('all');
          setPage(1);
        }}
        onRefresh={() => fetchAdmins()}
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
              placeholder="Search name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
className="w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Role</span>
          <Select
            label=""
            name="roleFilter"
            value={filterRole}
            onChange={(e) => {
              setFilterRole(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All Roles' },
              { value: 'admin', label: 'Admin' },
              { value: 'hr', label: 'HR' },
              { value: 'super-admin', label: 'Super Admin' },
            ]}
          />
        </div>
      </FiltersBar>

      {/* Error */}
      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}

      {/* Table */}
      <Table
        data={admins}
        columns={columns}
        isLoading={isLoading}
        emptyMessage="No admins found."
      />

      {/* Pagination */}
      {pagination ? <PaginationBar pagination={pagination} onPageChange={setPage} /> : null}

      {/* Toast */}
      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}

      {/* === CREATE MODAL === */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          resetCreateForm();
          setFormError('');
        }}
        title="Create Admin Account"
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="First name *"
              value={createForm.firstName}
              onChange={(e) =>
                setCreateForm({ ...createForm, firstName: e.target.value })
              }
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
            />
            <input
              placeholder="Last name *"
              value={createForm.lastName}
              onChange={(e) =>
                setCreateForm({ ...createForm, lastName: e.target.value })
              }
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
            />
          </div>

          <input
            type="email"
            placeholder="Email address *"
            value={createForm.email}
            onChange={(e) =>
              setCreateForm({ ...createForm, email: e.target.value })
            }
            className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
          />

          <div className="grid grid-cols-2 gap-3">
            <select
              value={createForm.role}
              onChange={(e) =>
                setCreateForm({ ...createForm, role: e.target.value })
              }
              className="h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
            >
              <option value="admin">Admin</option>
              <option value="hr">HR</option>
            </select>
            <input
              placeholder="Department (optional)"
              value={createForm.department}
              onChange={(e) =>
                setCreateForm({ ...createForm, department: e.target.value })
              }
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
            />
          </div>

          <input
            placeholder="Position Title (optional)"
            value={createForm.positionTitle}
            onChange={(e) =>
              setCreateForm({ ...createForm, positionTitle: e.target.value })
            }
            className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
          />

          <div className="grid grid-cols-2 gap-3">
            <input
              type="password"
              placeholder="Password (min 8 chars) *"
              value={createForm.password}
              onChange={(e) =>
                setCreateForm({ ...createForm, password: e.target.value })
              }
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
            />
            <input
              type="password"
              placeholder="Confirm password *"
              value={createForm.confirmPassword}
              onChange={(e) =>
                setCreateForm({
                  ...createForm,
                  confirmPassword: e.target.value,
                })
              }
              className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
            />
          </div>

          {formError ? (
            <p className="text-sm text-red-500 text-center">{formError}</p>
          ) : null}

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <p className="text-xs text-brand-accent">
              This account will have immediate access to the Admin Console.
              Share credentials securely.
            </p>
          </div>

          <div className="flex gap-2 justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                setIsCreateOpen(false);
                resetCreateForm();
                setFormError('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleCreate}
              isLoading={isSubmitting}
              isDisabled={isSubmitting}
            >
              Create Admin
            </Button>
          </div>
        </div>
      </Modal>

      {/* === EDIT MODAL === */}
      <Modal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        title="Edit Admin"
        size="sm"
      >
        {editAdmin ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Editing: <strong>{getAdminName(editAdmin)}</strong>
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-500 uppercase tracking-wide mb-1 block">
                  Role
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                >
                  <option value="admin">Admin</option>
                  <option value="hr">HR</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-500 uppercase tracking-wide mb-1 block">
                  Department
                </label>
                <input
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  placeholder="Department"
                  className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 uppercase tracking-wide mb-1 block">
                  Position Title
                </label>
                <input
                  value={editPositionTitle}
                  onChange={(e) => setEditPositionTitle(e.target.value)}
                  placeholder="Position Title"
                  className="w-full h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
                />
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => setIsEditOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleEditSave}
                isLoading={isEditSubmitting}
                isDisabled={isEditSubmitting}
              >
                Save Changes
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* === STATUS MODAL === */}
      <Modal
        isOpen={isStatusOpen}
        onClose={() => setIsStatusOpen(false)}
        title={
          statusAdmin?.isActive ? 'Deactivate Admin' : 'Activate Admin'
        }
        size="sm"
      >
        {statusAdmin ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Are you sure you want to{' '}
              <strong>
                {statusAdmin.isActive ? 'deactivate' : 'activate'}
              </strong>{' '}
              <strong>{getAdminName(statusAdmin)}</strong>?
            </p>

            {statusAdmin.isActive ? (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                <p className="text-sm text-yellow-800">
                  Deactivating will prevent this admin from accessing the
                  console.
                </p>
              </div>
            ) : (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                <p className="text-sm text-green-800">
                  Activating will restore console access for this admin.
                </p>
              </div>
            )}

            <div className="flex gap-2 justify-end">
              <Button
                variant="secondary"
                onClick={() => setIsStatusOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant={statusAdmin.isActive ? 'danger' : 'primary'}
                onClick={handleStatusToggle}
                isLoading={isStatusSubmitting}
                isDisabled={isStatusSubmitting}
              >
                {statusAdmin.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
