import React from 'react';
import { Link } from 'react-router-dom';

export default function PageHeader({ title, subtitle, action = null, breadcrumb = null, compact = false }) {
  return (
    <div className={compact ? 'mb-1 pb-2 border-b border-gray-100' : 'mb-1 pb-4 border-b border-gray-100'}>
      {breadcrumb && (
        <nav className="flex items-center gap-1 text-xs text-gray-400 mb-1">
          {breadcrumb.map((crumb, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span>/</span>}
              {crumb.href
                ? <Link to={crumb.href} className="hover:text-brand-accent">{crumb.label}</Link>
                : <span className="text-gray-600">{crumb.label}</span>}
            </React.Fragment>
          ))}
        </nav>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className={compact ? 'text-xl font-bold text-brand-primary' : 'text-2xl font-bold text-brand-primary'}>{title}</h1>
          {subtitle && <p className={compact ? 'text-sm text-gray-500 mt-0.5' : 'text-sm text-gray-500 mt-1'}>{subtitle}</p>}
        </div>
        {action && <div className="flex items-center gap-2">{action}</div>}
      </div>
    </div>
  );
}
