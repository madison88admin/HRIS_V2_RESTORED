import React from 'react';

const variantClasses = {
  default:  'bg-white border border-gray-200 shadow-card rounded-lg',
  flat:     'bg-white border border-gray-200 rounded-lg',
  elevated: 'bg-white shadow-modal rounded-lg',
};

const paddingClasses = {
  none: 'p-0',
  sm:   'p-3',
  md:   'p-4',
  lg:   'p-6',
};

export default function Card({
  children,
  variant = 'default',
  padding = 'md',
  onClick,
  className = '',
}) {
  const interactive = onClick
    ? 'cursor-pointer hover:shadow-dropdown hover:border-brand-accent transition-all'
    : '';

  return (
    <div
      className={`${variantClasses[variant]} ${paddingClasses[padding]} ${interactive} ${className}`.trim()}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
