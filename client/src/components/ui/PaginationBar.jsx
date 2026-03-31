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

/**
 * Supports two prop interfaces:
 *
 * Legacy (existing callers):
 *   pagination={{ page, limit, total, totalPages, hasPrevPage, hasNextPage }}
 *   onPageChange(page)
 *
 * Flat (new callers):
 *   page, totalPages, totalRecords, pageSize, onPage
 */
export default function PaginationBar({
  // Legacy interface
  pagination,
  onPageChange,
  compact = false,
  // Flat interface
  page: flatPage,
  totalPages: flatTotalPages,
  totalRecords,
  pageSize,
  onPage,
}) {
  // Resolve unified values from whichever interface is used
  const page = pagination ? pagination.page : flatPage ?? 1;
  const totalPages = pagination
    ? pagination.totalPages
    : flatTotalPages ?? 1;
  const total = pagination
    ? pagination.total
    : totalRecords ?? 0;
  const limit = pagination
    ? pagination.limit
    : pageSize ?? 10;
  const hasPrev = pagination
    ? pagination.hasPrevPage
    : page > 1;
  const hasNext = pagination
    ? pagination.hasNextPage
    : page < totalPages;
  const handlePage = onPageChange ?? onPage ?? (() => {});

  if (!pagination && flatPage === undefined) return null;

  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  return (
    <div className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-4 py-3">
      {/* Left: record range */}
      <span className="text-sm text-gray-500">
        Showing{' '}
        <span className="font-medium text-gray-700">{start}</span>
        {' – '}
        <span className="font-medium text-gray-700">{end}</span>
        {' of '}
        <span className="font-medium text-gray-700">{total}</span>
        {' records'}
      </span>

      {/* Center + Right */}
      <div className="flex items-center gap-2">
        {/* Page number buttons — hidden when totalPages === 1 */}
        {totalPages > 1 && (
          compact ? (
            <span className="text-sm text-gray-500">{page} / {totalPages}</span>
          ) : (
            getDisplayPages(page, totalPages).map((p, idx) =>
              p === '...' ? (
                <span key={`ellipsis-${idx}`} className="text-xs text-gray-400 px-1">
                  ...
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => handlePage(p)}
                  className={`h-[26px] w-[26px] rounded-md text-xs border transition-colors ${
                    page === p
                      ? 'bg-brand-accent text-white border-brand-accent'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {p}
                </button>
              )
            )
          )
        )}

        <Button
          variant="secondary"
          size="sm"
          isDisabled={!hasPrev}
          onClick={() => handlePage(Math.max(1, page - 1))}
        >
          Prev
        </Button>

        <Button
          variant="secondary"
          size="sm"
          isDisabled={!hasNext}
          onClick={() => handlePage(Math.min(totalPages, page + 1))}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
