import React from 'react';
import Card from './Card';

export default function StatCard({
  title,
  value,
  subtitle,
  valueClassName = 'text-brand-primary',
  className = '',
  ...props
}) {
  return (
    <Card elevation="sm" className={`bg-white border border-gray-200 rounded-lg p-4 ${className}`} {...props}>
      <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">{title}</div>
      <div className={`text-2xl font-bold ${valueClassName}`}>{value}</div>
      {subtitle ? <div className="text-[11px] text-gray-500 mt-2">{subtitle}</div> : null}
    </Card>
  );
}
