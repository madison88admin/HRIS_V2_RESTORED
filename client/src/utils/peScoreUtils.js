/**
 * Shared utility functions for performance evaluation score calculations.
 * These functions mirror the backend logic in performance.controller.js (getPDFFactorScore)
 * to ensure consistency across the frontend.
 */

/**
 * Returns the factor score using the multi-evaluator fallback chain.
 * Fallback priority: evaluator3 → evaluator2 → evaluator1 supervisor/HR
 * This mirrors the backend getPDFFactorScore function.
 *
 * @param {Object} pe - The performance evaluation object
 * @param {string} factorKey - The factor key (e.g., 'kpi1', 'qualityOfWork')
 * @returns {number} - The score as a number, or 0 if no value found
 */
export const getResolvedFactorScore = (pe, factorKey) => {
  // Check evaluator3 first (highest priority)
  if (pe?.evaluator3Scores && pe.evaluator3Scores[factorKey] != null) {
    return Number(pe.evaluator3Scores[factorKey]) || 0;
  }
  // Fall back to evaluator2
  if (pe?.evaluator2Scores && pe.evaluator2Scores[factorKey] != null) {
    return Number(pe.evaluator2Scores[factorKey]) || 0;
  }
  // Fall back to evaluator1 supervisor or HR
  const s = pe?.scores?.[factorKey] ?? {};
  if (s?.hr != null) return Number(s.hr) || 0;
  if (s?.supervisor != null) return Number(s.supervisor) || 0;
  // Return 0 if no value found
  return 0;
};

/**
 * Computes the total score using the multi-evaluator fallback chain.
 * This mirrors the backend managerTotalComputed calculation.
 * If deliberationScore is set (HR override), it takes priority over recalculated totals.
 *
 * @param {Object} pe - The performance evaluation object
 * @returns {number} - The total score
 */
export const getResolvedTotalScore = (pe) => {
  // If HR has set a deliberation score (override), use that instead of recalculating
  if (pe?.deliberationScore != null) {
    return Number(pe.deliberationScore);
  }

  const keys = [
    'kpi1', 'kpi2', 'kpi3', 'teamKpi', 'leadership',
    'qualityOfWork', 'accuracy', 'customerSatisfaction',
    'mvvEmbrace', 'adherenceCRR', 'humanRelations',
  ];
  
  // Filter leadership factor based on isLeadershipRole
  const keysToUse = pe?.isLeadershipRole 
    ? keys 
    : keys.filter(key => key !== 'leadership');
  
  return keysToUse.reduce((sum, key) => {
    const val = getResolvedFactorScore(pe, key);
    return sum + (Number.isFinite(val) ? val : 0);
  }, 0);
};

/**
 * Computes the original total score WITHOUT deliberationScore.
 * This mirrors the backend's originalManagerTotal/getOriginalPDFFactorScore calculation.
 * Used to compare deliberationScore against the pre-deliberation total to detect changes.
 *
 * @param {Object} pe - The performance evaluation object
 * @returns {number} - The original total score (without deliberationScore)
 */
export const getOriginalResolvedTotalScore = (pe) => {
  const keys = [
    'kpi1', 'kpi2', 'kpi3', 'teamKpi', 'leadership',
    'qualityOfWork', 'accuracy', 'customerSatisfaction',
    'mvvEmbrace', 'adherenceCRR', 'humanRelations',
  ];
  
  // Filter leadership factor based on isLeadershipRole
  const keysToUse = pe?.isLeadershipRole 
    ? keys 
    : keys.filter(key => key !== 'leadership');
  
  return keysToUse.reduce((sum, key) => {
    const val = getResolvedFactorScore(pe, key);
    return sum + (Number.isFinite(val) ? val : 0);
  }, 0);
};

/**
 * Gets the evaluator count from the PE object.
 * 
 * @param {Object} pe - The performance evaluation object
 * @returns {number} - The evaluator count (1, 2, or 3)
 */
export const getEvaluatorCount = (pe) => {
  return Number(pe?.evaluatorCount) || 1;
};

/**
 * Determines which evaluator's score is currently active for a given factor.
 * Returns an object with the evaluator label and their score.
 *
 * @param {Object} pe - The performance evaluation object
 * @param {string} factorKey - The factor key
 * @returns {Object} - { label: string, score: number, hasEvaluator2: boolean, hasEvaluator3: boolean }
 */
export const getActiveEvaluatorForFactor = (pe, factorKey) => {
  const evaluatorCount = getEvaluatorCount(pe);

  if (evaluatorCount >= 3 && pe?.evaluator3Scores?.[factorKey] != null) {
    return {
      label: 'Evaluator 3',
      score: Number(pe.evaluator3Scores[factorKey]) || 0,
      hasEvaluator2: true,
      hasEvaluator3: true,
    };
  }

  if (evaluatorCount >= 2 && pe?.evaluator2Scores?.[factorKey] != null) {
    return {
      label: 'Evaluator 2',
      score: Number(pe.evaluator2Scores[factorKey]) || 0,
      hasEvaluator2: true,
      hasEvaluator3: false,
    };
  }

  // Fall back to evaluator1
  const s = pe?.scores?.[factorKey] ?? {};
  const score = Number(s?.hr ?? s?.supervisor ?? 0) || 0;
  return {
    label: 'Evaluator 1',
    score,
    hasEvaluator2: false,
    hasEvaluator3: false,
  };
};

/**
 * Gets the comment corresponding to the active evaluator for a given factor.
 * Uses the same precedence as getResolvedFactorScore: evaluator3 → evaluator2 → evaluator1/HR.
 *
 * @param {Object} pe - The performance evaluation object
 * @param {string} factorKey - The factor key
 * @returns {string|null} - The comment from the active evaluator, or null if none
 */
export const getResolvedFactorComment = (pe, factorKey) => {
  // Check evaluator3 first (highest priority)
  if (pe?.evaluator3Scores && pe.evaluator3Scores[factorKey] != null) {
    return pe?.evaluator3FactorComments?.[factorKey] || null;
  }

  // Fall back to evaluator2
  if (pe?.evaluator2Scores && pe.evaluator2Scores[factorKey] != null) {
    return pe?.evaluator2FactorComments?.[factorKey] || null;
  }

  // Fall back to evaluator1 supervisor or HR
  const s = pe?.scores?.[factorKey] ?? {};
  if (s?.hr != null) {
    return pe?.supervisorFactorComments?.[factorKey] || null;
  }
  if (s?.supervisor != null) {
    return pe?.supervisorFactorComments?.[factorKey] || null;
  }

  return null;
};
