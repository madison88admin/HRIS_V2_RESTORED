import { useState, useMemo } from 'react';
import { Button } from './index';
import {
  PE_CRITERIA,
  SECTION_GROUPS,
  SCORING_FACTOR_KEYS,
  EVALUATOR_RATEABLE_KEYS,
  GRADE_COLORS,
  GRADE_COLORS_8,
} from '../../constants/peCriteria';
import api from '../../lib/api';

export default function Evaluator3RatingPanel({
  pe,
  onUpdate,
  onError,
  onSuccess,
}) {
  const [isEditMode, setIsEditMode] = useState(false);
  const [scores, setScores] = useState(pe?.evaluator3Scores || {});
  const [comments, setComments] = useState(pe?.evaluator3FactorComments || {});
  const [overallComment, setOverallComment] = useState(pe?.evaluator3OverallComment || '');
  const [submitting, setSubmitting] = useState(false);

  const evaluator1Scores = useMemo(() => {
    const e1 = pe?.scores || {};
    return SCORING_FACTOR_KEYS.reduce((acc, key) => {
      acc[key] = Number(e1?.[key]?.hr ?? e1?.[key]?.supervisor ?? 0) || 0;
      return acc;
    }, {});
  }, [pe?.scores]);

  const evaluator2Display = useMemo(() => {
    const e2Scores = pe?.evaluator2Scores || {};
    return SCORING_FACTOR_KEYS.reduce((acc, key) => {
      if (e2Scores?.[key] !== null && e2Scores?.[key] !== undefined) {
        acc[key] = {
          score: e2Scores[key],
          isOverridden: true,
        };
      } else {
        acc[key] = {
          score: null,
          isOverridden: false,
          fallbackScore: evaluator1Scores[key],
        };
      }
      return acc;
    }, {});
  }, [pe?.evaluator2Scores, evaluator1Scores]);

  const getReferenceScore = (key) => (
    evaluator2Display[key]?.isOverridden
      ? evaluator2Display[key].score
      : evaluator1Scores[key]
  );

  const getReferenceLabel = (key) => (
    evaluator2Display[key]?.isOverridden ? 'Evaluator 2' : 'Evaluator 1'
  );

  const changedFactors = useMemo(() => {
    const changed = new Set();
    EVALUATOR_RATEABLE_KEYS.forEach((key) => {
      const e3Score = scores?.[key] ?? null;
      const referenceScore = getReferenceScore(key);
      if (e3Score !== null && e3Score !== referenceScore) {
        changed.add(key);
      }
    });
    return changed;
  }, [scores, evaluator2Display, evaluator1Scores]);

  const validationErrors = useMemo(() => {
    const errors = {};
    changedFactors.forEach((key) => {
      const comment = comments?.[key]?.trim() || '';
      if (comment.length < 10) {
        errors[key] = 'Comment required (min 10 chars) for changed factors';
      }
    });
    return errors;
  }, [changedFactors, comments]);

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const computeTotal = (scoreObj, useEvaluator2 = false) => SCORING_FACTOR_KEYS.reduce((sum, key) => {
    let val;
    if (!EVALUATOR_RATEABLE_KEYS.includes(key)) {
      val = evaluator1Scores[key] ?? 0;
    } else if (useEvaluator2) {
      val = evaluator2Display[key]?.isOverridden
        ? evaluator2Display[key].score
        : evaluator1Scores[key];
    } else {
      val = scoreObj?.[key] ?? getReferenceScore(key) ?? 0;
    }
    return sum + Number(val);
  }, 0);

  const evaluator1Total = SCORING_FACTOR_KEYS.reduce((sum, key) => sum + Number(evaluator1Scores[key] || 0), 0);
  const evaluator2Total = computeTotal({}, true);
  const currentTotal = computeTotal(scores);

  const handleScoreChange = (key, value) => {
    if (!EVALUATOR_RATEABLE_KEYS.includes(key)) return;
    setScores((prev) => ({
      ...prev,
      [key]: Number(value),
    }));
  };

  const handleCommentChange = (key, value) => {
    setComments((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSubmit = async () => {
    if (hasValidationErrors) {
      onError?.('Please provide comments (min 10 chars) for all changed factors');
      return;
    }

    try {
      setSubmitting(true);

      const changedData = {};
      const changedComments = {};

      changedFactors.forEach((key) => {
        changedData[key] = scores?.[key] ?? null;
        changedComments[key] = comments?.[key] || '';
      });

      const response = await api.patch(`/performance/${pe._id}/evaluator3-rating`, {
        scores: changedData,
        comments: changedComments,
        overallComment,
      });

      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Evaluator 3 override submitted. Notifications sent to Evaluator 1 and 2.');
      setIsEditMode(false);
    } catch (err) {
      const message = err.response?.data?.error || err.response?.data?.message || 'Failed to submit override';
      onError?.(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    setScores(pe?.evaluator3Scores || {});
    setComments(pe?.evaluator3FactorComments || {});
    setOverallComment(pe?.evaluator3OverallComment || '');
    setIsEditMode(false);
  };

  const handleAgree = async () => {
    try {
      setSubmitting(true);
      const response = await api.patch(`/performance/${pe._id}/evaluator3-rating/agree`);
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Agreed with previous evaluator scores. Status transitioned.');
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

    const evaluator1Score = evaluator1Scores[key] ?? 0;
    const referenceScore = getReferenceScore(key) ?? 0;
    const referenceLabel = getReferenceLabel(key);
    const evaluator1Option = factor.options?.find((option) => Number(option.score) === Number(evaluator1Score));
    const referenceOption = factor.options?.find((option) => Number(option.score) === Number(referenceScore));
    const evaluator1Color = evaluator1Option ? (GRADE_COLORS[evaluator1Option.grade] || GRADE_COLORS_8[evaluator1Option.grade]) : null;
    const referenceColor = referenceOption ? (GRADE_COLORS[referenceOption.grade] || GRADE_COLORS_8[referenceOption.grade]) : null;
    const referenceComment = referenceLabel === 'Evaluator 2'
      ? pe?.evaluator2FactorComments?.[key]
      : pe?.supervisorFactorComments?.[key];

    return (
      <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <div className="grid grid-cols-[1fr_auto] gap-4 items-start px-4 py-3">
          <div>
            <p className="text-[13px] font-semibold text-brand-primary">{factor.label}</p>
            <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <div className="min-w-[104px] rounded border border-blue-200 bg-blue-50 px-3 py-2 text-right">
              <div className="text-[10px] font-semibold text-blue-700 uppercase tracking-wider mb-1">
                Evaluator 1
              </div>
              <div className="flex items-center justify-end gap-2">
                {evaluator1Option ? (
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    style={{ background: evaluator1Color?.bg, color: evaluator1Color?.text, borderColor: evaluator1Color?.border }}
                  >
                    {evaluator1Option.grade}
                  </span>
                ) : null}
                <span className="text-[16px] font-bold text-blue-800">{evaluator1Score}</span>
              </div>
            </div>
            <div className="min-w-[104px] rounded border border-teal-200 bg-teal-50 px-3 py-2 text-right">
              <div className="text-[10px] font-semibold text-teal-700 uppercase tracking-wider mb-1">
                {referenceLabel}
              </div>
              <div className="flex items-center justify-end gap-2">
                {referenceOption ? (
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    style={{ background: referenceColor?.bg, color: referenceColor?.text, borderColor: referenceColor?.border }}
                  >
                    {referenceOption.grade}
                  </span>
                ) : null}
                <span className="text-[16px] font-bold text-teal-800">
                  {referenceScore}<span className="text-[11px] text-gray-500 font-normal ml-1">/ {factor.max}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {referenceComment ? (
          <div className="border-t border-gray-100 px-4 py-2 bg-gray-50">
            <p className="text-[11px] text-gray-600">
              <span className="font-semibold">{referenceLabel} Comment:</span> {referenceComment}
            </p>
          </div>
        ) : null}
      </div>
    );
  };

  const renderFactorCard = (key) => {
    const factor = PE_CRITERIA[key];
    if (!factor) return null;

    const referenceScore = getReferenceScore(key) ?? 0;
    const referenceLabel = getReferenceLabel(key);
    if (!EVALUATOR_RATEABLE_KEYS.includes(key)) {
      return (
        <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
          <div className="bg-gray-100 px-4 py-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-[14px] font-semibold text-gray-700">{factor.label}</p>
              <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
            </div>
            <span className="text-[11px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium flex-shrink-0">
              Max {factor.max} pts
            </span>
          </div>
          <div className="px-4 py-4 bg-purple-50 border-t border-purple-100">
            <p className="text-[13px] text-purple-700 font-medium">HR-rated only</p>
            <p className="text-[13px] text-purple-600 mt-1">
              This factor is reserved for HR and cannot be rated by Evaluator 3.
            </p>
            <p className="text-[12px] text-purple-700 mt-2 font-semibold">
              Current HR score: {referenceScore || '—'} / {factor.max}
            </p>
          </div>
        </div>
      );
    }

    const selectedScore = scores?.[key] ?? referenceScore;
    const isChanged = scores?.[key] !== null && scores?.[key] !== undefined && scores[key] !== referenceScore;
    const hasError = validationErrors[key];
    const commentValue = comments?.[key] || '';
    const referenceComment = referenceLabel === 'Evaluator 2'
      ? pe?.evaluator2FactorComments?.[key]
      : pe?.supervisorFactorComments?.[key];

    return (
      <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <div className="grid grid-cols-2 gap-4 items-start bg-brand-primary px-4 py-3">
          <div>
            <p className="text-[14px] font-semibold text-white">{factor.label}</p>
            <p className="text-[12px] text-blue-200 mt-0.5">{factor.description}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="text-[12px] font-semibold text-white bg-white/20 px-3 py-1 rounded">Max {factor.max} pts</span>
            <div className="flex flex-wrap justify-end gap-2">
              <span className="text-[12px] font-semibold text-blue-900 bg-blue-100 px-3 py-1 rounded">
                Evaluator 1: {evaluator1Scores[key] ?? 0} pts
              </span>
              <span className="text-[12px] font-semibold text-teal-900 bg-teal-100 px-3 py-1 rounded">
                {referenceLabel}: {referenceScore} pts
              </span>
            </div>
          </div>
        </div>

        <div className="divide-y divide-gray-100">
          {factor.options.map((option) => {
            const isSelected = Number(selectedScore) === Number(option.score);
            const gradeColor = GRADE_COLORS[option.grade] || GRADE_COLORS_8[option.grade];

            return (
              <label
                key={option.score}
                className={`flex items-start gap-3 px-4 py-2.5 transition-colors cursor-pointer ${
                  isSelected ? 'bg-blue-50' : 'bg-white hover:bg-gray-50'
                }`}
                onClick={() => handleScoreChange(key, option.score)}
              >
                <input
                  type="radio"
                  name={`evaluator3-${key}`}
                  value={option.score}
                  checked={isSelected}
                  onChange={() => handleScoreChange(key, option.score)}
                  className="mt-0.5 flex-shrink-0 accent-brand-accent"
                />
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold flex-shrink-0 border"
                    style={{ background: gradeColor?.bg, color: gradeColor?.text, borderColor: gradeColor?.border }}
                  >
                    {option.grade}
                  </span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">
                    {option.score} pts
                  </span>
                  <span className={`text-[13px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>
                    {option.text}
                  </span>
                </div>
              </label>
            );
          })}
        </div>

        <div className="border-t border-gray-100 px-4 py-3 bg-gray-50 space-y-2">
          {isChanged ? (
            <>
              <label className="block text-[12px] font-semibold text-gray-600 uppercase tracking-wider">
                Override Comment <span className="text-red-500">*</span>
              </label>
              <textarea
                value={commentValue}
                onChange={(event) => handleCommentChange(key, event.target.value)}
                placeholder={`Explain the score change for ${factor.label}...`}
                className={`w-full px-3 py-2 border rounded-lg text-[13px] resize-none focus:outline-none focus:ring-1 transition-colors ${
                  hasError
                    ? 'border-red-300 bg-red-50 focus:border-red-400 focus:ring-red-300'
                    : 'border-gray-200 bg-white focus:ring-brand-accent'
                }`}
                rows={3}
              />
              {hasError ? (
                <p className="text-[12px] text-red-500">{hasError}</p>
              ) : (
                <p className="text-[12px] text-gray-500">{commentValue.length} characters</p>
              )}
            </>
          ) : referenceComment ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 mb-1">
                {referenceLabel} Comment
              </div>
              <p className="text-[11px] text-emerald-800 italic break-words">
                "{referenceComment}"
              </p>
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  // Hide panel entirely if Evaluator 3 has already acted (submitted or agreed)
  // Check if evaluator3Scores has any non-null values, not just if the object exists
  const hasSubmittedScores = pe?.evaluator3Scores && Object.values(pe?.evaluator3Scores).some(val => val !== null && val !== undefined);
  const hasActed = hasSubmittedScores || pe?.evaluator3AgreedWithEvaluator2;

  if (hasActed) {
    return null;
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-[15px] font-semibold text-brand-primary">
            Section A - Evaluator 3 Review
          </h4>
          <p className="text-[12px] text-gray-500 mt-1">
            Review the latest evaluator score and override only when needed.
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
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-[13px] text-yellow-800">
          Select a different score to override the latest evaluator score. Changed factors require a comment of at least 10 characters.
        </div>
      ) : null}

      <div className="space-y-4">
        {SECTION_GROUPS.map(renderGroup)}
      </div>

      {isEditMode ? (
        <div className="space-y-2">
          <label className="text-[12px] font-semibold text-gray-700">
            Overall Comment (Optional)
          </label>
          <textarea
            value={overallComment}
            onChange={(event) => setOverallComment(event.target.value)}
            placeholder="Provide overall remarks about this rating (optional)"
            className="w-full px-3 py-2 text-[12px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-brand-accent"
            rows={3}
          />
        </div>
      ) : null}

      <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 space-y-2">
        <p className="text-[13px] text-blue-900">
          <span className="font-semibold">Evaluator 1 Total:</span> {evaluator1Total}
        </p>
        <p className="text-[13px] text-blue-900">
          <span className="font-semibold">Evaluator 2 Total:</span> {evaluator2Total}
        </p>
        {isEditMode ? (
          <p className="text-[13px] text-blue-900">
            <span className="font-semibold">Evaluator 3 Total:</span> {currentTotal}
          </p>
        ) : null}
        {changedFactors.size > 0 ? (
          <p className="text-[13px] text-blue-800">
            <span className="font-semibold">{changedFactors.size}</span> factor{changedFactors.size !== 1 ? 's' : ''} changed
          </p>
        ) : null}
      </div>

      {isEditMode ? (
        <div className="flex items-center gap-2 justify-end pt-4 border-t border-gray-200">
          <Button size="sm" variant="secondary" onClick={handleCancel} isDisabled={submitting}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={handleSubmit}
            isLoading={submitting}
            isDisabled={submitting || hasValidationErrors}
          >
            Submit Override
          </Button>
        </div>
      ) : null}
    </div>
  );
}
