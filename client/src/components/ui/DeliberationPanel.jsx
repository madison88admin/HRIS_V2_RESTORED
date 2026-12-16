import { useState, useMemo, useRef, useImperativeHandle, forwardRef } from 'react';
import { Button, EvaluationReferencePanel, FactorScoreOverrideForm, Modal, SideBySideEvaluationLayout } from './index';
import { SCORING_FACTOR_KEYS, HR_RATEABLE_KEYS } from '../../constants/peCriteria';
import { getResolvedFactorScore, getResolvedTotalScore } from '../../utils/peScoreUtils';
import { useAuthStore } from '../../store/authStore';
import api from '../../lib/api';
import { FEATURE_FLAGS } from '../../constants/featureFlags';

const DeliberationPanel = forwardRef((props, ref) => {
  const {
    pe,
    onUpdate,
    onError,
    onSuccess,
    onDirtyChange,
    onAutoSaveStatusChange,
  } = props;
  const { user } = useAuthStore();
  const [isOverrideMode, setIsOverrideMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [agreeConfirm, setAgreeConfirm] = useState(null);
  const [overrideConfirm, setOverrideConfirm] = useState(null);
  const [submitOverrideConfirm, setSubmitOverrideConfirm] = useState(null);
  const [pendingOverrideData, setPendingOverrideData] = useState(null);
  const formRef = useRef(null);

  // HR/Admin role check - same pattern as AdminPerformance.jsx
  const isHRAdmin = ['super-admin', 'admin', 'hr'].includes(user?.role);

  // Compute the current resolved scores using the shared utility
  const scoringKeysToUse = pe?.isLeadershipRole 
    ? SCORING_FACTOR_KEYS 
    : SCORING_FACTOR_KEYS.filter(key => key !== 'leadership');
  
  const resolvedScores = useMemo(() => {
    return scoringKeysToUse.reduce((acc, key) => {
      acc[key] = getResolvedFactorScore(pe, key);
      return acc;
    }, {});
  }, [pe, scoringKeysToUse]);

  const currentResolvedScore = getResolvedTotalScore(pe);

  const initialDraftData = useMemo(() => ({
    scores: pe?.draftDeliberationScores || {},
    comments: pe?.draftDeliberationComments || {},
    overallComment: pe?.draftDeliberationOverallComment || '',
  }), [pe?.draftDeliberationScores, pe?.draftDeliberationComments, pe?.draftDeliberationOverallComment]);

  useImperativeHandle(ref, () => ({
    flushDraft: async () => {
      if (isOverrideMode && formRef.current?.immediateSave) {
        return await formRef.current.immediateSave();
      }
      return false;
    },
  }), [isOverrideMode]);

  const handleAgree = async () => {
    try {
      setSubmitting(true);
      // Agree: submit the current resolved score as the deliberationScore
      const response = await api.patch(`/performance/${pe._id}/deliberation`, {
        deliberationScore: currentResolvedScore,
      });
      const updated = response.data?.data || {};
      onUpdate?.(updated);
      onSuccess?.('Agreed with current evaluation score. Status transitioned to deliberation for employee discussion.');
      setAgreeConfirm(null);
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
      onSuccess?.('Override submitted. The edited factor scores and final total are saved as the confirmed deliberation score.');
      setIsOverrideMode(false);
      setSubmitOverrideConfirm(null);
      setPendingOverrideData(null);
    } catch (err) {
      const message = err.response?.data?.error || err.response?.data?.message || 'Failed to submit override';
      onError?.(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    setIsOverrideMode(false);
    setPendingOverrideData(null);
    onDirtyChange?.(false);
  };

  // Hide panel if deliberationScore is already set (HR has already acted)
  if (pe?.deliberationScore != null) {
    return null;
  }

  return (
    <>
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
            <Button size="sm" variant="secondary" onClick={() => setAgreeConfirm(true)} isLoading={submitting}>
              Agree with Score
            </Button>
            <Button size="sm" variant="primary" onClick={() => setOverrideConfirm(true)}>
              Override Score
            </Button>
          </div>
        ) : null}
      </div>

      {isOverrideMode ? (
        <SideBySideEvaluationLayout
          enabled={FEATURE_FLAGS.ENABLE_SIDE_BY_SIDE_OVERRIDE}
          resetKey={`${pe?._id}-${pe?.status}-${isOverrideMode}`}
          summaryTitle="Resolved Evaluation Reference"
          formTitle="Management Override Form"
          summaryPanel={
            <EvaluationReferencePanel
              pe={pe}
              mode="deliberation"
              title="Current Scores & Comments"
              description="Review the final evaluator chain before agreeing with or overriding the resolved evaluation."
            />
          }
          formPanel={
            <FactorScoreOverrideForm
              ref={formRef}
              pe={pe}
              priorScores={resolvedScores}
              priorLabel="Current Resolved Score"
              readOnlyKeys={HR_RATEABLE_KEYS}
              viewerIsHR={isHRAdmin}
              onSubmit={(data) => { setPendingOverrideData(data); setSubmitOverrideConfirm(true); }}
              onCancel={handleCancel}
              submitLabel="Submit Override"
              cancelLabel="Cancel"
              showOverallComment={true}
              onDirtyChange={onDirtyChange}
              initialDraftData={initialDraftData}
              onAutoSave={(toast) => onError?.(toast.message)}
              formType="deliberation"
              peId={pe._id}
              onAutoSaveStatusChange={onAutoSaveStatusChange}
              submitting={submitting}
            />
          }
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

    {/* Agree Confirmation Dialog */}
    {agreeConfirm && (
      <Modal
        isOpen
        onClose={() => setAgreeConfirm(null)}
        title="Agree with Evaluation Score?"
        size="sm"
        footer={
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="secondary" onClick={() => setAgreeConfirm(null)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={handleAgree} isLoading={submitting}>
              Confirm
            </Button>
          </div>
        }
      >
        <p className="text-sm text-gray-600">
          You are about to agree with the current resolved score of <strong>{currentResolvedScore}</strong>. This will transition the evaluation to deliberation status for the employee to request a discussion.
        </p>
      </Modal>
    )}

    {/* Override Mode Confirmation Dialog */}
    {overrideConfirm && (
      <Modal
        isOpen
        onClose={() => setOverrideConfirm(null)}
        title="Override Evaluation Score?"
        size="sm"
        footer={
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="secondary" onClick={() => setOverrideConfirm(null)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={() => { setOverrideConfirm(null); setIsOverrideMode(true); }}>
              Continue
            </Button>
          </div>
        }
      >
        <p className="text-sm text-gray-600">
          You are about to override the current evaluation score. This will allow you to set a new score and provide comments. The evaluation will transition to deliberation status for the employee to request a discussion.
        </p>
      </Modal>
    )}

    {/* Submit Override Confirmation Dialog */}
    {submitOverrideConfirm && (
      <Modal
        isOpen
        onClose={() => setSubmitOverrideConfirm(null)}
        title="Submit Override Score?"
        size="sm"
        footer={
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="secondary" onClick={() => setSubmitOverrideConfirm(null)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={() => { setSubmitOverrideConfirm(false); if (pendingOverrideData) handleOverride(pendingOverrideData); }} isLoading={submitting}>
              Submit Override
            </Button>
          </div>
        }
      >
        <p className="text-sm text-gray-600">
          You are about to submit an override score of <strong>{pendingOverrideData?.totalScore}</strong>. This will notify the employee and Evaluator 1 of the new score. The evaluation will transition to deliberation status for the employee to request a discussion.
        </p>
      </Modal>
    )}
  </>
  );
});

DeliberationPanel.displayName = 'DeliberationPanel';

export default DeliberationPanel;
