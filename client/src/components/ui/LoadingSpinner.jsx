import React from 'react';

const sizeClasses = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-8 w-8',
  lg: 'h-12 w-12',
};

export default function LoadingSpinner({ size = 'md', isFullPage = false, label }) {
  const spinner = (
    <svg
      className={`animate-spin text-brand-accent ${sizeClasses[size] || sizeClasses.md}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-label={label || 'Loading'}
      role="status"
    >
      <circle
        className="opacity-20"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        className="opacity-80"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  );

  if (isFullPage) {
    return (
      <div className="flex items-center justify-center w-full h-full min-h-[200px]">
        {spinner}
        {label && <span className="ml-2 text-sm text-gray-500">{label}</span>}
      </div>
    );
  }

  return spinner;
}
