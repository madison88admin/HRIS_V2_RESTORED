import { useState, useMemo } from 'react';
import { Button, FactorScoreOverrideForm, Modal } from './index';
import {
  PE_CRITERIA,
  SECTION_GROUPS,
  SCORING_FACTOR_KEYS,
  EVALUATOR_RATEABLE_KEYS,
  GRADE_COLORS,
  GRADE_COLORS_8,
  HR_RATEABLE_KEYS,
} from '../../constants/peCriteria';
import { getResolvedFactorScore } from '../../utils/peScoreUtils';
import api from '../../lib/api';

export default function Evaluator2RatingPanel({
  pe,
  onUpdate,
  onError,
  onSuccess,
}) {
  const [isEditMode, setIsEditMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitConfirm, setSubmitConfirm] = useState(null);
  const [pendingData, setPendingData] = useState(null);

  const evaluator1Scores = useMemo(() => {
    return SCORING_FACTOR_KEYS.reduce((acc, key) => {
      acc[key] = getResolvedFactorScore(pe, key);
      return acc;
    }, {});
  }, [pe]);

  const evaluator1Total = SCORING_FACTOR_KEYS.reduce((sum, key) => sum + (evaluator1Scores[key] || 0), 0);

  const handleSubmit = async ({ scores, comments, overallComment }) => {
    try {
      setSubmitting(true);

      const response = await api.patch(`/performance/${pe._id}/evaluator2-rating`, {
        scores,
        comments,
        overallComment,
      });

      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Evaluator 2 override submitted. Status transitioned.');
      setIsEditMode(false);
      setSubmitConfirm(null);
      setPendingData(null);
    } catch (err) {
      const message = err.response?.data?.error || err.response?.data?.message || 'Failed to submit override';
      onError?.(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    setIsEditMode(false);
    setPendingData(null);
  };

  const handleAgree = async () => {
    try {
      setSubmitting(true);
      const response = await api.patch(`/performance/${pe._id}/evaluator2-rating/agree`);
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Agreed with Evaluator 1 scores. Status transitioned.');
    } catch (err) {
      const message = err.response?.data?.error || err.response?.data?.message || 'Failed to agree with scores';
      onError?.(message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderGroup = (group) => {
    const groupFactors = group.factors.filter((key) => SCORING_FACTOR_KEYS.includes(key));
    if (!groupFactors.length) return null;

    return (
      <div key={group.id} className="rounded-xl border border-gray-200 overflow-hidden">
        <div className="bg-brand-primary px-4 py-3">
          <p className="text-[13px] font-bold text-white">{group.label}</p>
          <p className="text-[11px] text-blue-200">{group.subtitle}</p>
        </div>

        <div className="space-y-3 p-3 bg-gray-50">
          {groupFactors.map((key) => (
            isEditMode ? renderFactorCard(key) : renderSummaryRow(key)
          ))}
        </div>
      </div>
    );
  };

  const renderSummaryRow = (key) => {
    const factor = PE_CRITERIA[key];
    if (!factor) return null;

    const referenceScore = evaluator1Scores[key] ?? 0;
    const selectedOption = factor.options?.find((option) => Number(option.score) === Number(referenceScore));
    const gradeColor = selectedOption ? (GRADE_COLORS[selectedOption.grade] || GRADE_COLORS_8[selectedOption.grade]) : null;

    return (
      <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <div className="grid grid-cols-[1fr_auto] gap-4 items-start px-4 py-3">
          <div>
            <p className="text-[13px] font-semibold text-brand-primary">{factor.label}</p>
            <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
              Evaluator 1
            </div>
            <div className="flex items-center justify-end gap-2">
              {selectedOption ? (
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                  style={{ background: gradeColor?.bg, color: gradeColor?.text, borderColor: gradeColor?.border }}
                >
                  {selectedOption.grade}
                </span>
              ) : null}
              <span className="text-[18px] font-bold text-blue-700">
                {referenceScore}<span className="text-[12px] text-gray-400 font-normal ml-1">/ {factor.max}</span>
              </span>
            </div>
          </div>
        </div>

        {pe?.supervisorFactorComments?.[key] ? (
          <div className="border-t border-gray-100 px-4 py-2 bg-gray-50">
            <p className="text-[11px] text-gray-600">
              <span className="font-semibold">Evaluator 1 Comment:</span> {pe.supervisorFactorComments[key]}
            </p>
          </div>
        ) : null}
      </div>
    );
  };


  // Hide panel entirely if Evaluator 2 has already acted (submitted or agreed)
  // Check if evaluator2Scores has any non-null values, not just if the object exists
  const hasSubmittedScores = pe?.evaluator2Scores && Object.values(pe?.evaluator2Scores).some(val => val !== null && val !== undefined);
  const hasActed = hasSubmittedScores || pe?.evaluator2AgreedWithEvaluator1;

  if (hasActed) {
    return null;
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-[15px] font-semibold text-brand-primary">
            Section A - Evaluator 2 Review
          </h4>
          <p className="text-[12px] text-gray-500 mt-1">
            Review Evaluator 1 scores and override only when needed.
          </p>
        </div>
        {!isEditMode ? (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleAgree} isLoading={submitting}>
              Agree with Scores
            </Button>
            <Button size="sm" variant="primary" onClick={() => setIsEditMode(true)}>
              Override Scores
            </Button>
          </div>
        ) : null}
      </div>

      {isEditMode ? (
        <FactorScoreOverrideForm
          pe={pe}
          priorScores={evaluator1Scores}
          priorLabel="Evaluator 1"
          readOnlyKeys={HR_RATEABLE_KEYS}
          viewerIsHR={false}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
          submitLabel="Submit Override"
          cancelLabel="Cancel"
          showOverallComment={true}
        />
      ) : (
        <>
          <div className="space-y-4">
            {SECTION_GROUPS.map(renderGroup)}
          </div>

          <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 space-y-2">
            <p className="text-[13px] text-blue-900">
              <span className="font-semibold">Evaluator 1 Total:</span> {evaluator1Total}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
