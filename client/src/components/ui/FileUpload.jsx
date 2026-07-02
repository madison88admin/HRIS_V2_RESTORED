import React, { useRef } from 'react';
import LoadingSpinner from './LoadingSpinner';

const UploadIcon = () => (
  <svg className="w-8 h-8 text-gray-400" viewBox="0 0 24 24" fill="none">
    <path d="M12 16V8m0 0-3 3m3-3 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M20 16.5A4.5 4.5 0 0015.5 12H15a6 6 0 10-11.8 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const CheckCircleIcon = () => (
  <svg className="w-5 h-5 text-success-solid" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
  </svg>
);

export default function FileUpload({
  label,
  name,
  accept,
  onUpload,
  onRemove,
  status = 'idle',
  fileName,
  error,
}) {
  const inputRef = useRef(null);
  const inputId = `file-upload-${name || 'default'}`;

  const handleClick = () => {
    if (status === 'idle' || status === 'error') inputRef.current?.click();
  };

  const handleChange = (e) => {
    const file = e.target.files?.[0];
    if (file && onUpload) onUpload(file);
    e.target.value = '';
  };

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label className="block text-sm font-medium text-gray-700">{label}</label>
      )}

      {status === 'uploaded' ? (
        <div className="flex items-center gap-3 px-4 py-3 border border-success-border bg-success-bg rounded-lg">
          <CheckCircleIcon />
          <span className="flex-1 text-sm text-success-text truncate">{fileName}</span>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="text-gray-400 hover:text-danger-text text-xs font-medium"
            >
              Remove
            </button>
          )}
        </div>
      ) : status === 'uploading' ? (
        <div className="flex items-center gap-3 px-4 py-3 border border-gray-200 bg-gray-50 rounded-lg">
          <LoadingSpinner size="sm" />
          <span className="text-sm text-gray-500">Uploading…</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`flex flex-col items-center justify-center gap-2 px-4 py-6 border-2 border-dashed rounded-lg transition-colors cursor-pointer w-full text-center
            ${status === 'error'
              ? 'border-danger-border bg-danger-bg hover:bg-red-50'
              : 'border-gray-300 bg-white hover:border-brand-accent hover:bg-gray-50'
            }`}
        >
          <UploadIcon />
          <span className="text-sm text-gray-500">Drag & drop or click to upload</span>
          {accept && <span className="text-xs text-gray-400">{accept}</span>}
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        id={inputId}
        name={name}
        accept={accept}
        onChange={handleChange}
        className="hidden"
      />

      {error && <p className="text-xs text-danger-text mt-0.5">{error}</p>}
    </div>
  );
}
