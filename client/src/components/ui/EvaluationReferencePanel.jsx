import React, { useMemo } from 'react';
import {
  GRADE_COLORS,
  GRADE_COLORS_8,
  PE_CRITERIA,
  SCORING_FACTOR_KEYS,
  SECTION_GROUPS,
  getOverallGrade,
  GRADE_DESCRIPTIONS,
} from '../../constants/peCriteria';
import {
  getActiveEvaluatorForFactor,
  getResolvedFactorComment,
  getResolvedFactorScore,
} from '../../utils/peScoreUtils';
import EvaluationScoreSummaryCards from './EvaluationScoreSummaryCards';

const getFactorMax = (factor, isLeadershipRole) => (
  factor?.getMaxForRole?.(isLeadershipRole) ?? factor?.max ?? 0
);

const getFactorOption = (factor, score, isLeadershipRole) => {
  const options = factor?.getOptionsForRole?.(isLeadershipRole) ?? factor?.options ?? [];
  return options.find((option) => Number(option.score) === Number(score));
};

const getEvaluatorOneValue = (pe, key) => {
  const score = pe?.scores?.[key] ?? {};
  if (score?.hr != null) {
    return {
      score: Number(score.hr) || 0,
      source: 'HR',
      comment: pe?.hrFactorComments?.[key] || '',
    };
  }
  return {
    score: Number(score?.supervisor) || 0,
    source: 'Evaluator 1',
    comment: pe?.supervisorFactorComments?.[key] || '',
  };
};

const getEvaluatorTwoValue = (pe, key) => {
  const score = pe?.scores?.[key] ?? {};
  // HR-only factors (e.g. adherenceCRR) are never rated by evaluators 2/3, but
  // once HR has scored them the HR rating and comment belong in the reference
  // panel — otherwise they are counted as 0 and the evaluator 3 total is wrong.
  if (score?.hr != null) {
    return {
      score: Number(score.hr) || 0,
      source: 'HR',
      comment: pe?.hrFactorComments?.[key] || '',
    };
  }
  // Evaluator 2's ratings live in the top-level evaluator2Scores object (the
  // shape the server writes on evaluator2-rating submit). Fall back to the
  // nested scores[key].evaluator2 shape for legacy records, then to Evaluator 1
  // — otherwise an E2 override is silently replaced by the supervisor's score
  // and the panel's total disagrees with the PE total.
  const evaluator2Score = pe?.evaluator2Scores?.[key] ?? score?.evaluator2;
  return {
    score: Number(evaluator2Score ?? score?.supervisor ?? score?.self) || 0,
    source: evaluator2Score != null ? 'Evaluator 2' : 'Evaluator 1',
    comment: pe?.evaluator2FactorComments?.[key] || pe?.supervisorFactorComments?.[key] || pe?.factorComments?.[key] || '',
  };
};

const getReferenceValue = (pe, key, mode) => {
  if (mode === 'self') {
    const factor = PE_CRITERIA[key];
    // HR-only factors (e.g. adherenceCRR) are never self-rated, but once HR has
    // scored them they belong in the employee's self-rating review — the panel
    // must reflect the HR rating and comment instead of 'HR will rate this'.
    if (factor?.hrOnly) {
      const hrScore = pe?.scores?.[key]?.hr;
      return {
        score: hrScore != null ? Number(hrScore) : null,
        source: hrScore != null ? 'HR' : 'HR-rated only',
        comment: hrScore != null ? (pe?.hrFactorComments?.[key] || '') : 'HR will rate this factor.',
      };
    }
    const selfScore = pe?.scores?.[key]?.self;
    if (selfScore == null) {
      return {
        score: null,
        source: 'Not rated',
        comment: '',
      };
    }
    return {
      score: Number(selfScore) || 0,
      source: 'Employee Self-Rating',
      comment: pe?.factorComments?.[key] || '',
    };
  }
  if (mode === 'evaluator2') return getEvaluatorOneValue(pe, key);
  if (mode === 'evaluator3') return getEvaluatorTwoValue(pe, key);

  const score = getResolvedFactorScore(pe, key);
  const active = getActiveEvaluatorForFactor(pe, key);
  return {
    score,
    source: active.label,
    comment: getResolvedFactorComment(pe, key) || '',
  };
};

const getOverallComment = (pe, mode) => {
  if (mode === 'self') return pe?.employeeComment || '';
  if (mode === 'evaluator2') return pe?.overallComment || '';
  if (mode === 'evaluator3') return pe?.evaluator2OverallComment || pe?.overallComment || '';
  if (mode === 'deliberation') return pe?.evaluator3OverallComment || pe?.evaluator2OverallComment || pe?.overallComment || '';
  return pe?.overallComment || '';
};

