import React, { useEffect, useState, useMemo } from 'react';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { Modal, LoadingSpinner, Button, PageHeader, Input, Card, StatusBadge, StatCard, FiltersBar, Select } from '../../components/ui';
import Toast from '../../components/ui/Toast';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { Users, ArrowLeft, Search, Plus, Trash2, AlertCircle } from 'lucide-react';

const getDisplayName = (user) => {
  const firstName = user?.personalInfo?.firstName || '';
  const lastName = user?.personalInfo?.lastName || '';
  const full = `${firstName} ${lastName}`.trim();
  return full || user?.name || user?.email || '—';
};

const getAvatarColor = (name) => {
  const colors = ['bg-blue-50 text-blue-700', 'bg-emerald-50 text-emerald-700', 'bg-amber-50 text-amber-700', 'bg-rose-50 text-rose-700', 'bg-indigo-50 text-indigo-700', 'bg-cyan-50 text-cyan-700'];
  return colors[name.charCodeAt(0) % 6];
};

const getAvatarInitials = (user) => {
  const firstName = user?.personalInfo?.firstName || '';
  const lastName = user?.personalInfo?.lastName || '';
  const firstInitial = firstName.charAt(0).toUpperCase();
  const lastInitial = lastName.charAt(0).toUpperCase();
  return (firstInitial + lastInitial) || user?.name?.charAt(0)?.toUpperCase() || '?';
};

