import { useState, useMemo, useEffect, useRef, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Button, EvaluationReferencePanel, FactorScoreOverrideForm, Modal, SideBySideEvaluationLayout } from './index';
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
import { getResolvedFactorScore } from '../../utils/peScoreUtils';
import { formatDateTime } from '../../utils/formatDate';
import api from '../../lib/api';
import { FEATURE_FLAGS } from '../../constants/featureFlags';

const Evaluator2RatingPanel = forwardRef((props, ref) => {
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
  const [submitConfirm, setSubmitConfirm] = useState(null);
  const [pendingData, setPendingData] = useState(null);

  const formRef = useRef(null); // Ref to access FactorScoreOverrideForm's immediateSave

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
      acc[key] = getResolvedFactorScore(pe, key);
      return acc;
    }, {});
  }, [pe, scoringKeysToUse]);

  const evaluator1Comments = useMemo(() => {
    return scoringKeysToUse.reduce((acc, key) => {
      acc[key] = pe?.factorComments?.[key] || '';
      return acc;
    }, {});
  }, [pe, scoringKeysToUse]);

  const evaluator1OverallComment = pe?.overallComment || '';

  const evaluator1Total = scoringKeysToUse.reduce((sum, key) => sum + (evaluator1Scores[key] || 0), 0);

  const handleSubmit = async ({ scores, comments, overallComment }) => {
    try {
      setSubmitting(true);

      const response = await api.patch(`/performance/${pe._id}/evaluator2-rating`, {
        scores,
        comments,
        overallComment,
      });

      const updated = response.data?.data || {};
      
      // Ensure draft fields are explicitly cleared after final submission
      // This prevents restore toast from firing if modal is re-entered before full refetch
      if (updated) {
        updated.draftEvaluator2SavedAt = null;
        updated.draftEvaluator2Scores = {};
        updated.draftEvaluator2Comments = {};
        updated.draftEvaluator2OverallComment = '';
      }
      
      onUpdate?.(updated);
      onSuccess?.('Evaluator 2 override submitted. Status transitioned.');
      setIsEditMode(false);
      setSubmitConfirm(null);
      setPendingData(null);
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
    const draftSavedAt = pe?.draftEvaluator2SavedAt;
    const finalRatedAt = pe?.evaluator2RatedAt;

    let initialDraftData = null;
    if (pe?.evaluator2ReopenForEdit) {
      initialDraftData = {
        scores: { ...evaluator1Scores, ...(pe?.evaluator2Scores || {}) },
        comments: { ...pe?.evaluator2FactorComments },
        overallComment: pe?.evaluator2OverallComment || '',
      };
      onSuccess?.('Existing Evaluator 2 rating reopened for editing.');
    } else if (draftSavedAt && (!finalRatedAt || new Date(draftSavedAt) > new Date(finalRatedAt))) {
      // Draft is newer or no final submission exists - restore it
      initialDraftData = {
        scores: { ...evaluator1Scores, ...(pe?.draftEvaluator2Scores || {}) },
        comments: { ...pe?.evaluator2FactorComments, ...(pe?.draftEvaluator2Comments || {}) },
        overallComment: pe?.draftEvaluator2OverallComment || '',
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
      const response = await api.patch(`/performance/${pe._id}/evaluator2-rating/agree`);
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Agreed with Evaluator 1 scores. Status transitioned.');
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

    const referenceScore = evaluator1Scores[key] ?? 0;
    const selectedOption = factor.options?.find((option) => Number(option.score) === Number(referenceScore));
    const gradeColor = selectedOption ? (GRADE_COLORS[selectedOption.grade] || GRADE_COLORS_8[selectedOption.grade]) : null;
    const isHrOnly = factor.hrOnly;

    return (
      <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <div className="grid grid-cols-[1fr_auto] gap-4 items-center px-4 py-3">
          <div>
            <p className="text-[13px] font-semibold text-brand-primary">{factor.label}</p>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
              {isHrOnly ? 'HR' : 'Evaluator 1'}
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
      </div>
    );
  };


  // Hide panel entirely if Evaluator 2 has already acted (submitted or agreed)
  // Check if evaluator2Scores has any non-null values, not just if the object exists
  const hasSubmittedScores = pe?.evaluator2Scores && Object.values(pe?.evaluator2Scores).some(val => val !== null && val !== undefined);
  const hasActed = !pe?.evaluator2ReopenForEdit && (hasSubmittedScores || pe?.evaluator2AgreedWithEvaluator1);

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
            summaryTitle="Evaluator 1 Reference"
            formTitle="Evaluator 2 Override Form"
            showTitles={false}
            summaryPanel={
              <EvaluationReferencePanel
                pe={pe}
                mode="evaluator2"
                title="Evaluator 1 Scores & Comments"
                description="Review the prior evaluation before changing any scores. Only changed factors require override comments."
                compactSummary
              />
            }
            formPanel={(
              <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[14px] text-amber-800">
                <p className="text-[15px] font-semibold mb-1">Evaluator 2 Review Guidelines</p>
                <p>Review Evaluator 1's scores and change only the factors that require an override. Add a clear comment for every changed score.</p>
              </div>
              <p className="text-[17px] font-bold text-brand-primary px-1">Section A — Evaluator 2 Review</p>
              <FactorScoreOverrideForm
                ref={formRef}
                pe={pe}
                priorScores={evaluator1Scores}
                priorLabel="Evaluator 1"
                priorComments={evaluator1Comments}
                priorOverallComment={evaluator1OverallComment}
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
              formType="evaluator2-rating"
              peId={pe._id}
              onAutoSaveStatusChange={handleAutoSaveStatusChange}
                submitting={submitting}
                showOverrideHeader={false}
              />
                </div>
              )}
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
            mode="evaluator2"
            title="Evaluator 1 Scores & Comments"
            description="Review the prior evaluation and comments below before agreeing or overriding the scores."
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

Evaluator2RatingPanel.displayName = 'Evaluator2RatingPanel';

export default Evaluator2RatingPanel;
