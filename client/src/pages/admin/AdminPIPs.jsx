import React from 'react';
import { Table, Badge } from '../../components/ui';
import api from '../../lib/api.js';

const columns = [
	{ key: 'employee', label: 'Employee', render: row => row.employee?.personalInfo?.fullName || row.employee?.personalInfo?.firstName || '—' },
	{ key: 'department', label: 'Department', render: row => row.employee?.department || '—' },
	{ key: 'periodFrom', label: 'PIP Start', render: row => row.periodFrom ? new Date(row.periodFrom).toLocaleDateString() : '—' },
	{ key: 'periodTo', label: 'PIP End', render: row => row.periodTo ? new Date(row.periodTo).toLocaleDateString() : '—' },
	{ key: 'supervisor', label: 'Supervisor', render: row => row.evaluator?.personalInfo?.fullName || row.evaluator?.personalInfo?.firstName || '—' },
	{ key: 'status', label: 'Status', render: row => <Badge status={row.disposition === 'fail' ? 'active' : 'pending'} label={row.disposition === 'fail' ? 'Active' : '—'} /> },
];

export default function AdminPIPs() {
	const [data, setData] = React.useState([]);
	const [loading, setLoading] = React.useState(true);
	const [error, setError] = React.useState('');

	React.useEffect(() => {
		let mounted = true;
		setLoading(true);
		api.get('/performance?disposition=fail')
			.then(res => {
				const arr = res.data?.data?.evaluations || res.data?.evaluations || [];
				setData(Array.isArray(arr) ? arr.map(row => ({
					...row,
					employee: row.employeeId,
					evaluator: row.evaluatorId,
				})) : []);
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
		<div className="p-8">
			<h1 className="text-2xl font-bold mb-6">Active PIPs</h1>
			{loading ? (
				<div className="text-center py-8 text-gray-500">Loading...</div>
			) : error ? (
				<div className="text-center py-8 text-red-500">{error}</div>
			) : (
				<Table columns={columns} data={data} emptyMessage="No active PIPs found." />
			)}
		</div>
	);
}
