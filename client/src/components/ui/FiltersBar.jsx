import React from 'react';
import Select from './Select';
import Button from './Button';

export default function FiltersBar({
  filters = [],
  onChange,
  onReset,
  children,
  rightContent,
  className = '',
}) {
  return (
    <div className={`bg-white border border-gray-200 rounded-lg px-4 py-3 flex flex-wrap items-center gap-3 ${className}`}>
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
      {onReset && (
        <Button variant="ghost" size="sm" className="px-0 shadow-none text-gray-500 hover:text-gray-700" onClick={onReset}>
          Reset
        </Button>
      )}
      {rightContent && (
        <div className="ml-auto flex items-center gap-2">{rightContent}</div>
      )}
    </div>
  );
}
