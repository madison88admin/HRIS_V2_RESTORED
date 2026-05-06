import React from 'react';
import { Table, Badge, PageHeader, FiltersBar, Select, PaginationBar } from '../../components/ui';
import api from '../../lib/api.js';

const columns = [
  {
    key: 'employee',
    label: 'Employee',
    render: row =>
      row.personalInfo?.fullName ||
      `${row.personalInfo?.firstName || ''} ${row.personalInfo?.lastName || ''}`.trim() ||
      '—',
  },
  {
    key: 'department',
    label: 'Department',
    render: row => row.department || '—',
  },
  {
    key: 'triggeredAt',
    label: 'PIP Start',
    render: row =>
      row.pip?.triggeredAt
        ? new Date(row.pip.triggeredAt).toLocaleDateString()
        : '—',
  },
  {
    key: 'pipStatus',
    label: 'Status',
    render: row => (
      row.pip?.active
        ? <Badge status="active" label="Active" />
        : <Badge status="pending" label="—" />
    ),
  },
  {
    key: 'outcome',
    label: 'Outcome',
    render: row => row.pip?.outcome || 'Pending',
  },
];

export default function AdminPIPs() {
  const [data, setData] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [departmentFilter, setDepartmentFilter] = React.useState('');
  const [outcomeFilter, setOutcomeFilter] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [pagination, setPagination] = React.useState(null);

  React.useEffect(() => {
    let mounted = true;
    setLoading(true);
    const params = { page, limit: 20 };
    if (departmentFilter) params.department = departmentFilter;
    if (outcomeFilter) params.outcome = outcomeFilter;
    api.get('/onboarding/pips/active', { params })
      .then(res => {
        const arr = res.data?.data || res.data?.pips || [];
        setData(Array.isArray(arr) ? arr : []);
        setError('');
        const apiPagination = res.data?.pagination ?? res.data?.data?.pagination ?? null;
         if (apiPagination) {
           setPagination(apiPagination);
         } else if (typeof res.data?.total === 'number' || typeof res.data?.data?.total === 'number' || typeof res.data?.totalPages === 'number' || typeof res.data?.data?.totalPages === 'number') {
           const total = res.data?.total ?? res.data?.data?.total ?? arr.length;
           const totalPages = res.data?.totalPages ?? res.data?.data?.totalPages ?? Math.max(1, Math.ceil(total / params.limit));
           setPagination({ page, limit: params.limit, total, totalPages });
         } else {
           setPagination({ page, limit: params.limit, total: arr.length, totalPages: Math.max(1, Math.ceil(Math.max(0, arr.length) / params.limit)) });
        }
      })
      .catch(err => {
        setError(err?.response?.data?.error || 'Failed to load PIPs');
        setData([]);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [page, departmentFilter, outcomeFilter]);

  const filteredData = React.useMemo(() => {
    return data.filter(row => {
      if (departmentFilter && row.department !== departmentFilter) return false;
      if (outcomeFilter) {
        const outcome = row.pip?.outcome || 'pending';
        if (outcome !== outcomeFilter) return false;
      }
      return true;
    });
  }, [data, departmentFilter, outcomeFilter]);

  const departments = React.useMemo(() => {
    const depts = [...new Set(data.map(row => row.department).filter(Boolean))];
    return depts.sort();
  }, [data]);

  const handleReset = () => {
    setDepartmentFilter('');
    setOutcomeFilter('');
  };

  const handleRefresh = () => {
    setLoading(true);
    const params = { page, limit: 20 };
    if (departmentFilter) params.department = departmentFilter;
    if (outcomeFilter) params.outcome = outcomeFilter;
    api.get('/onboarding/pips/active', { params })
      .then(res => {
        const arr = res.data?.data || res.data?.pips || [];
        setData(Array.isArray(arr) ? arr : []);
        setError('');
        const apiPagination = res.data?.pagination ?? res.data?.data?.pagination ?? null;
        if (apiPagination) {
          setPagination(apiPagination);
        } else {
          setPagination({ page, limit: 20, total: arr.length, totalPages: Math.max(1, Math.ceil(Math.max(0, arr.length) / 20)) });
        }
      })
      .catch(err => {
        setError(err?.response?.data?.error || 'Failed to load PIPs');
        setData([]);
      })
      .finally(() => setLoading(false));
  };

  React.useEffect(() => { setPage(1); }, [departmentFilter, outcomeFilter]);

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader title="Active PIPs" />
      <FiltersBar
        onReset={handleReset}
        onRefresh={handleRefresh}
        isLoading={loading}
      >
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Department</span>
          <Select
            label=""
            name="department"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            options={[
              { value: '', label: 'All Departments' },
              ...departments.map(dept => ({ value: dept, label: dept }))
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Outcome</span>
          <Select
            label=""
            name="outcome"
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
            options={[
              { value: '', label: 'All Outcomes' },
              { value: 'pending', label: 'Pending' },
              { value: 'pass', label: 'Pass' },
              { value: 'fail', label: 'Fail' },
            ]}
          />
        </div>
      </FiltersBar>
      {error ? (
        <div className="text-center py-8 text-red-500">{error}</div>
      ) : (
        <>
          <Table columns={columns} data={filteredData} isLoading={loading} emptyMessage="No active PIPs found." />
          {pagination ? (
            <PaginationBar
              pagination={{
                ...pagination,
                hasPrevPage: pagination.hasPrevPage ?? (pagination.page > 1),
                hasNextPage: pagination.hasNextPage ?? (pagination.page < (pagination.totalPages || Math.ceil((pagination.total || 0) / (pagination.limit || 1)))),
              }}
              onPageChange={setPage}
              compact
            />
          ) : null}
        </>
      )}
    </div>
  );
}
