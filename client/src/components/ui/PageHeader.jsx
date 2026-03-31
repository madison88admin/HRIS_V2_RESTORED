import React from 'react';

export default function PageHeader({
  title,
  subtitle,
  breadcrumb,
  tabs,
  activeTab,
  onTabChange,
  action,
}) {
  return (
    <div className="border-b border-gray-200 pb-4 mb-4">
      {/* Breadcrumb */}
      {breadcrumb && breadcrumb.length > 0 && (
        <nav className="flex items-center gap-1 mb-1.5">
          {breadcrumb.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && (
                <span className="text-xs text-gray-400 select-none">›</span>
              )}
              <span
                className={`text-xs ${
                  idx === breadcrumb.length - 1
                    ? 'text-gray-600'
                    : 'text-gray-400'
                }`}
              >
                {crumb}
              </span>
            </React.Fragment>
          ))}
        </nav>
      )}

      {/* Title row */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-brand-primary">{title}</h1>
          {subtitle && (
            <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>
          )}
        </div>
        {action && <div className="flex-shrink-0">{action}</div>}
      </div>

      {/* Tab bar */}
      {tabs && tabs.length > 0 && (
        <div className="flex items-center gap-1 mt-3">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => onTabChange?.(tab.value)}
              className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                activeTab === tab.value
                  ? 'bg-brand-accent text-white'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
