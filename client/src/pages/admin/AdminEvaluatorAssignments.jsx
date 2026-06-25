import React, { useEffect, useState, useMemo } from 'react';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { Modal, LoadingSpinner, Button, PageHeader, Input, Card, StatusBadge, StatCard, FiltersBar, Select } from '../../components/ui';
import Toast from '../../components/ui/Toast';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { Users, ArrowLeft, Search, Plus, Trash2, AlertCircle } from 'lucide-react';

const getDisplayName = (user) => {
  const firstName = user?.personalInfo?.givenName || user?.personalInfo?.firstName || '';
  const lastName = user?.personalInfo?.lastName || '';
  const full = `${firstName} ${lastName}`.trim();
  return full || user?.name || user?.email || '—';
};

const getAvatarColor = (name) => {
  const colors = ['bg-blue-50 text-blue-700', 'bg-emerald-50 text-emerald-700', 'bg-amber-50 text-amber-700', 'bg-rose-50 text-rose-700', 'bg-indigo-50 text-indigo-700', 'bg-cyan-50 text-cyan-700'];
  return colors[name.charCodeAt(0) % 6];
};

const getAvatarInitials = (user) => {
  const firstName = user?.personalInfo?.givenName || user?.personalInfo?.firstName || '';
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
    if (count > 0) return 'bg-green-100 text-green-700 border-green-200';
    return 'bg-gray-100 text-gray-600 border-gray-200';
  };

  const getSlotPillText = (employee) => {
    if (isAssignmentStale(employee)) return 'Stale';
    return `${getSlotCount(employee)} / 3`;
  };

  const filteredEmployees = employees.filter(emp => {
    const query = searchQuery.toLowerCase();
    const name = getDisplayName(emp).toLowerCase();
    const dept = (emp.department || emp.employmentInfo?.department || '').toLowerCase();
    const position = (emp.positionTitle || emp.employmentInfo?.position || '').toLowerCase();
    return name.includes(query) || dept.includes(query) || position.includes(query);
  });

  const totalEmployees = employees.length;
  const fullyAssigned = employees.filter(emp => getSlotCount(emp) === 3 && !isAssignmentStale(emp)).length;
  const incomplete = totalEmployees - fullyAssigned;
  const staleAssignments = employees.filter(emp => isAssignmentStale(emp)).length;

  const dashboardStats = useMemo(() => {
    return {
      totalEmployees,
      fullyAssigned,
      incomplete,
      staleAssignments,
      completionRate: totalEmployees > 0 ? Math.round((fullyAssigned / totalEmployees) * 100) : 0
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
          { label: 'Complete', value: dashboardStats.fullyAssigned, subtitle: 'Fully Assigned' },
          { label: 'Incomplete', value: dashboardStats.incomplete, subtitle: 'Needs Assignment' },
          { label: 'Stale', value: dashboardStats.staleAssignments, subtitle: 'Needs Fix' },
          { label: 'Completion', value: `${dashboardStats.completionRate}%`, subtitle: 'Assignment Rate' },
        ].map((stat) => (
          <StatCard
            key={stat.label}
            title={stat.label}
            value={stat.value}
            subtitle={stat.subtitle}
            valueClassName={stat.label === 'Stale' ? 'text-danger-text' : stat.label === 'Complete' ? 'text-success-text' : 'text-brand-primary'}
            isLoading={loading}
          />
        ))}
      </div>

      {/* Filters */}
      <FiltersBar
        onReset={() => {
          setSearchQuery('');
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
                <div className="space-y-2">
                  {filteredEmployees.map((employee) => {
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
                          <p className={`text-[13px] font-medium truncate ${isSelected ? 'text-blue-700' : 'text-gray-900'}`}>
                            {getDisplayName(employee)}
                          </p>
                          <p className="text-[12px] text-gray-500 truncate">
                            {employee.department || employee.employmentInfo?.department || '—'} · {employee.positionTitle || employee.employmentInfo?.position || '—'}
                          </p>
                        </div>
                        <span className={`px-2 py-1 rounded-full text-[11px] font-medium border ${getSlotPillColor(employee)}`}>
                          {getSlotPillText(employee)}
                        </span>
                      </div>
                    );
                  })}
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
                          <p className="text-sm font-medium text-gray-900 truncate">{getDisplayName(employee)}</p>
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
                          <p className="text-sm font-medium text-gray-900 truncate">{getDisplayName(evaluator)}</p>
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
