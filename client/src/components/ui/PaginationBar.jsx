import React from 'react';
import Button from './Button';
import Select from './Select';

const PAGE_SIZE_OPTIONS = [
  { value: 10, label: '10 / page' },
  { value: 25, label: '25 / page' },
  { value: 50, label: '50 / page' },
];

const getDisplayPages = (page, totalPages) => {
  if (!totalPages || totalPages < 1) return [];
  return Array.from({ length: totalPages }, (_, i) => i + 1)
    .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
    .reduce((acc, p, idx, arr) => {
      if (idx > 0 && p - arr[idx - 1] > 1) acc.push('...');
      acc.push(p);
      return acc;
    }, []);
};

export default function PaginationBar({
  pagination,
  onPageChange,
  onPageSizeChange,
  compact = false,
}) {
  if (!pagination) return null;

  const total = Math.max(0, pagination.total || 0);
  const limit = Math.max(1, pagination.limit || 1);
  const page = Math.max(1, pagination.page || 1);
  const totalPages = Math.max(1, pagination.totalPages || 1);
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = total === 0 ? 0 : Math.min(page * limit, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-lg px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="text-sm text-gray-500">
          Showing{' '}
          <span className="font-medium text-gray-700">{start}</span>
          {' – '}
          <span className="font-medium text-gray-700">{end}</span>
          {' of '}
          <span className="font-medium text-gray-700">{total}</span>
        </span>
        {onPageSizeChange && (
          <Select
            name="pageSize"
            value={limit}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            options={PAGE_SIZE_OPTIONS}
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-500">
          Page {page} of {totalPages}
        </span>

        <Button
          variant="secondary"
          size="sm"
          isDisabled={!pagination.hasPrevPage || !onPageChange}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          Prev
        </Button>

        {!compact &&
          getDisplayPages(page, totalPages).map((p, idx) =>
            p === '...' ? (
              <span key={`ellipsis-${idx}`} className="text-xs text-gray-400 px-1">
                ...
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`h-[26px] w-[26px] rounded-md text-xs border transition-colors ${
                  page === p
                    ? 'bg-brand-accent text-white border-brand-accent'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {p}
              </button>
            )
          )}

        <Button
          variant="secondary"
          size="sm"
          isDisabled={!pagination.hasNextPage || !onPageChange}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
