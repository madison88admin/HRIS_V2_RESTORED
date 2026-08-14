import React, { useEffect, useState, useMemo } from 'react';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { Modal, LoadingSpinner, Button, PageHeader, Input, StatCard, FiltersBar, Select } from '../../components/ui';
import Toast from '../../components/ui/Toast';
import AssignSlotsView from './AssignSlotsView';
import { getPositionLevelForEmployee, resolveLeadershipKPI } from '../../utils/positionUtils';
import { Search, Plus, AlertCircle, ChevronRight } from 'lucide-react';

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
  const [showAssignmentDrawer, setShowAssignmentDrawer] = useState(false);
  const [assignment, setAssignment] = useState({ slot1: null, slot2: null, slot3: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [evaluatorCountFilter, setEvaluatorCountFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');
  const [assignmentGroupBy, setAssignmentGroupBy] = useState('department');
  const [toast, setToast] = useState(null);
  const [showAddEvaluatorModal, setShowAddEvaluatorModal] = useState(false);
  const [addEvaluatorSearch, setAddEvaluatorSearch] = useState('');
  const [addEvaluatorDepartment, setAddEvaluatorDepartment] = useState('');
  const [removeEvaluatorTarget, setRemoveEvaluatorTarget] = useState(null);
  const [removalResult, setRemovalResult] = useState(null);
  const [showRemovalResult, setShowRemovalResult] = useState(false);
  const [removingEvaluator, setRemovingEvaluator] = useState(false);
  const [savedConfirmation, setSavedConfirmation] = useState(false);
  const [activeTab, setActiveTab] = useState('assign');
  const [leadershipPreview, setLeadershipPreview] = useState(null); // { evaluator, proposed }
  const [savingLeadership, setSavingLeadership] = useState(false);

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
    setShowAssignmentDrawer(true);
    fetchAssignment(employee._id);
    setSavedConfirmation(false);
  };

  const handleJumpToEmployee = (employee) => {
    // Close the Remove / result dialog and open this employee in the Assign Slots editor
    setRemoveEvaluatorTarget(null);
    setShowRemovalResult(false);
    setActiveTab('assign');
    setSearchQuery('');
    setDepartmentFilter('');
    setEvaluatorCountFilter('');
    setStatusFilter('all');
    handleSelectEmployee(employee);
  };

  const handleViewNeedsFix = () => {
    // Close the result dialog and show every affected employee under "Needs fix"
    setShowRemovalResult(false);
    setActiveTab('assign');
    setSearchQuery('');
    setDepartmentFilter('');
    setEvaluatorCountFilter('');
    setStatusFilter('stale');
    setSelectedEmployee(null);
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
    const targetEvaluator = removeEvaluatorTarget;
    try {
      setRemovingEvaluator(true);
      // Capture who loses this evaluator as their primary BEFORE the server nulls slots
      const affected = employees.filter(
        (employee) => employee.evaluatorAssignment?.slot1 === evaluatorId
      );
      await api.delete(`/evaluators/${evaluatorId}`);
      setRemoveEvaluatorTarget(null);
      await fetchData();
      // The post-removal result modal doubles as the success confirmation
      setRemovalResult({ evaluator: targetEvaluator, affected });
      setShowRemovalResult(true);
    } catch (error) {
      console.error('Error removing evaluator:', error);
      setToast({ message: 'Failed to remove evaluator', type: 'error' });
    } finally {
      setRemovingEvaluator(false);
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
    // Fully unassigned employees belong under "Needs assignment", not "Needs fix"
    if (assignedIds.length === 0) return false;
    // Primary evaluator (slot1) missing while other slots are filled blocks PE
    // creation (evaluator1Id is required), so it must surface as "Needs fix".
    if (!empAssignment.slot1) return true;
    return assignedIds.some(id => {
      const evaluator = evaluators.find(e => e._id === id);
      return !evaluator || !evaluator.isActive;
    });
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
  const assigned = employees.filter(emp => getSlotCount(emp) > 0 && !isAssignmentStale(emp)).length;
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

  // ---- Leadership KPI helpers ----
  const resolveLeadership = (ev) => resolveLeadershipKPI(ev);

  const needsLeadershipDecision = (ev) => {
    // Only unpinned evaluators can need a decision; pinned ones are decided.
    if (ev.isLeadershipRole != null) return false;
    const pos = (ev.positionTitle || ev.employmentInfo?.position || '').toLowerCase();
    const leadershipKeywords = ['supervisor', 'manager', 'vice president', 'director', 'chief', 'president', 'head', 'lead', 'executive'];
    return !leadershipKeywords.some(kw => pos.includes(kw));
  };

  const openLeadershipPreview = (evaluator, value) => {
    setLeadershipPreview({ evaluator, proposed: value === 'auto' ? null : value === 'on' });
  };

  const getLeadershipSettingValue = (evaluator) => (
    evaluator.isLeadershipRole == null ? 'auto' : evaluator.isLeadershipRole ? 'on' : 'off'
  );

  const handleApproveLeadership = async () => {
    if (!leadershipPreview) return;
    const { evaluator, proposed } = leadershipPreview;
    try {
      setSavingLeadership(true);
      await api.patch(`/evaluators/${evaluator._id}/leadership`, { isLeadershipRole: proposed });
      setToast({ message: 'Leadership KPI preference saved for new evaluations', type: 'success' });
      setLeadershipPreview(null);
      await fetchData();
    } catch (error) {
      console.error('Error updating leadership setting:', error);
      setToast({ message: 'Failed to update leadership setting', type: 'error' });
    } finally {
      setSavingLeadership(false);
    }
  };

  const nonEvaluatorEmployees = employees.filter(emp => 
    emp.isActive && 
    !emp.terminatedAt && 
    !evaluators.some(ev => ev._id === emp._id)
  );

  const filteredNonEvaluators = nonEvaluatorEmployees.filter(emp => {
    const query = addEvaluatorSearch.toLowerCase();
    const name = getDisplayName(emp).toLowerCase();
    const dept = (emp.department || emp.employmentInfo?.department || '').toLowerCase();
    const matchesSearch = name.includes(query) || dept.includes(query);
    const matchesDepartment = !addEvaluatorDepartment || dept === addEvaluatorDepartment.toLowerCase();
    return matchesSearch && matchesDepartment;
  });

  const filteredEvaluators = evaluators.filter(emp => {
    const query = searchQuery.toLowerCase();
    const name = getDisplayName(emp).toLowerCase();
    const dept = (emp.department || emp.employmentInfo?.department || '').toLowerCase();
    const matchesSearch = name.includes(query) || dept.includes(query);
    const matchesDepartment = !departmentFilter || dept === departmentFilter.toLowerCase();
    return matchesSearch && matchesDepartment;
  });

  const managerialEvaluatorCount = evaluators.filter((evaluator) => (
    getPositionLevelForEmployee(
      evaluator,
      evaluator.positionTitle || evaluator.employmentInfo?.position
    ) === 'Managerial'
  )).length;
  const activeEvaluatorCount = evaluators.filter((evaluator) => evaluator.isActive !== false).length;
  const rankAndFileEvaluatorCount = evaluators.length - managerialEvaluatorCount;

  return (
    <div className="w-full px-4 py-5 sm:px-6 flex flex-col gap-4">
      <PageHeader
        title="Evaluator Assignments"
        subtitle="Manage evaluator slot assignments for employees"
        action={
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => {
              setAddEvaluatorSearch('');
              setAddEvaluatorDepartment('');
              setShowAddEvaluatorModal(true);
            }}
          >
            Add evaluator
          </Button>
        }
      />

      <div className="flex items-center gap-1 border-b border-gray-200" role="tablist" aria-label="Evaluator assignment views">
        {[
          { value: 'assign', label: 'Assign Slots', count: dashboardStats.totalEmployees },
          { value: 'pool', label: 'Evaluator Pool', count: evaluators.length },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`relative flex items-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === tab.value
                ? 'text-brand-accent after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-brand-accent'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
            <span className={`rounded-full px-2 py-0.5 text-[10px] ${activeTab === tab.value ? 'bg-info-bg text-info-text' : 'bg-gray-100 text-gray-500'}`}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(activeTab === 'assign' ? [
          { label: 'Employees', value: dashboardStats.totalEmployees, subtitle: 'Total employees' },
          { label: 'Assigned', value: dashboardStats.assigned, subtitle: `${dashboardStats.assignmentRate}% assignment rate` },
          { label: 'Needs Assignment', value: dashboardStats.unassigned, subtitle: 'No evaluators' },
          { label: 'Needs Fix', value: dashboardStats.staleAssignments, subtitle: 'Missing primary or inactive evaluator' },
        ] : [
          { label: 'Active Evaluators', value: activeEvaluatorCount, subtitle: 'In evaluator pool' },
          { label: 'Managerial', value: managerialEvaluatorCount, subtitle: 'Leadership roles' },
          { label: 'Rank & File', value: rankAndFileEvaluatorCount, subtitle: 'Individual contributors' },
          { label: 'Eligible Employees', value: nonEvaluatorEmployees.length, subtitle: 'Available to add' },
        ]).map((stat) => (
          <StatCard
            key={stat.label}
            title={stat.label}
            value={stat.value}
            subtitle={stat.subtitle}
            valueClassName={stat.label === 'Needs Fix' ? 'text-warning-text' : 'text-brand-primary'}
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
          setAssignmentGroupBy('department');
        }}
        onRefresh={fetchData}
        isLoading={loading}
      >
        <Input
          name="evaluatorSearch"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={activeTab === 'assign' ? 'Search employee, role, or department' : 'Search evaluator or department'}
          prefix={<Search className="h-4 w-4" />}
          className="w-full sm:w-72"
        />

        {activeTab === 'assign' && (
          <>
          <div className="flex flex-wrap gap-1">
            {[
              { value: 'all', label: 'All' },
              { value: 'unassigned', label: 'Needs assignment' },
              { value: 'stale', label: 'Needs fix' },
              { value: 'assigned', label: 'Has evaluators' },
            ].map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setStatusFilter(filter.value)}
                className={`h-8 rounded-md border px-3 text-xs font-semibold transition-colors ${
                  statusFilter === filter.value
                    ? 'border-info-border bg-info-bg text-info-text'
                    : 'border-transparent bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>

        <Select
            name="departmentFilter"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            options={[{ value: '', label: 'All departments' }, ...departments.map((dept) => ({ value: dept, label: dept }))]}
            className="min-w-40"
          />

        <Select
            name="assignmentGrouping"
            value={assignmentGroupBy === 'department' ? 'department' : `name-${sortOrder}`}
            onChange={(e) => {
              if (e.target.value === 'department') {
                setAssignmentGroupBy('department');
                setSortBy('name');
                setSortOrder('asc');
                return;
              }
              setAssignmentGroupBy('firstName');
              setSortBy('name');
              setSortOrder(e.target.value === 'name-desc' ? 'desc' : 'asc');
            }}
            options={[
              { value: 'department', label: 'Group by department' },
              { value: 'name-asc', label: 'First name groups: A–Z' },
              { value: 'name-desc', label: 'First name groups: Z–A' },
            ]}
            className="min-w-52"
          />

          </>
        )}

        {activeTab === 'pool' && (
          <Select
            name="poolDepartmentFilter"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            options={[{ value: '', label: 'All departments' }, ...departments.map((dept) => ({ value: dept, label: dept }))]}
            className="min-w-40"
          />
        )}
      </FiltersBar>

      {activeTab === 'assign' ? (
        <AssignSlotsView
          filteredEmployees={filteredEmployees}
          loading={loading}
          selectedEmployee={selectedEmployee}
          assignment={assignment}
          evaluators={evaluators}
          saving={saving}
          savedConfirmation={savedConfirmation}
          isDrawerOpen={showAssignmentDrawer}
          groupBy={assignmentGroupBy}
          sortOrder={sortOrder}
          onSelectEmployee={handleSelectEmployee}
          onCloseDrawer={() => setShowAssignmentDrawer(false)}
          onSlotChange={handleSlotChange}
          onClearSlot={handleClearSlot}
          onSave={handleSave}
          getSlotCount={getSlotCount}
          isAssignmentStale={isAssignmentStale}
          getEvaluatorById={getEvaluatorById}
          getDisplayName={getDisplayName}
          getAvatarColor={getAvatarColor}
          getAvatarInitials={getAvatarInitials}
        />
      ) : (
        <>
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-gray-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-gray-900">Evaluator Pool</h3>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                  {filteredEvaluators.length}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-gray-500">Manage evaluators and Leadership KPI preferences in one place</p>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner />
            </div>
          ) : filteredEvaluators.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-gray-700">No evaluators found</p>
              <p className="mt-1 text-xs text-gray-500">Try changing the search or department filter.</p>
            </div>
          ) : (
            <>
              <table className="hidden w-full table-fixed text-sm md:table">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="w-[38%] px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Evaluator</th>
                    <th className="w-[18%] px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Role</th>
                    <th className="w-[24%] px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Leadership KPI</th>
                    <th className="w-[20%] px-4 py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredEvaluators.map((evaluator) => {
                    const currentSetting = getLeadershipSettingValue(evaluator);
                    const resolved = resolveLeadership(evaluator);
                    const role = getPositionLevelForEmployee(
                      evaluator,
                      evaluator.positionTitle || evaluator.employmentInfo?.position
                    );
                    return (
                      <tr
                        key={evaluator._id}
                        tabIndex={0}
                        onClick={() => openLeadershipPreview(evaluator, currentSetting)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openLeadershipPreview(evaluator, currentSetting);
                          }
                        }}
                        className={`cursor-pointer transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-accent ${needsLeadershipDecision(evaluator) ? 'bg-amber-50/50' : ''}`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarColor(getDisplayName(evaluator))}`}>
                              {getAvatarInitials(evaluator)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-medium text-gray-900">{getDisplayName(evaluator)}</span>
                                {needsLeadershipDecision(evaluator) && (
                                  <span className="whitespace-nowrap rounded-full bg-warning-bg px-2 py-0.5 text-[10px] font-medium text-warning-text">Needs review</span>
                                )}
                              </div>
                              <span className="block truncate text-[11px] text-gray-500">
                                {evaluator.positionTitle || evaluator.employmentInfo?.position || '—'} · {evaluator.department || evaluator.employmentInfo?.department || '—'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${role === 'Managerial' ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-600'}`}>
                            {role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-2 text-xs font-semibold ${resolved ? 'text-success-text' : 'text-danger-text'}`}>
                            <span className={`h-2 w-2 rounded-full ${resolved ? 'bg-success-solid' : 'bg-danger-solid'}`} />
                            {resolved ? 'Included' : 'Not included'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              onClick={(event) => {
                                event.stopPropagation();
                                openLeadershipPreview(evaluator, currentSetting);
                              }}
                            >
                              Review
                            </Button>
                            <Button
                              size="sm"
                              variant="danger-outline"
                              onClick={(event) => {
                                event.stopPropagation();
                                setRemoveEvaluatorTarget(evaluator);
                              }}
                            >
                              Remove
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="divide-y divide-gray-100 md:hidden">
                {filteredEvaluators.map((evaluator) => {
                  const currentSetting = getLeadershipSettingValue(evaluator);
                  const resolved = resolveLeadership(evaluator);
                  const role = getPositionLevelForEmployee(
                    evaluator,
                    evaluator.positionTitle || evaluator.employmentInfo?.position
                  );
                  return (
                    <div
                      key={evaluator._id}
                      className={needsLeadershipDecision(evaluator) ? 'bg-amber-50/50 p-4' : 'p-4'}
                    >
                      <button
                        type="button"
                        className="flex w-full items-start gap-3 text-left"
                        onClick={() => openLeadershipPreview(evaluator, currentSetting)}
                      >
                        <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarColor(getDisplayName(evaluator))}`}>
                          {getAvatarInitials(evaluator)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-gray-900">{getDisplayName(evaluator)}</span>
                          <span className="block truncate text-xs text-gray-500">{evaluator.positionTitle || evaluator.employmentInfo?.position || '—'}</span>
                          <span className="mt-2 flex flex-wrap items-center gap-2">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${role === 'Managerial' ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-600'}`}>{role}</span>
                            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${resolved ? 'text-success-text' : 'text-danger-text'}`}>
                              <span className={`h-2 w-2 rounded-full ${resolved ? 'bg-success-solid' : 'bg-danger-solid'}`} />
                              Leadership KPI {resolved ? 'included' : 'not included'}
                            </span>
                          </span>
                        </span>
                      </button>
                      <div className="mt-3 flex justify-end gap-2">
                        <Button size="sm" onClick={() => openLeadershipPreview(evaluator, currentSetting)}>Review</Button>
                        <Button size="sm" variant="danger-outline" onClick={() => setRemoveEvaluatorTarget(evaluator)}>Remove</Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        </>
      )}

      <Modal
        isOpen={showAddEvaluatorModal}
        onClose={() => setShowAddEvaluatorModal(false)}
        title="Add Evaluator"
        size="xl"
        footer={
          <Button variant="secondary" onClick={() => setShowAddEvaluatorModal(false)}>
            Close
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Select an active employee to add to the evaluator pool.</p>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
            <Input
              name="addEvaluatorSearch"
              value={addEvaluatorSearch}
              onChange={(event) => setAddEvaluatorSearch(event.target.value)}
              placeholder="Search employee or department"
              prefix={<Search className="h-4 w-4" />}
            />
            <Select
              name="addEvaluatorDepartment"
              value={addEvaluatorDepartment}
              onChange={(event) => setAddEvaluatorDepartment(event.target.value)}
              options={[{ value: '', label: 'All departments' }, ...departments.map((dept) => ({ value: dept, label: dept }))]}
            />
          </div>

          <div className="overflow-hidden rounded-lg border border-gray-200">
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-4 py-2">
              <span className="text-xs font-semibold text-gray-700">Eligible employees</span>
              <span className="text-xs text-gray-500">{filteredNonEvaluators.length} available</span>
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              {loading ? (
                <div className="flex justify-center py-10"><LoadingSpinner /></div>
              ) : filteredNonEvaluators.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-gray-700">No eligible employees found</p>
                  <p className="mt-1 text-xs text-gray-500">Try another search or department.</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {filteredNonEvaluators.map((employee) => (
                    <div key={employee._id} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                      <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarColor(getDisplayName(employee))}`}>
                        {getAvatarInitials(employee)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-900">{getDisplayName(employee)}</p>
                        <p className="truncate text-xs text-gray-500">
                          {employee.positionTitle || employee.employmentInfo?.position || '—'} · {employee.department || employee.employmentInfo?.department || '—'}
                        </p>
                      </div>
                      <Button size="sm" onClick={() => handleAddEvaluator(employee._id)}>Add</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>


      {/* Leadership KPI preview modal */}
      <Modal
        isOpen={!!leadershipPreview}
        onClose={() => setLeadershipPreview(null)}
        title="Review Leadership KPI"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setLeadershipPreview(null)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleApproveLeadership}
              isLoading={savingLeadership}
              isDisabled={leadershipPreview?.proposed === (leadershipPreview?.evaluator?.isLeadershipRole ?? null)}
            >
              Save change
            </Button>
          </>
        }
      >
        {leadershipPreview && (() => {
          const { evaluator, proposed } = leadershipPreview;
          const afterRes = proposed != null ? proposed : true;
          return (
            <div className="space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium ${getAvatarColor(getDisplayName(evaluator))}`}>
                  {getAvatarInitials(evaluator)}
                </div>
                <div>
                  <p className="font-semibold text-gray-900">{getDisplayName(evaluator)}</p>
                  <p className="text-xs text-gray-500">{evaluator.positionTitle || evaluator.employmentInfo?.position || '—'} · {evaluator.department || evaluator.employmentInfo?.department || '—'}</p>
                </div>
              </div>

              <div>
                <label htmlFor="leadership-setting-review" className="mb-1 block text-xs font-semibold text-gray-700">
                  Leadership KPI in new evaluations
                </label>
                <select
                  id="leadership-setting-review"
                  value={proposed == null ? 'auto' : proposed ? 'on' : 'off'}
                  onChange={(event) => {
                    const value = event.target.value;
                    setLeadershipPreview((current) => ({
                      ...current,
                      proposed: value === 'auto' ? null : value === 'on',
                    }));
                  }}
                  className="h-9 w-full rounded-md border border-gray-200 bg-white px-3 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-accent"
                >
                  <option value="auto">Use default (include Leadership KPI)</option>
                  <option value="on">Include Leadership KPI</option>
                  <option value="off">Do not include Leadership KPI</option>
                </select>
                {proposed === (evaluator.isLeadershipRole ?? null) && (
                  <p className="mt-1 text-[11px] text-gray-500">No change has been made.</p>
                )}
              </div>

              <div className="rounded-lg border border-info-border bg-info-bg p-3">
                <div className="flex items-start gap-2.5">
                  <span className={`mt-1 h-2 w-2 flex-shrink-0 rounded-full ${afterRes ? 'bg-success-solid' : 'bg-danger-solid'}`} />
                  <div>
                    <p className="text-sm font-semibold text-gray-900">New performance evaluations</p>
                    <p className="mt-0.5 text-xs text-gray-600">
                      Leadership KPI will {afterRes ? 'be included.' : 'not be included.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 text-xs text-gray-500">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <p>Existing evaluations stay the same.</p>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        isOpen={!!removeEvaluatorTarget}
        onClose={() => setRemoveEvaluatorTarget(null)}
        title="Remove evaluator"
        size="md"
        closing={removingEvaluator}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setRemoveEvaluatorTarget(null)}
              isDisabled={removingEvaluator}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => handleRemoveEvaluatorFromPool(removeEvaluatorTarget?._id)}
              isLoading={removingEvaluator}
            >
              Remove evaluator
            </Button>
          </>
        }
      >
        {removeEvaluatorTarget && (() => {
          const targetId = removeEvaluatorTarget._id;
          const primaryAffected = employees.filter(
            (employee) => employee.evaluatorAssignment?.slot1 === targetId
          );
          const secondaryAffectedCount = employees.filter((employee) => {
            const employeeAssignment = employee.evaluatorAssignment || {};
            return (
              (employeeAssignment.slot2 === targetId || employeeAssignment.slot3 === targetId) &&
              employeeAssignment.slot1 !== targetId
            );
          }).length;
          const totalAffected = primaryAffected.length + secondaryAffectedCount;

          return (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold ${getAvatarColor(getDisplayName(removeEvaluatorTarget))}`}>
                  {getAvatarInitials(removeEvaluatorTarget)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">
                    {getDisplayName(removeEvaluatorTarget)}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {removeEvaluatorTarget.positionTitle || removeEvaluatorTarget.employmentInfo?.position || '—'} · {removeEvaluatorTarget.department || removeEvaluatorTarget.employmentInfo?.department || '—'}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-danger-border bg-danger-bg px-3 py-3">
                <p className="text-sm font-semibold text-danger-text">
                  {totalAffected === 0
                    ? 'No employee assignments will be affected.'
                    : `${totalAffected} employee assignment${totalAffected === 1 ? '' : 's'} will need attention.`}
                </p>
                <p className="mt-1 text-xs leading-5 text-gray-600">
                  This person will be removed from the evaluator pool and from future employee assignments.
                </p>
              </div>

              {secondaryAffectedCount > 0 && (
                <p className="text-xs text-gray-600">
                  {secondaryAffectedCount} employee{secondaryAffectedCount === 1 ? '' : 's'} will also lose this person as a secondary evaluator.
                </p>
              )}

              <div className="flex items-start gap-2 border-t border-gray-100 pt-3 text-xs leading-5 text-gray-500">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <p>
                  Existing evaluations stay the same. Their Leadership KPI preference returns to the default, and they can be added again later.
                </p>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Post-removal result modal — reassign happens here, after deletion */}
      <Modal
        isOpen={showRemovalResult}
        onClose={() => setShowRemovalResult(false)}
        title="Evaluator removed"
        size="md"
        footer={
          <Button variant="primary" onClick={() => setShowRemovalResult(false)}>
            Done
          </Button>
        }
      >
        {removalResult && (() => {
          const { evaluator, affected } = removalResult;
          const visibleAffected = affected.slice(0, 3);
          return (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold ${getAvatarColor(getDisplayName(evaluator))}`}>
                  {getAvatarInitials(evaluator)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">
                    {getDisplayName(evaluator)}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {evaluator.positionTitle || evaluator.employmentInfo?.position || '—'} · {evaluator.department || evaluator.employmentInfo?.department || '—'}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-success-border bg-success-bg px-3 py-3">
                <p className="text-sm font-semibold text-success-text">
                  {affected.length === 0
                    ? 'Removed from the evaluator pool.'
                    : `Removed. ${affected.length} employee${affected.length === 1 ? '' : 's'} lost their primary evaluator.`}
                </p>
                <p className="mt-1 text-xs leading-5 text-gray-600">
                  Their Leadership KPI preference returned to Auto, and existing evaluations are unaffected.
                </p>
              </div>

              {affected.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Reassign a new primary evaluator
                  </p>
                  <div className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200">
                    {visibleAffected.map((employee) => (
                      <button
                        key={employee._id}
                        type="button"
                        onClick={() => handleJumpToEmployee(employee)}
                        title={`Open ${getDisplayName(employee)} in Assign Slots to reassign their primary evaluator`}
                        className="group flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-info-bg"
                      >
                        <span className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${getAvatarColor(getDisplayName(employee))}`}>
                          {getAvatarInitials(employee)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-gray-800 group-hover:text-blue-700">{getDisplayName(employee)}</p>
                          <p className="truncate text-[11px] text-gray-500">
                            {employee.positionTitle || employee.employmentInfo?.position || '—'}
                          </p>
                        </div>
                        <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-brand-accent">
                          Reassign
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    ))}
                    {affected.length > visibleAffected.length && (
                      <button
                        type="button"
                        onClick={handleViewNeedsFix}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-semibold text-brand-accent transition-colors hover:bg-info-bg"
                      >
                        View all {affected.length} in Needs fix
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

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
