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

export default function StepperProgress({ steps = [], orientation = 'horizontal' }) {
  const isH = orientation === 'horizontal';

  if (isH) {
    return (
      <div className="w-full px-6">
        {/* Circles + connectors row */}
        <div className="flex items-center">
          {steps.map((step, idx) => {
            const cfg = STATUS[step.status] ?? STATUS.upcoming;
            const isLast = idx === steps.length - 1;
            const prevDone = idx > 0 && steps[idx - 1].status === 'completed';
            return (
              <React.Fragment key={step.key}>
                <div className="flex flex-col items-center flex-shrink-0">
                  <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-[11px] font-bold transition-all ${cfg.circle}`}>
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
        <div className="flex items-start mt-2">
          {steps.map((step, idx) => {
            const cfg = STATUS[step.status] ?? STATUS.upcoming;
            const isLast = idx === steps.length - 1;
            return (
              <React.Fragment key={step.key}>
                <div className="flex flex-col items-center flex-shrink-0 min-w-[60px] max-w-[80px]">
                  <span className={`text-[11px] leading-tight text-center ${cfg.label}`}>
                    {step.label}
                  </span>
                </div>
                {!isLast && <div className="flex-1 mx-2" />}
              </React.Fragment>
            );
          })}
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
