import React from 'react';

const elevations = {
  flat: 'shadow-none border border-gray-200',
  sm:   'shadow-card border border-gray-200',
  md:   'shadow-md border border-gray-200',
};

const paddings = {
  none: 'p-0',
  sm:   'p-3',
  md:   'p-4',
  lg:   'p-6',
};

export default function Card({
  children,
  elevation = 'sm',
  padding = 'md',
  onClick,
  className = '',
}) {
  // Allow callers to supply a custom background (e.g. bg-brand-primary)
  // without inheriting the default white background utility.
  const hasBackgroundOverride = /(^|\s)bg-[^\s]+/.test(className);
  const base = `${hasBackgroundOverride ? '' : 'bg-white '}rounded-lg`.trim();
  const elevationClass = elevations[elevation] ?? elevations.sm;
  const paddingClass = paddings[padding] ?? paddings.md;

  const interactiveClasses = onClick
    ? 'cursor-pointer hover:shadow-md transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-1'
    : '';

  const classes = [base, elevationClass, paddingClass, interactiveClasses, className]
    .filter(Boolean)
    .join(' ');

  if (onClick) {
    return (
      <div
        className={classes}
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick(e);
          }
        }}
      >
        {children}
      </div>
    );
  }

  return (
    <div className={classes}>
      {children}
    </div>
  );
}
