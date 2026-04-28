import React from 'react';
import { Table, Badge, PageHeader, LoadingSpinner } from '../../components/ui';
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

  React.useEffect(() => {
    let mounted = true;
    if (mounted) setLoading(true);
    api.get('/employees?employmentStatus=regular')
      .then(res => {
        const arr = res.data?.data?.employees || res.data?.employees || [];
        if (!mounted) return;
        setData(Array.isArray(arr) ? arr : []);
        setError('');
      })
      .catch(err => {
        if (!mounted) return;
        setError(err?.response?.data?.error || 'Failed to load regularization data');
        setData([]);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader title="Regularization" />
      {loading ? (
        <div className="py-12"><LoadingSpinner /></div>
      ) : error ? (
        <div className="text-center py-8 text-red-500">{error}</div>
      ) : (
        <Table columns={columns} data={data} emptyMessage="No regularized employees found." />
      )}
    </div>
  );
}
