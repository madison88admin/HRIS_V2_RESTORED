import React from 'react';
import { Table, Badge } from '../../components/ui';
import api from '../../lib/api.js';

const columns = [
	{ key: 'employee', label: 'Employee', render: row => row.employee?.personalInfo?.fullName || row.employee?.personalInfo?.firstName || '—' },
	{ key: 'department', label: 'Department', render: row => row.employee?.department || '—' },
	{ key: 'dateHired', label: 'Date Hired', render: row => row.employee?.dateOfEmployment ? new Date(row.employee.dateOfEmployment).toLocaleDateString() : '—' },
	{ key: 'probationEnd', label: 'Probation End', render: row => row.periodTo ? new Date(row.periodTo).toLocaleDateString() : '—' },
	{ key: 'supervisor', label: 'Supervisor', render: row => row.evaluator?.personalInfo?.fullName || row.evaluator?.personalInfo?.firstName || '—' },
	{ key: 'status', label: 'Status', render: row => <Badge status={row.disposition === 'regularize' ? 'active' : 'pending'} label={row.disposition === 'regularize' ? 'Regularized' : 'Pending'} /> },
];

export default function AdminRegularization() {
	const [data, setData] = React.useState([]);
	const [loading, setLoading] = React.useState(true);
	const [error, setError] = React.useState('');

	React.useEffect(() => {
		let mounted = true;
		setLoading(true);
		api.get('/performance?disposition=regularize')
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
				<Table columns={columns} data={data} emptyMessage="No employees pending regularization." />
			)}
		</div>
	);
}
