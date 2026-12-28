import React, { useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import {
  Button,
  LoadingSpinner,
  Modal,
  PageHeader,
  Toast,
  Input,
  Select,
  FiltersBar,
  PaginationBar,
  StatusBadge,
} from '../../components/ui';
import StatCard from '../../components/ui/StatCard';
import ConfirmDialog from '../../components/ui/ConfirmDialog';

const EMPLOYMENT_COUNTRIES = ['Philippines', 'USA', 'Indonesia', 'China', 'Taiwan'];

const getStatValueColor = (title) => {
  const successStats = ['Active', 'Hired', 'Completed', 'Approved', 'Resolved', 'Passed', 'Submitted', 'Scheduled'];
  const dangerStats = ['Inactive', 'Rejected', 'Terminated', 'Missed', 'Errors', 'Skipped', 'Overdue', 'Unread', 'Failed'];
  const warningStats = ['Pending', 'In Progress', 'Under Review', 'Needs Scheduling', 'Awaiting', 'Due Soon', 'Pending Response', 'In Review'];
  
  if (successStats.includes(title)) return 'text-success-text';
  if (dangerStats.includes(title)) return 'text-danger-text';
  if (warningStats.includes(title)) return 'text-warning-text';
  return 'text-brand-primary';
};

export default function Employees() {
  const [employees, setEmployees] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const searchTimeout = useRef(null);

  // Pagination
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);

  // Detail Modal
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [profileTab, setProfileTab] = useState('personal');
  const [countryDraft, setCountryDraft] = useState('');
  const [isSavingCountry, setIsSavingCountry] = useState(false);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState([]);
  const [showBulkCountryModal, setShowBulkCountryModal] = useState(false);
  const [confirmBulkCountryMap, setConfirmBulkCountryMap] = useState(false);
  const [bulkCountryDraft, setBulkCountryDraft] = useState('');
  const [isBulkCountrySaving, setIsBulkCountrySaving] = useState(false);

  // Edit Status Modal
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [statusEmployee, setStatusEmployee] = useState(null);
  const [isSubmittingStatus, setIsSubmittingStatus] = useState(false);

  // Terminate Modal
  const [isTerminateModalOpen, setIsTerminateModalOpen] = useState(false);
  const [terminateEmployee, setTerminateEmployeeTarget] = useState(null);
  const [isTerminating, setIsTerminating] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [isArchiveSaving, setIsArchiveSaving] = useState(false);

  const getEmployeeName = (employee) => {
    const firstName = employee?.personalInfo?.firstName || '';
    const lastName = employee?.personalInfo?.lastName || '';
    const removeEmail = (text) => text.split(/\s+/).filter(w => !w.includes('@')).join(' ').trim();
    const cleanFirstName = removeEmail(firstName);
    const cleanLastName = removeEmail(lastName);
    const fullName = `${cleanFirstName} ${cleanLastName}`.trim();
    return fullName || employee?.email || 'Unknown';
  };

  const formatDisplayDate = (value) => {
    if (!value) return '—';
    let normalizedValue = value;

    // Support serialized date payloads like { $date: ... } from legacy records.
    if (normalizedValue && typeof normalizedValue === 'object' && !(normalizedValue instanceof Date)) {
      if (Object.prototype.hasOwnProperty.call(normalizedValue, '$date')) {
        normalizedValue = normalizedValue.$date;
      } else {
        return '—';
      }
    }

    const date = new Date(normalizedValue);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-PH');
  };

  const toValidDate = (value) => {
    if (!value) return null;

    let normalizedValue = value;
    if (normalizedValue && typeof normalizedValue === 'object' && !(normalizedValue instanceof Date)) {
      if (Object.prototype.hasOwnProperty.call(normalizedValue, '$date')) {
        normalizedValue = normalizedValue.$date;
      } else {
        return null;
      }
    }

    const date = new Date(normalizedValue);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  // Handles MongoDB $date object or plain string/date
  const getHireDateValue = (employee) => {
    const value = employee?.employmentInfo?.hireDate;
    if (!value) return null;
    if (typeof value === 'object' && value.$date) {
      return new Date(value.$date);
    }
    return new Date(value);
  };

  const getYearsOfService = (employee) => {
    const startDate = toValidDate(getHireDateValue(employee));
    if (!startDate) return '-';

    const now = new Date();
    if (startDate > now) return '-';

    const totalDays = Math.floor((now - startDate) / (24 * 60 * 60 * 1000));
    const years = Math.floor(totalDays / 365.25);
    const daysAfterYears = Math.floor(totalDays - (years * 365.25));
    const months = Math.floor(daysAfterYears / 30.44);
    const days = Math.floor(daysAfterYears - (months * 30.44));

    return `${years} year${years !== 1 ? 's' : ''}, ${months} month${months !== 1 ? 's' : ''}, ${days} day${days !== 1 ? 's' : ''}`;
  };

  const getParams = () => ({
    ...(search && { search }),
    ...(filterDept && { department: filterDept }),
    ...(filterStatus && { status: filterStatus }),
    ...(employmentType && { employmentType }),
    ...(showArchived && { includeArchived: true }),
    page,
    limit: 10,
    sortBy,
    sortOrder,
  });

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchInput(value);
    if (searchTimeout.current) {
      clearTimeout(searchTimeout.current);
    }
    searchTimeout.current = setTimeout(() => {
      setSearch(value);
      setPage(1);
    }, 400);
  };

  const toggleSort = (field) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const fetchEmployees = async () => {
    try {
      setIsLoading(true);
      setError('');
      const res = await api.get('/employees', { params: getParams() });
      const data = res.data?.data || {};
      setEmployees(Array.isArray(data.employees) ? data.employees : []);
      setPagination(data.pagination || null);
      setDepartments(Array.isArray(data.meta?.departments) ? data.meta.departments : []);
    } catch (err) {
      const message = err.response?.data?.error || 'Failed to load employees';
      setError(message);
      setEmployees([]);
      setPagination(null);
    } finally {
      setIsLoading(false);
    }
  };

  const normalizeStatus = (emp) => {
    if (!emp) return emp;
    if (emp.status) return emp;
    return emp;
  };

  const openDetail = async (employee) => {
    try {
      setIsDetailLoading(true);
      setProfileTab('personal');
      setStatusError('');
      setDocError('');
      setDocuments([]);
      setIsDetailOpen(true);
      const res = await api.get(`/employees/${employee._id}`);
      const emp = normalizeStatus(res.data?.data || res.data || null);
      setSelectedEmployee(emp);
      setCountryDraft(emp?.countryOfEmployment || '');
      if (emp) {
        try {
          const docsRes = await api.get(`/employees/${emp._id}/documents`);
          setDocuments(docsRes.data?.data?.documents ?? []);
        } catch {
          setDocuments([]);
        }
      }
    } catch (err) {
      const message = err.response?.data?.error || 'Failed to load employee details';
      setToast({ message, type: 'error' });
      setIsDetailOpen(false);
      setSelectedEmployee(null);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleCountryOfEmploymentSave = async () => {
    if (!selectedEmployee?._id || !countryDraft) return;
    try {
      setIsSavingCountry(true);
      const response = await api.patch(
        `/employees/${selectedEmployee._id}/country-of-employment`,
        { countryOfEmployment: countryDraft }
      );
      const savedCountry = response.data?.data?.countryOfEmployment;
      setSelectedEmployee((current) => ({ ...current, countryOfEmployment: savedCountry }));
      setEmployees((current) => current.map((employee) => (
        String(employee._id) === String(selectedEmployee._id)
          ? { ...employee, countryOfEmployment: savedCountry }
          : employee
      )));
      setToast({ message: 'Country of Employment updated.', type: 'success' });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to update Country of Employment.',
        type: 'error',
      });
    } finally {
      setIsSavingCountry(false);
    }
  };

  const toggleEmployeeSelection = (employeeId) => {
    setSelectedEmployeeIds((current) => {
      if (current.includes(employeeId)) return current.filter((id) => id !== employeeId);
      if (current.length >= 500) {
        setToast({ message: 'You can map up to 500 employees at a time.', type: 'error' });
        return current;
      }
      return [...current, employeeId];
    });
  };

  const toggleVisibleEmployeeSelection = () => {
    const visibleIds = employees.map((employee) => String(employee._id));
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedEmployeeIds.includes(id));
    setSelectedEmployeeIds((current) => {
      if (allVisibleSelected) return current.filter((id) => !visibleIds.includes(id));
      const additions = visibleIds.filter((id) => !current.includes(id));
      if (current.length + additions.length > 500) {
        setToast({ message: 'You can map up to 500 employees at a time.', type: 'error' });
        return current;
      }
      return [...current, ...additions];
    });
  };

  const handleBulkCountryMapReview = () => {
    if (selectedEmployeeIds.length === 0 || !bulkCountryDraft) return;
    setShowBulkCountryModal(false);
    setConfirmBulkCountryMap(true);
  };

  const handleBulkCountryMapConfirm = async () => {
    try {
      setIsBulkCountrySaving(true);
      const response = await api.post('/employees/bulk/country-of-employment', {
        employeeIds: selectedEmployeeIds,
        countryOfEmployment: bulkCountryDraft,
      });
      const result = response.data?.data || {};
      setConfirmBulkCountryMap(false);
      setSelectedEmployeeIds([]);
      await fetchEmployees();
      setToast({
        message: `${result.updatedCount ?? 0} employee(s) mapped to ${bulkCountryDraft}; ${result.unchangedCount ?? 0} already had that country.`,
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to bulk map Country of Employment.',
        type: 'error',
      });
    } finally {
      setIsBulkCountrySaving(false);
    }
  };

  const openStatusModal = (employee) => {
    setStatusEmployee(employee);
    setIsStatusModalOpen(true);
  };

  const handleStatusToggle = async () => {
    if (!statusEmployee) return;
    try {
      setIsSubmittingStatus(true);
      const newStatus = statusEmployee.status === 'active' ? 'inactive'
        : statusEmployee.status === 'on-leave' ? 'active'
        : 'active';
      await api.patch(`/employees/${statusEmployee._id}/status`, { status: newStatus });
      setIsStatusModalOpen(false);
      await fetchEmployees();
      setToast({
        message: newStatus === 'active' ? 'Employee activated.' : 'Employee deactivated.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to update status.',
        type: 'error',
      });
    } finally {
      setIsSubmittingStatus(false);
    }
  };

  const openTerminateModal = (employee) => {
    setTerminateEmployeeTarget(employee);
    setIsTerminateModalOpen(true);
  };

  const handleTerminate = async () => {
    if (!terminateEmployee) return;
    try {
      setIsTerminating(true);
      await api.patch(`/employees/${terminateEmployee._id}/status`, { status: 'terminated' });
      setIsTerminateModalOpen(false);
      await fetchEmployees();
      setToast({ message: 'Employee terminated.', type: 'success' });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || 'Failed to terminate employee.',
        type: 'error',
      });
    } finally {
      setIsTerminating(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!archiveTarget?._id) return;
    const action = archiveTarget.isArchived ? 'unarchive' : 'archive';
    try {
      setIsArchiveSaving(true);
      await api.patch(`/employees/${archiveTarget._id}/${action}`);
      setArchiveTarget(null);
      await fetchEmployees();
      setToast({
        message: action === 'archive'
          ? 'Employee archived. Account access is disabled; PE history is preserved and excluded from bulk deliberation.'
          : 'Employee unarchived. Their previous account access state was restored.',
        type: 'success',
      });
    } catch (err) {
      setToast({
        message: err.response?.data?.error || `Failed to ${action} employee.`,
        type: 'error',
      });
    } finally {
      setIsArchiveSaving(false);
    }
  };

  // State for inline status change from the detail modal sidebar
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState('');

  // Document state
  const [documents, setDocuments] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [docType, setDocType] = useState('other');
  const [docLabel, setDocLabel] = useState('');
  const [docFile, setDocFile] = useState(null);
  const [docError, setDocError] = useState('');

  const handleDocUpload = async () => {
    if (!docFile) { setDocError('Please select a file'); return; }
    try {
      setUploadLoading(true);
      setDocError('');
      const formData = new FormData();
      formData.append('file', docFile);
      formData.append('docType', docType);
      formData.append('label', docLabel || docType);
      await api.post(`/employees/${selectedEmployee._id}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const res = await api.get(`/employees/${selectedEmployee._id}/documents`);
      setDocuments(res.data?.data?.documents ?? []);
      setDocFile(null);
      setDocLabel('');
      setDocType('other');
    } catch (err) {
      setDocError(err.response?.data?.error ?? 'Upload failed');
    } finally {
      setUploadLoading(false);
    }
  };

  const handleDocDelete = async (filePath) => {
    const confirmed = window.confirm('Delete this document? This cannot be undone.');
    if (!confirmed) return;
    try {
      await api.delete(`/employees/${selectedEmployee._id}/documents`, { data: { filePath } });
      setDocuments(prev => prev.filter(d => d.filePath !== filePath));
    } catch {
      setDocError('Failed to delete document');
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      setStatusLoading(true);
      setStatusError('');
      if (newStatus === 'terminated') {
        const confirmed = window.confirm(
          `Are you sure you want to terminate ${selectedEmployee?.personalInfo?.firstName ?? selectedEmployee?.email}? This cannot be undone.`
        );
        if (!confirmed) return;
      }
      await api.patch(`/employees/${selectedEmployee._id}/status`, { status: newStatus, reason: '' });
      await fetchEmployees();
      setSelectedEmployee(null);
      setIsDetailOpen(false);
    } catch (error) {
      setStatusError(error.response?.data?.error ?? 'Failed to update status. Please try again.');
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    if (localStorage.getItem('employeesListStale') === 'true') {
      localStorage.removeItem('employeesListStale');
      fetchEmployees();
      return;
    }
    fetchEmployees();
  }, [search, filterDept, filterStatus, employmentType, showArchived, page, sortBy, sortOrder]);

  useEffect(() => {
    setPage(1);
  }, [search, filterDept, filterStatus, employmentType]);

  useEffect(() => () => {
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
  }, []);

  const activeCount = employees.filter((e) => (e.status || '').toLowerCase() === 'active').length;
  const inactiveCount = employees.filter((e) => (e.status || '').toLowerCase() === 'inactive').length;
  const total = pagination?.total || 0;
  const filtersApplied = search || filterDept || filterStatus || employmentType;

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader
        title="Employee Records"
        subtitle={`${total} employee${total !== 1 ? 's' : ''} total`}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <StatCard title="Total Employees" value={total} subtitle="Active and inactive" valueClassName={getStatValueColor('Total Employees')} isLoading={isLoading} />
        <StatCard
          title="Active"
          value={activeCount}
          subtitle="Employed staff"
          valueClassName={getStatValueColor('Active')}
          isLoading={isLoading}
        />
        <StatCard
          title="Inactive"
          value={inactiveCount}
          subtitle="Terminated staff"
          valueClassName={getStatValueColor('Inactive')}
          isLoading={isLoading}
        />
      </div>

      <FiltersBar
        onReset={() => {
          setSearchInput('');
          setSearch('');
          setFilterDept('');
          setFilterStatus('');
          setEmploymentType('');
          setPage(1);
        }}
        onRefresh={() => fetchEmployees()}
        isLoading={isLoading}
        leftContent={selectedEmployeeIds.length > 0 ? (
          <>
            <span className="text-xs text-gray-500" role="status">
              {selectedEmployeeIds.length} selected across searches
            </span>
            <Button
              variant="action-blue"
              size="sm"
              onClick={() => {
                setBulkCountryDraft('');
                setShowBulkCountryModal(true);
              }}
            >
              Map Country ({selectedEmployeeIds.length})
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelectedEmployeeIds([])}>
              Clear selection
            </Button>
          </>
        ) : null}
        rightContent={(
          <div className="flex items-center gap-3 flex-wrap">
            {filtersApplied ? <span className="text-[11px] text-amber-600 font-medium">Filtered results</span> : null}
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Sort</span>
              <Select
                label=""
                name="sortBy"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                options={[
                  { value: 'createdAt', label: 'Created' },
                  { value: 'department', label: 'Department' },
                  { value: 'status', label: 'Status' },
                  { value: 'dateOfEmployment', label: 'Start date' },
                  { value: 'personalInfo.lastName', label: 'Last name' },
                  { value: 'personalInfo.firstName', label: 'First name' },
                ]}
              />
            </div>
            <div className="flex items-center gap-2">
              <Select
                label=""
                name="sortOrder"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                options={[
                  { value: 'desc', label: 'Desc' },
                  { value: 'asc', label: 'Asc' },
                ]}
              />
            </div>
          </div>
        )}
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
              placeholder="Search name, email, department..."
              value={searchInput}
              onChange={handleSearchChange}
              className="w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Department</span>
          <Select
            label=""
            name="deptFilter"
            value={filterDept}
            onChange={(e) => {
              setFilterDept(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All departments' },
              ...departments.map((d) => ({ value: d, label: d })),
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Status</span>
          <Select
            label=""
            name="statusFilter"
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
              { value: 'on-leave', label: 'On leave' },
              { value: 'terminated', label: 'Terminated' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">Type</span>
          <Select
            label=""
            name="employmentType"
            value={employmentType}
            onChange={(e) => {
              setEmploymentType(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All types' },
              { value: 'Full-time', label: 'Full-time' },
              { value: 'Part-time', label: 'Part-time' },
              { value: 'Contract', label: 'Contract' },
              { value: 'Probationary', label: 'Probationary' },
            ]}
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => {
              setShowArchived(event.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 rounded border-gray-300 text-brand-accent focus:ring-brand-accent"
          />
          Include archived
        </label>
      </FiltersBar>

      {error ? <p className="text-sm text-red-600 mb-3">{error}</p> : null}

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="px-3 py-3 text-center">
                <input
                  type="checkbox"
                  aria-label="Select all employees on this page"
                  checked={employees.length > 0 && employees.every((employee) => selectedEmployeeIds.includes(String(employee._id)))}
                  onChange={toggleVisibleEmployeeSelection}
                  disabled={isLoading || employees.length === 0}
                  className="h-4 w-4 rounded border-gray-300 text-brand-accent focus:ring-brand-accent"
                />
              </th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Employee</th>
              <th
                className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 cursor-pointer hover:text-brand-accent"
                onClick={() => toggleSort('department')}
              >
                Department{sortBy === 'department' ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : ''}
              </th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Position</th>
              <th
                className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 cursor-pointer hover:text-brand-accent"
                onClick={() => toggleSort('dateOfEmployment')}
              >
                Date Hired{sortBy === 'dateOfEmployment' ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : ''}
              </th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Classification</th>
              <th
                className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 cursor-pointer hover:text-brand-accent"
                onClick={() => toggleSort('status')}
              >
                Status{sortBy === 'status' ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : ''}
              </th>
              <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-gray-100">
                  <td className="px-4 py-3" colSpan={8}>
                    <div className="h-4 bg-gray-100 rounded animate-pulse w-full" />
                  </td>
                </tr>
              ))
            ) : employees.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-[13px] text-gray-400">
                  No employees found
                </td>
              </tr>
            ) : (
              employees.map((emp) => {
                const displayName = getEmployeeName(emp);
                const initials = `${emp?.personalInfo?.firstName?.[0] || ''}${emp?.personalInfo?.lastName?.[0] || ''}`;
                return (
                  <tr key={emp._id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors last:border-b-0">
                    <td className="px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Select ${displayName}`}
                        checked={selectedEmployeeIds.includes(String(emp._id))}
                        onChange={() => toggleEmployeeSelection(String(emp._id))}
                        className="h-4 w-4 rounded border-gray-300 text-brand-accent focus:ring-brand-accent"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {emp.avatarUrl ? (
                          <img src={emp.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" loading="lazy" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-[11px] font-semibold text-blue-700 flex-shrink-0">
                            {initials}
                          </div>
                        )}
                        <div>
                          <div className="text-[13px] font-medium text-brand-primary">{displayName || '—'}</div>
                          <div className="text-[11px] text-gray-400 mt-0.5">{emp.companyEmail || emp.email || '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-gray-700">{emp.employmentInfo?.department || emp.department || '—'}</td>
                    <td className="px-4 py-3 text-[13px] text-gray-700">{emp.employmentInfo?.position || emp.position || '—'}</td>
                    <td className="px-4 py-3 text-[13px] text-gray-500">{formatDisplayDate(emp.employmentInfo?.hireDate || emp.hireDate || null)}</td>
                    <td className="px-4 py-3 text-[13px] text-gray-700">{emp.employmentInfo?.classification || emp.classification || '—'}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={emp.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1 flex-wrap">
                        <Button size="sm" variant="ghost" onClick={() => openDetail(emp)}>
                          View
                        </Button>
                        {emp.isArchived ? (
                          <Button size="sm" variant="action-blue" onClick={() => setArchiveTarget(emp)}>
                            Unarchive
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(emp)}>
                            Archive
                          </Button>
                        )}
                        {!emp.isArchived && emp.status !== 'terminated' ? (
                          <Button size="sm" variant={emp.status === 'active' ? 'danger-outline' : 'action-blue'} onClick={() => openStatusModal(emp)}>
                            {emp.status === 'active' ? 'Deactivate' : emp.status === 'on-leave' ? 'Return' : 'Activate'}
                          </Button>
                        ) : null}
                        {!emp.isArchived && emp.status === 'active' ? (
                          <Button size="sm" variant="pdf" onClick={() => openTerminateModal(emp)}>
                            Terminate
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {pagination ? (
        <PaginationBar
          pagination={pagination}
          onPageChange={setPage}
          compact
        />
      ) : null}

      {toast ? (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      ) : null}

      <Modal
        isOpen={showBulkCountryModal}
        onClose={() => setShowBulkCountryModal(false)}
        title="Bulk Map Country of Employment"
        size="sm"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowBulkCountryModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleBulkCountryMapReview}
              isDisabled={!bulkCountryDraft || selectedEmployeeIds.length === 0}
            >
              Review &amp; Continue
            </Button>
          </div>
        )}
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            You selected <strong>{selectedEmployeeIds.length}</strong> employee(s). Choose the Country of Employment to assign to all selected records.
          </p>
          <Select
            label="Country of Employment"
            name="bulk-country-of-employment"
            value={bulkCountryDraft}
            onChange={(event) => setBulkCountryDraft(event.target.value)}
            placeholder="Select a country"
            isRequired
            options={EMPLOYMENT_COUNTRIES.map((country) => ({ value: country, label: country }))}
          />
          <p className="text-xs text-gray-500">Only the country field will be changed. The update is recorded in the HRIS activity log.</p>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(archiveTarget)}
        onClose={() => !isArchiveSaving && setArchiveTarget(null)}
        title={archiveTarget?.isArchived ? 'Unarchive Employee' : 'Archive Employee'}
        size="sm"
      >
        {archiveTarget ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              {archiveTarget.isArchived ? 'Restore' : 'Archive'} the account for{' '}
              <strong>{getEmployeeName(archiveTarget)}</strong>?
            </p>
            <div className={`rounded-lg border p-3 ${archiveTarget.isArchived ? 'border-blue-200 bg-blue-50' : 'border-amber-200 bg-amber-50'}`}>
              <p className={`text-sm ${archiveTarget.isArchived ? 'text-blue-800' : 'text-amber-900'}`}>
                {archiveTarget.isArchived
                  ? 'Unarchive restores the account’s previous access state and returns the employee to active workflows.'
                  : 'Archiving disables sign-in and removes the employee from active bulk deliberation. Their PE records are preserved, and no email or notification is sent.'}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setArchiveTarget(null)} isDisabled={isArchiveSaving}>
                Cancel
              </Button>
              <Button
                variant={archiveTarget.isArchived ? 'primary' : 'danger'}
                onClick={handleArchiveToggle}
                isLoading={isArchiveSaving}
                isDisabled={isArchiveSaving}
              >
                {archiveTarget.isArchived ? 'Confirm Unarchive' : 'Confirm Archive'}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        isOpen={confirmBulkCountryMap}
        onClose={() => setConfirmBulkCountryMap(false)}
        onConfirm={handleBulkCountryMapConfirm}
        title="Confirm Bulk Country Mapping"
        message={`Assign ${bulkCountryDraft} as the Country of Employment for ${selectedEmployeeIds.length} selected employee(s)? Only this field will be changed.`}
        confirmLabel="Confirm Mapping"
        variant="primary"
        tone="warning"
        isLoading={isBulkCountrySaving}
      />

      <Modal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        title="Employee Profile"
        size="3xl"
      >
        {isDetailLoading ? (
          <div className="flex justify-center py-8"><LoadingSpinner /></div>
        ) : selectedEmployee ? (
          <div className="flex h-[580px] overflow-hidden -mx-6 -mb-6 -mt-4">

            {/* LEFT SIDEBAR */}
            <div className="w-60 flex-shrink-0 bg-brand-primary flex flex-col justify-between overflow-hidden rounded-bl-lg">

              {/* Top content */}
              <div className="flex flex-col items-center pt-4 px-5">

                {/* Avatar */}
                <div className="w-16 h-16 rounded-full overflow-hidden border-4 border-white/20 mb-2">
                  {selectedEmployee.profilePicUrl ? (
                    <img src={selectedEmployee.profilePicUrl} alt={getEmployeeName(selectedEmployee)} className="w-full h-full object-cover" loading="lazy" />
                  ) : (
                    <div className="w-full h-full bg-brand-highlight flex items-center justify-center text-white text-2xl font-bold">
                      {(selectedEmployee.personalInfo?.firstName || 'E').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>

                {/* Name + email + status */}
                <p className="text-white font-semibold text-[13px] text-center leading-snug">{getEmployeeName(selectedEmployee)}</p>
                <p className="text-white/50 text-xs text-center mt-0.5 mb-2">{selectedEmployee.email}</p>
                <StatusBadge status={selectedEmployee.status} />

                {/* Divider */}
                <div className="w-full border-t border-white/10 mb-2" />

                {/* Info fields */}
                <div className="w-full flex flex-col gap-2 text-left pb-2">
                  <div>
                    <p className="text-white/40 text-[10px] uppercase tracking-widest">Department</p>
                    <p className="text-white text-[12px] font-medium">{selectedEmployee.department || '-'}</p>
                  </div>
                  <div>
                    <p className="text-white/40 text-[10px] uppercase tracking-widest">Position</p>
                    <p className="text-white text-[12px] font-medium">{selectedEmployee.employmentInfo?.position || '-'}</p>
                  </div>
                  <div>
                    <p className="text-white/40 text-[10px] uppercase tracking-widest">Classification</p>
                    <p className="text-white text-[12px] font-medium">{selectedEmployee.employmentInfo?.classification || '-'}</p>
                  </div>
                  <div>
                    <p className="text-white/40 text-[10px] uppercase tracking-widest">Role</p>
                    <p className="text-white text-[12px] font-medium capitalize">{selectedEmployee.role || '-'}</p>
                  </div>
                </div>
              </div>

              {/* Action buttons — always at bottom */}
              <div className="px-5 pb-5 flex flex-col gap-1.5">
                {selectedEmployee?.status !== 'terminated' ? (
                  <button
                    onClick={() => handleStatusChange('inactive')}
                    disabled={statusLoading}
                    className="w-full h-[30px] rounded-md text-[11px] font-medium bg-white/15 text-white hover:bg-white/25 transition-colors border border-white/20 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {statusLoading ? 'Updating...' : selectedEmployee?.status === 'inactive' ? 'Reactivate' : 'Deactivate'}
                  </button>
                ) : null}
                {selectedEmployee?.status === 'active' ? (
                  <button
                    onClick={() => handleStatusChange('on-leave')}
                    disabled={statusLoading}
                    className="w-full h-[30px] rounded-md text-[11px] font-medium bg-amber-500/80 text-white hover:bg-amber-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {statusLoading ? 'Updating...' : 'Set on leave'}
                  </button>
                ) : null}
                {selectedEmployee?.status === 'on-leave' ? (
                  <button
                    onClick={() => handleStatusChange('active')}
                    disabled={statusLoading}
                    className="w-full h-[30px] rounded-md text-[11px] font-medium bg-white/15 text-white hover:bg-white/25 transition-colors border border-white/20 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {statusLoading ? 'Updating...' : 'Return from leave'}
                  </button>
                ) : null}
                {selectedEmployee?.status !== 'terminated' ? (
                  <button
                    onClick={() => handleStatusChange('terminated')}
                    disabled={statusLoading}
                    className="w-full h-[30px] rounded-md text-[11px] font-medium bg-red-500 text-white hover:bg-red-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {statusLoading ? 'Updating...' : 'Terminate'}
                  </button>
                ) : null}
                {statusError ? (
                  <p className="text-[11px] text-red-300 text-center">{statusError}</p>
                ) : null}
                <button
                  onClick={() => setIsDetailOpen(false)}
                  className="w-full h-[30px] rounded-md text-[11px] font-medium bg-white/15 text-white hover:bg-white/25 transition-colors border border-white/20"
                >
                  Close
                </button>
              </div>
            </div>

            {/* RIGHT PANEL */}
            <div className="flex-1 flex flex-col overflow-hidden border-l border-gray-100">

              {/* Tab bar */}
              <div className="flex border-b border-gray-200 px-6 bg-white flex-shrink-0 overflow-x-auto">
                {[
                  { key: 'personal', label: 'Personal Info' },
                  { key: 'contact', label: 'Contact & Emergency' },
                  { key: 'employment', label: 'Employment Info' },
                  { key: 'government', label: 'Government IDs' },
                  { key: 'documents', label: 'Documents' },
                ].map(tab => (
                  <button
                    key={tab.key}
                    onClick={() => setProfileTab(tab.key)}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap mr-1 ${
                      profileTab === tab.key
                        ? 'border-brand-primary text-brand-primary'
                        : 'border-transparent text-gray-400 hover:text-gray-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab content */}
              <div className="flex-1 overflow-y-auto px-8 py-6 bg-gray-50">

                {/* Personal Info */}
                {profileTab === 'personal' && (
                  <div className="grid grid-cols-2 gap-x-10 gap-y-6">
                    {(() => {
                      const removeEmail = (text) => text ? String(text).split(/\s+/).filter(w => !w.includes('@')).join(' ').trim() : '';
                      const cleanFirstName = removeEmail(selectedEmployee.personalInfo?.firstName);
                      const cleanLastName = removeEmail(selectedEmployee.personalInfo?.lastName);
                      const cleanMiddleName = removeEmail(selectedEmployee.personalInfo?.middleName);
                      return [
                        { label: 'First Name', value: cleanFirstName },
                        { label: 'Last Name', value: cleanLastName },
                        { label: 'Middle Name', value: cleanMiddleName },
                        { label: 'Date of Birth', value: selectedEmployee.personalInfo?.dateOfBirth },
                        { label: 'Gender', value: selectedEmployee.personalInfo?.sex },
                        { label: 'Civil Status', value: selectedEmployee.personalInfo?.civilStatus },
                        { label: 'Religion', value: selectedEmployee.personalInfo?.religion },
                        { label: 'Blood Type', value: selectedEmployee.hmoInfo?.bloodType },
                        { label: 'Willing to Donate', value: selectedEmployee.hmoInfo?.bloodDonationConsent ? 'Yes' : 'No' },
                        { label: 'Nationality', value: selectedEmployee.personalInfo?.nationality },
                      ].map(field => (
                        <div key={field.label} className="bg-white rounded-lg px-4 py-3 border border-gray-100">
                          <p className="text-[10px] text-gray-400 uppercase tracking-widest mb-1">{field.label}</p>
                          <p className="text-gray-800 font-semibold text-sm">{field.value || '-'}</p>
                        </div>
                      ));
                    })()}
                  </div>
                )}

                {/* Contact & Emergency */}
                {profileTab === 'contact' && (
                  <div className="space-y-6">
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">Contact Details</p>
                      <div className="grid grid-cols-2 gap-x-10 gap-y-4">
                        {[
                          { label: 'Personal Email', value: selectedEmployee.personalInfo?.email || selectedEmployee.contactInfo?.personalEmail },
                          { label: 'Company Email', value: selectedEmployee.email },
                          { label: 'Main Contact No', value: selectedEmployee.contactInfo?.mainContactNo },
                          { label: 'Alternative Contact No', value: selectedEmployee.contactInfo?.emergencyContactNo },
                          { label: 'Address Line', value: selectedEmployee.contactInfo?.address?.addressLine },
                          { label: 'City', value: selectedEmployee.contactInfo?.address?.city },
                          { label: 'Province', value: selectedEmployee.contactInfo?.address?.province },
                          { label: 'Zip Code', value: selectedEmployee.contactInfo?.address?.zipCode },
                          { label: 'Country', value: selectedEmployee.contactInfo?.address?.country },
                        ].map(field => (
                          <div key={field.label} className="bg-white rounded-lg px-4 py-3 border border-gray-100">
                            <p className="text-[10px] text-gray-400 uppercase tracking-widest mb-1">{field.label}</p>
                            <p className="text-gray-800 font-semibold text-sm">{field.value || '-'}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">Emergency Contact</p>
                      <div className="grid grid-cols-2 gap-x-10 gap-y-4">
                        {[
                          { label: 'Name', value: selectedEmployee.emergencyContact?.name },
                          { label: 'Relationship', value: selectedEmployee.emergencyContact?.relationship },
                          { label: 'Contact Number', value: selectedEmployee.emergencyContact?.contact || selectedEmployee.emergencyContact?.phone },
                          { label: 'Address', value: typeof selectedEmployee.emergencyContact?.address === 'object'
                            ? [selectedEmployee.emergencyContact?.address?.addressLine, selectedEmployee.emergencyContact?.address?.city, selectedEmployee.emergencyContact?.address?.country].filter(Boolean).join(', ')
                            : selectedEmployee.emergencyContact?.address },
                        ].map(field => (
                          <div key={field.label} className="bg-white rounded-lg px-4 py-3 border border-gray-100">
                            <p className="text-[10px] text-gray-400 uppercase tracking-widest mb-1">{field.label}</p>
                            <p className="text-gray-800 font-semibold text-sm">{field.value || '-'}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Employment Info */}
                {profileTab === 'employment' && (
                  <div className="space-y-5">
                    <section className="rounded-lg border border-blue-100 bg-white p-4" aria-labelledby="country-employment-label">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 id="country-employment-label" className="text-xs font-bold uppercase tracking-widest text-gray-500">
                            Country of Employment
                          </h3>
                          <p className="mt-1 text-sm font-semibold text-gray-800">
                            {selectedEmployee.countryOfEmployment || 'Not mapped'}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            Separate from the employee’s home-address country.
                          </p>
                        </div>
                        <span className="text-xs text-gray-500">Employee: {selectedEmployee.email}</span>
                      </div>
                      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                        <div className="min-w-0 flex-1">
                          <label htmlFor="admin-country-of-employment" className="mb-1 block text-xs font-medium text-gray-700">
                            Set work location
                          </label>
                          <select
                            id="admin-country-of-employment"
                            value={countryDraft}
                            onChange={(event) => setCountryDraft(event.target.value)}
                            disabled={isSavingCountry}
                            className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-800 focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-blue-100"
                          >
                            <option value="">Select country</option>
                            {EMPLOYMENT_COUNTRIES.map((country) => (
                              <option key={country} value={country}>{country}</option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={handleCountryOfEmploymentSave}
                          disabled={isSavingCountry || !countryDraft || countryDraft === selectedEmployee.countryOfEmployment}
                          className="h-10 rounded-md bg-brand-accent px-4 text-sm font-medium text-white hover:bg-brand-primary disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isSavingCountry ? 'Saving…' : 'Save country'}
                        </button>
                      </div>
                    </section>
                    <div className="grid grid-cols-2 gap-x-10 gap-y-4">
                      {[
                        { label: 'Department', value: selectedEmployee.department },
                        { label: 'Position', value: selectedEmployee.employmentInfo?.position },
                        { label: 'Classification', value: selectedEmployee.employmentInfo?.classification },
                        { label: 'Role', value: selectedEmployee.role },
                        { label: 'Hire Date', value: formatDisplayDate(getHireDateValue(selectedEmployee)) },
                        { label: 'Years of Service', value: getYearsOfService(selectedEmployee) },
                        { label: 'HMO Provider', value: selectedEmployee.hmoInfo?.provider },
                        { label: 'Allowance Type', value: selectedEmployee.payrollInfo?.allowanceType },
                        { label: 'Allowance Amount', value: selectedEmployee.payrollInfo?.allowanceAmount
                          ? `₱${Number(selectedEmployee.payrollInfo.allowanceAmount).toLocaleString()}`
                          : '-' },
                      ].map(field => (
                        <div key={field.label} className="bg-white rounded-lg px-4 py-3 border border-gray-100">
                          <p className="text-[10px] text-gray-400 uppercase tracking-widest mb-1">{field.label}</p>
                          <p className="text-gray-800 font-semibold text-sm">{field.value || '-'}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Government IDs */}
                {profileTab === 'government' && (
                  selectedEmployee.governmentIds ? (
                    <div>
                      <div className="grid grid-cols-2 gap-x-10 gap-y-4">
                        {[
                          { label: 'SSN', value: selectedEmployee.governmentIds?.ssn },
                          { label: 'TIN', value: selectedEmployee.governmentIds?.tin },
                          { label: 'SSS', value: selectedEmployee.governmentIds?.sss },
                          { label: 'Pag-IBIG', value: selectedEmployee.governmentIds?.pagIbig },
                          { label: 'PhilHealth', value: selectedEmployee.governmentIds?.philhealth },
                        ].map(field => (
                          <div key={field.label} className="bg-white rounded-lg px-4 py-3 border border-gray-100">
                            <p className="text-[10px] text-gray-400 uppercase tracking-widest mb-1">{field.label}</p>
                            <p className="text-gray-800 font-semibold text-sm">{field.value || '-'}</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-gray-400 mt-6">🔒 Encrypted — decrypted for admin view only</p>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400">No government ID information available.</p>
                  )
                )}

                {/* Documents */}
                {profileTab === 'documents' ? (
                  <div className="flex flex-col gap-4">
                    <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                      <p className="text-[12px] font-semibold uppercase tracking-widest text-gray-500 mb-3">Upload document</p>
                      <div className="flex flex-col gap-2">
                        <select
                          value={docType}
                          onChange={e => setDocType(e.target.value)}
                          className="h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none w-full"
                        >
                          <option value="contract">Employment contract</option>
                          <option value="government-id">Government ID</option>
                          <option value="nbi">NBI clearance</option>
                          <option value="medical">Medical certificate</option>
                          <option value="clearance">Clearance</option>
                          <option value="other">Other</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Label (optional)"
                          value={docLabel}
                          onChange={e => setDocLabel(e.target.value)}
                          className="h-[32px] px-3 border border-gray-200 rounded-md text-[13px] text-gray-700 bg-white outline-none w-full"
                        />
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                          onChange={e => setDocFile(e.target.files?.[0] ?? null)}
                          className="text-[12px] text-gray-600 w-full"
                        />
                        {docError ? (
                          <p className="text-[11px] text-red-600">{docError}</p>
                        ) : null}
                        <button
                          onClick={handleDocUpload}
                          disabled={uploadLoading || !docFile}
                          className="h-[32px] px-4 bg-brand-accent text-white rounded-md text-[12px] font-medium hover:bg-brand-primary disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {uploadLoading ? 'Uploading...' : 'Upload'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <p className="text-[12px] font-semibold uppercase tracking-widest text-gray-500 mb-2">Uploaded documents</p>
                      {docsLoading ? (
                        <p className="text-[13px] text-gray-400 text-center py-6">Loading...</p>
                      ) : documents.length === 0 ? (
                        <p className="text-[13px] text-gray-400 text-center py-6">No documents uploaded yet</p>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {documents.map((doc, idx) => {
                            const docLabel2 = doc.label ?? doc.docType ?? 'Document';
                            const docFileName = doc.fileName ?? doc.originalName ?? '';
                            const docUrl = doc.url ?? '';
                            const docFilePath = doc.filePath ?? '';
                            return (
                              <div
                                key={idx}
                                className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-3 py-2"
                              >
                                <div className="flex flex-col">
                                  <span className="text-[13px] font-medium text-brand-primary">{docLabel2}</span>
                                  <span className="text-[11px] text-gray-400">{docFileName}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <a
                                    href={docUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[11px] text-brand-accent hover:underline"
                                  >
                                    View
                                  </a>
                                  <button
                                    onClick={() => handleDocDelete(docFilePath)}
                                    className="text-[11px] text-red-500 hover:underline"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}

              </div>
            </div>

          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={isStatusModalOpen}
        onClose={() => setIsStatusModalOpen(false)}
        title={
          statusEmployee?.status === 'active' ? 'Deactivate Employee'
          : statusEmployee?.status === 'on-leave' ? 'Return from Leave'
          : 'Activate Employee'
        }
        size="sm"
      >
        {statusEmployee ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Are you sure you want to{' '}
              <strong>
                {statusEmployee.status === 'active' ? 'deactivate'
                  : statusEmployee.status === 'on-leave' ? 'return from leave'
                  : 'activate'}
              </strong>{' '}
              <strong>{getEmployeeName(statusEmployee)}</strong>?
            </p>

            {statusEmployee.status === 'active' ? (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                <p className="text-sm text-yellow-800">
                  Deactivating will prevent this employee from logging in.
                </p>
              </div>
            ) : (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                <p className="text-sm text-green-800">
                  This will restore active status for this employee.
                </p>
              </div>
            )}

            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => setIsStatusModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant={statusEmployee.status === 'active' ? 'danger' : 'primary'}
                onClick={handleStatusToggle}
                isLoading={isSubmittingStatus}
                isDisabled={isSubmittingStatus}
              >
                {statusEmployee.status === 'active' ? 'Deactivate'
                  : statusEmployee.status === 'on-leave' ? 'Return from leave'
                  : 'Activate'}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={isTerminateModalOpen}
        onClose={() => setIsTerminateModalOpen(false)}
        title="Terminate Employee"
        size="sm"
      >
        {terminateEmployee ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              You are about to terminate <strong>{getEmployeeName(terminateEmployee)}</strong>.
            </p>

            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <p className="text-sm text-red-800 font-medium">This will:</p>
              <ul className="text-xs text-red-700 mt-1 space-y-1 list-disc list-inside">
                <li>Immediately deactivate their account</li>
                <li>Block all system access</li>
                <li>Record termination date</li>
                <li>Their data will be preserved</li>
              </ul>
            </div>

            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => setIsTerminateModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleTerminate}
                isLoading={isTerminating}
                isDisabled={isTerminating}
              >
                Confirm Terminate
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