const AdminEvaluatorAssignments = () => {
  const { user: currentUser } = useAuthStore();
  const [employees, setEmployees] = useState([]);
  const [evaluators, setEvaluators] = useState([]);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [assignment, setAssignment] = useState({ slot1: null, slot2: null, slot3: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [evaluatorCountFilter, setEvaluatorCountFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');
  const [toast, setToast] = useState(null);
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const [savedConfirmation, setSavedConfirmation] = useState(false);
  const [activeTab, setActiveTab] = useState('assign');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [employeesRes, evaluatorsRes] = await Promise.all([
        api.get('/employees', { params: { limit: 500 } }),
        api.get('/evaluators')
      ]);
      
      const employeesData = employeesRes.data?.data?.employees || employeesRes.data?.employees || [];
      const evaluatorsData = evaluatorsRes.data || [];
      
      setEmployees(employeesData);
      setEvaluators(evaluatorsData);
    } catch (error) {
      console.error('Error fetching data:', error);
      setToast({ message: 'Failed to load data', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const fetchAssignment = async (employeeId) => {
    try {
      const res = await api.get(`/evaluators/employee/${employeeId}`);
      setAssignment(res.data || { slot1: null, slot2: null, slot3: null });
    } catch (error) {
      console.error('Error fetching assignment:', error);
      setToast({ message: 'Failed to load assignment', type: 'error' });
    }
  };

  const handleSelectEmployee = (employee) => {
    setSelectedEmployee(employee);
    fetchAssignment(employee._id);
    setSavedConfirmation(false);
  };

  const handleSlotChange = (slot, evaluatorId) => {
    setAssignment(prev => ({ ...prev, [slot]: evaluatorId }));
  };

  const handleClearSlot = (slot) => {
    setAssignment(prev => ({ ...prev, [slot]: null }));
  };

  const handleSave = async () => {
    if (!selectedEmployee) return;

    try {
      setSaving(true);
      const slots = ['slot1', 'slot2', 'slot3'];

      await Promise.all(
        slots.map(slot =>
          api.patch(`/evaluators/${selectedEmployee._id}`, {
            slot,
            evaluatorId: assignment[slot] || null
          })
        )
      );

      setSavedConfirmation(true);
      setTimeout(() => setSavedConfirmation(false), 2500);
      setToast({ message: 'Assignment saved', type: 'success' });

      await fetchData();
      if (selectedEmployee) {
        await fetchAssignment(selectedEmployee._id);
      }
    } catch (error) {
      console.error('Error saving assignment:', error);
      setToast({ message: 'Failed to save assignment', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddEvaluator = async (userId) => {
    try {
      await api.post('/evaluators', { userId });
      setToast({ message: 'Employee added as evaluator', type: 'success' });
      await fetchData();
    } catch (error) {
      console.error('Error adding evaluator:', error);
      setToast({ message: 'Failed to add evaluator', type: 'error' });
    }
  };

  const handleRemoveEvaluatorFromPool = async (evaluatorId) => {
    try {
      await api.delete(`/evaluators/${evaluatorId}`);
      setToast({ message: 'Evaluator removed from pool', type: 'success' });
      await fetchData();
    } catch (error) {
      console.error('Error removing evaluator:', error);
      setToast({ message: 'Failed to remove evaluator', type: 'error' });
    }
  };


  const getSlotCount = (employee) => {
    const empAssignment = employee.evaluatorAssignment || {};
    const filled = Object.values(empAssignment).filter(id => id).length;
    return filled;
  };

  const isAssignmentStale = (employee) => {
    const empAssignment = employee.evaluatorAssignment || {};
    const assignedIds = Object.values(empAssignment).filter(id => id);
    return assignedIds.some(id => {
      const evaluator = evaluators.find(e => e._id === id);
      return !evaluator || !evaluator.isActive;
    });
  };

  const getSlotPillColor = (employee) => {
    if (isAssignmentStale(employee)) return 'bg-amber-100 text-amber-700 border-amber-200';
    const count = getSlotCount(employee);
    if (count === 0) return 'bg-gray-100 text-gray-600 border-gray-200';
    if (count >= 1) return 'bg-green-100 text-green-700 border-green-200';
    return 'bg-gray-100 text-gray-600 border-gray-200';
  };

  const getSlotPillText = (employee) => {
    if (isAssignmentStale(employee)) return 'Stale';
    const count = getSlotCount(employee);
    return count === 1 ? '1 evaluator' : `${count} evaluators`;
  };

  const getAssignmentProgress = (employee) => {
    if (isAssignmentStale(employee)) return { percent: 100, color: 'bg-amber-500', textColor: 'text-amber-700' };
    const count = getSlotCount(employee);
    const percent = (count / 3) * 100;
    if (count === 0) return { percent: 0, color: 'bg-gray-400', textColor: 'text-gray-600' };
    if (count === 1) return { percent: 33, color: 'bg-blue-500', textColor: 'text-blue-700' };
    if (count === 2) return { percent: 67, color: 'bg-purple-500', textColor: 'text-purple-700' };
    return { percent: 100, color: 'bg-green-500', textColor: 'text-green-700' };
  };

  const filteredEmployees = employees.filter(emp => {
    const query = searchQuery.toLowerCase();
    const name = getDisplayName(emp).toLowerCase();
    const dept = (emp.department || emp.employmentInfo?.department || '').toLowerCase();
    const position = (emp.positionTitle || emp.employmentInfo?.position || '').toLowerCase();
    
    const matchesSearch = name.includes(query) || dept.includes(query) || position.includes(query);
    
    const empDepartment = emp.department || emp.employmentInfo?.department || '';
    const matchesDepartment = !departmentFilter || empDepartment === departmentFilter;
    
    const slotCount = getSlotCount(emp);
    const matchesEvaluatorCount = !evaluatorCountFilter || 
      (evaluatorCountFilter === '0' && slotCount === 0) ||
      (evaluatorCountFilter === '1' && slotCount === 1) ||
      (evaluatorCountFilter === '2' && slotCount === 2) ||
      (evaluatorCountFilter === '3' && slotCount === 3);
    
    const matchesStatus = !statusFilter || 
      (statusFilter === 'all') ||
      (statusFilter === 'unassigned' && slotCount === 0) ||
      (statusFilter === 'stale' && isAssignmentStale(emp)) ||
      (statusFilter === 'assigned' && slotCount > 0 && !isAssignmentStale(emp)) ||
      (statusFilter === 'complete' && slotCount === 3 && !isAssignmentStale(emp));
    
    return matchesSearch && matchesDepartment && matchesEvaluatorCount && matchesStatus;
  }).sort((a, b) => {
    const direction = sortOrder === 'asc' ? 1 : -1;
    
    switch (sortBy) {
      case 'name':
        return getDisplayName(a).localeCompare(getDisplayName(b)) * direction;
      case 'department':
        const deptA = (a.department || a.employmentInfo?.department || '').toLowerCase();
        const deptB = (b.department || b.employmentInfo?.department || '').toLowerCase();
        return deptA.localeCompare(deptB) * direction;
      case 'evaluatorCount':
        return (getSlotCount(a) - getSlotCount(b)) * direction;
      case 'assignmentStatus':
        const statusA = isAssignmentStale(a) ? 2 : (getSlotCount(a) === 0 ? 1 : 0);
        const statusB = isAssignmentStale(b) ? 2 : (getSlotCount(b) === 0 ? 1 : 0);
        return (statusA - statusB) * direction;
      default:
        return 0;
    }
  });

  const totalEmployees = employees.length;
  const assigned = employees.filter(emp => getSlotCount(emp) > 0).length;
  const unassigned = employees.filter(emp => getSlotCount(emp) === 0).length;
  const with1Evaluator = employees.filter(emp => getSlotCount(emp) === 1).length;
  const with2Evaluators = employees.filter(emp => getSlotCount(emp) === 2).length;
  const with3Evaluators = employees.filter(emp => getSlotCount(emp) === 3).length;
  const staleAssignments = employees.filter(emp => isAssignmentStale(emp)).length;

  // Get unique departments
  const departments = Array.from(
    new Set(
      employees
        .map((emp) => emp.department || emp.employmentInfo?.department || '')
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const dashboardStats = useMemo(() => {
    return {
      totalEmployees,
      assigned,
      unassigned,
      with1Evaluator,
      with2Evaluators,
      with3Evaluators,
      staleAssignments,
      assignmentRate: totalEmployees > 0 ? Math.round((assigned / totalEmployees) * 100) : 0
    };
  }, [employees, evaluators]);

  const getEvaluatorById = (id) => evaluators.find(e => e._id === id);

  const nonEvaluatorEmployees = employees.filter(emp => 
    emp.isActive && 
    !emp.terminatedAt && 
    !evaluators.some(ev => ev._id === emp._id)
  );

  const filteredNonEvaluators = nonEvaluatorEmployees.filter(emp => {
    const query = searchQuery.toLowerCase();
    const name = getDisplayName(emp).toLowerCase();
    const dept = (emp.department || emp.employmentInfo?.department || '').toLowerCase();
    return name.includes(query) || dept.includes(query);
  });

  const filteredEvaluators = evaluators.filter(emp => {
    const query = searchQuery.toLowerCase();
    const name = getDisplayName(emp).toLowerCase();
    const dept = (emp.department || emp.employmentInfo?.department || '').toLowerCase();
    return name.includes(query) || dept.includes(query);
  });

  return (
    <div className="w-full px-6 py-5 flex flex-col gap-4">
      <PageHeader 
        title="Evaluator Assignments" 
        subtitle="Manage evaluator slot assignments for employees"
        action={
          <div className="flex border border-gray-200 rounded-lg overflow-hidden">
            <button
              onClick={() => setActiveTab('assign')}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'assign'
                  ? 'bg-brand-accent text-white'
                  : 'bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              Assign Slots
            </button>
            <button
              onClick={() => setActiveTab('pool')}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'pool'
                  ? 'bg-brand-accent text-white'
                  : 'bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              Evaluator Pool
            </button>
          </div>
        }
      />

      {/* Dashboard Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 overflow-hidden">
        {[
          { label: 'Total', value: dashboardStats.totalEmployees, subtitle: 'All Employees' },
          { label: 'Assigned', value: dashboardStats.assigned, subtitle: 'Has Evaluators' },
          { label: 'Unassigned', value: dashboardStats.unassigned, subtitle: 'No Evaluators' },
          { label: 'Stale', value: dashboardStats.staleAssignments, subtitle: 'Needs Fix' },
          { label: 'Rate', value: `${dashboardStats.assignmentRate}%`, subtitle: 'Assignment Rate' },
        ].map((stat) => (
          <StatCard
            key={stat.label}
            title={stat.label}
            value={stat.value}
            subtitle={stat.subtitle}
            valueClassName={stat.label === 'Stale' ? 'text-danger-text' : stat.label === 'Assigned' ? 'text-success-text' : 'text-brand-primary'}
            isLoading={loading}
          />
        ))}
      </div>

      {/* Filters */}
      <FiltersBar
        onReset={() => {
          setSearchQuery('');
          setDepartmentFilter('');
          setEvaluatorCountFilter('');
          setStatusFilter('all');
          setSortBy('name');
          setSortOrder('asc');
        }}
        onRefresh={() => fetchData()}
        isLoading={loading}
      >
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              placeholder="Search name, department..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-brand-accent"
            />
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 flex-shrink-0">Quick Filter</span>
          <div className="flex gap-1">
            {[
              { value: 'all', label: 'All' },
              { value: 'unassigned', label: 'Needs Assignment' },
              { value: 'stale', label: 'Needs Fix' },
              { value: 'assigned', label: 'Has Evaluators' },
              { value: 'complete', label: 'Fully Assigned' },
            ].map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setStatusFilter(filter.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  statusFilter === filter.value
                    ? 'bg-brand-primary text-white border-brand-primary'
                    : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 flex-shrink-0">Department</span>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-48 h-[36px] px-3 border border-gray-200 rounded-md text-sm bg-white text-gray-900 focus:outline-none focus:ring-1 focus:ring-brand-accent"
          >
            <option value="">All Departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 flex-shrink-0">Sort By</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="w-40 h-[36px] px-3 border border-gray-200 rounded-md text-sm bg-white text-gray-900 focus:outline-none focus:ring-1 focus:ring-brand-accent"
          >
            <option value="name">Name (A-Z)</option>
            <option value="department">Department</option>
            <option value="evaluatorCount">Evaluator Count</option>
            <option value="assignmentStatus">Assignment Status</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
          className="flex items-center gap-1 px-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-1 focus:ring-brand-accent"
        >
          {sortOrder === 'asc' ? '↑ Asc' : '↓ Desc'}
        </button>
      </FiltersBar>

      {activeTab === 'assign' ? (
        <div className="flex gap-4">
          {/* Left Panel - Employee List */}
          <div className="w-2/5 flex flex-col gap-4">
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-900">Employees</h3>
                <Button 
                  onClick={() => setActiveTab('pool')}
                  size="sm"
                  leftIcon={<Plus className="w-4 h-4" />}
                >
                  Add Evaluator
                </Button>
              </div>

              {/* Employee List */}
              <div className="max-h-[calc(100vh-400px)] overflow-y-auto">
                {loading ? (
                  <div className="flex justify-center py-8">
                    <LoadingSpinner />
                  </div>
                ) : filteredEmployees.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 text-sm">
                    No employees found
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(() => {
                      // Group employees by department
                      const groupedEmployees = filteredEmployees.reduce((groups, emp) => {
                        const dept = emp.department || emp.employmentInfo?.department || 'No Department';
                        if (!groups[dept]) groups[dept] = [];
                        groups[dept].push(emp);
                        return groups;
                      }, {});

                      // Sort departments alphabetically
                      const sortedDepartments = Object.keys(groupedEmployees).sort((a, b) => 
                        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
                      );

                      return sortedDepartments.map((dept) => (
                        <div key={dept} className="space-y-2">
                          <div className="flex items-center justify-between px-2 py-1 bg-gray-50 rounded-md">
                            <h4 className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                              {dept}
                            </h4>
                            <span className="text-xs text-gray-500">
                              {groupedEmployees[dept].length} employees
                            </span>
                          </div>
                          {groupedEmployees[dept].map((employee) => {
                            const isSelected = selectedEmployee?._id === employee._id;
                            return (
                              <div
                                key={employee._id}
                                onClick={() => handleSelectEmployee(employee)}
                                className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border transition-colors ${
                                  isSelected 
                                    ? 'bg-blue-50 border-blue-200' 
                                    : 'bg-white border-gray-200 hover:border-gray-300'
                                }`}
                              >
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${getAvatarColor(getDisplayName(employee))}`}>
                                  {getAvatarInitials(employee)}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <p className={`text-[13px] font-medium truncate ${isSelected ? 'text-blue-700' : 'text-gray-900'}`}>
                                      {getDisplayName(employee)}
                                    </p>
                                    {employee.isEvaluator && (
                                      <span className="bg-purple-100 text-purple-700 text-[10px] px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                                        Managerial
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[12px] text-gray-500 truncate">
                                    {employee.positionTitle || employee.employmentInfo?.position || '—'}
                                  </p>
                                </div>
                                <div className="flex flex-col items-end gap-1 min-w-[100px]">
                                  <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                                    <div 
                                      className={`h-full ${getAssignmentProgress(employee).color} transition-all duration-300`}
                                      style={{ width: `${getAssignmentProgress(employee).percent}%` }}
                                    />
                                  </div>
                                  <span className={`text-[10px] font-medium ${getAssignmentProgress(employee).textColor}`}>
                                    {getSlotPillText(employee)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Panel - Slot Assignment Detail */}
          <div className="w-3/5">
            <div className="bg-white rounded-lg border border-gray-200 p-6 h-full">
              {!selectedEmployee ? (
                <div className="flex flex-col items-center justify-center h-full py-20 text-gray-400">
                  <ArrowLeft className="w-12 h-12 mb-4" />
                  <p className="text-sm">Select an employee to manage their evaluator slots</p>
                </div>
              ) : (
                <div>
                  {/* Header */}
                  <div className="flex items-center gap-4 mb-6 pb-6 border-b border-gray-200">
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center text-lg font-medium ${getAvatarColor(getDisplayName(selectedEmployee))}`}>
                      {getAvatarInitials(selectedEmployee)}
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">{getDisplayName(selectedEmployee)}</h3>
                      <p className="text-sm text-gray-500">
                        {selectedEmployee.department || selectedEmployee.employmentInfo?.department || '—'} · {selectedEmployee.positionTitle || selectedEmployee.employmentInfo?.position || '—'}
                      </p>
                    </div>
                  </div>

                  {/* Slot Sections */}
                {[
                  { slot: 'slot1', label: 'Slot 1', color: 'bg-purple-100 text-purple-700 border-purple-200', desc: 'Primary evaluator — direct supervisor' },
                  { slot: 'slot2', label: 'Slot 2', color: 'bg-blue-100 text-blue-700 border-blue-200', desc: 'Secondary evaluator — department manager' },
                  { slot: 'slot3', label: 'Slot 3', color: 'bg-teal-100 text-teal-700 border-teal-200', desc: 'Optional — HR or cross-functional lead' }
                ].map(({ slot, label, color, desc }) => {
                  const selectedEvaluatorId = assignment[slot];
                  const selectedEvaluator = getEvaluatorById(selectedEvaluatorId);
                  const isStale = selectedEvaluator && !selectedEvaluator.isActive;
                  
                  return (
                    <div key={slot} className="mb-6">
                      <div className="flex items-center justify-between mb-2">
                        <span className={`px-3 py-1 rounded-full text-xs font-medium border ${color}`}>
                          {label}
                        </span>
                        {selectedEvaluatorId && (
                          <button
                            onClick={() => handleClearSlot(slot)}
                            className="text-xs text-gray-500 hover:text-gray-700"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <p className="text-[12px] text-gray-500 mb-3">{desc}</p>
                      
                      <select
                        value={selectedEvaluatorId || ''}
                        onChange={(e) => handleSlotChange(slot, e.target.value || null)}
                        className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:border-transparent ${
                          isStale ? 'border-amber-300 bg-amber-50 focus:ring-amber-500' : 'border-gray-300 focus:ring-blue-500'
                        }`}
                      >
                        <option value="">Select evaluator...</option>
                        {evaluators.map((evaluator) => (
                          <option 
                            key={evaluator._id} 
                            value={evaluator._id}
                            className={!evaluator.isActive ? 'text-red-600 font-semibold' : ''}
                          >
                            {getDisplayName(evaluator)} · {evaluator.positionTitle || evaluator.employmentInfo?.position || '—'}
                            {!evaluator.isActive ? ' (inactive)' : ''}
                          </option>
                        ))}
                      </select>

                      {isStale && (
                        <div className="flex items-center gap-2 mt-2 p-2 bg-red-50 border border-red-200 rounded-md text-red-700 text-xs">
                          <AlertCircle className="w-4 h-4 flex-shrink-0" />
                          <span className="font-semibold">⚠️ CRITICAL: This evaluator is inactive. You must fix this assignment before creating Performance Evaluations to prevent errors.</span>
                        </div>
                      )}

                      {slot !== 'slot3' && <hr className="my-6 border-gray-200" />}
                    </div>
                  );
                })}

                {/* Save Button */}
                <div className="flex items-center gap-3 mt-8 pt-6 border-t border-gray-200">
                  <Button
                    onClick={handleSave}
                    isLoading={saving}
                    isDisabled={saving}
                  >
                    Save assignment
                  </Button>
                  {savedConfirmation && (
                    <span className="text-green-600 text-sm flex items-center gap-1">
                      Saved ✓
                    </span>
                  )}
                </div>

              </div>
            )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex gap-4">
          {/* Left Panel - Non-Evaluators */}
          <div className="w-1/2 flex flex-col gap-4">
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Add to Evaluator Pool</h3>

              <div className="max-h-[calc(100vh-300px)] overflow-y-auto">
                {loading ? (
                  <div className="flex justify-center py-8">
                    <LoadingSpinner />
                  </div>
                ) : filteredNonEvaluators.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 text-sm">
                    No eligible employees found
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredNonEvaluators.map((employee) => (
                      <div
                        key={employee._id}
                        className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:border-gray-300"
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${getAvatarColor(getDisplayName(employee))}`}>
                          {getAvatarInitials(employee)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-gray-900 truncate">{getDisplayName(employee)}</p>
                            {employee.isEvaluator && (
                              <span className="bg-purple-100 text-purple-700 text-[10px] px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                                Managerial
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 truncate">
                            {employee.department || employee.employmentInfo?.department || '—'} · {employee.positionTitle || employee.employmentInfo?.position || '—'}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          onClick={() => handleAddEvaluator(employee._id)}
                        >
                          Add
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Panel - Current Evaluator Pool */}
          <div className="w-1/2 flex flex-col gap-4">
            <div className="bg-white rounded-lg border border-gray-200 p-4">
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Current Evaluator Pool</h3>

              <div className="max-h-[calc(100vh-300px)] overflow-y-auto">
                {loading ? (
                  <div className="flex justify-center py-8">
                    <LoadingSpinner />
                  </div>
                ) : filteredEvaluators.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 text-sm">
                    No evaluators found
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredEvaluators.map((evaluator) => (
                      <div
                        key={evaluator._id}
                        className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:border-gray-300"
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${getAvatarColor(getDisplayName(evaluator))}`}>
                          {getAvatarInitials(evaluator)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-gray-900 truncate">{getDisplayName(evaluator)}</p>
                            <span className="bg-purple-100 text-purple-700 text-[10px] px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                              Managerial
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 truncate">
                            {evaluator.department || evaluator.employmentInfo?.department || '—'} · {evaluator.positionTitle || evaluator.employmentInfo?.position || '—'}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleRemoveEvaluatorFromPool(evaluator._id)}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Toast */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};

export default AdminEvaluatorAssignments;
