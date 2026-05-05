import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Button, PageHeader, Table, Toast, Input, Select, FiltersBar, PaginationBar } from '../../components/ui';

const extractErrorMessage = (err, fallback) => {
  const message = err?.response?.data?.error;
  if (typeof message === 'string') return message;
  if (typeof message?.message === 'string') return message.message;
  return fallback;
};

export default function ActivityLogs() {
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [selectedLog, setSelectedLog] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterResource, setFilterResource] = useState('all');
  const [filterAction, setFilterAction] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const getActionBadge = (action) => {
    const map = {
      LOGIN:         { label: 'Login',         bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
      LOGOUT:        { label: 'Logout',        bg: '#f3f4f6', color: '#6b7280', border: '#e5e7eb' },
      CREATE:        { label: 'Create',        bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
      UPDATE:        { label: 'Update',        bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
      DELETE:        { label: 'Delete',        bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
      ACTIVATE:      { label: 'Activate',      bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
      DEACTIVATE:    { label: 'Deactivate',    bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' },
      TERMINATE:     { label: 'Terminate',     bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
      STATUS_CHANGE: { label: 'Status Change', bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff' },
      STAGE_CHANGE:  { label: 'Stage Change',  bg: '#eef2ff', color: '#4338ca', border: '#c7d2fe' },
      HIRE:          { label: 'Hire',          bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4' },
      NOTE_ADDED:    { label: 'Note Added',    bg: '#ecfeff', color: '#0e7490', border: '#a5f3fc' },
      UPLOAD:        { label: 'Upload',        bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
      EXPORT:        { label: 'Export',        bg: '#f8fafc', color: '#475569', border: '#e2e8f0' },
      GENERATE:      { label: 'Generate',      bg: '#fdf2f8', color: '#9d174d', border: '#fbcfe8' },
    };
    return map[action] || { label: action, bg: '#f3f4f6', color: '#6b7280', border: '#e5e7eb' };
  };

  const getResourceBadge = (resource) => {
    const map = {
      // Auth
      auth:             { bg: '#f3f4f6', color: '#374151', border: '#d1d5db' },
      // People
      employees:        { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
      employee:         { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
      admin:            { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff' },
      admins:           { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff' },
      applicant:        { bg: '#ecfeff', color: '#0e7490', border: '#a5f3fc' },
      // Recruitment
      job:              { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
      interview:        { bg: '#eef2ff', color: '#4338ca', border: '#c7d2fe' },
      'pre-employment': { bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' },
      // HR Ops
      onboarding:       { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4' },
      offboarding:      { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
      performance:      { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
      training:         { bg: '#fefce8', color: '#a16207', border: '#fde68a' },
      request:          { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
      announcement:     { bg: '#fdf2f8', color: '#9d174d', border: '#fbcfe8' },
      inquiry:          { bg: '#fdf2f8', color: '#9d174d', border: '#fbcfe8' },
      // System
      report:           { bg: '#f8fafc', color: '#475569', border: '#e2e8f0' },
      settings:         { bg: '#f3f4f6', color: '#374151', border: '#d1d5db' },
      logs:             { bg: '#f3f4f6', color: '#374151', border: '#d1d5db' },
      upload:           { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
    };
    return map[resource] ?? { bg: '#f3f4f6', color: '#6b7280', border: '#e5e7eb' };
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  const getActiveFilters = () => {
    const filters = {};
    if (search.trim()) filters.search = search.trim();
    if (filterResource !== 'all') filters.resource = filterResource;
    if (filterAction !== 'all') filters.action = filterAction;
    if (dateFrom) filters.dateFrom = dateFrom;
    if (dateTo) filters.dateTo = dateTo;
    return filters;
  };

  const handleExportCsv = async () => {
    try {
      setIsExporting(true);
      const response = await api.get('/logs/export/csv', {
        params: getActiveFilters(),
        responseType: 'blob',
      });

      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement('a');
      const today = new Date().toISOString().split('T')[0];
      link.href = url;
      link.setAttribute('download', `activity-logs-${today}.csv`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to export activity logs'));
    } finally {
      setIsExporting(false);
    }
  };

  const fetchLogs = async () => {
    try {
      setIsLoading(true);
      setError('');

      let query = `/logs?page=${page}&limit=50`;
      if (filterResource !== 'all') query += `&resource=${filterResource}`;
      if (filterAction !== 'all') query += `&action=${filterAction}`;
      if (dateFrom) query += `&dateFrom=${dateFrom}`;
      if (dateTo) query += `&dateTo=${dateTo}`;
      if (search.trim()) query += `&search=${encodeURIComponent(search.trim())}`;

      const res = await api.get(query);
      const list = res.data?.data || res.data || [];
      setLogs(Array.isArray(list) ? list : []);
      setTotalPages(res.data?.totalPages || 1);
      setTotal(res.data?.total || list.length);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load activity logs'));
      setLogs([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [filterResource, filterAction, dateFrom, dateTo, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === 1) {
        fetchLogs();
      } else {
        setPage(1);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [search]);

  const columns = [
    {
      key: 'createdAt',
      label: 'Timestamp',
      render: (row) => (
        <span className="text-sm text-gray-500 whitespace-nowrap">{formatDate(row.createdAt)}</span>
      ),
    },
    {
      key: 'user',
      label: 'User',
      render: (row) => {
        const roleColors = {
          'super-admin': { bg: '#faf5ff', color: '#7e22ce', border: '#e9d5ff' },
          admin:         { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
          hr:            { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4' },
          employee:      { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
        };
        const rc = roleColors[row.userRole] ?? { bg: '#f3f4f6', color: '#6b7280', border: '#e5e7eb' };
        return (
          <div>
            <p className="text-[13px] font-medium text-brand-primary">{row.userEmail ?? 'system'}</p>
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border mt-0.5"
              style={{ background: rc.bg, color: rc.color, borderColor: rc.border }}
            >
              {row.userRole ?? 'system'}
            </span>
          </div>
        );
      },
    },
    {
      key: 'action',
      label: 'Action',
      render: (row) => {
        const badge = getActionBadge(row.action);
        return (
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap"
            style={{ background: badge.bg, color: badge.color, borderColor: badge.border }}
          >
            {badge.label}
          </span>
        );
      },
    },
    {
      key: 'resource',
      label: 'Resource',
      render: (row) => {
        const badge = getResourceBadge(row.resource);
        return (
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
            style={{ background: badge.bg, color: badge.color, borderColor: badge.border }}
          >
              {row.resource ?? '—'}
          </span>
        );
      },
    },
    {
      key: 'details',
      label: 'Details',
      render: (row) => (
        <span className="text-sm text-gray-600 max-w-xs truncate block">{row.details || '-'}</span>
      ),
    },
    {
      key: 'ip',
      label: 'IP Address',
      render: (row) => <span className="text-xs text-gray-400 font-mono">{row.ip || '-'}</span>,
    },
    {
      key: 'view',
      label: 'View',
      render: (row) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedLog(row)}>
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader title="Activity Logs" subtitle={`${total} log${total !== 1 ? 's' : ''} total`} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Total Logs</div>
          <div className="text-2xl font-bold text-brand-primary">{total}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Creates</div>
          <div className="text-2xl font-bold text-brand-primary">
            {logs.filter((l) => l.action === 'CREATE').length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Updates</div>
          <div className="text-2xl font-bold text-brand-primary">
            {logs.filter((l) => l.action === 'UPDATE').length}
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
            Deletes + Terminates
          </div>
          <div className="text-2xl font-bold text-brand-primary">
            {logs.filter((l) => l.action === 'DELETE' || l.action === 'TERMINATE').length}
          </div>
        </div>
      </div>

      <FiltersBar
        onReset={() => {
          setFilterResource('all');
          setFilterAction('all');
          setDateFrom('');
          setDateTo('');
          setSearch('');
          setPage(1);
        }}
        onRefresh={() => fetchLogs()}
        isLoading={isLoading || isExporting}
        rightContent={
          <Button
            size="sm"
            variant="primary"
            onClick={handleExportCsv}
            isLoading={isExporting}
            isDisabled={isLoading || isExporting}
          >
            {isExporting ? 'Exporting...' : 'Export CSV'}
          </Button>
        }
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
              placeholder="Search email, details, resource..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
className="w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Resource</span>
          <Select
            label=""
            name="resourceFilter"
            value={filterResource}
            onChange={(e) => {
              setFilterResource(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'all',             label: 'All Resources' },
              { value: 'auth',            label: 'Auth' },
              { value: 'employees',       label: 'Employees' },
              { value: 'admin',           label: 'Admin' },
              { value: 'applicant',       label: 'Applicant' },
              { value: 'job',             label: 'Job' },
              { value: 'interview',       label: 'Interview' },
              { value: 'pre-employment',  label: 'Pre-Employment' },
              { value: 'onboarding',      label: 'Onboarding' },
              { value: 'offboarding',     label: 'Offboarding' },
              { value: 'performance',     label: 'Performance' },
              { value: 'training',        label: 'Training' },
              { value: 'request',         label: 'Request' },
              { value: 'announcement',    label: 'Announcement' },
              { value: 'inquiry',         label: 'Inquiry' },
              { value: 'report',          label: 'Report' },
              { value: 'settings',        label: 'Settings' },
              { value: 'upload',          label: 'Upload' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Action</span>
          <Select
            label=""
            name="actionFilter"
            value={filterAction}
            onChange={(e) => {
              setFilterAction(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All Actions' },
              { value: 'LOGIN', label: 'Login' },
              { value: 'LOGOUT', label: 'Logout' },
              { value: 'CREATE', label: 'Create' },
              { value: 'UPDATE', label: 'Update' },
              { value: 'DELETE', label: 'Delete' },
              { value: 'ACTIVATE', label: 'Activate' },
              { value: 'DEACTIVATE', label: 'Deactivate' },
              { value: 'TERMINATE', label: 'Terminate' },
              { value: 'STATUS_CHANGE', label: 'Status Change' },
              { value: 'STAGE_CHANGE', label: 'Stage Change' },
              { value: 'HIRE', label: 'Hire' },
              { value: 'NOTE_ADDED', label: 'Note Added' },
              { value: 'UPLOAD', label: 'Upload' },
              { value: 'EXPORT', label: 'Export' },
              { value: 'GENERATE', label: 'Generate' },
            ]}
          />
        </div>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          className="h-[34px] px-3 border border-gray-200 rounded-lg text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(1);
          }}
          className="h-[34px] px-3 border border-gray-200 rounded-lg text-[13px] text-gray-700 bg-white outline-none focus:border-brand-accent"
        />
      </FiltersBar>

      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}

      <Table data={logs} columns={columns} isLoading={isLoading} emptyMessage="No activity logs found." />

      {totalPages > 1 ? (
        <PaginationBar
          pagination={{
            page,
            limit: 50,
            total,
            totalPages,
            hasPrevPage: page > 1,
            hasNextPage: page < totalPages,
          }}
          onPageChange={setPage}
          compact
        />
      ) : null}

      {selectedLog ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-2xl rounded-lg bg-white border border-gray-200 shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h3 className="text-lg font-semibold text-gray-900">Log Details</h3>
              <Button size="sm" variant="secondary" onClick={() => setSelectedLog(null)}>
                Close
              </Button>
            </div>
            <div className="px-6 py-4 space-y-3 text-sm">
              <div><span className="font-semibold text-gray-700">Timestamp:</span> {formatDate(selectedLog.createdAt)}</div>
              <div><span className="font-semibold text-gray-700">User:</span> {selectedLog.userId || 'system'}</div>
              <div><span className="font-semibold text-gray-700">Email:</span> {selectedLog.userEmail || 'system'}</div>
              <div><span className="font-semibold text-gray-700">Role:</span> {selectedLog.userRole || '-'}</div>
              <div><span className="font-semibold text-gray-700">Action:</span> {selectedLog.action || '-'}</div>
              <div><span className="font-semibold text-gray-700">Resource:</span> {selectedLog.resource || '-'}</div>
              <div><span className="font-semibold text-gray-700">Resource ID:</span> {selectedLog.resourceId || '-'}</div>
              <div><span className="font-semibold text-gray-700">Details:</span> {selectedLog.details || '-'}</div>
              <div><span className="font-semibold text-gray-700">IP Address:</span> {selectedLog.ip || '-'}</div>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} /> : null}
    </div>
  );
}
