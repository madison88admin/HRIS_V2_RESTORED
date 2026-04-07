import React from 'react';

export default function Input({
  label,
  name,
  type = 'text',
  value,
  onChange,
  error,
  helperText,
  placeholder,
  prefix = null,
  suffix = null,
  isRequired = false,
  isDisabled = false,
  id,
  className = '',
}) {
  const inputId = id || name;

  const fieldBase = 'w-full h-9 bg-white text-sm text-gray-700 border rounded-md transition-colors';
  const fieldFocus = 'focus:outline-none focus:ring-2 focus:ring-brand-accent focus:border-brand-accent';
  const fieldError = 'border-danger-border focus:ring-danger-border focus:border-danger-border';
  const fieldNormal = 'border-gray-200';
  const fieldDisabled = 'disabled:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400';

  const paddingClass = prefix ? 'pl-9' : 'px-3';
  const paddingRight = suffix ? 'pr-9' : '';

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-gray-700 mb-1">
          {label}
          {isRequired && <span className="text-danger-text ml-0.5">*</span>}
        </label>
      )}
      <div className="relative flex items-center">
        {prefix && (
          <span className="absolute left-3 text-gray-400 pointer-events-none">{prefix}</span>
        )}
        <input
          id={inputId}
          name={name}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={isDisabled}
          className={`${fieldBase} ${fieldFocus} ${error ? fieldError : fieldNormal} ${fieldDisabled} ${paddingClass} ${paddingRight} ${className}`}
        />
        {suffix && (
          <span className="absolute right-3 text-gray-400 pointer-events-none">{suffix}</span>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-danger-text">{error}</p>}
      {!error && helperText && <p className="mt-1 text-xs text-gray-400">{helperText}</p>}
    </div>
  );
}
