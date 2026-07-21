import { useMemo } from 'react';
import { PE_CRITERIA, SECTION_GROUPS, SCORING_FACTOR_KEYS } from '../../constants/peCriteria';

/**
 * ScoreComparisonTable Component
 * Displays a read-only side-by-side comparison of scores across evaluators.
 * Shows scores in "score / max" format with color coding by evaluator.
 * Highlights rows where overrides occurred with evaluator comments.
 * Includes change delta indicators and totals with fallback logic.
 * 
 * Props:
 * - pe: Performance evaluation document
 * - userRole: Current user role ('employee', 'evaluator1', 'evaluator2', 'evaluator3', 'admin', 'hr')
 * - userId: Current user ID for evaluator comparisons
 */
export default function ScoreComparisonTable({
  pe,
  userRole,
  userId,
}) {
  if (!pe) return null;

  const scoringKeysToUse = pe?.isLeadershipRole 
    ? SCORING_FACTOR_KEYS 
    : SCORING_FACTOR_KEYS.filter(key => key !== 'leadership');

  // Get Evaluator 1 scores (from supervisor field)
  const evaluator1Scores = useMemo(() => {
    const e1 = pe?.scores || {};
    return scoringKeysToUse.reduce((acc, key) => {
      acc[key] = Number(e1?.[key]?.supervisor ?? 0) || 0;
      return acc;
    }, {});
  }, [pe?.scores, scoringKeysToUse]);

  // Get Evaluator 2 scores with override tracking
  const evaluator2Data = useMemo(() => {
    const e2Scores = pe?.evaluator2Scores || {};
    return scoringKeysToUse.reduce((acc, key) => {
      if (e2Scores?.[key] !== null && e2Scores?.[key] !== undefined) {
        acc[key] = {
          score: e2Scores[key],
          isOverridden: true,
        };
      } else {
        acc[key] = {
          score: '—',
          isOverridden: false,
          fallbackScore: evaluator1Scores[key],
        };
      }
      return acc;
    }, {});
  }, [pe?.evaluator2Scores, evaluator1Scores, scoringKeysToUse]);

  // Get Evaluator 3 scores with override tracking
  const evaluator3Data = useMemo(() => {
    const e3Scores = pe?.evaluator3Scores || {};
    return scoringKeysToUse.reduce((acc, key) => {
      if (e3Scores?.[key] !== null && e3Scores?.[key] !== undefined) {
        acc[key] = {
          score: e3Scores[key],
          isOverridden: true,
        };
      } else {
        acc[key] = {
          score: '—',
          isOverridden: false,
          fallbackScore: evaluator2Data[key]?.isOverridden
            ? evaluator2Data[key].score
            : evaluator1Scores[key],
        };
      }
      return acc;
    }, {});
  }, [pe?.evaluator3Scores, evaluator2Data, evaluator1Scores]);

  // Determine which evaluators have submitted
  const e2HasSubmitted = pe?.status >= 'evaluator2-review' || pe?.evaluator2Scores;
  const e3HasSubmitted = pe?.status >= 'evaluator3-review' || pe?.evaluator3Scores;

  // Check if current user can see the table
  const canViewTable = useMemo(() => {
    if (userRole === 'admin' || userRole === 'hr') {
      return e2HasSubmitted;
    }
    if (userRole === 'evaluator1') {
      return e2HasSubmitted;
    }
    if (userRole === 'evaluator2') {
      return e3HasSubmitted;
    }
    if (userRole === 'evaluator3') {
      // E3 sees their own read-only scores
      return true;
    }
    if (userRole === 'employee') {
      // Employees see during completed status, not during deliberation
      return pe?.status === 'completed' || pe?.status === 'archived';
    }
    return false;
  }, [userRole, e2HasSubmitted, e3HasSubmitted, pe?.status]);

  if (!canViewTable) {
    return null;
  }

  // Calculate which factors have changed (any override)
  const changedFactors = useMemo(() => {
    const changed = new Set();
    SCORING_FACTOR_KEYS.forEach((key) => {
      if (evaluator2Data[key]?.isOverridden) {
        changed.add(key);
      }
      if (evaluator3Data[key]?.isOverridden) {
        changed.add(key);
      }
    });
    return changed;
  }, [evaluator2Data, evaluator3Data]);

  // Calculate change deltas (comparing final to baseline)
  const getChangeIndicator = (factor) => {
    const e1Score = evaluator1Scores[factor];
    // Final score: E3 if present, else E2, else E1
    const finalScore = evaluator3Data[factor]?.isOverridden
      ? evaluator3Data[factor].score
      : evaluator2Data[factor]?.isOverridden
        ? evaluator2Data[factor].score
        : e1Score;

    if (finalScore === '—' || e1Score === finalScore) {
      return { indicator: '—', direction: 'none', percentage: 0 };
    }

    const diff = finalScore - e1Score;
    const percentage = e1Score !== 0 ? Math.round((diff / e1Score) * 100) : 0;

    return {
      indicator: diff > 0 ? '▲' : '▼',
      direction: diff > 0 ? 'up' : 'down',
      percentage: Math.abs(percentage),
      diff: Math.abs(diff),
    };
  };

  // Compute totals with fallback: E3 → E2 → E1
  const computeTotal = (dataObj, scores) => {
    return SCORING_FACTOR_KEYS.reduce((sum, key) => {
      let val;
      if (dataObj[key]?.isOverridden) {
        val = dataObj[key].score;
      } else {
        val = dataObj[key]?.fallbackScore ?? 0;
      }
      return sum + Number(val);
    }, 0);
  };

  const e1Total = computeTotal(evaluator1Scores, evaluator1Scores);
  const e2Total = computeTotal(evaluator2Data, evaluator1Scores);
  const e3Total = computeTotal(evaluator3Data, evaluator1Scores);

  // Determine final total (E3 if present, else E2, else E1)
  const finalTotal = e3HasSubmitted && e3Total > 0 ? e3Total : (e2HasSubmitted && e2Total > 0 ? e2Total : e1Total);

  if (!e2HasSubmitted && !e3HasSubmitted) {
    return null;
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h4 className="text-[15px] font-semibold text-brand-primary">
          Score Comparison
        </h4>
        <span className="text-[12px] text-gray-500">Read-only comparison</span>
      </div>

      <div className="space-y-6">
        {SECTION_GROUPS.map((group) => {
          const groupFactors = group.factors.filter((key) => SCORING_FACTOR_KEYS.includes(key));
          if (!groupFactors.length) return null;

          return (
            <div key={group.id} className="rounded-lg border border-gray-200 overflow-hidden">
              <div className="bg-gray-50 px-4 py-3 border-b border-gray-200">
                <p className="text-[12px] font-semibold text-gray-700">{group.label}</p>
              </div>

              <div className="divide-y divide-gray-100">
                {groupFactors.map((key) => {
                  const factor = PE_CRITERIA[key];
                  const factorMax = factor?.max || 10;
                  const e1Score = evaluator1Scores[key];
                  const e2Data = evaluator2Data[key];
                  const e3Data = evaluator3Data[key];
                  const hasOverride = changedFactors.has(key);
                  const change = getChangeIndicator(key);

                  const e2Comment = pe?.evaluator2FactorComments?.[key];
                  const e3Comment = pe?.evaluator3FactorComments?.[key];

                  return (
                    <div key={key} className={hasOverride ? 'bg-yellow-50' : 'bg-white'}>
                      <div className="p-4 space-y-3">
                        {/* Factor label and change indicator */}
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <p className="text-[13px] font-medium text-gray-700">
                              {factor?.label || key}
                            </p>
                          </div>

                          {/* Change indicator column */}
                          <div className="text-right flex flex-col items-center gap-1 ml-4">
                            <span className={`text-[18px] font-bold ${
                              change.direction === 'up'
                                ? 'text-green-600'
                                : change.direction === 'down'
                                  ? 'text-red-600'
                                  : 'text-gray-400'
                            }`}>
                              {change.indicator}
                            </span>
                            {change.direction !== 'none' && (
                              <span className="text-[10px] text-gray-500">
                                {change.percentage}%
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Score columns: E1, E2, E3 */}
                        <div className="grid grid-cols-3 gap-3">
                          {/* Evaluator 1 */}
                          <div className="p-3 bg-blue-50 rounded border border-blue-200 text-center">
                            <p className="text-[10px] font-semibold text-blue-600 mb-1">
                              Evaluator 1
                            </p>
                            <p className="text-[14px] font-bold text-blue-800">
                              {e1Score}
                              <span className="text-[10px] text-blue-600 font-normal ml-1">
                                / {factorMax}
                              </span>
                            </p>
                          </div>

                          {/* Evaluator 2 */}
                          <div className={`p-3 rounded border text-center ${
                            e2Data.isOverridden
                              ? 'bg-green-50 border-green-200'
                              : 'bg-gray-50 border-gray-200'
                          }`}>
                            <p className="text-[10px] font-semibold mb-1" style={{
                              color: e2Data.isOverridden ? '#047857' : '#6b7280'
                            }}>
                              Evaluator 2
                            </p>
                            <p className="text-[14px] font-bold" style={{
                              color: e2Data.isOverridden ? '#065f46' : '#6b7280'
                            }}>
                              {e2Data.score === '—' ? '—' : (
                                <>
                                  {e2Data.score}
                                  <span className="text-[10px] font-normal ml-1">
                                    / {factorMax}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>

                          {/* Evaluator 3 */}
                          <div className={`p-3 rounded border text-center ${
                            e3Data.isOverridden
                              ? 'bg-purple-50 border-purple-200'
                              : 'bg-gray-50 border-gray-200'
                          }`}>
                            <p className="text-[10px] font-semibold mb-1" style={{
                              color: e3Data.isOverridden ? '#7c3aed' : '#6b7280'
                            }}>
                              Evaluator 3
                            </p>
                            <p className="text-[14px] font-bold" style={{
                              color: e3Data.isOverridden ? '#6d28d9' : '#6b7280'
                            }}>
                              {e3Data.score === '—' ? '—' : (
                                <>
                                  {e3Data.score}
                                  <span className="text-[10px] font-normal ml-1">
                                    / {factorMax}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        {/* Comments below changed rows */}
                        {hasOverride && (
                          <div className="space-y-2 pt-2 border-t border-yellow-200">
                            {e2Data.isOverridden && e2Comment && (
                              <div className="p-2 bg-green-50 rounded border border-green-200">
                                <p className="text-[11px] text-green-700">
                                  <span className="font-semibold">E2 Comment:</span> {e2Comment}
                                </p>
                              </div>
                            )}

                            {e3Data.isOverridden && e3Comment && (
                              <div className="p-2 bg-purple-100 rounded border border-purple-300">
                                <p className="text-[11px] text-purple-800">
                                  <span className="font-semibold">E3 Comment:</span> {e3Comment}
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Totals section */}
      <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 space-y-2">
        <p className="text-[13px] text-blue-900">
          <span className="font-semibold">Evaluator 1 Total:</span> {e1Total}
        </p>
        {e2HasSubmitted && (
          <p className="text-[13px] text-blue-900">
            <span className="font-semibold">Evaluator 2 Total:</span> {e2Total}
          </p>
        )}
        {e3HasSubmitted && (
          <p className="text-[13px] text-blue-900">
            <span className="font-semibold">Evaluator 3 Total:</span> {e3Total}
          </p>
        )}

        {/* Final total highlighted in bold */}
        <div className="pt-2 border-t border-blue-300 mt-3">
          <p className="text-[14px] font-bold text-blue-900">
            Final Score: {finalTotal}
          </p>
          <p className="text-[11px] text-blue-700 mt-1">
            {e3HasSubmitted
              ? '(Evaluator 3 override applied)'
              : e2HasSubmitted
                ? '(Evaluator 2 override applied)'
                : '(Evaluator 1 baseline)'}
          </p>
        </div>
      </div>
    </div>
  );
}
