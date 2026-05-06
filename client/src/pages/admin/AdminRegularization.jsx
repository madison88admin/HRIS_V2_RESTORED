import React from 'react';
import { Table, Badge, PageHeader, FiltersBar, Select, PaginationBar } from '../../components/ui';
import api from '../../lib/api.js';

const formatDisplayDate = (value) => {
  if (!value) return '—';

  let normalizedValue = value;
  if (normalizedValue && typeof normalizedValue === 'object' && !(normalizedValue instanceof Date)) {
    normalizedValue = Object.prototype.hasOwnProperty.call(normalizedValue, '$date')
      ? normalizedValue.$date
      : null;
  }

  if (!normalizedValue) return '—';
  const date = new Date(normalizedValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH');
};

const getHireDateValue = (row) => (
  row?.dateOfEmployment
  || row?.hireDate
  || row?.employmentInfo?.dateOfEmployment
  || row?.employmentInfo?.hireDate
  || row?.employmentInfo?.dateHired
  || row?.employmentInfo?.startDate
  || row?.createdAt
  || null
);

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
    key: 'dateHired',
    label: 'Date Hired',
    render: row => formatDisplayDate(getHireDateValue(row)),
  },
  {
    key: 'regularizationDate',
    label: 'Regularization Date',
    render: row => formatDisplayDate(row.regularizationDate || row.nopa?.regularizationDate),
  },
  {
    key: 'classification',
    label: 'Classification',
    render: row => row.classification || '—',
  },
  {
    key: 'status',
    label: 'Status',
    render: row => (
      row.employmentStatus === 'regular'
        ? <Badge status="active" label="Regularized" />
        : <Badge status="pending" label="Pending" />
    ),
  },
];

export default function AdminRegularization() {
  const [data, setData] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [departmentFilter, setDepartmentFilter] = React.useState('');
  const [classificationFilter, setClassificationFilter] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [pagination, setPagination] = React.useState(null);

  React.useEffect(() => {
    let mounted = true;
    if (mounted) setLoading(true);
    const params = { employmentStatus: 'regular', page, limit: 20 };
    if (departmentFilter) params.department = departmentFilter;
    if (classificationFilter) params.classification = classificationFilter;
    api.get('/employees', { params })
      .then(res => {
        const arr = res.data?.data?.employees || res.data?.employees || res.data?.data || [];
        if (!mounted) return;
        setData(Array.isArray(arr) ? arr : []);
        setError('');
        const apiPagination = res.data?.pagination ?? res.data?.data?.pagination ?? null;
        if (apiPagination) {
          setPagination(apiPagination);
        } else {
          const total = Array.isArray(arr) ? arr.length : 0;
          setPagination({
            page,
            limit: params.limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / params.limit)),
          });
        }
      })
      .catch(err => {
        if (!mounted) return;
        setError(err?.response?.data?.error || 'Failed to load regularization data');
        setData([]);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [page, departmentFilter, classificationFilter]);

  const filteredData = React.useMemo(() => {
    return data.filter(row => {
      if (departmentFilter && row.department !== departmentFilter) return false;
      if (classificationFilter && row.classification !== classificationFilter) return false;
      return true;
    });
  }, [data, departmentFilter, classificationFilter]);

  const departments = React.useMemo(() => {
    const depts = [...new Set(data.map(row => row.department).filter(Boolean))];
    return depts.sort();
  }, [data]);

  const classifications = React.useMemo(() => {
    const classes = [...new Set(data.map(row => row.classification).filter(Boolean))];
    return classes.sort();
  }, [data]);

  const handleReset = () => {
    setDepartmentFilter('');
    setClassificationFilter('');
  };

  const handleRefresh = () => {
    setLoading(true);
    const params = { employmentStatus: 'regular', page, limit: 20 };
    if (departmentFilter) params.department = departmentFilter;
    if (classificationFilter) params.classification = classificationFilter;
    api.get('/employees', { params })
      .then(res => {
        const arr = res.data?.data?.employees || res.data?.employees || res.data?.data || [];
        setData(Array.isArray(arr) ? arr : []);
        setError('');
        const apiPagination = res.data?.pagination ?? res.data?.data?.pagination ?? null;
        if (apiPagination) {
          setPagination(apiPagination);
        } else {
          const total = Array.isArray(arr) ? arr.length : 0;
          setPagination({
            page,
            limit: params.limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / params.limit)),
          });
        }
      })
      .catch(err => {
        setError(err?.response?.data?.error || 'Failed to load regularization data');
        setData([]);
      })
      .finally(() => setLoading(false));
  };

  React.useEffect(() => { setPage(1); }, [departmentFilter, classificationFilter]);

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader title="Regularization" />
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
          <span className="text-sm text-gray-500">Classification</span>
          <Select
            label=""
            name="classification"
            value={classificationFilter}
            onChange={(e) => setClassificationFilter(e.target.value)}
            options={[
              { value: '', label: 'All Classifications' },
              ...classifications.map(cls => ({ value: cls, label: cls }))
            ]}
          />
        </div>
      </FiltersBar>
      {error ? (
        <div className="text-center py-8 text-red-500">{error}</div>
      ) : (
        <>
          <Table columns={columns} data={filteredData} isLoading={loading} emptyMessage="No regularized employees found." />
          <PaginationBar
            pagination={{
              ...pagination,
              hasPrevPage: pagination?.hasPrevPage ?? (pagination?.page > 1),
              hasNextPage: pagination?.hasNextPage ?? (pagination?.page < (pagination?.totalPages || Math.max(1, Math.ceil((pagination?.total || 0) / (pagination?.limit || 1))))),
            }}
            onPageChange={setPage}
            compact
          />
        </>
      )}
    </div>
  );
}
