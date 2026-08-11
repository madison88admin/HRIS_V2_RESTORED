import React from 'react';

const Line = ({ className = '' }) => (
  <div className={`rounded bg-gray-200 ${className}`} />
);

export default function EvaluationDetailSkeleton() {
  return (
    <div
      className="h-full min-h-0 overflow-hidden animate-pulse space-y-5"
      role="status"
      aria-live="polite"
      aria-label="Loading performance evaluation details"
    >
      <span className="sr-only">Loading performance evaluation details…</span>

      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <Line className="h-4 w-48" />
            <Line className="h-3 w-72 max-w-full" />
          </div>
          <Line className="h-7 w-28" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div key={item} className="rounded-lg border border-gray-200 bg-white p-4 space-y-3">
            <Line className="h-3 w-20" />
            <Line className="h-6 w-28" />
            <Line className="h-3 w-36 max-w-full" />
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="bg-brand-primary/90 px-5 py-4 space-y-2">
          <Line className="h-4 w-44 bg-white/40" />
          <Line className="h-3 w-64 max-w-full bg-white/25" />
        </div>
        <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2">
          {[0, 1].map((column) => (
            <div key={column} className="space-y-4">
              <Line className="h-3 w-32" />
              <Line className="h-10 w-24" />
              <Line className="h-12 w-full" />
              <Line className="h-24 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