const EvaluationReferencePanel = ({
  pe,
  mode = 'resolved',
  title = 'Prior Evaluation Summary',
  description = 'Use these scores and comments as reference while completing your evaluation.',
  summaryOnly = false,
  workspaceStyle = false,
  compactSummary = false,
}) => {
  const factorKeys = useMemo(() => (
    pe?.isLeadershipRole
      ? SCORING_FACTOR_KEYS
      : SCORING_FACTOR_KEYS.filter((key) => key !== 'leadership')
  ), [pe?.isLeadershipRole]);

  if (!pe) return null;

  const total = factorKeys.reduce(
    (sum, key) => sum + (Number(getReferenceValue(pe, key, mode).score) || 0),
    0,
  );
  // Grade the total on the same scale it is measured on: only factors that have
  // a value right now count toward the denominator. The HR-only adherence factor
  // is excluded from the max until HR has rated it — otherwise a perfect
  // self-rating (90/90) is graded as 90/100 (A-) instead of S.
  const totalMax = factorKeys.reduce((sum, key) => {
    const value = getReferenceValue(pe, key, mode);
    if (value.score == null) return sum;
    return sum + getFactorMax(PE_CRITERIA[key], pe?.isLeadershipRole);
  }, 0);
  const scaledTotal = totalMax > 0 ? (total / totalMax) * 100 : total;
  const equivalentRank = getOverallGrade(scaledTotal);

  return (
    <div className={`evaluation-reference-panel space-y-4 ${workspaceStyle ? 'evaluation-reference-workspace' : ''}`}>
      {!summaryOnly ? (
        <div className={`rounded-lg border px-4 py-3 text-[13px] ${workspaceStyle ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
          <p className={`font-semibold ${workspaceStyle ? 'text-blue-900' : 'text-amber-900'}`}>{title}</p>
          <p className="mt-1 leading-relaxed">{description}</p>
        </div>
      ) : null}

      {!workspaceStyle && (
        <EvaluationScoreSummaryCards
          total={total}
          rank={equivalentRank}
          standard={GRADE_DESCRIPTIONS[equivalentRank] || 'Performance rating'}
          compact={compactSummary}
        />
      )}

      {!summaryOnly && SECTION_GROUPS.map((group) => {
        const groupKeys = group.factors.filter((key) => factorKeys.includes(key));
        if (!groupKeys.length) return null;

        return (
          <section key={group.id} className="overflow-hidden rounded-lg border border-gray-200">
            <div className="bg-gradient-to-r from-slate-600 to-slate-800 px-4 py-3">
              <p className="text-[16px] font-bold text-white">{group.label}</p>
              <p className="text-[13px] text-white/80">{workspaceStyle ? group.subtitle : 'Reference scores and comments'}</p>
            </div>
            <div className="space-y-3 bg-gray-50 p-3">
              {groupKeys.map((key) => {
                const factor = PE_CRITERIA[key];
                const value = getReferenceValue(pe, key, mode);
                const option = getFactorOption(factor, value.score, pe.isLeadershipRole);
                const color = option ? (GRADE_COLORS[option.grade] || GRADE_COLORS_8[option.grade]) : null;
                const max = getFactorMax(factor, pe.isLeadershipRole);
                const hasScore = value.score != null;

                return (
                  <div key={key} className="overflow-hidden rounded-lg border border-gray-200 bg-white">
                    <div className="flex items-start justify-between gap-3 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-brand-primary">{factor.label}</p>
                        <p className="mt-0.5 text-[12px] text-gray-500">{factor.description}</p>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-2">
                        {hasScore ? (
                          <span
                            className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] font-bold"
                            style={color ? { background: color.bg, color: color.text, borderColor: color.border } : undefined}
                          >
                            <span>{option ? option.grade : '—'}</span>
                            <span className="font-semibold tabular-nums">{value.score}/{max}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-[12px] font-semibold text-gray-400">
                            — / {max}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="border-t border-gray-100 px-3 py-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{value.source}</p>
                      {value.comment ? (
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-gray-800">{value.comment}</p>
                      ) : (
                        <p className="mt-1.5 text-[13px] italic text-gray-400">No comment provided</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {!summaryOnly && getOverallComment(pe, mode) ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-[13px] text-blue-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">Overall comment</p>
          <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{getOverallComment(pe, mode)}</p>
        </div>
      ) : null}
    </div>
  );
};

export default EvaluationReferencePanel;
