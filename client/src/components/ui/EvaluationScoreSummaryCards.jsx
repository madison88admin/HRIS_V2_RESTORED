import React from 'react';

const EvaluationScoreSummaryCards = ({ total, rank, standard, compact = false }) => (
  <div className={`evaluation-score-cards ${compact ? 'evaluation-score-cards--compact' : ''} grid grid-cols-1 items-stretch gap-3 sm:grid-cols-3`}>
    <div className="h-full min-h-[112px] rounded-xl border border-gray-200 bg-gray-50 p-4 text-center flex flex-col items-center justify-center">
      <p className="flex min-h-[34px] w-full items-center justify-center text-[12px] font-semibold uppercase leading-tight tracking-wide text-gray-500">Evaluated Total Score</p>
      <p className="mt-2 text-3xl font-bold text-brand-primary">{total ?? '—'}</p>
    </div>
    <div className="h-full min-h-[112px] rounded-xl border border-gray-200 bg-gray-50 p-4 text-center flex flex-col items-center justify-center">
      <p className="flex min-h-[34px] w-full items-center justify-center text-[12px] font-semibold uppercase leading-tight tracking-wide text-gray-500">Equivalent Rank</p>
      <p className="mt-2 text-3xl font-bold text-brand-primary">{rank ?? '—'}</p>
    </div>
    <div className="h-full min-h-[112px] rounded-xl border border-gray-200 bg-gray-50 p-4 text-center flex flex-col items-center justify-center">
      <p className="flex min-h-[34px] w-full items-center justify-center text-[12px] font-semibold uppercase leading-tight tracking-wide text-gray-500">Standard</p>
      <p className="mt-2 text-[15px] font-bold leading-tight text-brand-primary">{standard || '—'}</p>
    </div>
  </div>
);

export default EvaluationScoreSummaryCards;
