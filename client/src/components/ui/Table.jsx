import React from 'react';

function InboxIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="mx-auto mb-2 h-10 w-10 text-gray-300"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.5}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 9.75h16.5m-16.5 0A2.25 2.25 0 011.5 7.5V6a2.25 2.25 0 012.25-2.25h16.5A2.25 2.25 0 0122.5 6v1.5a2.25 2.25 0 01-2.25 2.25m-16.5 0v6.75A2.25 2.25 0 005.25 18.75h13.5A2.25 2.25 0 0021 16.5V9.75m-9 3.75h.008v.008H12v-.008z"
      />
    </svg>
  );
}

export default function Table({
  columns = [],
  data = [],
  isLoading = false,
  emptyMessage = 'No data found',
  striped = false,
  stickyHeader = false,
  onRowClick,
}) {
  const theadClass = [
    'border-b border-gray-200',
    stickyHeader ? 'sticky top-0 bg-white z-10' : 'bg-gray-50',
  ]
    .filter(Boolean)
    .join(' ');

  const getRowBg = (idx) => {
    if (striped) return idx % 2 === 0 ? 'bg-white' : 'bg-gray-50';
    return '';
  };

  return (
    <div className="overflow-x-auto bg-white border border-gray-200 rounded-lg overflow-hidden">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className={theadClass}>
            {columns.map((col) => (
              <th
                key={col.key}
                className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500"
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            Array.from({ length: 3 }).map((_, rowIdx) => (
              <tr key={rowIdx} className="border-b border-gray-100 last:border-b-0">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3">
                    <div className="animate-pulse bg-gray-100 h-4 rounded w-3/4" />
                  </td>
                ))}
              </tr>
            ))
          ) : data.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-4 py-10 text-center text-[13px] text-gray-400"
              >
                <InboxIcon />
                {emptyMessage}
              </td>
            </tr>
          ) : (
            data.map((row, idx) => (
              <tr
                key={idx}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={[
                  'border-b border-gray-100 transition-colors last:border-b-0',
                  getRowBg(idx),
                  onRowClick ? 'cursor-pointer hover:bg-blue-50/40' : 'hover:bg-gray-50',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3 text-[13px] text-gray-700">
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
