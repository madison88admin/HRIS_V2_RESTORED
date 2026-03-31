import React from 'react';
import { Table, StatusBadge, PageHeader, LoadingSpinner } from '../../components/ui';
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
    key: 'dateHired',
    label: 'Date Hired',
    render: row =>
      row.dateOfEmployment
        ? new Date(row.dateOfEmployment).toLocaleDateString()
        : '—',
  },
  {
    key: 'regularizationDate',
    label: 'Regularization Date',
    render: row =>
      row.nopa?.regularizationDate
        ? new Date(row.nopa.regularizationDate).toLocaleDateString()
        : '—',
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
        ? <StatusBadge status="active" label="Regularized" />
        : <StatusBadge status="pending" label="Pending" />
    ),
  },
];

export default function AdminRegularization() {
  const [data, setData] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    let mounted = true;
    setLoading(true);
    api.get('/employees?employmentStatus=regular')
      .then(res => {
        const arr = res.data?.data?.employees || res.data?.employees || [];
        setData(Array.isArray(arr) ? arr : []);
        setError('');
      })
      .catch(err => {
        setError(err?.response?.data?.error || 'Failed to load regularization data');
        setData([]);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader title="Regularization" subtitle="Track employees pending or completed regularization." />
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <div className="text-center py-8 text-red-500">{error}</div>
      ) : (
        <Table columns={columns} data={data} emptyMessage="No regularized employees found." />
      )}
    </div>
  );
}
