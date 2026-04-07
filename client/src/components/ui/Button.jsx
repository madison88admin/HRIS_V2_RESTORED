import React from 'react';

const Spinner = () => (
  <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"/>
  </svg>
);

const variants = {
  primary:   'bg-brand-accent text-white border border-brand-accent hover:bg-brand-primary active:scale-[0.98]',
  ghost:     'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 active:scale-[0.98]',
  secondary: 'bg-gray-100 text-gray-700 border border-gray-300 hover:bg-gray-200 active:scale-[0.98]',
  'danger-outline': 'bg-red-50 text-red-600 border border-red-300 hover:bg-red-100 active:scale-[0.98]',
  danger:    'bg-red-600 text-white border border-red-600 hover:bg-red-700 active:scale-[0.98]',
  'action-blue': 'bg-blue-50 text-blue-700 border border-blue-300 hover:bg-blue-100 active:scale-[0.98]',
  'action-amber': 'bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 active:scale-[0.98]',
  'action-orange': 'bg-orange-50 text-orange-700 border border-orange-300 hover:bg-orange-100 active:scale-[0.98]',
  pdf: 'bg-red-600 text-white border border-red-600 hover:bg-red-700 active:scale-[0.98]',
};

const sizes = {
  sm: 'h-7 px-3 text-xs font-semibold rounded-md',
  md: 'h-9 px-4 text-sm font-semibold rounded-md',
  lg: 'h-10 px-6 text-base font-semibold rounded-lg',
};

export default function Button({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  size = 'md',
  isDisabled = false,
  isLoading = false,
  leftIcon = null,
  rightIcon = null,
  className = '',
  ...props
}) {
  const handleClick = (e) => {
    if (isLoading || isDisabled) return;
    onClick?.(e);
  };

  return (
    <button
      type={type}
      onClick={handleClick}
      disabled={isDisabled || isLoading}
      aria-disabled={isDisabled ? 'true' : undefined}
      aria-busy={isLoading ? 'true' : undefined}
      className={[
        variants[variant] ?? variants.primary,
        sizes[size] ?? sizes.md,
        'inline-flex items-center justify-center gap-2 leading-none whitespace-nowrap transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-1',
        'shadow-sm',
        (isDisabled || isLoading) ? 'cursor-not-allowed opacity-50 shadow-none' : '',
        className,
      ].join(' ')}
      {...props}
    >
      {isLoading ? <Spinner /> : leftIcon}
      {children}
      {!isLoading && rightIcon}
    </button>
  );
}
