import React from 'react';

export default function Table({
  columns = [],
  data = [],
  isLoading = false,
  emptyMessage = 'No data found',
  onRowClick,
  striped = false,
  stickyHeader = false,
}) {
  const rowBase = 'transition-colors';
  const rowClickable = onRowClick ? 'cursor-pointer hover:bg-gray-50' : 'hover:bg-gray-50';

  return (
    <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-full">
          <thead className={stickyHeader ? 'sticky top-0 z-10' : ''}>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 bg-gray-50"
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <tr key={i}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3">
                      <div className="h-4 bg-gray-100 rounded animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={columns.length}>
                  <div className="text-center py-12 text-sm text-gray-400">{emptyMessage}</div>
                </td>
              </tr>
            ) : (
              data.map((row, idx) => {
                const isOdd = idx % 2 !== 0;
                const stripedClass = striped && isOdd ? 'bg-gray-50/50' : '';
                return (
                  <tr
                    key={idx}
                    className={[rowBase, rowClickable, stripedClass].filter(Boolean).join(' ')}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {columns.map((col) => (
                      <td key={col.key} className="px-4 py-3 text-sm text-gray-700 border-t border-gray-100">
                        {col.render ? col.render(row) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
