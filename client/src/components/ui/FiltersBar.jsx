import React from 'react';
import Button from './Button';

function SearchIcon() {
  return (
    <svg
      className="w-4 h-4 text-gray-400"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"
      />
    </svg>
  );
}

export default function FiltersBar({
  search,
  onSearch,
  filters,
  children,
  onReset,
  count = 0,
  className = '',
}) {
  // `filters` prop takes precedence; fall back to `children` for backward compat
  const filtersSlot = filters ?? children;

  return (
    <div
      className={`flex items-center gap-3 flex-wrap bg-white border border-gray-200 rounded-lg px-4 py-3 ${className}`}
    >
      {/* Filters label + optional count badge */}
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-widest text-gray-500">
          Filters
        </span>
        {count > 0 && (
          <span className="bg-brand-accent text-white text-[10px] rounded-full px-1.5 py-0.5 font-semibold leading-none">
            {count}
          </span>
        )}
      </div>

      {/* Vertical divider */}
      <div className="w-px h-4 bg-gray-200 flex-shrink-0" />

      {/* Search input */}
      {onSearch !== undefined && (
        <div className="relative flex items-center">
          <span className="absolute left-2.5 pointer-events-none">
            <SearchIcon />
          </span>
          <input
            type="search"
            value={search ?? ''}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search…"
            className="h-8 pl-8 pr-3 text-sm border border-gray-200 rounded-md bg-white text-gray-700 outline-none focus:ring-2 focus:ring-brand-accent focus:ring-offset-1 transition-colors"
          />
        </div>
      )}

      {/* Filters slot */}
      {filtersSlot}

      {/* Reset button */}
      {onReset && (
        <Button
          variant={count > 0 ? 'outline' : 'secondary'}
          size="sm"
          onClick={onReset}
          className={
            count > 0
              ? 'border-amber-400 text-amber-600 hover:bg-amber-50'
              : ''
          }
        >
          Reset
        </Button>
      )}
    </div>
  );
}
