import React from 'react';
import Card from './Card';

export default function StatCard({
  title,
  value,
  subtitle,
  valueClassName = 'text-brand-primary',
  className = '',
  isLoading = false,
  ...props
}) {
  if (isLoading) {
    return (
      <Card elevation="sm" className={`bg-white border border-gray-200 rounded-lg p-4 ${className}`} {...props}>
        <div className="h-4 bg-gray-100 rounded animate-pulse w-20 mb-2"></div>
        <div className="h-8 bg-gray-100 rounded animate-pulse w-12 mb-1"></div>
        <div className="h-3 bg-gray-100 rounded animate-pulse w-24"></div>
      </Card>
    );
  }

  return (
    <Card elevation="sm" className={`bg-white border border-gray-200 rounded-lg p-4 ${className}`} {...props}>
      <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">{title}</div>
      <div className={`text-2xl font-bold ${valueClassName}`}>{value}</div>
      {subtitle ? <div className="text-[11px] text-gray-500 mt-2">{subtitle}</div> : null}
    </Card>
  );
}
