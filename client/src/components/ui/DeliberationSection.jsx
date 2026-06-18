import { useState, useMemo } from 'react';
import { Button, ConfirmDialog, StatusBadge } from './index';
import { formatDate } from '../../utils/formatDate';
import api from '../../lib/api';

/**
 * DeliberationSection Component
 * 
 * Displays the deliberation interface for HR Admin and assigned evaluators
 * during the 'deliberation' status phase of performance evaluation.
 * 
 * Props:
 * - pe: Performance evaluation document
 * - userRole: Current user role ('admin', 'hr', 'employee', 'evaluator1', etc.)
 * - userId: Current user ID
 * - onUpdate: Callback when deliberation score is confirmed
 * - onError: Error callback function
 */
export default function DeliberationSection({
  pe,
  userRole,
  userId,
  onUpdate,
  onError,
}) {
  // Render conditions: only during deliberation status
  if (!pe || pe.status !== 'deliberation') {
    return null;
  }

  // Access control: HR Admin or assigned evaluators can view/edit
  const canView = useMemo(() => {
    if (userRole === 'admin' || userRole === 'hr') {
      return true;
    }

    if (userRole === 'evaluator1' && pe.evaluator1Id === userId) {
      return true;
    }
    if (userRole === 'evaluator2' && pe.evaluator2Id === userId) {
      return true;
    }
    if (userRole === 'evaluator3' && pe.evaluator3Id === userId) {
      return true;
    }

    return false;
  }, [userRole, userId, pe.evaluator1Id, pe.evaluator2Id, pe.evaluator3Id]);

  // Hidden from: Employee role
  if (userRole === 'employee' || !canView) {
    return null;
  }

  // State management
  const [deliberationScore, setDeliberationScore] = useState(
    pe.deliberationScore ?? ''
  );
  const [validationError, setValidationError] = useState('');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Validation: range 0-100, reject invalid values
  const validateScore = (value) => {
    if (value === '' || value === null) {
      return '';
    }

    const num = Number(value);

    if (isNaN(num)) {
      return 'Score must be a number';
    }

    if (num < 0) {
      return 'Score cannot be less than 0';
    }

    if (num > 100) {
      return 'Score cannot be greater than 100';
    }

    return '';
  };

  const handleScoreChange = (e) => {
    const value = e.target.value;
    setDeliberationScore(value);

    // Live validation
    const error = validateScore(value);
    setValidationError(error);
  };

  // Get evaluator scores for summary
  const getEvaluatorScores = () => {
    const scores = [];

    // Evaluator 1 total
    if (pe.scores) {
      const e1Total = Object.keys(pe.scores).reduce((sum, key) => {
        const score = Number(pe.scores?.[key]?.supervisor ?? 0) || 0;
        return sum + score;
      }, 0);
      scores.push({
        label: 'Evaluator 1',
        score: e1Total,
        color: 'blue',
        id: 'e1',
      });
    }

    // Evaluator 2 total (if assigned and submitted)
    if (pe.evaluator2Id && pe.evaluator2Scores) {
      const e2Total = Object.keys(pe.evaluator2Scores).reduce((sum, key) => {
        const e2Score = pe.evaluator2Scores?.[key];
        const e1Score = Number(pe.scores?.[key]?.supervisor ?? 0) || 0;
        const val = e2Score !== null && e2Score !== undefined ? e2Score : e1Score;
        return sum + Number(val);
      }, 0);
      scores.push({
        label: 'Evaluator 2',
        score: e2Total,
        color: 'green',
        id: 'e2',
      });
    }

    // Evaluator 3 total (if assigned and submitted)
    if (pe.evaluator3Id && pe.evaluator3Scores) {
      const e3Total = Object.keys(pe.evaluator3Scores).reduce((sum, key) => {
        const e3Score = pe.evaluator3Scores?.[key];
        const e2Score = pe.evaluator2Scores?.[key];
        const e1Score = Number(pe.scores?.[key]?.supervisor ?? 0) || 0;

        let val;
        if (e3Score !== null && e3Score !== undefined) {
          val = e3Score;
        } else if (e2Score !== null && e2Score !== undefined) {
          val = e2Score;
        } else {
          val = e1Score;
        }
        return sum + Number(val);
      }, 0);
      scores.push({
        label: 'Evaluator 3',
        score: e3Total,
        color: 'purple',
        id: 'e3',
      });
    }

    // Employee acknowledged score
    if (pe.totalScore !== null && pe.totalScore !== undefined) {
      scores.push({
        label: 'Employee Acknowledged',
        score: pe.totalScore,
        color: 'gray',
        id: 'employee',
      });
    }

    return scores;
  };

  const evaluatorScores = useMemo(() => getEvaluatorScores(), [pe]);

  const handleConfirmScore = async () => {
    const error = validateScore(deliberationScore);

    if (error) {
      onError?.(error);
      setIsConfirmOpen(false);
      return;
    }

    try {
      setIsSubmitting(true);

      const response = await api.patch(
        `/performance/${pe._id}/deliberation`,
        {
          deliberationScore: Number(deliberationScore),
        }
      );

      const updated = response.data?.data || {};
      onUpdate?.(updated);
      setIsConfirmOpen(false);
    } catch (err) {
      const message =
        err.response?.data?.error ||
        err.response?.data?.message ||
        'Failed to submit deliberation score';
      onError?.(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    setIsConfirmOpen(false);
  };

  const handleOpenConfirm = () => {
    const error = validateScore(deliberationScore);
    if (error) {
      setValidationError(error);
      return;
    }
    setIsConfirmOpen(true);
  };

  // Get employee info from performance evaluation
  const employeeInfo = pe.employeeId || {};
  const employeeName =
    employeeInfo.firstName && employeeInfo.lastName
      ? `${employeeInfo.firstName} ${employeeInfo.lastName}`
      : employeeInfo.name || 'N/A';
  const employeeDepartment = employeeInfo.department || 'N/A';
  const employeePosition = employeeInfo.position || 'N/A';

  // Get evaluation period
  const evaluationPeriod =
    pe.evaluationPeriod ||
    (pe.evaluationStartDate && pe.evaluationEndDate
      ? `${formatDate(pe.evaluationStartDate)} - ${formatDate(
          pe.evaluationEndDate
        )}`
      : 'N/A');

  const hasValidationErrors = validationError !== '';

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-[20px] font-bold text-brand-primary">
              Deliberation Panel
            </h2>
            <p className="text-[13px] text-gray-600 mt-1">
              Review and confirm the final evaluation score
            </p>
          </div>
          <StatusBadge status="deliberation" />
        </div>
      </div>

      {/* Employee Information */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="text-[14px] font-semibold text-gray-700 mb-4">
          Employee Information
        </h3>

        <div className="grid grid-cols-2 gap-4">
          {/* Left column */}
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-semibold text-gray-500 uppercase">
                Name
              </p>
              <p className="text-[13px] text-gray-800 mt-1">{employeeName}</p>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-gray-500 uppercase">
                Department
              </p>
              <p className="text-[13px] text-gray-800 mt-1">
                {employeeDepartment}
              </p>
            </div>
          </div>

          {/* Right column */}
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-semibold text-gray-500 uppercase">
                Position
              </p>
              <p className="text-[13px] text-gray-800 mt-1">{employeePosition}</p>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-gray-500 uppercase">
                Evaluation Period
              </p>
              <p className="text-[13px] text-gray-800 mt-1">
                {evaluationPeriod}
              </p>
            </div>
          </div>
        </div>

        {/* Classification and evaluation type row */}
        <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-gray-100">
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase">
              Classification
            </p>
            <p className="text-[13px] text-gray-800 mt-1">
              {pe.classification || 'N/A'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase">
              Evaluation Type
            </p>
            <p className="text-[13px] text-gray-800 mt-1">
              {pe.evaluationType || 'N/A'}
            </p>
          </div>
        </div>
      </div>

      {/* Evaluator Scores Summary */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="text-[14px] font-semibold text-gray-700 mb-4">
          Evaluator Scores Summary
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {evaluatorScores.map((item) => {
            const colorStyles = {
              blue: 'bg-blue-50 border-blue-200 text-blue-800',
              green: 'bg-green-50 border-green-200 text-green-800',
              purple: 'bg-purple-50 border-purple-200 text-purple-800',
              gray: 'bg-gray-50 border-gray-200 text-gray-800',
            };

            return (
              <div
                key={item.id}
                className={`rounded-lg border p-4 text-center ${
                  colorStyles[item.color]
                }`}
              >
                <p className="text-[11px] font-semibold uppercase mb-2">
                  {item.label}
                </p>
                <p className="text-[20px] font-bold">
                  {item.score}
                  <span className="text-[12px] text-gray-500 font-normal ml-1">
                    / 100
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Deliberation Score Input */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="text-[14px] font-semibold text-gray-700 mb-4">
          Final Deliberation Score
        </h3>

        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <label className="text-[12px] font-semibold text-gray-700 block mb-2">
                Enter Score (0-100)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={deliberationScore}
                onChange={handleScoreChange}
                placeholder="Enter final score"
                className={`w-full px-4 py-3 text-[14px] border rounded-lg focus:outline-none focus:ring-2 transition-colors ${
                  hasValidationErrors
                    ? 'border-red-500 focus:ring-red-500 bg-red-50'
                    : 'border-gray-300 focus:ring-brand-accent focus:border-transparent'
                }`}
              />
              {hasValidationErrors && (
                <p className="text-[11px] text-red-600 font-medium mt-2">
                  {validationError}
                </p>
              )}
              {!hasValidationErrors && deliberationScore !== '' && (
                <p className="text-[11px] text-gray-500 mt-2">
                  Score: {deliberationScore} / 100
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Action Section */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <p className="text-[12px] text-gray-600">
            Finalizing this score will notify the employee if different from
            acknowledged score
          </p>
          <Button
            size="md"
            variant="primary"
            onClick={handleOpenConfirm}
            isDisabled={hasValidationErrors || deliberationScore === ''}
            isLoading={isSubmitting}
          >
            Confirm Score
          </Button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        onClose={handleCancel}
        onConfirm={handleConfirmScore}
        title="Confirm Deliberation Score"
        message={`You are about to finalize the deliberation score at ${deliberationScore}.`}
        messageSecondary={
          pe.totalScore !== Number(deliberationScore)
            ? `This differs from the employee's acknowledged score of ${pe.totalScore}.`
            : 'This matches the employee\'s acknowledged score.'
        }
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        variant="primary"
        tone="warning"
        isLoading={isSubmitting}
      />
    </div>
  );
}
