import React from 'react';
import { Table, Badge } from '../../components/ui';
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
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">Regularization</h1>
      {loading ? (
        <div className="text-center py-8 text-gray-500">Loading...</div>
      ) : error ? (
        <div className="text-center py-8 text-red-500">{error}</div>
      ) : (
        <Table columns={columns} data={data} emptyMessage="No regularized employees found." />
      )}
    </div>
  );
}
