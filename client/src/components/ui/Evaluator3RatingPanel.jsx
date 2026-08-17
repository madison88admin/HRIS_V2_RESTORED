import { useState, useMemo, useEffect, useRef, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Button, EvaluationReferencePanel, FactorScoreOverrideForm, SideBySideEvaluationLayout } from './index';
import { AlertTriangle } from 'lucide-react';
import {
  PE_CRITERIA,
  SECTION_GROUPS,
  SCORING_FACTOR_KEYS,
  EVALUATOR_RATEABLE_KEYS,
  GRADE_COLORS,
  GRADE_COLORS_8,
  HR_RATEABLE_KEYS,
} from '../../constants/peCriteria';
import { getResolvedFactorScore, getActiveEvaluatorForFactor } from '../../utils/peScoreUtils';
import { formatDateTime } from '../../utils/formatDate';
import api from '../../lib/api';
import { FEATURE_FLAGS } from '../../constants/featureFlags';

const Evaluator3RatingPanel = forwardRef((props, ref) => {
  const {
    pe,
    onUpdate,
    onError,
    onSuccess,
    onDirtyChange,
    onActionTaken,
    onAutoSaveStatusChange,
    onRequestOverrideConfirm,
    onRequestAgreeConfirm,
    onModeChange,
  } = props;

  const [isEditMode, setIsEditMode] = useState(false);
  useEffect(() => {
    onModeChange?.(isEditMode);
  }, [isEditMode, onModeChange]);
  const [submitting, setSubmitting] = useState(false);

  const formRef = useRef(null); // Ref to access FactorScoreOverrideForm's immediateSave
  const [pendingData, setPendingData] = useState(null);

  // Forward auto-save status changes from FactorScoreOverrideForm to parent
  const handleAutoSaveStatusChange = useCallback((status, timestamp, draft) => {
    onAutoSaveStatusChange?.(status, timestamp, draft);
  }, [onAutoSaveStatusChange]);

  // Separate action required state from dirty state
  const [actionRequired, setActionRequired] = useState(true);
  const [isDirty, setIsDirty] = useState(false);

  // Mark action as required on mount (user must agree or override)
  useEffect(() => {
    onDirtyChange?.(false); // Form is not dirty initially
  }, [onDirtyChange]);

  // Track when user has taken action
  const handleActionTaken = useCallback(() => {
    setActionRequired(false);
    onActionTaken?.();
  }, [onActionTaken]);

  // Expose flushDraft function to parent for flush-on-close
  useImperativeHandle(ref, () => ({
    flushDraft: async () => {
      if (isEditMode && formRef.current?.immediateSave) {
        return await formRef.current.immediateSave();
      }
      return false; // No flush needed (not in edit mode)
    },
    enterEditMode: () => {
      handleEnterEditMode();
    },
    submitOverride: () => {
      if (isEditMode && formRef.current?.submit) {
        formRef.current.submit();
      }
    },
    submitAgree: () => {
      handleAgree();
    },
  }), [isEditMode]);

  const scoringKeysToUse = pe?.isLeadershipRole 
    ? SCORING_FACTOR_KEYS 
    : SCORING_FACTOR_KEYS.filter(key => key !== 'leadership');

  const evaluator1Scores = useMemo(() => {
    return scoringKeysToUse.reduce((acc, key) => {
      // Get actual Evaluator 1 scores (supervisor) not resolved scores
      acc[key] = pe?.scores?.[key]?.supervisor ?? 0;
      return acc;
    }, {});
  }, [pe?.scores, scoringKeysToUse]);

  const resolvedScores = useMemo(() => {
    return scoringKeysToUse.reduce((acc, key) => {
      acc[key] = getResolvedFactorScore(pe, key);
      return acc;
    }, {});
  }, [pe, scoringKeysToUse]);

  const resolvedComments = useMemo(() => {
    return scoringKeysToUse.reduce((acc, key) => {
      const active = getActiveEvaluatorForFactor(pe, key);
      if (active.hasEvaluator3) {
        acc[key] = pe?.evaluator3FactorComments?.[key] || '';
      } else if (active.hasEvaluator2) {
        acc[key] = pe?.evaluator2FactorComments?.[key] || '';
      } else {
        acc[key] = pe?.factorComments?.[key] || '';
      }
      return acc;
    }, {});
  }, [pe, scoringKeysToUse]);

  const resolvedOverallComment = pe?.evaluator3OverallComment || pe?.evaluator2OverallComment || pe?.overallComment || '';

  const evaluator2Scores = useMemo(() => {
    return scoringKeysToUse.reduce((acc, key) => {
      const active = getActiveEvaluatorForFactor(pe, key);
      acc[key] = active.hasEvaluator2 ? (pe?.evaluator2Scores?.[key] ?? null) : null;
      return acc;
    }, {});
  }, [pe, scoringKeysToUse]);

  const evaluator1Total = scoringKeysToUse.reduce((sum, key) => sum + (evaluator1Scores[key] || 0), 0);
  const resolvedTotal = scoringKeysToUse.reduce((sum, key) => sum + (resolvedScores[key] || 0), 0);

  const handleSubmit = async ({ scores, comments, overallComment }) => {
    try {
      setSubmitting(true);

      const response = await api.patch(`/performance/${pe._id}/evaluator3-rating`, {
        scores,
        comments,
        overallComment,
      });

      const updated = response.data?.data || {};
      
      // Ensure draft fields are explicitly cleared after final submission
      // This prevents restore toast from firing if modal is re-entered before full refetch
      if (updated) {
        updated.draftEvaluator3SavedAt = null;
        updated.draftEvaluator3Scores = {};
        updated.draftEvaluator3Comments = {};
        updated.draftEvaluator3OverallComment = '';
      }
      
      onUpdate?.(updated);
      onSuccess?.('Evaluator 3 override submitted. Notifications sent to Evaluator 1 and 2.');
      setIsEditMode(false);
      setIsDirty(false);
      onDirtyChange?.(false);
      handleActionTaken();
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
    setIsDirty(false);
    onDirtyChange?.(false);
    // Option A: Cancel does NOT delete the draft - it just closes the form
  };

  const handleEnterEditMode = useCallback(() => {
    // Check for existing draft and restore it
    const draftSavedAt = pe?.draftEvaluator3SavedAt;
    const finalRatedAt = pe?.evaluator3RatedAt;

    let initialDraftData = null;
    if (draftSavedAt && (!finalRatedAt || new Date(draftSavedAt) > new Date(finalRatedAt))) {
      // Draft is newer or no final submission exists - restore it
      initialDraftData = {
        scores: { ...evaluator1Scores, ...(pe?.draftEvaluator3Scores || {}) },
        comments: { ...pe?.evaluator3FactorComments, ...(pe?.draftEvaluator3Comments || {}) },
        overallComment: pe?.draftEvaluator3OverallComment || '',
      };
      onAutoSaveStatusChange?.('saved', new Date(draftSavedAt));
      onSuccess?.('Draft restored — not yet submitted.');
    }

    setPendingData(initialDraftData);
    setIsEditMode(true);
  }, [pe, onSuccess, onAutoSaveStatusChange]);

  const handleAgree = async () => {
    try {
      setSubmitting(true);
      const response = await api.patch(`/performance/${pe._id}/evaluator3-rating/agree`);
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Agreed with previous evaluator scores. Status transitioned.');
      setIsDirty(false);
      onDirtyChange?.(false);
      handleActionTaken();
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
    const evaluator2Score = evaluator2Scores[key] ?? null;
    const resolvedScore = resolvedScores[key] ?? 0;
    const active = getActiveEvaluatorForFactor(pe, key);
    const referenceLabel = active.label;
    const evaluator1Option = factor.options?.find((option) => Number(option.score) === Number(evaluator1Score));
    const evaluator2Option = evaluator2Score != null ? factor.options?.find((option) => Number(option.score) === Number(evaluator2Score)) : null;
    const resolvedOption = factor.options?.find((option) => Number(option.score) === Number(resolvedScore));
    const evaluator1Color = evaluator1Option ? (GRADE_COLORS[evaluator1Option.grade] || GRADE_COLORS_8[evaluator1Option.grade]) : null;
    const evaluator2Color = evaluator2Option ? (GRADE_COLORS[evaluator2Option.grade] || GRADE_COLORS_8[evaluator2Option.grade]) : null;
    const resolvedColor = resolvedOption ? (GRADE_COLORS[resolvedOption.grade] || GRADE_COLORS_8[resolvedOption.grade]) : null;

    return (
      <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-4 py-3">
          <div>
            <p className="text-[13px] font-semibold text-brand-primary">{factor.label}</p>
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
            {evaluator2Score != null ? (
              <div className="min-w-[104px] rounded border border-orange-200 bg-orange-50 px-3 py-2 text-right">
                <div className="text-[10px] font-semibold text-orange-700 uppercase tracking-wider mb-1">
                  Evaluator 2
                </div>
                <div className="flex items-center justify-end gap-2">
                  {evaluator2Option ? (
                    <span
                      className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                      style={{ background: evaluator2Color?.bg, color: evaluator2Color?.text, borderColor: evaluator2Color?.border }}
                    >
                      {evaluator2Option.grade}
                    </span>
                  ) : null}
                  <span className="text-[16px] font-bold text-orange-800">{evaluator2Score}</span>
                </div>
              </div>
            ) : null}
            <div className="min-w-[104px] rounded border border-teal-200 bg-teal-50 px-3 py-2 text-right">
              <div className="text-[10px] font-semibold text-teal-700 uppercase tracking-wider mb-1">
                {referenceLabel}
              </div>
              <div className="flex items-center justify-end gap-2">
                {resolvedOption ? (
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    style={{ background: resolvedColor?.bg, color: resolvedColor?.text, borderColor: resolvedColor?.border }}
                  >
                    {resolvedOption.grade}
                  </span>
                ) : null}
                <span className="text-[16px] font-bold text-teal-800">
                  {resolvedScore}<span className="text-[11px] text-gray-500 font-normal ml-1">/ {factor.max}</span>
                </span>
              </div>
            </div>
          </div>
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
    <div className={`evaluation-evaluator-panel flex min-h-0 flex-1 flex-col ${isEditMode ? '' : 'space-y-4'}`}>
      {/* ── Acknowledgement & Discussion Info ── */}
      {(pe?.acknowledgedAt || pe?.discussionDoneAt) && (
        <div className="rounded-lg border border-purple-200 bg-purple-50 p-4 space-y-1 text-[13px] text-purple-800">
          {pe?.acknowledgedAt && (
            <p><strong>Acknowledged on:</strong> {formatDateTime(pe.acknowledgedAt)}</p>
          )}
          {pe?.discussionDoneAt && (
            <>
              <p><strong>Discussion held:</strong> {formatDateTime(pe.discussionDoneAt)}</p>
              <p><strong>Location:</strong> {pe.discussionLocation || '—'}</p>
            </>
          )}
          {pe?.deliberationDiscussionDoneAt && (
            <>
              <p><strong>Deliberation Discussion held:</strong> {formatDateTime(pe.deliberationDiscussionDoneAt)}</p>
            </>
          )}
        </div>
      )}

      {isEditMode ? (
        <SideBySideEvaluationLayout
          enabled={FEATURE_FLAGS.ENABLE_SIDE_BY_SIDE_OVERRIDE}
          resetKey={`${pe?._id}-${pe?.status}-${isEditMode}`}
          summaryTitle="Resolved Evaluation Reference"
          formTitle="Evaluator 3 Override Form"
          showTitles={false}
          summaryPanel={
            <EvaluationReferencePanel
              pe={pe}
              mode="evaluator3"
              title="Current Scores & Comments"
              description="Review the latest resolved score and the evaluator source attached to each factor before overriding."
              compactSummary
            />
          }
          formPanel={
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[14px] text-amber-800">
                <p className="text-[15px] font-semibold mb-1">Evaluator 3 Review Guidelines</p>
                <p>Review the previous evaluator's scores and change only the factors that require an override. Add a clear comment for every changed score.</p>
              </div>
              <p className="text-[17px] font-bold text-brand-primary px-1">Section A — Evaluator 3 Review</p>
              <FactorScoreOverrideForm
                ref={formRef}
                pe={pe}
                priorScores={resolvedScores}
                priorLabel="Current Resolved"
                priorComments={resolvedComments}
                priorOverallComment={resolvedOverallComment}
                priorSecondaryScores={evaluator2Scores}
                priorSecondaryLabel="Evaluator 2"
                readOnlyKeys={HR_RATEABLE_KEYS}
                viewerIsHR={false}
                onSubmit={handleSubmit}
                onCancel={handleCancel}
                submitLabel="Submit Override"
                cancelLabel="Cancel"
                showOverallComment={true}
                showPriorReference={false}
                onDirtyChange={(dirty) => { setIsDirty(dirty); onDirtyChange?.(dirty); }}
                initialDraftData={pendingData}
                onAutoSave={(toast) => onError?.(toast.message)}
                formType="evaluator3-rating"
                submitting={submitting}
                showOverrideHeader={false}
                peId={pe._id}
                onAutoSaveStatusChange={handleAutoSaveStatusChange}
              />
            </div>
          }
          />
      ) : (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-5 shadow-md space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 flex-shrink-0 text-amber-600" size={20} />
            <div>
              <h4 className="text-[15px] font-semibold text-amber-900">Action Required: Review and Agree/Override Scores</h4>
              <p className="mt-1 text-[12px] text-amber-700">You must either agree with these scores or override them to proceed.</p>
            </div>
          </div>
          <EvaluationReferencePanel
            pe={pe}
            mode="evaluator3"
            title="Current Scores & Comments"
            description="Review the latest resolved evaluation and comments below before agreeing or overriding the scores."
            summaryOnly
          />

          <div className="flex items-center justify-end gap-2">
              <Button size="md" variant="secondary" onClick={() => onRequestAgreeConfirm?.()} isLoading={submitting}>
                Agree with Scores
              </Button>
              <Button size="md" variant="primary" onClick={() => onRequestOverrideConfirm?.()}>
                Override Scores
              </Button>
          </div>
        </div>
        )}
    </div>
  );
});

Evaluator3RatingPanel.displayName = 'Evaluator3RatingPanel';

export default Evaluator3RatingPanel;
