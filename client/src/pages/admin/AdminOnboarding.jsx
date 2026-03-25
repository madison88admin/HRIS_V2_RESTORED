import React, { useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import { PageHeader, Card, LoadingSpinner, Toast } from '../../components/ui';

const extractErrorMessage = (err, fallback) => {
  const m = err?.response?.data?.error;
  if (typeof m === 'string') return m;
  return fallback;
};

const STATUS_STYLES = {
  pending: 'bg-amber-100 text-amber-800',
  'in-progress': 'bg-blue-100 text-blue-800',
  completed: 'bg-green-100 text-green-800',
};

const getProgressClass = (value) => {
  if (value >= 100) return 'w-full';
  if (value >= 75) return 'w-3/4';
  if (value >= 50) return 'w-1/2';
  if (value >= 25) return 'w-1/4';
  return 'w-0';
};

export default function AdminOnboarding() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [department, setDepartment] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const searchTimeout = useRef(null);

  const [departments, setDepartments] = useState([]);

  const buildParams = () => ({
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    ...(department ? { department } : {}),
    page,
    limit: 10,
  });

  const fetchOverview = async () => {
    try {
      setIsLoading(true);
      setError('');
      const params = buildParams();
      const [overviewRes, summaryRes] = await Promise.all([
        api.get('/onboarding', { params }),
        api.get('/onboarding/summary', {
          params: {
            ...(search ? { search } : {}),
            ...(department ? { department } : {}),
          },
        }),
      ]);

      const overviewData = overviewRes.data?.data || [];
      const safeRows = Array.isArray(overviewData) ? overviewData : [];

      setRows(safeRows);
      setSummary(summaryRes.data?.data || null);
      setTotalPages(overviewRes.data?.totalPages || 1);
      setTotal(overviewRes.data?.total || 0);

      const deptSet = new Set();
      safeRows.forEach((row) => {
        if (row?.department) deptSet.add(row.department);
      });
      setDepartments(Array.from(deptSet).sort());
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to load onboarding overview');
      setError(msg);
      setToast({ message: msg, type: 'error' });
      setRows([]);
      setSummary(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [search, status, department, page]);

  useEffect(() => {
    setPage(1);
  }, [search, status, department]);

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchInput(value);

    if (searchTimeout.current) {
      clearTimeout(searchTimeout.current);
    }

    searchTimeout.current = setTimeout(() => {
      setSearch(value.trim());
    }, 500);
  };

  const openChecklist = (row) => {
    setSelectedEmployee(row);
  };

  const closeChecklist = () => {
    setSelectedEmployee(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Onboarding Overview"
        subtitle="Monitor new hire onboarding status and checklist completion"
      />

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-[13px] text-red-700">
          {error}
        </div>
      ) : (
        <div />
      )}

      {summary ? (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Total</p>
            <p className="text-[22px] font-semibold text-[#1a3a5c]">{summary.total || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Pending</p>
            <p className="text-[22px] font-semibold text-amber-700">{summary.pending || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">In Progress</p>
            <p className="text-[22px] font-semibold text-blue-700">{summary.inProgress || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Completed</p>
            <p className="text-[22px] font-semibold text-green-700">{summary.completed || 0}</p>
          </Card>
          <Card className="border border-gray-200">
            <p className="text-[12px] text-gray-500">Completion Rate</p>
            <p className="text-[22px] font-semibold text-[#1a3a5c]">{summary.completionRate || 0}%</p>
          </Card>
        </div>
      ) : (
        <div />
      )}

      <Card className="border border-gray-200">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            value={searchInput}
            onChange={handleSearchChange}
            placeholder="Search employee, email, role"
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-[13px]"
          />

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-[13px]"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="in-progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>

          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-[13px]"
          >
            <option value="">All Departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>{dept}</option>
            ))}
          </select>

          <button
            onClick={fetchOverview}
            className="bg-[#185FA5] text-white rounded-md px-3 py-2 text-[13px] font-medium hover:bg-[#154e87]"
          >
            Refresh
          </button>
        </div>
      </Card>

      <Card className="border border-gray-200 overflow-hidden">
        {isLoading ? (
          <LoadingSpinner />
        ) : rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Employee</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Department</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Status</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Progress</th>
                  <th className="text-left px-4 py-3 text-[11px] uppercase tracking-wide text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id} className="border-b border-gray-100">
                    <td className="px-4 py-3">
                      <p className="text-[13px] font-medium text-[#1a3a5c]">{row.fullName}</p>
                      <p className="text-[12px] text-gray-500">{row.email}</p>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-gray-700">{row.department || '-'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${STATUS_STYLES[row.onboardingStatus] || STATUS_STYLES.pending}`}>
                        {row.onboardingStatus || 'pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[12px] text-gray-600 mb-1">
                        {row.checklistCompleted}/{row.checklistTotal} ({row.completionPercent}%)
                      </p>
                      <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                        <div className={`bg-[#185FA5] h-2 ${getProgressClass(row.completionPercent || 0)}`} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => openChecklist(row)}
                        className="text-[12px] text-[#185FA5] hover:underline"
                      >
                        View Checklist
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-[13px] text-gray-500">No onboarding records found.</div>
        )}
      </Card>

      <div className="flex items-center justify-between">
        <p className="text-[12px] text-gray-500">Total records: {total}</p>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 border border-gray-300 rounded text-[12px]"
          >
            Previous
          </button>
          <span className="text-[12px] text-gray-600">Page {page} / {totalPages}</span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 border border-gray-300 rounded text-[12px]"
          >
            Next
          </button>
        </div>
      </div>

      {selectedEmployee ? (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg w-full max-w-2xl border border-gray-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1a3a5c]">{selectedEmployee.fullName}</h3>
                <p className="text-[12px] text-gray-500">Onboarding checklist details</p>
              </div>
              <button onClick={closeChecklist} className="text-gray-500 hover:text-gray-700 text-[14px]">Close</button>
            </div>
            <div className="p-5 space-y-3 max-h-[65vh] overflow-auto">
              {Array.isArray(selectedEmployee.checklist) && selectedEmployee.checklist.length > 0 ? (
                selectedEmployee.checklist.map((item) => (
                  <div key={item.key} className="border border-gray-200 rounded-md p-3">
                    <div className="flex items-center justify-between">
                      <p className="text-[13px] font-medium text-gray-900">{item.title}</p>
                      <span className={`inline-block px-2 py-1 rounded text-[11px] font-medium ${item.status === 'completed' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[12px] text-gray-500 mt-1">Owner: {item.ownerRole}</p>
                    <p className="text-[12px] text-gray-500">Due in: {item.dueInDays} day(s)</p>
                  </div>
                ))
              ) : (
                <p className="text-[13px] text-gray-500">No checklist available.</p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div />
      )}

      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : (
        <div />
      )}
    </div>
  );
}
