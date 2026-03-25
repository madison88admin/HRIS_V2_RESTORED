import React from 'react';
import Button from './Button';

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

export default function PaginationBar({ pagination, onPageChange, compact = false }) {
  if (!pagination) return null;

  const start = ((pagination.page - 1) * pagination.limit) + 1;
  const end = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-4 py-3">
      <span className="text-[12px] text-gray-500">
        Showing <span className="font-medium text-gray-700">{start}</span> - <span className="font-medium text-gray-700">{end}</span> of <span className="font-medium text-gray-700">{pagination.total}</span> records
      </span>

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          isDisabled={!pagination.hasPrevPage}
          onClick={() => onPageChange(Math.max(1, pagination.page - 1))}
        >
          Prev
        </Button>

        {compact ? (
          <span className="text-[12px] text-gray-500">{pagination.page} / {pagination.totalPages}</span>
        ) : (
          getDisplayPages(pagination.page, pagination.totalPages).map((p, idx) =>
            p === '...' ? (
              <span key={`ellipsis-${idx}`} className="text-[12px] text-gray-400 px-1">...</span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`h-[26px] w-[26px] rounded-md text-[11px] border transition-colors ${
                  pagination.page === p
                    ? 'bg-[#185FA5] text-white border-[#185FA5]'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {p}
              </button>
            )
          )
        )}

        <Button
          variant="secondary"
          size="sm"
          isDisabled={!pagination.hasNextPage}
          onClick={() => onPageChange(Math.min(pagination.totalPages, pagination.page + 1))}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
