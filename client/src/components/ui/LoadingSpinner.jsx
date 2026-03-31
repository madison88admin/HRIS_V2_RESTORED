import React from 'react';

const SIZE_CLASSES = {
  xs: 'w-4 h-4',   // 16px
  sm: 'w-5 h-5',   // 20px
  md: 'w-8 h-8',   // 32px
  lg: 'w-12 h-12', // 48px
};

// Circumference for r=45: 2π×45 ≈ 282.7
const CIRCUMFERENCE = 282.7;
const DASH_OFFSET = CIRCUMFERENCE * 0.75; // 75% hidden → 25% arc visible

function SpinnerSVG({ size = 'md' }) {
  const sizeClass = SIZE_CLASSES[size] ?? SIZE_CLASSES.md;

  return (
    <svg
      className={`${sizeClass} origin-center`}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
    >
      {/* Track */}
      <circle
        cx="50"
        cy="50"
        r="45"
        strokeWidth="8"
        stroke="currentColor"
        className="text-gray-200"
      />
      {/* Arc */}
      <circle
        cx="50"
        cy="50"
        r="45"
        strokeWidth="8"
        stroke="currentColor"
        strokeLinecap="round"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={DASH_OFFSET}
        className="text-brand-accent animate-spin origin-center"
        style={{ transformOrigin: '50px 50px' }}
      />
    </svg>
  );
}

export default function LoadingSpinner({
  size = 'md',
  isFullPage = false,
  label,
}) {
  const content = (
    <div className="flex flex-col items-center">
      <SpinnerSVG size={size} />
      {label && (
        <p className="text-sm text-gray-500 mt-2">{label}</p>
      )}
    </div>
  );

  if (isFullPage) {
    return (
      <div className="fixed inset-0 bg-white/80 flex items-center justify-center z-50">
        {content}
      </div>
    );
  }

  return content;
}
