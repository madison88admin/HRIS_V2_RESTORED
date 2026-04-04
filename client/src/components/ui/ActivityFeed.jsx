import React from 'react';

const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || '?';
};

const timeAgo = (dateStr) => {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

const SkeletonRow = () => (
  <div className="flex gap-3 py-3 animate-pulse">
    <div className="w-8 h-8 rounded-full bg-gray-200 flex-shrink-0 mt-0.5" />
    <div className="flex-1 space-y-2">
      <div className="h-3 bg-gray-200 rounded w-3/4" />
      <div className="h-3 bg-gray-200 rounded w-1/3" />
    </div>
  </div>
);

export default function ActivityFeed({
  events = [],
  isLoading = false,
  emptyMessage = 'No activity yet.',
}) {
  if (isLoading) {
    return (
      <div className="divide-y divide-gray-100">
        {Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)}
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center gap-2">
        <svg className="w-8 h-8 text-gray-300" viewBox="0 0 24 24" fill="none">
          <path d="M12 8v4l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <p className="text-sm text-gray-400">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Vertical connector line */}
      <div className="absolute left-4 top-4 bottom-4 w-px bg-gray-200" aria-hidden="true" />

      <div className="space-y-0">
        {events.map((event, idx) => (
          <div key={event.id ?? idx} className="flex gap-3 py-3 relative">
            {/* Avatar */}
            <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 z-10 border-2 border-white text-[11px] font-bold"
              style={{ background: 'rgba(24,95,165,0.12)', color: '#185FA5' }}>
              {getInitials(event.actor)}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0 pt-0.5">
              <p className="text-sm text-gray-700 leading-snug">
                <span className="font-medium text-gray-900">{event.actor}</span>
                {' '}{event.action}
                {event.entity && (
                  <> <span className="font-medium text-brand-accent">{event.entity}</span></>
                )}
                {event.entityType && (
                  <span className="text-gray-400 text-xs ml-1">({event.entityType})</span>
                )}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">{timeAgo(event.timestamp)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
