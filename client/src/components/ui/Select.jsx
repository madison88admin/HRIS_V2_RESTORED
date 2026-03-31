import React, { useId } from 'react';

export default function Select({
  label,
  error,
  isDisabled = false,
  isRequired = false,
  id,
  options = [],
  children,
  className = '',
  ...props
}) {
  const autoId = useId();
  const selectId = id || (label ? autoId : undefined);

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={selectId}
          className="text-xs font-semibold uppercase tracking-widest text-gray-700"
        >
          {label}
          {isRequired && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}

      <div className="relative">
        <select
          id={selectId}
          disabled={isDisabled}
          className={[
            'w-full h-9 px-3 py-2 pr-9 bg-white text-sm text-gray-700 border rounded-md',
            'appearance-none outline-none transition-colors',
            'focus:ring-2 focus:ring-offset-1',
            error
              ? 'border-red-400 focus:ring-red-400'
              : 'border-gray-200 focus:ring-brand-accent',
            isDisabled ? 'bg-gray-50 cursor-not-allowed' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        >
          {children
            ? children
            : options.map((opt) => {
                const value = typeof opt === 'string' ? opt : opt.value;
                const label = typeof opt === 'string' ? opt : opt.label;
                return (
                  <option key={value} value={value}>
                    {label}
                  </option>
                );
              })}
        </select>

        {/* Custom chevron-down icon */}
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              d="M6 9l6 6 6-6"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
        </span>
      </div>

      {error && (
        <p className="text-xs text-red-600 mt-1">{error}</p>
      )}
    </div>
  );
}
