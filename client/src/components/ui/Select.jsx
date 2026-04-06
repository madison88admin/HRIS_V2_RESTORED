import React from 'react';

export default function Select({
  label,
  name,
  value,
  onChange,
  options = [],
  error,
  helperText,
  placeholder,
  isRequired = false,
  isDisabled = false,
  id,
  className = '',
}) {
  const selectId = id || name;

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={selectId} className="block text-sm font-medium text-gray-700 mb-1">
          {label}
          {isRequired && <span className="text-danger-text ml-0.5">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          name={name}
          value={value}
          onChange={onChange}
          disabled={isDisabled}
          className={`appearance-none w-full h-9 px-3 pr-8 bg-white text-sm text-gray-700 border rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-brand-accent focus:border-brand-accent disabled:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400 ${error ? 'border-danger-border' : 'border-gray-200'} ${className}`}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
          <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" />
          </svg>
        </span>
      </div>
      {error && <p className="mt-1 text-xs text-danger-text">{error}</p>}
      {!error && helperText && <p className="mt-1 text-xs text-gray-400">{helperText}</p>}
    </div>
  );
}
