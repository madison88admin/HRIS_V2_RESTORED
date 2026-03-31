import React, { useId } from 'react';

export default function Input({
  label,
  error,
  prefix,
  isDisabled = false,
  id,
  isRequired = false,
  className = '',
  ...props
}) {
  const autoId = useId();
  const inputId = id || (label ? autoId : undefined);

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold uppercase tracking-widest text-gray-700"
        >
          {label}
          {isRequired && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}

      <div className={prefix ? 'relative' : undefined}>
        {prefix && (
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400 pointer-events-none">
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          disabled={isDisabled}
          className={[
            'w-full h-9 px-3 py-2 bg-white text-sm text-gray-700 border rounded-md',
            'outline-none transition-colors',
            'focus:ring-2 focus:ring-offset-1',
            error
              ? 'border-red-400 focus:ring-red-400'
              : 'border-gray-200 focus:ring-brand-accent',
            isDisabled ? 'bg-gray-50 cursor-not-allowed' : '',
            prefix ? 'pl-9' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />
      </div>

      {error && (
        <p className="text-xs text-red-600 mt-1">{error}</p>
      )}
    </div>
  );
}
