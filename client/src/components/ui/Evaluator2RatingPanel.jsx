import { useState, useMemo, useEffect, useRef, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Button, FactorScoreOverrideForm, Modal } from './index';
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
  } = props;

  const [isEditMode, setIsEditMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitConfirm, setSubmitConfirm] = useState(null);
  const [pendingData, setPendingData] = useState(null);

  const formRef = useRef(null); // Ref to access FactorScoreOverrideForm's immediateSave

  // Forward auto-save status changes from FactorScoreOverrideForm to parent
  const handleAutoSaveStatusChange = useCallback((status, timestamp) => {
    onAutoSaveStatusChange?.(status, timestamp);
  }, [onAutoSaveStatusChange]);

  // Mark form as dirty on mount to require action before closing
  useEffect(() => {
    onDirtyChange?.(true);
  }, [onDirtyChange]);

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
      onDirtyChange?.(false);
      onActionTaken?.();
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
    onDirtyChange?.(false);
    // Option A: Cancel does NOT delete the draft - it just closes the form
  };

  const handleEnterEditMode = useCallback(() => {
    // Check for existing draft and restore it
    const draftSavedAt = pe?.draftEvaluator2SavedAt;
    const finalRatedAt = pe?.evaluator2RatedAt;

    let initialDraftData = null;
    if (draftSavedAt && (!finalRatedAt || new Date(draftSavedAt) > new Date(finalRatedAt))) {
      // Draft is newer or no final submission exists - restore it
      initialDraftData = {
        scores: pe?.draftEvaluator2Scores || {},
        comments: pe?.draftEvaluator2Comments || {},
        overallComment: pe?.draftEvaluator2OverallComment || '',
      };
      onSuccess?.('Draft restored — not yet submitted.');
    }

    setPendingData(initialDraftData);
    setIsEditMode(true);
  }, [pe, onSuccess]);

  const handleAgree = async () => {
    try {
      setSubmitting(true);
      const response = await api.patch(`/performance/${pe._id}/evaluator2-rating/agree`);
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Agreed with Evaluator 1 scores. Status transitioned.');
      onDirtyChange?.(false);
      onActionTaken?.();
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
  const hasActed = hasSubmittedScores || pe?.evaluator2AgreedWithEvaluator1;

  if (hasActed) {
    return null;
  }

  return (
    <div className="space-y-4">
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

      <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-5 shadow-md space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="text-amber-600 flex-shrink-0" size={20} />
            <div>
              <h4 className="text-[15px] font-semibold text-amber-900">
                Action Required: Review and Agree/Override Scores
              </h4>
            <p className="text-[12px] text-amber-700 mt-1">
              You must either agree with these scores or override them to proceed. This action is required before the evaluation can move forward.
            </p>
          </div>
        </div>
      </div>

      {isEditMode ? (
        <FactorScoreOverrideForm
          ref={formRef}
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
          onDirtyChange={onDirtyChange}
          initialDraftData={pendingData}
          onAutoSave={(toast) => onError?.(toast.message)}
          formType="evaluator2-rating"
          peId={pe._id}
          onAutoSaveStatusChange={handleAutoSaveStatusChange}
          submitting={submitting}
        />
      ) : (
        <>
          {/* 3-column layout */}
          <div className="grid grid-cols-3 gap-4">
            {SECTION_GROUPS.map(renderGroup)}
          </div>

          <div className="mt-6 space-y-4">
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200 space-y-2">
              <p className="text-[13px] text-blue-900">
                <span className="font-semibold">Evaluator 1 Total:</span> {evaluator1Total}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => onRequestAgreeConfirm?.()} isLoading={submitting}>
                Agree with Scores
              </Button>
              <Button size="sm" variant="primary" onClick={() => onRequestOverrideConfirm?.()}>
                Override Scores
              </Button>
            </div>
          </div>
        </>
        )}
      </div>
    </div>
  );
});

Evaluator2RatingPanel.displayName = 'Evaluator2RatingPanel';

export default Evaluator2RatingPanel;
