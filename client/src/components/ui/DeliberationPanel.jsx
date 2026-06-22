import { useState, useMemo } from 'react';
import { Button, FactorScoreOverrideForm } from './index';
import { SCORING_FACTOR_KEYS, HR_RATEABLE_KEYS } from '../../constants/peCriteria';
import { getResolvedFactorScore, getResolvedTotalScore } from '../../utils/peScoreUtils';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';

export default function DeliberationPanel({
  pe,
  onUpdate,
  onError,
  onSuccess,
}) {
  const { user } = useAuthStore();
  const [isOverrideMode, setIsOverrideMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // HR/Admin role check - same pattern as AdminPerformance.jsx
  const isHRAdmin = ['super-admin', 'admin', 'hr'].includes(user?.role);

  // Compute the current resolved scores using the shared utility
  const resolvedScores = useMemo(() => {
    return SCORING_FACTOR_KEYS.reduce((acc, key) => {
      acc[key] = getResolvedFactorScore(pe, key);
      return acc;
    }, {});
  }, [pe]);

  const currentResolvedScore = getResolvedTotalScore(pe);

  const handleAgree = async () => {
    try {
      setSubmitting(true);
      // Agree: submit the current resolved score as the deliberationScore
      const response = await api.patch(`/performance/${pe._id}/deliberation`, {
        deliberationScore: currentResolvedScore,
      });
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Agreed with current evaluation score. Status transitioned to completed.');
    } catch (err) {
      const message = err.response?.data?.error || err.response?.data?.message || 'Failed to agree with score';
      onError?.(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOverride = async ({ scores, comments, overallComment, totalScore }) => {
    try {
      setSubmitting(true);
      const response = await api.patch(`/performance/${pe._id}/deliberation`, {
        deliberationScore: totalScore,
        deliberationScores: scores,
        deliberationComments: comments,
        deliberationRemarks: overallComment,
      });
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Override score submitted. Employee and Evaluator 1 will be notified.');
      setIsOverrideMode(false);
    } catch (err) {
      const message = err.response?.data?.error || err.response?.data?.message || 'Failed to submit override';
      onError?.(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    setIsOverrideMode(false);
  };

  // Hide panel if deliberationScore is already set (HR has already acted)
  if (pe?.deliberationScore != null) {
    return null;
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-[15px] font-semibold text-brand-primary">
            Management Deliberation
          </h4>
          <p className="text-[12px] text-gray-500 mt-1">
            Review the final evaluation score and decide whether to agree or override.
          </p>
        </div>
        {!isOverrideMode ? (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleAgree} isLoading={submitting}>
              Agree with Score
            </Button>
            <Button size="sm" variant="primary" onClick={() => setIsOverrideMode(true)}>
              Override Score
            </Button>
          </div>
        ) : null}
      </div>

      {isOverrideMode ? (
        <FactorScoreOverrideForm
          pe={pe}
          priorScores={resolvedScores}
          priorLabel="Current Resolved Score"
          readOnlyKeys={HR_RATEABLE_KEYS}
          viewerIsHR={isHRAdmin}
          onSubmit={handleOverride}
          onCancel={handleCancel}
          submitLabel="Submit Override"
          cancelLabel="Cancel"
          showOverallComment={true}
        />
      ) : (
        <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 space-y-2">
          <p className="text-[13px] text-blue-900">
            <span className="font-semibold">Current Resolved Score:</span> {currentResolvedScore}
          </p>
          <p className="text-[11px] text-blue-700">
            This score reflects the evaluation results from the current evaluator hierarchy.
          </p>
        </div>
      )}
    </div>
  );
}
