import React from 'react';
import Button from './Button';

export default function FiltersBar({
  children,
  onReset,
  resetLabel = 'Reset',
  rightContent = null,
  className = '',
}) {
  return (
    <div className={`bg-white border border-gray-200 rounded-lg px-4 py-3 flex items-center gap-3 flex-wrap ${className}`}>
      <span className="text-[11px] font-semibold uppercase tracking-widest text-gray-500">Filters</span>
      {children}
      {onReset ? (
        <Button variant="secondary" size="sm" onClick={onReset} className="whitespace-nowrap">
          {resetLabel}
        </Button>
      ) : null}
      {rightContent ? <div className="ml-auto flex items-center gap-2">{rightContent}</div> : null}
    </div>
  );
}
