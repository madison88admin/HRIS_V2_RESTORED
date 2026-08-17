import React, { useEffect } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Button, LoadingSpinner } from '../../components/ui';

const AssignSlotsView = ({
  filteredEmployees,
  loading,
  selectedEmployee,
  assignment,
  evaluators,
  saving,
  savedConfirmation,
  isDrawerOpen,
  groupBy,
  sortOrder,
  onSelectEmployee,
  onCloseDrawer,
  onSlotChange,
  onClearSlot,
  onSave,
  getSlotCount,
  isAssignmentStale,
  getEvaluatorById,
  getDisplayName,
  getAvatarColor,
  getAvatarInitials,
}) => {
  useEffect(() => {
    if (!isDrawerOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const handleEscape = (event) => {
      if (event.key === 'Escape' && !saving) onCloseDrawer();
    };

    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isDrawerOpen, onCloseDrawer, saving]);

  const groupedEmployees = filteredEmployees.reduce((groups, employee) => {
    const groupLabel = groupBy === 'firstName'
      ? (getDisplayName(employee).trim().charAt(0).toUpperCase() || '#')
      : employee.department || employee.employmentInfo?.department || 'No Department';
    if (!groups[groupLabel]) groups[groupLabel] = [];
    groups[groupLabel].push(employee);
    return groups;
  }, {});

  const sortedGroups = Object.keys(groupedEmployees).sort((a, b) => {
    const comparison = a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    return groupBy === 'firstName' && sortOrder === 'desc' ? -comparison : comparison;
  });

  const renderStatus = (employee) => {
    const slotCount = getSlotCount(employee);

    if (isAssignmentStale(employee)) {
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-semibold text-warning-text">
          <span className="h-2 w-2 rounded-full bg-warning-solid" />
          Needs fix
        </span>
      );
    }

    if (slotCount === 0) {
      return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-semibold text-gray-600">
          <span className="h-2 w-2 rounded-full bg-gray-400" />
          Needs assignment
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-semibold text-success-text">
        <span className="h-2 w-2 rounded-full bg-success-solid" />
        Has evaluators
      </span>
    );
  };

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Employees</h3>
            <p className="text-[11px] text-gray-500">{filteredEmployees.length} matching employees</p>
          </div>
          <p className="hidden text-[11px] text-gray-500 sm:block">Select Manage to update evaluator slots</p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <LoadingSpinner />
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm font-medium text-gray-700">No employees found</p>
            <p className="mt-1 text-xs text-gray-500">Try changing the search or filters.</p>
          </div>
        ) : (
          <>
            <table className="hidden w-full table-fixed text-sm md:table">
              <thead className="bg-gray-50">
                <tr>
                  <th className="w-[36%] px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Employee</th>
                  <th className="w-[25%] px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Role</th>
                  <th className="w-[13%] px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Evaluators</th>
                  <th className="w-[16%] px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">Status</th>
                  <th className="w-[10%] px-4 py-2"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              {sortedGroups.map((groupLabel) => (
                <tbody key={groupLabel} className="border-t border-gray-200">
                  <tr className="bg-gray-50/70">
                    <td colSpan={5} className="px-4 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className={`${groupBy === 'firstName' ? 'text-sm' : 'text-[10px] uppercase tracking-wide'} font-semibold text-gray-600`}>{groupLabel}</span>
                        <span className="text-[10px] text-gray-400">
                          {groupedEmployees[groupLabel].length} employee{groupedEmployees[groupLabel].length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </td>
                  </tr>
                  {groupedEmployees[groupLabel].map((employee) => (
                    <tr
                      key={employee._id}
                      tabIndex={0}
                      onClick={() => onSelectEmployee(employee)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelectEmployee(employee);
                        }
                      }}
                      className="cursor-pointer border-t border-gray-100 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-accent"
                    >
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarColor(getDisplayName(employee))}`}>
                            {getAvatarInitials(employee)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-gray-900">{getDisplayName(employee)}</span>
                            {groupBy === 'firstName' && (
                              <span className="block truncate text-[11px] text-gray-500">
                                {employee.department || employee.employmentInfo?.department || 'No Department'}
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        <span className="block truncate">{employee.positionTitle || employee.employmentInfo?.position || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-gray-700">{getSlotCount(employee)} of 3</td>
                      <td className="px-4 py-3">{renderStatus(employee)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelectEmployee(employee);
                          }}
                        >
                          Manage
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>

            <div className="divide-y divide-gray-200 md:hidden">
              {sortedGroups.map((groupLabel) => (
                <section key={groupLabel}>
                  <div className="flex items-center justify-between bg-gray-50 px-4 py-2">
                    <span className={`${groupBy === 'firstName' ? 'text-sm' : 'text-[10px] uppercase tracking-wide'} font-semibold text-gray-600`}>{groupLabel}</span>
                    <span className="text-[10px] text-gray-400">{groupedEmployees[groupLabel].length}</span>
                  </div>
                  <div className="divide-y divide-gray-100">
                    {groupedEmployees[groupLabel].map((employee) => (
                      <div
                        key={employee._id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectEmployee(employee)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onSelectEmployee(employee);
                          }
                        }}
                        className="cursor-pointer p-4 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-accent"
                      >
                        <div className="flex items-start gap-3">
                          <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${getAvatarColor(getDisplayName(employee))}`}>
                            {getAvatarInitials(employee)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-gray-900">{getDisplayName(employee)}</p>
                            <p className="truncate text-xs text-gray-500">
                              {groupBy === 'firstName' && `${employee.department || employee.employmentInfo?.department || 'No Department'} · `}
                              {employee.positionTitle || employee.employmentInfo?.position || '—'}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                              <span className="text-xs font-medium text-gray-700">{getSlotCount(employee)} of 3 evaluators</span>
                              {renderStatus(employee)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex justify-end">
                          <Button
                            size="sm"
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectEmployee(employee);
                            }}
                          >
                            Manage
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>

      {isDrawerOpen && selectedEmployee && (
        <div
          className="fixed inset-0 z-[70] flex justify-end bg-black/40"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) onCloseDrawer();
          }}
        >
          <aside
            className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="assignment-drawer-title"
          >
            <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
              <div>
                <h2 id="assignment-drawer-title" className="text-base font-semibold text-gray-900">Manage evaluator slots</h2>
                <p className="mt-0.5 text-xs text-gray-500">Changes apply only after saving.</p>
              </div>
              <button
                type="button"
                aria-label="Close assignment editor"
                onClick={onCloseDrawer}
                disabled={saving}
                className="rounded-md p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-4">
                <span className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold ${getAvatarColor(getDisplayName(selectedEmployee))}`}>
                  {getAvatarInitials(selectedEmployee)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-gray-900">{getDisplayName(selectedEmployee)}</p>
                  <p className="truncate text-xs text-gray-500">
                    {selectedEmployee.positionTitle || selectedEmployee.employmentInfo?.position || '—'} · {selectedEmployee.department || selectedEmployee.employmentInfo?.department || '—'}
                  </p>
                </div>
                <span className="whitespace-nowrap text-xs font-semibold text-gray-600">
                  {Object.values(assignment).filter(Boolean).length} of 3
                </span>
              </div>

              <div className="divide-y divide-gray-100 px-5">
                {[
                  { slot: 'slot1', number: 1, label: 'Primary evaluator', description: 'Direct supervisor · required' },
                  { slot: 'slot2', number: 2, label: 'Secondary evaluator', description: 'Department manager' },
                  { slot: 'slot3', number: 3, label: 'Additional evaluator', description: 'HR or cross-functional lead · optional' },
                ].map(({ slot, number, label, description }) => {
                  const selectedEvaluatorId = assignment[slot];
                  const selectedEvaluator = getEvaluatorById(selectedEvaluatorId);
                  const isStale = selectedEvaluator && !selectedEvaluator.isActive;

                  return (
                    <div key={slot} className="py-5">
                      <div className="mb-2 flex items-start gap-3">
                        <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-gray-100 text-xs font-semibold text-gray-600">{number}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-semibold text-gray-900">{label}</p>
                            {selectedEvaluatorId && (
                              <button type="button" onClick={() => onClearSlot(slot)} className="text-xs font-medium text-gray-500 hover:text-gray-800">Clear</button>
                            )}
                          </div>
                          <p className="text-xs text-gray-500">{description}</p>
                        </div>
                      </div>
                      <select
                        value={selectedEvaluatorId || ''}
                        onChange={(event) => onSlotChange(slot, event.target.value || null)}
                        className={`h-9 w-full rounded-md border px-3 text-sm text-gray-700 focus:outline-none focus:ring-2 ${
                          isStale
                            ? 'border-warning-border bg-warning-bg focus:ring-warning-solid'
                            : 'border-gray-200 bg-white focus:ring-brand-accent'
                        }`}
                      >
                        <option value="">Select evaluator...</option>
                        {evaluators.map((evaluator) => (
                          <option key={evaluator._id} value={evaluator._id}>
                            {getDisplayName(evaluator)} · {evaluator.positionTitle || evaluator.employmentInfo?.position || '—'}
                            {!evaluator.isActive ? ' (inactive)' : ''}
                          </option>
                        ))}
                      </select>
                      {isStale && (
                        <div className="mt-2 flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg p-2 text-xs text-danger-text">
                          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                          <span>This evaluator is inactive. Replace them before creating a performance evaluation.</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 px-5 py-4">
              <span className={`text-xs ${savedConfirmation ? 'font-semibold text-success-text' : 'text-gray-500'}`}>
                {savedConfirmation ? 'Assignment saved ✓' : 'Changes apply after saving'}
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={onCloseDrawer} isDisabled={saving}>Cancel</Button>
                <Button onClick={onSave} isLoading={saving} isDisabled={saving}>Save assignment</Button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

export default AssignSlotsView;
