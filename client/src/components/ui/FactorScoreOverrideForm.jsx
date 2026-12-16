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
    priorComments = {}, // Prior evaluator comments by factor key
    priorOverallComment = '', // Prior evaluator overall comment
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
    showPriorReference = true, // Hide duplicated prior score/comment details when a reference panel is beside the form
    submitting = false, // External submitting state from parent
    showOverrideHeader = true,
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
  const savePromiseRef = useRef(null);
  const saveConfigRef = useRef({ onAutoSave, formType, peId, onAutoSaveStatusChange });
  saveConfigRef.current = { onAutoSave, formType, peId, onAutoSaveStatusChange };
  const autoSaveStatusHandlerRef = useRef(onAutoSaveStatusChange);
  autoSaveStatusHandlerRef.current = onAutoSaveStatusChange;

  // Notify parent of auto-save status changes
  useEffect(() => {
    autoSaveStatusHandlerRef.current?.(autoSaveStatus, lastAutoSaveAt);
  }, [autoSaveStatus, lastAutoSaveAt]);

  const persistDraft = useCallback(async (data) => {
    const {
      onAutoSave: notify,
      formType: currentFormType,
      peId: currentPeId,
      onAutoSaveStatusChange: notifyStatus,
    } = saveConfigRef.current;
    if (!notify || !currentFormType || !currentPeId) return false;

    // If a previous request is still running, wait for it before writing the
    // latest form state so a close cannot silently lose the newer draft.
    if (isSavingRef.current && savePromiseRef.current) {
      await savePromiseRef.current;
    }

    isSavingRef.current = true;
    setAutoSaveStatus('saving');
    const request = api.patch(`/performance/${currentPeId}/draft`, {
      formType: currentFormType,
      data,
    }).then((res) => {
      if (res.data?.warning) {
        notify({ message: res.data.warning, type: 'warning' });
        setAutoSaveStatus('error');
        return false;
      }
      setAutoSaveStatus('saved');
      const savedAt = new Date();
      setLastAutoSaveAt(savedAt);
      notifyStatus?.('saved', savedAt, {
        formType: currentFormType,
        data,
      });
      return res.data?.data || true;
    }).catch(() => {
      setAutoSaveStatus('error');
      return false;
    }).finally(() => {
      isSavingRef.current = false;
    });

    savePromiseRef.current = request;
    return request;
  }, []);

  // Create the debounced save function once. The latest callback/config is
  // read through refs, so parent re-renders cannot cancel the debounce.
  const debouncedSaveRef = useRef(
    debounce((data) => {
      savePromiseRef.current = persistDraft(data);
    }, 2000)
  );

  const scoringKeysToUse = pe?.isLeadershipRole
    ? SCORING_FACTOR_KEYS
    : SCORING_FACTOR_KEYS.filter((key) => key !== 'leadership');
  const overrideableKeys = viewerIsHR ? scoringKeysToUse : EVALUATOR_RATEABLE_KEYS;

  useEffect(() => () => {
    debouncedSaveRef.current?.cancel?.();
  }, []);

  // Immediate (non-debounced) save function for flush-on-close
  const immediateSave = useCallback(async () => {
    if (!onAutoSave || !formType || !peId) return false;
    debouncedSaveRef.current?.cancel?.();
    const data = { scores, comments, overallComment };
    return Boolean(await persistDraft(data));
  }, [onAutoSave, formType, peId, scores, comments, overallComment]);

  // Trigger auto-save by calling the stable debounced function
  const triggerAutoSave = useCallback((nextData = { scores, comments, overallComment }) => {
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
    // Show feedback immediately while the debounce window collects rapid edits.
    setAutoSaveStatus('saving');
    debouncedSaveRef.current(nextData);
  }, [onAutoSave, formType, peId, scores, comments, overallComment, pe?.status]);

  const changedFactors = useMemo(() => {
    const changed = new Set();
    overrideableKeys.forEach((key) => {
      const currentScore = scores?.[key] ?? null;
      const priorScore = priorScores?.[key] ?? 0;
      if (currentScore !== null && currentScore !== undefined && currentScore !== priorScore) {
        changed.add(key);
      }
    });
    return changed;
  }, [scores, priorScores, overrideableKeys]);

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
      triggerAutoSave({ scores: updatedScores, comments, overallComment });
    }
  };

  const handleCommentChange = (key, value) => {
    const updatedComments = { ...comments, [key]: value };
    setComments(updatedComments);
    onDirtyChange?.(true);
    // Trigger auto-save if enabled
    if (onAutoSave && formType && peId) {
      setHasUserInput(true);
      triggerAutoSave({ scores, comments: updatedComments, overallComment });
    }
  };

  const handleSubmit = async () => {
    if (hasValidationErrors) {
      return; // Let parent handle validation error display
    }

    if (changedFactors.size === 0) {
      return; // Nothing changed — overrides only apply to changed factors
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

  // Expose methods only after the submit handler has been initialized.
  useImperativeHandle(ref, () => ({
    immediateSave,
    submit: handleSubmit,
  }), [immediateSave, handleSubmit]);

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
        <div className="bg-gradient-to-r from-slate-600 to-slate-800 px-4 py-3">
          <p className="text-[17px] font-bold text-white">{group.label}</p>
          <p className="text-[14px] text-white/80">{group.subtitle}</p>
        </div>

        <div className="space-y-4 p-4 bg-gray-50">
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
            <p className="text-[17px] font-semibold text-gray-700">{factor.label}</p>
            <p className="text-[14px] text-gray-500 mt-0.5">{factor.description}</p>
            </div>
            <span className="text-[13px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium flex-shrink-0">
              Max {factor.max} pts
            </span>
          </div>
          <div className="px-4 py-4 bg-purple-50 border-t border-purple-100">
            <p className="text-[15px] text-purple-700 font-medium">Read-only</p>
            <p className="text-[14px] text-purple-600 mt-1">
              This factor is reserved for HR and cannot be overridden.
            </p>
            <p className="text-[13px] text-purple-700 mt-2 font-semibold">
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
    const priorComment = priorComments?.[key] || '';

    return (
      <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <div className="grid grid-cols-2 gap-4 items-start bg-brand-primary px-4 py-3">
          <div>
            <p className="text-[17px] font-semibold text-white">{factor.label}</p>
            <p className="text-[14px] text-blue-200 mt-0.5">{factor.description}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="text-[13px] font-semibold text-white bg-white/20 px-3 py-1 rounded">Max {factor.getMaxForRole?.(pe?.isLeadershipRole) ?? factor.max} pts</span>
            {showPriorReference ? (
              <>
                <span className="text-[13px] font-semibold text-blue-900 bg-blue-100 px-3 py-1 rounded">
                  {priorLabel}: {priorScore} pts
                </span>
                {priorSecondaryScores?.[key] != null ? (
                  <span className="text-[13px] font-semibold text-teal-900 bg-teal-100 px-3 py-1 rounded">
                    {priorSecondaryLabel}: {priorSecondaryScores[key]} pts
                  </span>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        {/* Show prior comment if exists */}
        {showPriorReference && priorComment && priorComment.trim() && (
          <div className="px-4 py-2 bg-blue-50 border-t border-blue-100">
            <p className="text-[13px] font-semibold text-blue-700 uppercase mb-1">{priorLabel} Comment</p>
            <p className="text-[14px] text-gray-700 italic leading-relaxed">"{priorComment}"</p>
          </div>
        )}

        <div className="divide-y divide-gray-100">
          {(factor.getOptionsForRole?.(pe?.isLeadershipRole) ?? factor.options).map((option) => {
            const isSelected = Number(selectedScore) === Number(option.score);
            const gradeColor = GRADE_COLORS[option.grade] || GRADE_COLORS_8[option.grade];

            return (
              <label
                key={option.score}
                className={`flex items-start gap-3 px-4 py-3 transition-colors cursor-pointer ${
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
                  className="sr-only peer"
                />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
                    isSelected ? 'border-brand-accent' : 'border-gray-400'
                  }`}
                >
                  {isSelected ? <span className="h-3 w-3 rounded-full bg-brand-accent" /> : null}
                </span>
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border"
                    style={{ background: gradeColor?.bg, color: gradeColor?.text, borderColor: gradeColor?.border }}
                  >
                    {option.grade}
                  </span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">
                    {option.score} pts
                  </span>
                  <span className={`text-[15px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>
                    {option.text}
                  </span>
                </div>
              </label>
            );
          })}
        </div>

        <div className="border-t border-gray-100 px-4 py-4 bg-gray-50 space-y-2">
          {isChanged ? (
            <>
            <label className="block text-[15px] font-semibold text-gray-600 uppercase tracking-wider">
                Override Comment <span className="text-red-500">*</span>
              </label>
              <textarea
                value={commentValue}
                onChange={(event) => handleCommentChange(key, event.target.value)}
                placeholder={`Explain the score change for ${factor.label}...`}
                className={`w-full px-3 py-2 border rounded-lg text-[15px] resize-none focus:outline-none focus:ring-1 transition-colors ${
                  hasError
                    ? 'border-red-300 bg-red-50 focus:border-red-400 focus:ring-red-300'
                    : 'border-gray-200 bg-white focus:ring-brand-accent'
                }`}
                rows={3}
              />
              {hasError ? (
                <p className="text-[13px] text-red-500">{hasError}</p>
              ) : (
                <p className="text-[13px] text-gray-500">{commentValue.length} characters</p>
              )}
            </>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {showOverrideHeader && (
        <>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-[17px] font-semibold text-brand-primary">Override Scores</h4>
              <p className="text-[14px] text-gray-500 mt-1">Review {priorLabel} scores and override only when needed.</p>
            </div>
          </div>
          <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-[14px] text-yellow-800">
            Select a different score to override {priorLabel}. Changed factors require a comment of at least 10 characters.
          </div>
        </>
      )}

      <div className="space-y-4">
        {SECTION_GROUPS.map(renderGroup)}
      </div>

      {showOverallComment ? (
        <div className="space-y-2">
          {/* Show prior overall comment if exists */}
          {showPriorReference && priorOverallComment && priorOverallComment.trim() && (
            <div className="px-4 py-3 bg-blue-50 rounded-lg border border-blue-200">
              <p className="text-[13px] font-semibold text-blue-700 uppercase mb-1">{priorLabel} Overall Comment</p>
              <p className="text-[14px] text-gray-700 italic leading-relaxed">"{priorOverallComment}"</p>
            </div>
          )}

          <label className="block text-[15px] font-semibold text-gray-600 uppercase tracking-wider">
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
                triggerAutoSave({ scores, comments, overallComment: event.target.value });
              }
            }}
            placeholder="Explain the reason for this override..."
            className={`w-full px-3 py-2 border rounded-lg text-[15px] resize-none focus:outline-none focus:ring-1 transition-colors ${
              validationErrors.overallComment
                ? 'border-red-300 bg-red-50 focus:border-red-400 focus:ring-red-300'
                : 'border-gray-200 bg-white focus:ring-brand-accent'
            }`}
            rows={3}
          />
          {validationErrors.overallComment && (
            <p className="text-[13px] text-red-600">{validationErrors.overallComment}</p>
          )}
        </div>
      ) : null}

      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-center">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-blue-700">{priorLabel} Total</p>
            <p className="mt-1 text-[26px] font-bold leading-none text-blue-900">{priorTotal}</p>
            <p className="mt-1 text-[12px] text-blue-700">points</p>
          </div>
          <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-center">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-green-700">Override Total</p>
            <p className="mt-1 text-[26px] font-bold leading-none text-green-900">{currentTotal}</p>
            <p className="mt-1 text-[12px] text-green-700">points</p>
          </div>
        </div>
        {changedFactors.size > 0 ? (
          <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[14px] text-blue-800">
            <span className="font-semibold">{changedFactors.size}</span> factor{changedFactors.size !== 1 ? 's' : ''} changed
          </p>
        ) : (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[14px] text-amber-800">
            No scores changed. If you agree with the current ratings, use{' '}
            <span className="font-semibold">Agree with Scores</span> instead — overrides are only for changing scores.
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 justify-end pt-4 border-t border-gray-200">
        <Button size="md" variant="secondary" onClick={handleCancel}>
          {cancelLabel}
        </Button>
        <Button
          size="md"
          variant="primary"
          onClick={() => setSubmitConfirm(true)}
          isDisabled={hasValidationErrors || changedFactors.size === 0}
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
        message="Are you sure you want to submit these override scores? This will replace the existing ratings with your submission. Once submitted, this action cannot be undone."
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
