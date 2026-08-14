import React from 'react';

const CheckIcon = () => (
  <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
    <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const XIcon = () => (
  <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
    <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const STATUS = {
  completed: {
    circle: 'bg-brand-accent border-brand-accent text-white',
    label:  'text-brand-accent font-medium',
    icon:   <CheckIcon />,
  },
  current: {
    circle: 'bg-white border-brand-accent text-brand-accent',
    label:  'text-brand-primary font-semibold',
    icon:   null,
  },
  upcoming: {
    circle: 'bg-white border-gray-300 text-gray-400',
    label:  'text-gray-400',
    icon:   null,
  },
  error: {
    circle: 'bg-danger-bg border-danger-border text-danger-text',
    label:  'text-danger-text font-medium',
    icon:   <XIcon />,
  },
};

export default function StepperProgress({ steps = [], orientation = 'horizontal', dense = false }) {
  const isH = orientation === 'horizontal';
  const currentIndex = Math.max(
    0,
    steps.findIndex((step) => step.status === 'current') >= 0
      ? steps.findIndex((step) => step.status === 'current')
      : steps.reduce((lastCompleted, step, index) => step.status === 'completed' ? index : lastCompleted, 0)
  );
  const currentStep = steps[currentIndex];
  const progress = steps.length ? Math.round(((currentIndex + 1) / steps.length) * 100) : 0;

  if (isH) {
    return (
      <div className="w-full">
        <div className={`xl:hidden rounded-lg border border-blue-100 bg-blue-50/70 ${dense ? 'px-3 py-2' : 'px-3 py-3'}`} aria-label={`Step ${currentIndex + 1} of ${steps.length}: ${currentStep?.label || 'Evaluation progress'}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-600">Current stage</p>
              <p className="mt-0.5 truncate text-sm font-semibold text-brand-primary">{currentStep?.label || 'Evaluation progress'}</p>
            </div>
            <span className="flex-shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-accent border border-blue-100">
              {steps.length ? `${currentIndex + 1} of ${steps.length}` : '—'}
            </span>
          </div>
          <div className={`${dense ? 'mt-2' : 'mt-3'} h-1.5 overflow-hidden rounded-full bg-blue-100`} role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}>
            <div className="h-full rounded-full bg-brand-accent transition-all" style={{ width: `${progress}%` }} />
          </div>
          {steps[currentIndex + 1] ? (
            <p className="mt-2 text-[11px] text-gray-500">Next: {steps[currentIndex + 1].label}</p>
          ) : null}
        </div>

        <div className={`hidden xl:block overflow-x-auto scrollbar-hide ${dense ? 'pb-0.5' : 'pb-2'}`}>
        <div className={`min-w-[760px] ${dense ? 'px-3' : 'px-6'}`}>
        {/* Circles + connectors row */}
        <div className="flex items-center">
          {steps.map((step, idx) => {
            const cfg = STATUS[step.status] ?? STATUS.upcoming;
            const isLast = idx === steps.length - 1;
            const prevDone = idx > 0 && steps[idx - 1].status === 'completed';
            return (
              <React.Fragment key={step.key}>
                <div className="flex w-[78px] max-w-[120px] flex-shrink-0 flex-col items-center">
                  <div className={`${dense ? 'h-8 w-8 text-xs' : 'h-11 w-11 text-[15px]'} rounded-full border-2 flex items-center justify-center font-bold transition-all ${cfg.circle}`}>
                    {cfg.icon ?? <span>{idx + 1}</span>}
                  </div>
                </div>
                {!isLast && (
                  <div className={`flex-1 h-0.5 mx-2 transition-colors ${prevDone ? 'bg-brand-accent' : 'bg-gray-200'}`} />
                )}
              </React.Fragment>
            );
          })}
        </div>
        {/* Labels row */}
        <div className={`flex items-start ${dense ? 'mt-1' : 'mt-2'}`}>
          {steps.map((step, idx) => {
            const cfg = STATUS[step.status] ?? STATUS.upcoming;
            const isLast = idx === steps.length - 1;
            return (
              <React.Fragment key={step.key}>
                <div className="flex w-[78px] max-w-[120px] flex-shrink-0 flex-col items-center">
                  <span className={`${dense ? 'text-[11px]' : 'text-[14px]'} leading-tight text-center ${cfg.label}`}>
                    {step.label}
                  </span>
                </div>
                {!isLast && <div className="flex-1 mx-2" />}
              </React.Fragment>
            );
          })}
        </div>
        </div>
        </div>
      </div>
    );
  }

  // Vertical
  return (
    <div className="flex flex-col gap-0">
      {steps.map((step, idx) => {
        const cfg = STATUS[step.status] ?? STATUS.upcoming;
        const isLast = idx === steps.length - 1;
        const prevDone = idx > 0 && steps[idx - 1].status === 'completed';
        return (
          <React.Fragment key={step.key}>
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${cfg.circle}`}>
                {cfg.icon ?? <span>{idx + 1}</span>}
              </div>
              <span className={`text-sm ${cfg.label}`}>{step.label}</span>
            </div>
            {!isLast && (
              <div className={`w-0.5 h-6 ml-[15px] ${prevDone ? 'bg-brand-accent' : 'bg-gray-200'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
