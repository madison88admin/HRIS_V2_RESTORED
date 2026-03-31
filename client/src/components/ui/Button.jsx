import React from 'react';

function SpinnerIcon() {
  return (
    <svg
      className="animate-spin"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      {/* Track circle */}
      <circle
        cx="8"
        cy="8"
        r="6"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      {/* Animated arc */}
      <circle
        cx="8"
        cy="8"
        r="6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="37.7"
        strokeDashoffset="28"
      />
    </svg>
  );
}

export default function Button({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  size = 'md',
  isDisabled = false,
  isLoading = false,
  className = '',
  ...props
}) {
  const variants = {
    primary:   'bg-brand-accent text-white border border-brand-accent hover:bg-brand-accent-dark',
    secondary: 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50',
    danger:    'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100',
    ghost:     'bg-transparent text-gray-500 border border-transparent hover:bg-gray-50',
    outline:   'bg-transparent text-brand-accent border border-brand-accent hover:bg-brand-accent/5',
  };

  const sizes = {
    sm: 'h-7 px-3 text-xs font-semibold',
    md: 'h-[34px] px-4 text-sm font-semibold',
    lg: 'h-10 px-6 text-base font-semibold',
  };

  const disabledClasses = isDisabled
    ? 'opacity-50 cursor-not-allowed pointer-events-none'
    : '';

  return (
    <button
      type={type}
      onClick={isLoading ? undefined : onClick}
      disabled={isDisabled || isLoading}
      className={`
        ${variants[variant] ?? variants.primary}
        ${sizes[size] ?? sizes.md}
        rounded-lg transition-all active:scale-[0.98]
        inline-flex items-center gap-2 leading-none
        ${disabledClasses}
        ${className}
      `.trim()}
      {...props}
    >
      {isLoading ? <SpinnerIcon /> : null}
      {children}
    </button>
  );
}
