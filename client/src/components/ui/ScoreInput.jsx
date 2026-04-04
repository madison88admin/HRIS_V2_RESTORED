import React from 'react';

export default function ScoreInput({
  label,
  name,
  value = 0,
  onChange,
  maxScore = 100,
  passThreshold,
  isDisabled = false,
}) {
  const numValue = Number(value) || 0;
  const isPassing = passThreshold != null && numValue >= passThreshold;
  const filledPct = Math.min((numValue / maxScore) * 100, 100);
  const thresholdPct = passThreshold != null ? Math.min((passThreshold / maxScore) * 100, 100) : null;

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label htmlFor={name} className="block text-sm font-medium text-gray-700">
          {label}
        </label>
      )}

      <input
        id={name}
        name={name}
        type="number"
        min={0}
        max={maxScore}
        value={value}
        onChange={onChange}
        disabled={isDisabled}
        className="w-full h-9 px-3 border border-gray-200 rounded-md text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-brand-accent focus:border-brand-accent disabled:bg-gray-50 disabled:cursor-not-allowed"
      />

      {/* Progress bar */}
      <div className="relative h-2 bg-gray-100 rounded-full overflow-visible">
        <div
          className="h-full bg-brand-accent rounded-full transition-all"
          style={{ width: `${filledPct}%` }}
        />
        {thresholdPct != null && (
          <div
            className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 rounded-full"
            style={{
              left: `${thresholdPct}%`,
              background: isPassing ? '#16a34a' : '#d97706',
            }}
          />
        )}
      </div>

      <div className="flex items-center justify-between">
        {passThreshold != null && (
          <span className="text-xs text-gray-500">Pass threshold: {passThreshold}</span>
        )}
        {passThreshold != null && (
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
            isPassing
              ? 'bg-success-bg text-success-text'
              : 'bg-warning-bg text-warning-text'
          }`}>
            {isPassing ? 'PASS' : 'BELOW THRESHOLD'}
          </span>
        )}
      </div>
    </div>
  );
}
