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
        ? <StatusBadge status="active" label="Active" />
        : <StatusBadge status="pending" label="—" />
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

  React.useEffect(() => {
    let mounted = true;
    setLoading(true);
    api.get('/onboarding/pips/active')
      .then(res => {
        const arr = res.data?.data || [];
        setData(Array.isArray(arr) ? arr : []);
        setError('');
      })
      .catch(err => {
        setError(err?.response?.data?.error || 'Failed to load PIPs');
        setData([]);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader title="Active PIPs" subtitle="Employees currently on a Performance Improvement Plan." />
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <div className="text-center py-8 text-red-500">{error}</div>
      ) : (
        <Table columns={columns} data={data} emptyMessage="No active PIPs found." />
      )}
    </div>
  );
}
