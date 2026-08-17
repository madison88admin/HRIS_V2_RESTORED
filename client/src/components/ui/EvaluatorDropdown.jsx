import React, { useState, useRef, useEffect } from 'react';
import { EMPLOYEE_FIELDS } from '../../utils/employeeFields.js';

export default function EvaluatorDropdown({
  value,
  onChange,
  evaluators = [],
  disabledIds = [],
  placeholder = 'Select an evaluator',
  label,
  isLoading = false,
  error,
  allowNone = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef(null);
  const dropdownRef = useRef(null);

  // Filter evaluators based on search query
  const filteredEvaluators = evaluators.filter((evaluator) => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    const fullName = EMPLOYEE_FIELDS.fullName(evaluator).toLowerCase();
    const position = (evaluator.positionTitle || '').toLowerCase();
    const department = EMPLOYEE_FIELDS.department(evaluator).toLowerCase();
    return fullName.includes(query) || position.includes(query) || department.includes(query);
  });

  // Add "None" option if allowed (always shown regardless of search)
  const noneOption = allowNone ? [{ _id: 'none', fullName: 'None', positionTitle: 'No evaluator assigned' }] : [];
  const optionsWithNone = [...noneOption, ...filteredEvaluators];

  // Find selected evaluator
  const selectedEvaluator = evaluators.find((e) => e._id === value);

  // Format evaluator display text
  const formatEvaluatorLabel = (evaluator) => {
    if (evaluator._id === 'none') {
      return 'None';
    }
    const fullName = EMPLOYEE_FIELDS.fullName(evaluator) || 'Unknown';
    const position = evaluator.positionTitle || 'N/A';
    return `${fullName} — ${position}`;
  };

  // Show search input when the evaluator pool is large (> 50). Based on the
  // RAW pool size, not the filtered list, so the input does not unmount the
  // moment typing narrows the visible results below 50.
  const showSearch = evaluators.length + (allowNone ? 1 : 0) > 50;

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Determine tooltip text for disabled items
  const getDisabledTooltip = (evaluatorId) => {
    if (disabledIds.includes(evaluatorId)) {
      return 'Already assigned';
    }
    return null;
  };

  return (
    <div className="flex flex-col gap-1" ref={containerRef}>
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-1">
          {label}
        </label>
      )}
      <div className="relative">
        {/* Trigger button */}
        <button
          onClick={() => setIsOpen(!isOpen)}
          disabled={isLoading}
          className={`w-full h-9 px-3 text-sm text-left text-gray-700 border rounded-md transition-colors appearance-none focus:outline-none focus:ring-2 focus:ring-brand-accent focus:border-brand-accent flex items-center justify-between ${
            error ? 'border-danger-border' : 'border-gray-200'
          } ${isLoading ? 'bg-gray-50 cursor-not-allowed' : 'bg-white hover:border-gray-300'}`}
        >
          <span className={selectedEvaluator ? 'text-gray-700' : 'text-gray-400'}>
            {isLoading ? 'Loading...' : selectedEvaluator ? formatEvaluatorLabel(selectedEvaluator) : placeholder}
          </span>
          <svg
            className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" />
          </svg>
        </button>

        {/* Dropdown menu */}
        {isOpen && (
          <div
            ref={dropdownRef}
            className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg"
          >
            {/* Search input - shown when list > 50 */}
            {showSearch && (
              <div className="border-b border-gray-200 p-2">
                <input
                  type="text"
                  id="evaluator-search"
                  name="evaluatorSearch"
                  placeholder="Search by name or department..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 px-2 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-accent focus:border-brand-accent"
                  autoComplete="off"
                  autoFocus
                />
              </div>
            )}

            {/* Empty state */}
            {optionsWithNone.length === 0 ? (
              <div className="p-3 text-sm text-gray-500">
                No eligible evaluators found. Contact HR to update staff records.
              </div>
            ) : (
              <ul className="max-h-64 overflow-y-auto">
                {[...optionsWithNone].sort((a, b) => {
                  if (a._id === 'none') return -1;
                  if (b._id === 'none') return 1;
                  const nameA = EMPLOYEE_FIELDS.fullName(a) || '';
                  const nameB = EMPLOYEE_FIELDS.fullName(b) || '';
                  return nameA.localeCompare(nameB);
                }).map((evaluator) => {
                  const isDisabled = evaluator._id !== 'none' && disabledIds.includes(evaluator._id);
                  const tooltip = getDisabledTooltip(evaluator._id);
                  const isSelected = value === evaluator._id;

                  return (
                    <li
                      key={evaluator._id}
                      title={tooltip || ''}
                      className={`relative px-3 py-2 cursor-pointer transition-colors ${
                        isDisabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-brand-accent hover:bg-opacity-10'
                      } ${isSelected ? 'bg-brand-accent bg-opacity-10' : ''}`}
                      onClick={() => {
                        if (!isDisabled) {
                          onChange(evaluator._id);
                          setIsOpen(false);
                          setSearchQuery('');
                        }
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <p
                            className={`text-sm font-medium ${
                              isDisabled ? 'text-gray-400' : 'text-gray-700'
                            }`}
                          >
                            {formatEvaluatorLabel(evaluator)}
                          </p>
                        </div>
                        {isSelected && (
                          <svg
                            className="w-4 h-4 ml-2 text-brand-accent flex-shrink-0"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                          >
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" />
                          </svg>
                        )}
                      </div>
                      {tooltip && (
                        <p className="text-xs text-gray-400 mt-0.5">{tooltip}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-danger-text">{error}</p>}
    </div>
  );
}
