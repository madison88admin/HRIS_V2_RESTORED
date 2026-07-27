import { useState, useMemo, useRef, useCallback, useEffect, forwardRef, useImperativeHandle } from 'react';
import { Button, ConfirmDialog } from './index';
import {
  PE_CRITERIA,
  SECTION_GROUPS,
  SCORING_FACTOR_KEYS,
  EVALUATOR_RATEABLE_KEYS,
  GRADE_COLORS,
  GRADE_COLORS_8,
} from '../../constants/peCriteria';
import { debounce } from '../../utils/debounce';
import api from '../../lib/api';

const FactorScoreOverrideForm = forwardRef((props, ref) => {
  const {
    pe,
    priorScores,
    priorLabel = 'Prior Evaluator',
    priorSecondaryScores = null,
    priorSecondaryLabel = null,
    readOnlyKeys = [],
    viewerIsHR = false,
    onSubmit,
    onCancel,
    submitLabel = 'Submit Override',
    cancelLabel = 'Cancel',
    showOverallComment = true,
    onDirtyChange,
    onAutoSave,
    formType,
    peId,
    initialDraftData,
    onAutoSaveStatusChange, // Callback to notify parent of auto-save status changes
    preselectPriorScores = true, // Whether to pre-select prior scores (default: true for evaluator override)
    submitting = false, // External submitting state from parent
  } = props;
  const [scores, setScores] = useState(initialDraftData?.scores || (preselectPriorScores ? priorScores : {}));
  const [comments, setComments] = useState(initialDraftData?.comments || {});
  const [overallComment, setOverallComment] = useState(initialDraftData?.overallComment || '');
  const [submitConfirm, setSubmitConfirm] = useState(false);

  // Auto-save state for draft functionality (gated behind onAutoSave, formType, peId)
  const [hasUserInput, setHasUserInput] = useState(false);
  const [lastAutoSaveAt, setLastAutoSaveAt] = useState(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const isSavingRef = useRef(false);

  // Notify parent of auto-save status changes
  useEffect(() => {
    onAutoSaveStatusChange?.(autoSaveStatus, lastAutoSaveAt);
  }, [autoSaveStatus, lastAutoSaveAt, onAutoSaveStatusChange]);

  // Create debounced save function ONCE using useRef (only if auto-save is enabled)
  const debouncedSaveRef = useRef(
    onAutoSave && formType && peId ? debounce(async (peId, formType, data) => {
      if (!formType) {
        return;
      }
      if (isSavingRef.current) return; // Skip if save already in progress
      isSavingRef.current = true;
      setAutoSaveStatus('saving');
      try {
        const res = await api.patch(`/performance/${peId}/draft`, { formType, data });
        if (res.data?.warning) {
          onAutoSave?.({ message: res.data.warning, type: 'warning' });
          setAutoSaveStatus('error');
        } else {
          setAutoSaveStatus('saved');
          setLastAutoSaveAt(new Date());
        }
      } catch (err) {
        setAutoSaveStatus('error');
      } finally {
        isSavingRef.current = false;
      }
    }, 2000) : null
  );

  // Immediate (non-debounced) save function for flush-on-close
  const immediateSave = useCallback(async () => {
    if (!onAutoSave || !formType || !peId) return false;
    if (isSavingRef.current) return false; // Skip if save already in progress
    isSavingRef.current = true;
    setAutoSaveStatus('saving');
    try {
      const res = await api.patch(`/performance/${peId}/draft`, { formType, data: { scores, comments, overallComment } });
      if (res.data?.warning) {
        onAutoSave?.({ message: res.data.warning, type: 'warning' });
        setAutoSaveStatus('error');
        return false;
      } else {
        setAutoSaveStatus('saved');
        setLastAutoSaveAt(new Date());
        return true;
      }
    } catch (err) {
      setAutoSaveStatus('error');
      return false;
    } finally {
      isSavingRef.current = false;
    }
  }, [onAutoSave, formType, peId, scores, comments, overallComment]);

  // Trigger auto-save by calling the stable debounced function
  const triggerAutoSave = useCallback(() => {
    if (!onAutoSave || !formType || !peId || !debouncedSaveRef.current) return;
    // Check if current status allows draft saving for this form type
    const allowedStatuses = {
      'self-rating': ['self-rating'],
      'supervisor-rating': ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review'],
      'evaluator2-rating': ['evaluator2-review'],
      'evaluator3-rating': ['evaluator3-review'],
      'deliberation': ['deliberation'],
    };
    const currentStatus = pe?.status;
    if (!allowedStatuses[formType]?.includes(currentStatus)) {
      // Status changed, don't attempt to save draft
      return;
    }
    debouncedSaveRef.current(peId, formType, { scores, comments, overallComment });
  }, [onAutoSave, formType, peId, scores, comments, overallComment, pe?.status]);

  // Expose immediateSave to parent for flush-on-close
  useImperativeHandle(ref, () => ({
    immediateSave,
  }), [immediateSave]);

  const changedFactors = useMemo(() => {
    const changed = new Set();
    EVALUATOR_RATEABLE_KEYS.forEach((key) => {
      const currentScore = scores?.[key] ?? null;
      const priorScore = priorScores?.[key] ?? 0;
      if (currentScore !== null && currentScore !== undefined && currentScore !== priorScore) {
        changed.add(key);
      }
    });
    return changed;
  }, [scores, priorScores]);

  const validationErrors = useMemo(() => {
    const errors = {};
    changedFactors.forEach((key) => {
      const comment = comments?.[key]?.trim() || '';
      if (comment.length < 10) {
        errors[key] = 'Comment required (minimum 10 characters) to apply changes.';
      }
    });
    // Overall comment is required for Evaluator 2/3
    if (showOverallComment && (!overallComment || overallComment.trim().length < 10)) {
      errors.overallComment = 'Overall comment required (minimum 10 characters) to explain the override.';
    }
    return errors;
  }, [changedFactors, comments, overallComment, showOverallComment]);

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const scoringKeysToUse = pe?.isLeadershipRole 
    ? SCORING_FACTOR_KEYS 
    : SCORING_FACTOR_KEYS.filter(key => key !== 'leadership');

  const computeTotal = (scoreObj) => scoringKeysToUse.reduce((sum, key) => {
    // If viewerIsHR is true, use edited score for all factors (including HR-only)
    // If viewerIsHR is false, only use edited score for evaluator-rateable factors
    const val = viewerIsHR
      ? scoreObj?.[key] ?? priorScores?.[key] ?? 0
      : EVALUATOR_RATEABLE_KEYS.includes(key)
        ? scoreObj?.[key] ?? priorScores?.[key] ?? 0
        : priorScores?.[key] ?? 0;
    return sum + Number(val);
  }, 0);

  const currentTotal = computeTotal(scores);
  const priorTotal = computeTotal(priorScores);

  const handleScoreChange = (key, value) => {
    // HR users can edit all factors, including HR-only factors
    // Non-HR users can only edit evaluator-rateable factors
    if (!viewerIsHR && !EVALUATOR_RATEABLE_KEYS.includes(key)) return;
    const updatedScores = { ...scores, [key]: Number(value) };
    setScores(updatedScores);
    onDirtyChange?.(true);
    // Trigger auto-save if enabled
    if (onAutoSave && formType && peId) {
      setHasUserInput(true);
      triggerAutoSave();
    }
  };

  const handleCommentChange = (key, value) => {
    const updatedComments = { ...comments, [key]: value };
    setComments(updatedComments);
    onDirtyChange?.(true);
    // Trigger auto-save if enabled
    if (onAutoSave && formType && peId) {
      setHasUserInput(true);
      triggerAutoSave();
    }
  };

  const handleSubmit = async () => {
    if (hasValidationErrors) {
      return; // Let parent handle validation error display
    }

    const changedData = {};
    const changedComments = {};

    changedFactors.forEach((key) => {
      changedData[key] = scores?.[key] ?? null;
      changedComments[key] = comments?.[key] || '';
    });

    await onSubmit({
      scores: changedData,
      comments: changedComments,
      overallComment,
      totalScore: currentTotal,
      priorTotal,
    });
    onDirtyChange?.(false);
    setSubmitConfirm(false);
  };

  const handleCancel = () => {
    setScores(priorScores || {});
    setComments({});
    setOverallComment('');
    onDirtyChange?.(false);
    onCancel?.();
  };

  const renderGroup = (group) => {
    const groupFactors = group.factors.filter((key) => scoringKeysToUse.includes(key));
    if (!groupFactors.length) return null;

    return (
      <div key={group.id} className="rounded-xl border border-gray-200 overflow-hidden">
        <div className="bg-brand-primary px-4 py-3">
          <p className="text-[13px] font-bold text-white">{group.label}</p>
          <p className="text-[11px] text-blue-200">{group.subtitle}</p>
        </div>

        <div className="space-y-3 p-3 bg-gray-50">
          {groupFactors.map((key) => renderFactorCard(key))}
        </div>
      </div>
    );
  };

  const renderFactorCard = (key) => {
    const factor = PE_CRITERIA[key];
    if (!factor) return null;

    const priorScore = priorScores?.[key] ?? 0;
    // If viewerIsHR is true, HR-only factors are editable regardless of EVALUATOR_RATEABLE_KEYS
    // If viewerIsHR is false, factor is read-only if it's in readOnlyKeys OR not in EVALUATOR_RATEABLE_KEYS
    const isReadOnly = viewerIsHR ? false : (readOnlyKeys.includes(key) || !EVALUATOR_RATEABLE_KEYS.includes(key));

    if (isReadOnly) {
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
            <p className="text-[13px] text-purple-700 font-medium">Read-only</p>
            <p className="text-[13px] text-purple-600 mt-1">
              This factor is reserved for HR and cannot be overridden.
            </p>
            <p className="text-[12px] text-purple-700 mt-2 font-semibold">
              Current score: {priorScore || '—'} / {factor.max}
            </p>
          </div>
        </div>
      );
    }

    const selectedScore = scores?.[key] ?? priorScore;
    const isChanged = scores?.[key] !== null && scores?.[key] !== undefined && scores[key] !== priorScore;
    const hasError = validationErrors[key];
    const commentValue = comments?.[key] || '';

    return (
      <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <div className="grid grid-cols-2 gap-4 items-start bg-brand-primary px-4 py-3">
          <div>
            <p className="text-[14px] font-semibold text-white">{factor.label}</p>
            <p className="text-[12px] text-blue-200 mt-0.5">{factor.description}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="text-[12px] font-semibold text-white bg-white/20 px-3 py-1 rounded">Max {factor.getMaxForRole?.(pe?.isLeadershipRole) ?? factor.max} pts</span>
            <span className="text-[12px] font-semibold text-blue-900 bg-blue-100 px-3 py-1 rounded">
              {priorLabel}: {priorScore} pts
            </span>
            {priorSecondaryScores?.[key] != null ? (
              <span className="text-[12px] font-semibold text-teal-900 bg-teal-100 px-3 py-1 rounded">
                {priorSecondaryLabel}: {priorSecondaryScores[key]} pts
              </span>
            ) : null}
          </div>
        </div>

        <div className="divide-y divide-gray-100">
          {(factor.getOptionsForRole?.(pe?.isLeadershipRole) ?? factor.options).map((option) => {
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
                  name={`override-${key}`}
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
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-[15px] font-semibold text-brand-primary">
            Override Scores
          </h4>
          <p className="text-[12px] text-gray-500 mt-1">
            Review {priorLabel} scores and override only when needed.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-[13px] text-yellow-800">
        Select a different score to override {priorLabel}. Changed factors require a comment of at least 10 characters.
      </div>

      <div className="space-y-4">
        {SECTION_GROUPS.map(renderGroup)}
      </div>

      {showOverallComment ? (
        <div className="space-y-2">
          <label className="block text-[12px] font-semibold text-gray-600 uppercase tracking-wider">
            Overall Comment <span className="text-red-500">*</span>
          </label>
          <textarea
            value={overallComment}
            onChange={(event) => {
              setOverallComment(event.target.value);
              onDirtyChange?.(true);
              // Trigger auto-save if enabled
              if (onAutoSave && formType && peId) {
                setHasUserInput(true);
                triggerAutoSave();
              }
            }}
            placeholder="Explain the reason for this override..."
            className={`w-full px-3 py-2 border rounded-lg text-[13px] resize-none focus:outline-none focus:ring-1 transition-colors ${
              validationErrors.overallComment
                ? 'border-red-300 bg-red-50 focus:border-red-400 focus:ring-red-300'
                : 'border-gray-200 bg-white focus:ring-brand-accent'
            }`}
            rows={3}
          />
          {validationErrors.overallComment && (
            <p className="text-[11px] text-red-600">{validationErrors.overallComment}</p>
          )}
        </div>
      ) : null}

      <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 space-y-2">
        <p className="text-[13px] text-blue-900">
          <span className="font-semibold">{priorLabel} Total:</span> {priorTotal}
        </p>
        <p className="text-[13px] text-blue-900">
          <span className="font-semibold">Override Total:</span> {currentTotal}
        </p>
        {changedFactors.size > 0 ? (
          <p className="text-[13px] text-blue-800">
            <span className="font-semibold">{changedFactors.size}</span> factor{changedFactors.size !== 1 ? 's' : ''} changed
          </p>
        ) : null}
      </div>

      <div className="flex items-center gap-2 justify-end pt-4 border-t border-gray-200">
        <Button size="sm" variant="secondary" onClick={handleCancel}>
          {cancelLabel}
        </Button>
        <Button
          size="sm"
          variant="primary"
          onClick={() => setSubmitConfirm(true)}
          isDisabled={hasValidationErrors}
        >
          {submitLabel}
        </Button>
      </div>

      <ConfirmDialog
        isOpen={submitConfirm}
        onClose={() => !submitting && setSubmitConfirm(false)}
        onConfirm={async () => {
          await handleSubmit();
        }}
        title="Submit Override"
        message="Are you sure you want to submit these override scores? This will replace the existing ratings with your submission."
        confirmLabel="Submit"
        variant="danger"
        tone="warning"
        isLoading={submitting}
      />
    </div>
  );
});

FactorScoreOverrideForm.displayName = 'FactorScoreOverrideForm';

export default FactorScoreOverrideForm;
