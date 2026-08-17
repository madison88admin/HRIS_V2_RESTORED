import React from 'react';
import Select from './Select';
import Button from './Button';
import LoadingSpinner from './LoadingSpinner';

export default function FiltersBar({
  filters = [],
  onChange,
  onReset,
  onRefresh,
  isLoading = false,
  children,
  rightContent,
  leftContent,
  className = '',
}) {
  return (
    <div className={`bg-white border border-gray-200 rounded-lg px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-3 ${className}`}>
      <div className="flex w-full flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
        {filters.map((f) => (
          <Select
            key={f.key}
            name={f.key}
            value={f.value}
            onChange={(e) => onChange && onChange(f.key, e.target.value)}
            options={f.options}
            placeholder={f.label}
          />
        ))}
        {children}
      </div>
      <div className="flex w-full flex-wrap items-center justify-end gap-3 sm:ml-auto sm:w-auto sm:flex-shrink-0">
        {isLoading ? <LoadingSpinner size="sm" /> : null}
        {leftContent ? <div className="flex items-center gap-2">{leftContent}</div> : null}
        {onRefresh ? (
          <Button variant="primary" size="sm" className="px-0 shadow-none text-white hover:text-white" onClick={onRefresh}>
            Refresh
          </Button>
        ) : null}
        {onReset ? (
          <Button variant="ghost" size="sm" className="px-0 shadow-none text-gray-500 hover:text-gray-700" onClick={onReset}>
            Reset
          </Button>
        ) : null}
        {rightContent ? <div className="flex items-center gap-2">{rightContent}</div> : null}
      </div>
    </div>
  );
}
