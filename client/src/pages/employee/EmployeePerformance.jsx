import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import api from '../../lib/api';
import { Modal, LoadingSpinner, StatusBadge, Button, EvaluationHeaderStrip, FiltersBar, Select, PageHeader, PageSkeleton, Evaluator2RatingPanel, Evaluator3RatingPanel, SideBySideEvaluationLayout, EvaluationReferencePanel, EvaluationDetailSkeleton } from '../../components/ui';
import { Card } from '../../components/ui';
import Toast from '../../components/ui/Toast';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { buildPESteps } from '../../utils/buildPESteps';
import { formatDateTime } from '../../utils/formatDate';
import { debounce } from '../../utils/debounce';
import { hasMeaningfulDraftData, shouldRestoreDraft } from '../../utils/peDraftUtils';
import { Download, Users, Star, Heart, BookOpen, ChevronRight, Bell, CheckCircle, AlertCircle } from 'lucide-react';
import { PE_CRITERIA, FACTOR_KEYS, SCORING_FACTOR_KEYS, EMPLOYEE_RATEABLE_KEYS, getSelfRateableKeys, GRADE_COLORS, GRADE_COLORS_8, GRADE_DESCRIPTIONS, OVERALL_GRADE_SCALE, getOverallGrade, getGradeWithDescription } from '../../constants/peCriteria';
import { getResolvedTotalScore, getOriginalResolvedTotalScore, getResolvedFactorScore, getResolvedFactorComment } from '../../utils/peScoreUtils';
import { isLeadershipRole } from '../../utils/positionUtils';
import { EMPLOYEE_FIELDS } from '../../utils/employeeFields';
import EvaluationScoreSummaryCards from '../../components/ui/EvaluationScoreSummaryCards';

// ─── helpers ────────────────────────────────────────────────────────────────

const computeEmployeeTotal = (pe) => {
  // If HR has set a deliberation score (override), use that instead of recalculating
  if (pe?.deliberationScore != null) {
    return Number(pe.deliberationScore);
  }

  const evaluatorCount = Math.min(3, Math.max(1, Number(pe?.evaluatorCount) || 1));
  // Filter SCORING_FACTOR_KEYS based on leadership role
  const scoringKeysToUse = pe?.isLeadershipRole 
    ? SCORING_FACTOR_KEYS 
    : SCORING_FACTOR_KEYS.filter(key => key !== 'leadership');
  
  return scoringKeysToUse.reduce((sum, key) => {
    const score = pe?.scores?.[key] ?? {};
    const value = evaluatorCount >= 3
      ? Number(pe?.evaluator3Scores?.[key] ?? pe?.evaluator2Scores?.[key] ?? score?.hr ?? score?.supervisor ?? 0)
      : evaluatorCount >= 2
        ? Number(pe?.evaluator2Scores?.[key] ?? score?.hr ?? score?.supervisor ?? 0)
        : Number(score?.hr ?? score?.supervisor ?? 0);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
};

const gradeLabel = getOverallGrade;

const computeSelfRatingTotal = (pe) => {
  const keys = pe?.isLeadershipRole
    ? SCORING_FACTOR_KEYS
    : SCORING_FACTOR_KEYS.filter((key) => key !== 'leadership');
  return keys.reduce((sum, key) => {
    const self = Number(pe?.scores?.[key]?.self) || 0;
    // Include HR's submitted rating for HR-only factors when available.
    // Never fall back to the supervisor's provisional score.
    const hr = PE_CRITERIA[key]?.hrOnly ? (Number(pe?.scores?.[key]?.hr) || 0) : 0;
    return sum + self + hr;
  }, 0);
};

const computeSelfRatingMax = (pe) => {
  const keys = pe?.isLeadershipRole
    ? SCORING_FACTOR_KEYS
    : SCORING_FACTOR_KEYS.filter((key) => key !== 'leadership');
  return keys.reduce((sum, key) => {
    const factor = PE_CRITERIA[key];
    const max = factor?.getMaxForRole?.(pe?.isLeadershipRole) ?? factor?.max ?? 0;
    return sum + max;
  }, 0);
};

const isSameDay = (d1, d2) => {
  const a = new Date(d1), b = new Date(d2);
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
};

const formatReminderDateTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' at ' + date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};

const getRecordId = (value) => String(value?._id ?? value ?? '');


// ─── Section group definitions ───────────────────────────────────────────────
const getSectionGroups = (isLeadershipRole) => [
  {
    id: 'productivity',
    label: 'A1 — Productivity',
    subtitle: isLeadershipRole ? 'Individual KPIs + Leadership + Teamwork KPI' : 'Individual KPIs + Teamwork KPI',
    maxPts: isLeadershipRole ? 60 : 40,
    icon: Star,
    color: 'blue',
    factors: isLeadershipRole ? ['kpi1', 'leadership', 'teamKpi'] : ['kpi1', 'teamKpi'],
  },
  {
    id: 'quality',
    label: 'A2 — Quality',
    subtitle: 'Quality of work · Accuracy · Customer satisfaction',
    maxPts: 30,
    icon: Users,
    color: 'emerald',
    factors: ['qualityOfWork', 'accuracy', 'customerSatisfaction'],
  },
  {
    id: 'values',
    label: 'A3 — Core Values & Conduct',
    subtitle: 'MVV Embrace · Human Relations · CR&R Adherence',
    maxPts: 30,
    icon: Heart,
    color: 'purple',
    factors: ['mvvEmbrace', 'humanRelations', 'adherenceCRR'],
  },
];

// colour palettes per group (header gradient + accent tones)
const GROUP_PALETTE = {
  blue: {
    header: 'from-gray-600 to-gray-800',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    subtotal: 'bg-blue-50 border-blue-200 text-blue-900',
    subtotalLabel: 'text-blue-600',
    progress: 'bg-blue-500',
    progressTrack: 'bg-blue-100',
    commentBg: 'bg-blue-50 border-blue-200',
    commentLabel: 'text-blue-700',
  },
  emerald: {
    header: 'from-gray-600 to-gray-800',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    subtotal: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    subtotalLabel: 'text-emerald-600',
    progress: 'bg-emerald-500',
    progressTrack: 'bg-emerald-100',
    commentBg: 'bg-emerald-50 border-emerald-200',
    commentLabel: 'text-emerald-700',
  },
  purple: {
    header: 'from-gray-600 to-gray-800',
    badge: 'bg-purple-100 text-purple-800 border-purple-200',
    subtotal: 'bg-purple-50 border-purple-200 text-purple-900',
    subtotalLabel: 'text-purple-600',
    progress: 'bg-purple-500',
    progressTrack: 'bg-purple-100',
    commentBg: 'bg-purple-50 border-purple-200',
    commentLabel: 'text-purple-700',
  },
};

// ─── sub-components ──────────────────────────────────────────────────────────

/** Pill showing current points out of max */
function PtsBadge({ current, max, palette }) {
  const pct = max > 0 ? Math.min(100, Math.round((current / max) * 100)) : 0;
  return (
    <div className="flex flex-col items-end gap-1 min-w-[80px]">
      <span className="text-[13px] font-bold text-white">
        {current} <span className="font-normal text-white/60 text-[11px]">/ {max} pts</span>
      </span>
      <div className={`w-20 h-1.5 rounded-full ${palette.progressTrack}`}>
        <div
          className={`h-1.5 rounded-full ${palette.progress} transition-all duration-300`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** A single factor card inside the self-rating form */
function FactorCard({ factorKey, factor, selfScore, selfComment, onScoreChange, onCommentChange, palette, selectedPE }) {
  if (!factor) return null;

  const selected = selfScore === '' || selfScore == null ? null : Number(selfScore);
  const hrScore = selectedPE?.scores?.[factorKey]?.hr ?? selectedPE?.scores?.[factorKey]?.supervisor;
  const hrOption = hrScore != null ? factor.options?.find((o) => o.score === hrScore) : null;
  const hrGc = hrOption ? (GRADE_COLORS[hrOption.grade] || GRADE_COLORS_8[hrOption.grade]) : null;
  const hrComment = selectedPE?.hrFactorComments?.[factorKey] ?? '';

  // Use role-adjusted max for KPI 1
  const adjustedMax = factorKey === 'kpi1' && selectedPE?.isLeadershipRole ? 10 : factor.max;

  // ── locked states ──
  if (factor.hrOnly) {
    return (
      <div className="border border-purple-200 rounded-xl overflow-hidden">
        <div className="bg-gray-50 px-4 py-3.5 flex items-center justify-between">
          <div>
            <p className="text-[15px] font-semibold text-gray-700">{factor.label}</p>
            <p className="text-[13px] text-gray-400 mt-0.5">{factor.description}</p>
          </div>
          <span className="text-[13px] text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full font-medium">
            Max {adjustedMax} pts
          </span>
        </div>
        {hrScore != null ? (
          <div className="px-4 py-3.5 bg-purple-50 border-t border-purple-100">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-[15px">🔒</span>
              <span className="text-[14px] text-purple-700 font-semibold">HR Rating</span>
              <span className="text-[17px] font-bold text-purple-600">{hrScore}</span>
              <span className="text-[13px] text-gray-500">/ {adjustedMax} pts</span>
              {hrOption && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[13px] font-bold border" style={{ background: hrGc.bg, color: hrGc.text, borderColor: hrGc.border }}>
                  {hrOption.grade}
                </span>
              )}
            </div>
            {hrOption && (
              <p className="text-[14px] text-gray-600 mb-2 leading-relaxed">
                {hrOption.text}
              </p>
            )}
            {hrComment && (
              <div className="bg-white border border-purple-200 rounded px-3 py-2">
                <p className="text-[13px] text-gray-700">{hrComment}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="px-4 py-3 flex items-center gap-2 bg-purple-50 border-t border-purple-100">
            <span className="text-[15px]">🔒</span>
            <span className="text-[13px] text-purple-700 font-semibold">HR-rated only</span>
            <span className="text-[12px] text-purple-500">— HR will rate this factor.</span>
          </div>
        )}
      </div>
    );
  }
  if (factor.supervisorOnly) {
    // Render as a normal rateable card but with Supervisor-rated badge in header
    const commentOk = selfComment && selfComment.trim() !== '';
    const selected = selfScore === '' || selfScore == null ? null : Number(selfScore);

    // Use role-adjusted max for KPI 1
    const adjustedMax = factorKey === 'kpi1' && selectedPE?.isLeadershipRole ? 10 : factor.max;

    return (
      <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="bg-[#1a3a5c] px-4 py-3.5 flex items-center justify-between">
          <div>
            <p className="text-[17px] font-semibold text-white">{factor.label}</p>
            <p className="text-[14px] text-blue-300 mt-0.5">{factor.description}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-[13px] text-blue-300">Max {adjustedMax} pts</span>
            <span className="text-[13px] font-semibold bg-amber-400 text-amber-900 px-2 py-0.5 rounded-full">Supervisor also rates</span>
            {selfScore !== '' && selfScore !== null ? (
              <span className="text-[15px] font-bold text-white bg-white/20 px-2 py-0.5 rounded-md">
                {selfScore} pts
              </span>
            ) : null}
          </div>
        </div>
        <div className="divide-y divide-gray-100">
          {factor.options.map((opt) => {
            const isSelected = Number(selected) === Number(opt.score);
            const gc = GRADE_COLORS[opt.grade];
            return (
              <label
                key={opt.score}
                onClick={() => onScoreChange(opt.score)}
                className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
                  isSelected ? 'bg-blue-50' : 'bg-white hover:bg-gray-50'
                }`}
              >
                <input
                  type="radio"
                  name={`self-${factorKey}`}
                  value={opt.score}
                  checked={isSelected}
                  onChange={() => {}}
                  className="sr-only peer"
                />
                <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${isSelected ? 'border-brand-accent' : 'border-gray-400'}`}>
                  {isSelected ? <span className="h-3 w-3 rounded-full bg-brand-accent" /> : null}
                </span>
                <div className="flex items-start gap-2 flex-1 min-w-0">
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border"
                    style={{ background: gc.bg, color: gc.text, borderColor: gc.border }}
                  >
                    {opt.grade}
                  </span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">
                    {opt.score} pts
                  </span>
                  <span className={`text-[15px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>
                    {opt.text}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
        <div className="border-t border-gray-100 px-4 py-4 bg-gray-50">
          <label className="block text-[14px] font-semibold text-gray-600 mb-1.5 uppercase tracking-wider">
            Comment <span className="text-red-500">*</span>
          </label>
          <textarea
            value={selfComment || ''}
            onChange={(e) => onCommentChange(e.target.value)}
            placeholder={`Add a comment for ${factor.label}…`}
            rows={3}
            className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${
              commentOk
                ? 'border-gray-200 bg-white'
                : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'
            }`}
          />
          {!commentOk ? (
            <p className="text-[13px] text-red-500 mt-1 flex items-center gap-1">
              <span>⚠</span> Comment is required
            </p>
          ) : null}
        </div>
      </div>
    );
  }
  if (factor.futureOnly) {
    return (
      <div className="border border-blue-200 rounded-xl overflow-hidden">
        <div className="bg-gray-50 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[13px] font-semibold text-gray-700">{factor.label}</p>
            <p className="text-[11px] text-gray-400 mt-0.5">{factor.description}</p>
          </div>
          <span className="text-[11px] text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full font-medium">
            Max {adjustedMax} pts
          </span>
        </div>
        <div className="px-4 py-3 flex items-center gap-2 bg-blue-50 border-t border-blue-100">
          <span className="text-[15px]">🔄</span>
          <span className="text-[13px] text-blue-700 font-semibold">Next Evaluation Period</span>
          <span className="text-[12px] text-blue-500">— KPI to be set next period.</span>
        </div>
      </div>
    );
  }

  // ── rateable factor ──
  const commentOk = selfComment && selfComment.trim() !== '';

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      {/* factor header */}
      <div className="bg-[#1a3a5c] px-4 py-3.5 flex items-center justify-between">
        <div>
          <p className="text-[17px] font-semibold text-white">{factor.label}</p>
          <p className="text-[14px] text-blue-300 mt-0.5">{factor.description}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-[13px] text-blue-300">Max {adjustedMax} pts</span>
          {selfScore !== '' && selfScore !== null ? (
            <span className="text-[15px] font-bold text-white bg-white/20 px-2 py-0.5 rounded-md">
              {selfScore} pts
            </span>
          ) : null}
        </div>
      </div>

      {/* radio options */}
      <div className="divide-y divide-gray-100">
        {factor.options.map((opt) => {
          const isSelected = Number(selected) === Number(opt.score);
          const gc = GRADE_COLORS[opt.grade];
          return (
            <label
              key={opt.score}
              onClick={() => onScoreChange(opt.score)}
              className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
                isSelected ? 'bg-blue-50' : 'bg-white hover:bg-gray-50'
              }`}
            >
              <input
                type="radio"
                name={`self-${factorKey}`}
                value={opt.score}
                checked={isSelected}
                onChange={() => {}}
                className="sr-only peer"
              />
              <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${isSelected ? 'border-brand-accent' : 'border-gray-400'}`}>
                {isSelected ? <span className="h-3 w-3 rounded-full bg-brand-accent" /> : null}
              </span>
              <div className="flex items-start gap-2 flex-1 min-w-0">
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border"
                  style={{ background: gc.bg, color: gc.text, borderColor: gc.border }}
                >
                  {opt.grade}
                </span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">
                  {opt.score} pts
                </span>
                <span className={`text-[15px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>
                  {opt.text}
                </span>
              </div>
            </label>
          );
        })}
      </div>

      {/* comment */}
      <div className="border-t border-gray-100 px-4 py-4 bg-gray-50">
        <label className="block text-[14px] font-semibold text-gray-600 mb-1.5 uppercase tracking-wider">
          Comment <span className="text-red-500">*</span>
        </label>
        <textarea
          value={selfComment || ''}
          onChange={(e) => onCommentChange(e.target.value)}
          placeholder={`Justify your rating for ${factor.label}…`}
          rows={3}
          className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none focus:ring-1 focus:ring-brand-accent transition-colors ${
            commentOk
              ? 'border-gray-200 bg-white'
              : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'
          }`}
        />
        {!commentOk ? (
          <p className="text-[13px] text-red-500 mt-1 flex items-center gap-1">
            <span>⚠</span> Comment is required
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** A single factor card inside the supervisor-rating form */
function SupervisorFactorCard({ factorKey, factor, selfScore, score, evaluator1Score, evaluator2Score, evaluator3Score, hrScore, comment, onScoreChange, onCommentChange, editable, isLeadershipRole }) {
  if (!factor) return null;

  const selected = score === '' || score == null ? null : Number(score);
  const selfVal = selfScore === '' || selfScore == null ? null : Number(selfScore);
  const eval1Val = evaluator1Score === '' || evaluator1Score == null ? null : Number(evaluator1Score);
  const eval2Val = evaluator2Score === '' || evaluator2Score == null ? null : Number(evaluator2Score);
  const eval3Val = evaluator3Score === '' || evaluator3Score == null ? null : Number(evaluator3Score);
  const hrVal = hrScore === '' || hrScore == null ? null : Number(hrScore);
  const effectiveEditable = Boolean(editable) && hrVal == null;
  const displaySelected = selected != null ? selected : hrVal;
  const commentValid = !!comment && comment.trim() !== '';

  // Use role-adjusted max for KPI 1
  const adjustedMax = factorKey === 'kpi1' && isLeadershipRole ? 10 : factor.max;

  if (factor.hrOnly) {
    return (
      <div className="border border-gray-200 rounded-lg overflow-hidden">
        <div className="bg-gray-100 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[17px] font-semibold text-gray-700">{factor.label}</p>
            <p className="text-[14px] text-gray-500 mt-0.5">{factor.description}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium">Max {adjustedMax} pts</span>
            {hrVal != null && (
              <span className="text-[12px] font-semibold text-white bg-purple-600 px-3 py-1 rounded">HR: {hrVal} pts</span>
            )}
          </div>
        </div>
        <div className="px-4 py-4 bg-purple-50 border-t border-purple-100">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[15px]">🔒</span>
            <p className="text-[15px] text-purple-700 font-medium">HR-rated only</p>
          </div>
          <p className="text-[14px] text-purple-600 leading-relaxed">This factor is reserved for HR and cannot be rated by the assigned evaluator.</p>
          {hrVal != null ? (
            <div className="mt-3 text-[12px] text-purple-700 font-semibold">HR rating submitted: {hrVal} pts</div>
          ) : null}
        </div>
      </div>
    );
  }
  if (factor.futureOnly) {
    return (
      <div className="border border-blue-200 rounded-lg overflow-hidden">
        <div className="bg-gray-100 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[14px] font-semibold text-gray-700">{factor.label}</p>
            <p className="text-[12px] text-gray-500 mt-0.5">{factor.description}</p>
          </div>
          <span className="text-[11px] text-gray-600 bg-gray-200 px-2 py-0.5 rounded-full font-medium">Max {adjustedMax} pts</span>
        </div>
        <div className="px-4 py-4 bg-blue-50 border-t border-blue-100">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[14px]">🔄</span>
            <p className="text-[13px] text-blue-700 font-medium">Next Evaluation Period</p>
          </div>
          <p className="text-[13px] text-blue-600">This KPI will be specified for the next evaluation period.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      <div className="grid grid-cols-2 gap-4 items-start bg-brand-primary px-4 py-3">
        <div>
          <p className="text-[17px] font-semibold text-white">{factor.label}</p>
          <p className="text-[14px] text-blue-100 mt-0.5">{factor.description}</p>
        </div>
        <div className="flex flex-col items-end">
          <div className="flex items-center justify-end gap-3 flex-wrap">
            <span className="text-[13px] font-semibold text-white bg-white/20 px-3 py-1 rounded">Max {adjustedMax} pts</span>
            {eval1Val != null ? (
              <span className="text-[12px] font-semibold text-green-100 bg-green-600 px-3 py-1 rounded">Evaluator 1: {eval1Val} pts</span>
            ) : null}
            {eval2Val != null ? (
              <span className="text-[12px] font-semibold text-orange-100 bg-orange-600 px-3 py-1 rounded">Evaluator 2: {eval2Val} pts</span>
            ) : null}
            {eval3Val != null ? (
              <span className="text-[12px] font-semibold text-pink-100 bg-pink-600 px-3 py-1 rounded">Evaluator 3: {eval3Val} pts</span>
            ) : null}
            {hrVal != null ? (
              <span className="text-[12px] font-semibold text-white bg-purple-600 px-3 py-1 rounded">HR: {hrVal} pts</span>
            ) : null}
          </div>
          {(hrVal != null || eval3Val != null || eval2Val != null || eval1Val != null) ? (
            <div className="text-[13px] text-gray-200 mt-2">
              {hrVal != null
                ? 'HR rating submitted'
                : eval3Val != null
                ? 'Evaluator 3 rating submitted'
                : eval2Val != null
                ? 'Evaluator 2 rating submitted'
                : 'Evaluator 1 rating submitted'}
            </div>
          ) : null}
        </div>
      </div>

      <div className="divide-y divide-gray-100">
        {factor.options.map((opt) => {
          const gc = GRADE_COLORS[opt.grade];
          const isSelected = Number(displaySelected) === Number(opt.score);
          return (
            <label
              key={opt.score}
              className={`flex items-start gap-3 px-4 py-3 transition-colors ${isSelected ? 'bg-blue-50' : 'bg-white hover:bg-gray-50'} ${!effectiveEditable ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
              onClick={() => effectiveEditable && onScoreChange(opt.score)}
            >
              <input
                type="radio"
                name={`supervisor-${factorKey}`}
                value={opt.score}
                checked={Number(displaySelected) === Number(opt.score)}
                onChange={() => {}}
                className="sr-only peer"
                disabled={!effectiveEditable}
              />
              <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${Number(displaySelected) === Number(opt.score) ? 'border-brand-accent' : 'border-gray-400'}`}>
                {Number(displaySelected) === Number(opt.score) ? <span className="h-3 w-3 rounded-full bg-brand-accent" /> : null}
              </span>
              <div className="flex items-start gap-2 flex-1 min-w-0">
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border"
                  style={{ background: gc.bg, color: gc.text, borderColor: gc.border }}
                >
                  {opt.grade}
                </span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold flex-shrink-0 border border-gray-200 bg-gray-50 text-gray-600">
                  {opt.score} pts
                </span>
                {hrVal != null && Number(opt.score) === Number(hrVal) ? (
                  <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-600 text-white">HR</span>
                ) : null}
                <span className={`text-[15px] leading-snug ${isSelected ? 'text-brand-accent font-medium' : 'text-gray-700'}`}>
                  {opt.text}
                </span>
              </div>
            </label>
          );
        })}
      </div>

      <div className="border-t border-gray-100 px-4 py-4 bg-gray-50">
        <label className="block text-[14px] font-semibold text-gray-600 mb-1.5 uppercase tracking-wider">
          Comment <span className="text-red-500">*</span>
        </label>
        <textarea
          value={comment || ''}
          onChange={(e) => effectiveEditable && onCommentChange(e.target.value)}
          placeholder={`Provide your rating rationale for ${factor.label}…`}
          rows={3}
          disabled={!effectiveEditable}
          className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${
            !effectiveEditable
              ? 'border-gray-200 bg-gray-100 text-gray-500 cursor-not-allowed'
              : commentValid
                ? 'border-gray-200 bg-white focus:ring-1 focus:ring-brand-accent'
                : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'
          }`}
        />
        {effectiveEditable && !commentValid ? (
          <p className="text-[12px] text-red-500 mt-1 flex items-center gap-1">
            <span>⚠</span> Comment is required
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Summary row for supervisor rating preview - shows detailed employee self-rating with comments */
const renderSupervisorSummaryRow = (selectedPE, key) => {
  const factor = { ...PE_CRITERIA[key] };
  if (!factor) return null;

  // Use dynamic max and options for kpi1 based on leadership role
  if (key === 'kpi1' && selectedPE?.isLeadershipRole) {
    factor.max = 10;
    factor.options = factor.getOptionsForRole?.(true) || factor.options;
  }

  const selfScore = selectedPE?.scores?.[key]?.self ?? null;
  const selfComment = selectedPE?.factorComments?.[key] ?? '';
  const hrScore = factor.hrOnly ? (selectedPE?.scores?.[key]?.hr ?? selectedPE?.scores?.[key]?.supervisor) : null;
  const hrComment = selectedPE?.hrFactorComments?.[key] ?? '';
  const displayScore = factor.hrOnly ? hrScore : selfScore;
  const displayComment = factor.hrOnly ? hrComment : selfComment;
  const selectedOption = factor.options?.find((option) => Number(option.score) === Number(displayScore));
  const gradeColor = selectedOption ? (GRADE_COLORS[selectedOption.grade] || GRADE_COLORS_8[selectedOption.grade]) : null;

  // Use role-adjusted max for KPI 1
  const adjustedMax = key === 'kpi1' && selectedPE?.isLeadershipRole ? 10 : factor.max;

  return (
    <div key={key} className="border border-gray-200 rounded-lg overflow-hidden bg-white h-full flex flex-col">
      <div className="bg-brand-primary px-4 py-3 flex-shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[16px] font-semibold text-white">{factor.label}</p>
            <p className="text-[13px] text-blue-200 mt-0.5">{factor.description}</p>
          </div>
          <span className="text-[13px] text-white bg-white/20 px-2 py-0.5 rounded-full font-medium flex-shrink-0">
            Max {adjustedMax} pts
          </span>
        </div>
      </div>

      <div className="p-3 bg-gray-50 flex-grow">
        <div className="text-[12px] font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
          {factor.hrOnly ? 'HR Rating' : 'Employee Self-Rating'}
        </div>
        {displayScore != null ? (
          <>
            <div className="text-[24px] font-bold text-brand-primary mb-1">
              {displayScore}<span className="text-[14px] text-gray-500"> pts</span>
            </div>
            {selectedOption && (
              <>
                <div className="flex items-center gap-1.5 mb-2">
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                    style={{ background: gradeColor?.bg, color: gradeColor?.text, borderColor: gradeColor?.border }}
                  >
                    {selectedOption.grade}
                  </span>
                </div>
                <p className="text-[14px] text-gray-700 bg-blue-50 border border-blue-200 rounded px-2 py-1.5">
                  {selectedOption.text}
                </p>
                {displayComment && (
                  <div className="mt-2 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-600 mb-1">
                      {factor.hrOnly ? 'HR Comment' : 'Employee Comment'}
                    </div>
                    <p className="text-[11px] text-blue-800 italic break-words leading-relaxed text-justify">"{displayComment}"</p>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <p className="text-[12px] text-gray-500">—</p>
        )}
      </div>
    </div>
  );
};

/** Group section wrapper — coloured header + subtotal bar */
function SectionGroup({ group, children, subtotalCurrent, subtotalMax, compactHeader = false }) {
  const pal = GROUP_PALETTE[group.color];
  const Icon = group.icon;
  const pct = subtotalMax > 0 ? Math.min(100, Math.round((subtotalCurrent / subtotalMax) * 100)) : 0;

  return (
    <div className={`rounded-xl border border-gray-200 overflow-hidden${compactHeader ? '' : ' shadow-sm'}`}>
      {/* group header */}
      <div className={`bg-gradient-to-r ${pal.header} ${compactHeader ? 'px-4 py-3' : 'px-4 sm:px-5 py-3.5 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between'}`}>
        {compactHeader ? (
          <p className="text-[17px] font-bold text-white">
            {String(group.label).replace(/^A\d+\s*[—-]\s*/, '')}
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center">
                <Icon size={18} className="text-white" />
              </div>
              <div>
                <p className="text-[19px] font-bold text-white">{group.label}</p>
                <p className="text-[15px] text-white/70 mt-0.5">{group.subtitle}</p>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 sm:items-end">
              <span className="text-[22px] font-bold text-white">
                {subtotalCurrent}
                <span className="text-white/60 font-normal text-[15px]"> / {subtotalMax} pts</span>
              </span>
              <div className={`w-28 h-2 rounded-full bg-white/20`}>
                <div
                  className="h-2 rounded-full bg-white transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* factor cards */}
      <div className={`p-4 flex flex-col gap-4 ${compactHeader ? 'bg-gray-50' : 'bg-gray-50/50'}`}>
        {children}
      </div>
    </div>
  );
}

// ─── main component ───────────────────────────────────────────────────────────

export default function EmployeePerformance() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const { setFormDirty } = useUiStore();
  const [pes, setPes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [assignedPes, setAssignedPes] = useState([]);
  const [assignedLoading, setAssignedLoading] = useState(false);
  const [reminderConfirm, setReminderConfirm] = useState(null);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [selectedPE, setSelectedPE] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);
  const [activeTab, setActiveTab] = useState('evaluations');
  const [needsCreateData, setNeedsCreateData] = useState(null);
  const [adminMetrics, setAdminMetrics] = useState(null);
  const [editingSupervisorRating, setEditingSupervisorRating] = useState(false);
  const [evaluatorWorkspaceMode, setEvaluatorWorkspaceMode] = useState(false);
  const [showSupervisorRatingForm, setShowSupervisorRatingForm] = useState(false);
  const [requestingDiscussion, setRequestingDiscussion] = useState(false);
  const [discussionConfirm, setDiscussionConfirm] = useState(null);
  const [deliberationDiscussionConfirm, setDeliberationDiscussionConfirm] = useState(null);
  const [requestingDeliberationDiscussion, setRequestingDeliberationDiscussion] = useState(false);
  const [acknowledgmentConfirm, setAcknowledgmentConfirm] = useState(null);
  const [deliberationAcknowledgmentConfirm, setDeliberationAcknowledgmentConfirm] = useState(null);
  const [acknowledgmentComment, setAcknowledgmentComment] = useState('');
  const [selfRatingConfirm, setSelfRatingConfirm] = useState(null);
  const [showSelfRatingSummary, setShowSelfRatingSummary] = useState(false);
  const [supervisorRatingConfirm, setSupervisorRatingConfirm] = useState(null);
  const [evaluator2OverrideConfirm, setEvaluator2OverrideConfirm] = useState(null);
  const [evaluator2AgreeConfirm, setEvaluator2AgreeConfirm] = useState(null);
  const [evaluator3OverrideConfirm, setEvaluator3OverrideConfirm] = useState(null);
  const [evaluator3AgreeConfirm, setEvaluator3AgreeConfirm] = useState(null);
  const adminRoles = ['admin','super-admin','hr'];
  const sessionMode = sessionStorage.getItem('sessionMode');
  const isInEmployeeMode = sessionMode === 'employee';

  const [supervisorScores, setSupervisorScores] = useState({});
  const [supervisorComments, setSupervisorComments] = useState({});
  const [supervisorSections, setSupervisorSections] = useState({
    strengths: '',
    progress: '',
    mistakes: '',
    corrections: '',
    overallComment: '',
  });

  const [selfScores, setSelfScores] = useState({});
  const [selfComments, setSelfComments] = useState({});
  const [comment, setComment] = useState('');

  // Filter states for "To Evaluate" tab
  const [assignedSearch, setAssignedSearch] = useState('');
  const [assignedStatusFilter, setAssignedStatusFilter] = useState('');
  const [assignedTypeFilter, setAssignedTypeFilter] = useState('');

  const myUserId = String(user?.id ?? user?._id ?? '');

  const isOwnEvaluation = (pe) => getRecordId(pe?.employeeId) === myUserId;
  const isEvaluatorForOtherEmployee = (pe) =>
    [
      pe?.evaluatorId,
      pe?.evaluator1Id,
      pe?.evaluator2Id,
      pe?.evaluator3Id,
    ].some((evaluatorId) => getRecordId(evaluatorId) === myUserId) && !isOwnEvaluation(pe);

  const isEvaluator1ForOtherEmployee = (pe) =>
    [pe?.evaluatorId, pe?.evaluator1Id].some((evaluatorId) => getRecordId(evaluatorId) === myUserId) && !isOwnEvaluation(pe);
  const isEvaluator2ForOtherEmployee = (pe) =>
    getRecordId(pe?.evaluator2Id) === myUserId && !isOwnEvaluation(pe);
  const isEvaluator3ForOtherEmployee = (pe) =>
    getRecordId(pe?.evaluator3Id) === myUserId && !isOwnEvaluation(pe);

  const selectedIsEvaluator = Boolean(selectedPE && isEvaluatorForOtherEmployee(selectedPE));
  const selectedIsEvaluator1 = Boolean(selectedPE && isEvaluator1ForOtherEmployee(selectedPE));
  const selectedIsEvaluator2 = Boolean(selectedPE && isEvaluator2ForOtherEmployee(selectedPE));
  const selectedIsEvaluator3 = Boolean(selectedPE && isEvaluator3ForOtherEmployee(selectedPE));

  // SLA chip for the compact header strip — only the person responsible for the
  // current stage sees its SLA (admins see it on the admin page instead).
  const slaChip = (() => {
    if (!selectedPE) return null;
    let slaStage = null;
    let slaStatus = null;
    let slaDueDate = null;
    let slaStartDate = null;
    let remainingHours = null;
    let overdueHours = null;

    const deriveSla = (due, start) => {
      if (!due || !start) return;
      const now = new Date();
      const dueDate = new Date(due);
      const diffMs = dueDate.getTime() - now.getTime();
      remainingHours = diffMs > 0 ? diffMs / (60 * 60 * 1000) : null;
      overdueHours = diffMs <= 0 ? Math.abs(diffMs) / (60 * 60 * 1000) : null;
    };

    // Employee can only see self-rating SLA
    if (isOwnEvaluation(selectedPE) && selectedPE.status === 'self-rating') {
      slaStage = 'self-rating';
      slaStatus = selectedPE.slaStatusSelfRating;
      slaDueDate = selectedPE.slaDueSelfRating;
      slaStartDate = selectedPE.slaStartSelfRating;
      deriveSla(slaDueDate, slaStartDate);
    }
    // Evaluator 1 can only see supervisor-rating SLA
    else if (selectedIsEvaluator1 && selectedPE.status === 'supervisor-rating') {
      slaStage = 'supervisor-rating';
      slaStatus = selectedPE.slaStatusSupervisorRating;
      slaDueDate = selectedPE.slaDueSupervisorRating;
      slaStartDate = selectedPE.slaStartSupervisorRating;
      deriveSla(slaDueDate, slaStartDate);
    }
    // Evaluator 2 can only see evaluator2 SLA
    else if (selectedIsEvaluator2 && selectedPE.status === 'evaluator2-review') {
      slaStage = 'evaluator2';
      slaStatus = selectedPE.slaStatusEvaluator2;
      slaDueDate = selectedPE.slaDueEvaluator2;
      slaStartDate = selectedPE.slaStartEvaluator2;
      deriveSla(slaDueDate, slaStartDate);
    }
    // Evaluator 3 can only see evaluator3 SLA
    else if (selectedIsEvaluator3 && selectedPE.status === 'evaluator3-review') {
      slaStage = 'evaluator3';
      slaStatus = selectedPE.slaStatusEvaluator3;
      slaDueDate = selectedPE.slaDueEvaluator3;
      slaStartDate = selectedPE.slaStartEvaluator3;
      deriveSla(slaDueDate, slaStartDate);
    }

    return slaStage && slaStatus
      ? { status: slaStatus, dueDate: slaDueDate, remainingHours, overdueHours }
      : null;
  })();

  const isAssignedEvaluator = selectedIsEvaluator && [
    'self-rating',
    'supervisor-rating',
    'evaluator2-review',
    'evaluator3-review',
    'under-review',
    'completed',
    'acknowledged',
  ].includes(selectedPE?.status);

  const initSupervisorState = (pe) => {
    const scores = {};
    const comments = {};
    FACTOR_KEYS.forEach((key) => {
      scores[key] = pe?.scores?.[key]?.supervisor ?? '';
      comments[key] = pe?.supervisorFactorComments?.[key] ?? '';
    });

    const sections = {
      strengths: pe?.strengths || '',
      progress: pe?.progress || '',
      mistakes: pe?.mistakes || '',
      corrections: pe?.corrections || '',
      overallComment: pe?.overallComment || '',
    };

    // Only restore drafts while the evaluation is still in the active form stage
    // AND if the supervisor hasn't already rated. HR-only factors (adherenceCRR)
    // are excluded — HR's adherence pre-rating is persisted in scores.hr and must
    // not surface as a "supervisor draft" on the evaluator's first open.
    const supervisorDraftScores = Object.fromEntries(
      Object.entries(pe?.draftSupervisorScores || {}).filter(([key]) => !PE_CRITERIA[key]?.hrOnly)
    );
    const supervisorDraftComments = Object.fromEntries(
      Object.entries(pe?.draftSupervisorFactorComments || {}).filter(([key]) => !PE_CRITERIA[key]?.hrOnly)
    );
    const shouldRestore = !pe?.supervisorRatedAt && hasMeaningfulDraftData(
      supervisorDraftScores,
      supervisorDraftComments,
      pe?.draftSupervisorSections
    ) && shouldRestoreDraft({
      pe,
      formType: 'supervisor-rating',
      draftSavedAt: pe?.draftSupervisorSavedAt,
      finalSavedAt: pe?.supervisorRatedAt,
    });

    if (shouldRestore) {
      // Restore from draft
      setSupervisorScores({ ...scores, ...(pe.draftSupervisorScores || {}) });
      setSupervisorComments({ ...comments, ...(pe.draftSupervisorFactorComments || {}) });
      setSupervisorSections({ ...sections, ...(pe.draftSupervisorSections || {}) });
      setToast({
        message: `Restored supervisor-rating draft from ${formatDateTime(pe?.draftSupervisorSavedAt)} — not yet submitted`,
        type: 'info'
      });
    } else {
      // Initialize with existing data
      setSupervisorScores(scores);
      setSupervisorComments(comments);
      setSupervisorSections(sections);
    }

    setIsFormDirty(false);
    setHasUserInput(false);
    setAutoSaveStatus(shouldRestore ? 'saved' : 'idle');
    setLastAutoSaveAt(shouldRestore ? new Date(pe?.draftSupervisorSavedAt) : null);
  };

  // ── init score/comment state from all FACTOR_KEYS ──
  const initSelfState = (pe) => {
    const scores = {};
    const comments = {};
    const selfRateableKeys = getSelfRateableKeys(pe?.isLeadershipRole);
    selfRateableKeys.forEach((key) => {
      scores[key] = '';
      comments[key] = '';
    });

    // Only restore drafts while the evaluation is still in the active self-rating stage
    const shouldRestore = hasMeaningfulDraftData(
      pe?.draftSelfScores,
      pe?.draftSelfComments,
      pe?.draftSelfOverallComment
    ) && shouldRestoreDraft({
      pe,
      formType: 'self-rating',
      draftSavedAt: pe?.draftSelfSavedAt,
      finalSavedAt: pe?.selfRatedAt,
    });

    if (shouldRestore) {
      // Restore from draft - ensure all keys are present
      const draftScores = { ...scores };
      selfRateableKeys.forEach((key) => {
        if (pe?.draftSelfScores?.[key] != null) draftScores[key] = pe.draftSelfScores[key];
      });
      setSelfScores(draftScores);
      setSelfComments(selfRateableKeys.reduce((restored, key) => ({
        ...restored,
        [key]: pe?.draftSelfComments?.[key] || '',
      }), {}));
      setComment(pe.draftSelfOverallComment || '');
      setToast({
        message: `Restored employee self-rating draft from ${formatDateTime(pe?.draftSelfSavedAt)} — not yet submitted`,
        type: 'info'
      });
    } else {
      // Initialize with empty state
      setSelfScores(scores);
      setSelfComments(comments);
      setComment('');
    }

    setIsFormDirty(false);
    setHasUserInput(false);
    setAutoSaveStatus(shouldRestore ? 'saved' : 'idle');
    setLastAutoSaveAt(shouldRestore ? new Date(pe?.draftSelfSavedAt) : null);
  };

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const res = await api.get('/performance/my');
        setPes(res.data.data ?? []);
        // fetch evaluations assigned to the current user (as evaluator)
        try {
          setAssignedLoading(true);
          const r2 = await api.get('/performance/assigned');
          setAssignedPes(r2.data?.data ?? []);
        } catch (err) {
          setAssignedPes([]);
        } finally {
          setAssignedLoading(false);
        }

        // If current user is admin/HR, fetch admin-specific metrics and needs-create
        if (adminRoles.includes(user?.role) && !isInEmployeeMode) {
          try {
            const [needsRes, listRes] = await Promise.all([
              api.get('/performance/needs-create'),
              api.get('/performance')
            ]);
            setNeedsCreateData(needsRes.data?.data ?? null);
            // listRes.data may contain items and pagination; pull summary totals
            const total = listRes.data?.total ?? (listRes.data?.data?.items?.length ?? 0);
            const pending = (listRes.data?.data?.items ?? []).filter(e => e.status === 'self-rating').length;
            const underReview = (listRes.data?.data?.items ?? []).filter(e => e.status === 'under-review').length;
            const completed = (listRes.data?.data?.items ?? []).filter(e => e.status === 'completed').length;
            setAdminMetrics({ total, pending, underReview, completed });
          } catch (err) {
            setNeedsCreateData(null);
            setAdminMetrics(null);
          }
        }
      } catch {
        setToast({ message: 'Failed to load performance evaluations', type: 'error' });
        setPes([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const [fetchingDetail, setFetchingDetail] = useState(false);
  const detailLoadIdRef = useRef(0);
  // Prevent a completed request from an older reusable-modal session from
  // changing the Saved/Error indicator shown for the currently open PE.
  const draftUiSessionRef = useRef(0);
  const [isFormDirty, setIsFormDirty] = useState(false);
  const [evaluatorActionTaken, setEvaluatorActionTaken] = useState(false);

  // Auto-save state for draft functionality
  const [hasUserInput, setHasUserInput] = useState(false);
  const [lastAutoSaveAt, setLastAutoSaveAt] = useState(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [isClosingModal, setIsClosingModal] = useState(false); // X pressed, flushing draft before close
  const isSavingRef = useRef(false); // Guard against concurrent save requests
  const savePromiseRef = useRef(null);
  const evaluator2Ref = useRef(null);
  const evaluator3Ref = useRef(null);

  // Persist the latest draft reliably. If a previous request is still in flight,
  // wait for it instead of dropping the newer edit.
  const persistDraft = useCallback(async (peId, formType, data) => {
    if (!peId) return false;
    const uiSession = draftUiSessionRef.current;
    if (isSavingRef.current && savePromiseRef.current) {
      await savePromiseRef.current;
    }

    isSavingRef.current = true;
    if (draftUiSessionRef.current === uiSession) setAutoSaveStatus('saving');
    const request = api.patch(`/performance/${peId}/draft`, { formType, data })
      .then((res) => {
        if (res.data?.warning) {
          if (draftUiSessionRef.current === uiSession) {
            setToast({ message: res.data.warning, type: 'warning' });
            setAutoSaveStatus('error');
          }
          return false;
        }

        const persisted = res.data?.data;
        const savedAt = persisted?.savedAt ? new Date(persisted.savedAt) : new Date();
        if (draftUiSessionRef.current === uiSession) {
          setAutoSaveStatus('saved');
          setLastAutoSaveAt(savedAt);
        }

        // Keep the in-memory evaluation in sync so closing and reopening the
        // modal restores the same draft without requiring a page refresh.
        if (draftUiSessionRef.current === uiSession) {
          setSelectedPE((current) => {
            if (!current || current._id !== peId) return current;
            if (formType === 'self-rating') {
              return {
                ...current,
                draftSelfScores: persisted?.scores || data?.scores || {},
                draftSelfComments: persisted?.comments || data?.comments || {},
                draftSelfOverallComment: persisted?.overallComment ?? data?.overallComment ?? '',
                draftSelfSavedAt: savedAt,
              };
            }
            if (formType === 'supervisor-rating') {
              return {
                ...current,
                draftSupervisorScores: persisted?.scores || data?.scores || {},
                draftSupervisorFactorComments: persisted?.factorComments || data?.factorComments || {},
                draftSupervisorSections: persisted?.sections || data?.sections || {},
                draftSupervisorSavedAt: savedAt,
              };
            }
            return current;
          });
        }
        return persisted || true;
      })
      .catch(() => {
        if (draftUiSessionRef.current === uiSession) setAutoSaveStatus('error');
        return false;
      })
      .finally(() => {
        isSavingRef.current = false;
      });

    savePromiseRef.current = request;
    return request;
  }, []);

  // Create the debounced save function once. It reads the stable persistDraft
  // callback, so renders cannot replace or invalidate the pending timer.
  const debouncedSaveRef = useRef(
    debounce((peId, formType, data) => {
      savePromiseRef.current = persistDraft(peId, formType, data);
    }, 2000)
  );

  useEffect(() => () => {
    debouncedSaveRef.current?.cancel?.();
  }, []);

  // Immediate (non-debounced) save function for flush-on-close
  const immediateSave = useCallback(async (formType, data) => {
    if (!selectedPE?._id) return false;
    debouncedSaveRef.current?.cancel?.();
    return Boolean(await persistDraft(selectedPE._id, formType, data));
  }, [selectedPE?._id, persistDraft]);

  // Trigger auto-save by calling the stable debounced function
  const triggerAutoSave = useCallback((formType, data) => {
    if (!selectedPE?._id) return;
    // Check if current status allows draft saving for this form type
    const allowedStatuses = {
      'self-rating': ['self-rating'],
      'supervisor-rating': ['self-rating', 'supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review'],
      'evaluator2-rating': ['evaluator2-review'],
      'evaluator3-rating': ['evaluator3-review'],
      'deliberation': ['deliberation'],
    };
    const currentStatus = selectedPE?.status;
    if (!allowedStatuses[formType]?.includes(currentStatus)) {
      // Status changed, don't attempt to save draft
      return;
    }
    // Show feedback immediately while the request waits for the debounce.
    setAutoSaveStatus('saving');
    debouncedSaveRef.current(selectedPE._id, formType, data);
  }, [selectedPE?._id, selectedPE?.status, persistDraft]);

  // Only pause inactivity/navigation safeguards for actual unsaved work. A
  // Pause the inactivity auto-logout while the detail modal is open — a user
  // engaged with an open modal must not be logged out under it, otherwise the
  // next click (e.g. the Close X) lands on the /login redirect.
  useEffect(() => {
    setFormDirty(showDetailModal);
    return () => setFormDirty(false);
  }, [showDetailModal, setFormDirty]);

  // Intercept detail modal close — confirm if user has unsaved input or evaluator hasn't acted
  const handleDetailCloseRequest = async () => {
    if (fetchingDetail) {
      detailLoadIdRef.current += 1;
      setFetchingDetail(false);
      setShowDetailModal(false);
      setEditingSupervisorRating(false);
      setEvaluatorWorkspaceMode(false);
      return;
    }
    const activeStatuses = ['self-rating', 'supervisor-rating', 'under-review', 'evaluator2-review', 'evaluator3-review'];
    if (!activeStatuses.includes(selectedPE?.status)) {
      setShowDetailModal(false);
      setEditingSupervisorRating(false);
      setEvaluatorWorkspaceMode(false);
      return;
    }

    // Prevent re-entry while a flush is already in progress
    if (isClosingModal) return;

    // Show a loading state on the close button while the draft is flushed, so
    // the user knows the modal is finishing a save rather than being stuck.
    setIsClosingModal(true);

    // For self-rating and supervisor-rating, flush pending save before closing
    if (selectedPE?.status === 'self-rating' || selectedPE?.status === 'supervisor-rating') {
      // Cancel pending debounce timer
      if (debouncedSaveRef.current?.cancel) {
        debouncedSaveRef.current.cancel();
      }

      // Any dirty form or in-flight save must be persisted before closing.
      // immediateSave cancels the debounce and waits for an existing request.
      if (isFormDirty || autoSaveStatus === 'saving') {
        let formType, data;
        if (selectedPE?.status === 'self-rating') {
          formType = 'self-rating';
          data = { scores: selfScores, comments: selfComments, overallComment: comment };
        } else if (selectedIsEvaluator1 && (selectedPE?.status === 'supervisor-rating' || (selectedPE?.status === 'under-review' && editingSupervisorRating))) {
          // Only flush the supervisor form when the current user owns it for
          // this PE — never push stale shared state into another PE.
          formType = 'supervisor-rating';
          data = { scores: supervisorScores, factorComments: supervisorComments, sections: supervisorSections };
        } else {
          // No form owned by this user in this PE; close without flushing.
          setShowDetailModal(false);
          setEditingSupervisorRating(false);
          setEvaluatorWorkspaceMode(false);
          setIsClosingModal(false);
          return;
        }

        // Show saving state if this might take time
        const savingTimeout = setTimeout(() => {
          if (autoSaveStatus !== 'saved') {
            setAutoSaveStatus('saving');
          }
        }, 300);

        // Save immediately (not debounced)
        const success = await immediateSave(formType, data);
        clearTimeout(savingTimeout);

        if (!success) {
          // Never close while the latest draft is not safely persisted.
          setToast({ message: 'Draft could not be saved. Please try again before closing.', type: 'error' });
          setIsClosingModal(false);
          return;
        } else {
          // Immediate save succeeded - show success message
          setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
        }
      } else if (autoSaveStatus === 'saved' && lastAutoSaveAt) {
        // No new changes, but previous save exists
        setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
      }
      // If not dirty and no saved state, close silently
    } else if (selectedPE?.status === 'evaluator2-review') {
      // Flush Evaluator 2 draft before closing
      if (evaluatorWorkspaceMode) {
        const success = await evaluator2Ref.current?.flushDraft?.();
        if (success === true) {
          // Auto-save succeeded
          setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
        }
        if (success !== true) {
          setToast({ message: 'Draft could not be saved. Please try again before closing.', type: 'error' });
          setIsClosingModal(false);
          return;
        }
      }
    } else if (selectedPE?.status === 'evaluator3-review') {
      // Flush Evaluator 3 draft before closing
      if (evaluatorWorkspaceMode) {
        const success = await evaluator3Ref.current?.flushDraft?.();
        if (success === true) {
          // Auto-save succeeded
          setToast({ message: 'Draft saved — you can continue later.', type: 'info' });
        }
        if (success !== true) {
          setToast({ message: 'Draft could not be saved. Please try again before closing.', type: 'error' });
          setIsClosingModal(false);
          return;
        }
      }
    }

    setShowDetailModal(false);
    setEditingSupervisorRating(false);
    setEvaluatorWorkspaceMode(false);
    setIsClosingModal(false);
  };

  const handleOpenDetail = async (pe) => {
    const loadId = ++detailLoadIdRef.current;
    draftUiSessionRef.current += 1;
    // Seed the shell from the list row so its title and width do not snap after
    // the full detail response arrives.
    setSelectedPE(pe);
    setFetchingDetail(true);
    setShowDetailModal(true);
    setIsFormDirty(false);
    setAutoSaveStatus('idle');
    setLastAutoSaveAt(null);
    setIsClosingModal(false);
    setEvaluatorActionTaken(false); // Reset action taken state
    setShowSupervisorRatingForm(false); // Reset supervisor rating form state
    setAcknowledgmentComment(''); // Reset shared acknowledgment comment so it can never pre-fill another PE's modal
    try {
      const res = await api.get(`/performance/${pe._id}`);
      const full = res.data?.data ?? res.data ?? pe;
      if (loadId !== detailLoadIdRef.current) return;
      setSelectedPE(full);
      if (full.status === 'self-rating') {
        initSelfState(full);
      }
      // Only Evaluator 1 owns the Supervisor Rating form/draft state. Evaluator
      // 2/3 must initialize their own review panels instead of resetting or
      // restoring a supervisor draft in the shared parent.
      if (isEvaluator1ForOtherEmployee(full)) {
        initSupervisorState(full);
      } else {
        // Data-integrity guard: reset the shared supervisor form state whenever
        // the opened PE is not one where the current user is Evaluator 1. A
        // draft left in memory from rating another employee (e.g. April rating
        // Earl) must never render or flush into this PE's supervisor rating.
        setSupervisorScores({});
        setSupervisorComments({});
        setSupervisorSections({ strengths: '', progress: '', mistakes: '', corrections: '', overallComment: '' });
        setIsFormDirty(false);
        setHasUserInput(false);
        setAutoSaveStatus('idle');
        setLastAutoSaveAt(null);
      }
      // Reset auto-save state for Evaluator 2/3
      if (full.status === 'evaluator2-review' || full.status === 'evaluator3-review') {
        setAutoSaveStatus('idle');
        setLastAutoSaveAt(null);
      }
    } catch (err) {
      if (loadId !== detailLoadIdRef.current) return;
      setToast({ message: err.response?.data?.error || 'Failed to load evaluation details', type: 'error' });
      setShowDetailModal(false);
    } finally {
      if (loadId === detailLoadIdRef.current) setFetchingDetail(false);
    }
  };

  const handleOpenAssigned = (pe) => {
    // reuse the same detail modal for assigned evaluations
    handleOpenDetail(pe);
  };

  const handleSubmitSelfRating = async () => {
    try {
      setSubmitting(true);
      
      // Cancel any pending auto-save
      if (debouncedSaveRef.current?.cancel) {
        debouncedSaveRef.current.cancel();
      }
      draftUiSessionRef.current += 1;
      setAutoSaveStatus('idle');
      
      const rateableFactors = getSelfRateableKeys(selectedPE?.isLeadershipRole);
      const missingScore = rateableFactors.find((f) => selfScores[f] === '' || selfScores[f] == null);
      if (missingScore) {
        setToast({ message: `Please rate all factors. Missing: ${PE_CRITERIA[missingScore].label}`, type: 'error' });
        setSubmitting(false);
        return;
      }
      const missingComment = rateableFactors.find((f) => !selfComments[f] || selfComments[f].trim() === '');
      if (missingComment) {
        setToast({ message: `Comment required for ${PE_CRITERIA[missingComment].label}`, type: 'error' });
        setSubmitting(false);
        return;
      }
      if (!comment || comment.trim() === '') {
        setToast({ message: 'Comment required for Section E — Your Overall Comment', type: 'error' });
        setSubmitting(false);
        return;
      }
      const submittedScores = rateableFactors.reduce((payload, key) => ({
        ...payload,
        [key]: selfScores[key],
      }), {});
      const submittedComments = rateableFactors.reduce((payload, key) => ({
        ...payload,
        [key]: selfComments[key],
      }), {});
      const submitRes = await api.patch(`/performance/${selectedPE._id}/self-rating`, {
        scores: submittedScores,
        employeeComment: comment,
        factorComments: submittedComments,
      });
      
      if (!submitRes.data?.success) {
        setToast({ message: submitRes.data?.error || 'Submission failed', type: 'error' });
        setSubmitting(false);
        return;
      }
      
      setIsFormDirty(false);

      // Refresh data (in try/catch separately so submission success isn't affected by refresh failure)
      try {
        const peRes = await api.get(`/performance/${selectedPE._id}`);
        setSelectedPE(peRes.data?.data ?? peRes.data ?? selectedPE);
        const listRes = await api.get('/performance/my');
        setPes(listRes.data?.data ?? []);
      } catch (refreshErr) {
        // Refresh failed but submission succeeded — don't show error, just log it
        console.warn('PE list refresh failed after self-rating:', refreshErr);
      }

      // Show success and display summary instead of closing modal
      setToast({ message: 'Self-rating submitted successfully', type: 'success' });
      setShowSelfRatingSummary(true);
      setSelfRatingConfirm(null);
    } catch (err) {
      // Only fires if the PATCH itself failed
      const errorMsg = err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to submit self-rating';
      setToast({ message: errorMsg, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const canEditSupervisorFactor = (key) => {
    const factor = PE_CRITERIA[key];
    if (!selectedIsEvaluator1) return false;
    if (scoresLocked) return false;
    if (!['supervisor-rating', 'under-review'].includes(selectedPE?.status)) return false;
    if (factor?.hrOnly || factor?.futureOnly) return false;
    if (key === 'leadership' && !selectedPE?.isLeadershipRole) return false;
    return true;
  };

  const handleSubmitSupervisorRating = async () => {
    try {
      setSubmitting(true);
      
      // Cancel any pending auto-save
      if (debouncedSaveRef.current?.cancel) {
        debouncedSaveRef.current.cancel();
      }
      draftUiSessionRef.current += 1;
      setAutoSaveStatus('idle');

      const missingScore = FACTOR_KEYS.find((key) => {
        if (!canEditSupervisorFactor(key)) return false;
        return supervisorScores[key] === '' || supervisorScores[key] == null;
      });
      if (missingScore) {
        setToast({ message: `Rating required for ${PE_CRITERIA[missingScore].label}`, type: 'error' });
        setSubmitting(false);
        return;
      }
      
      const missingComment = FACTOR_KEYS.find((key) => {
        if (!canEditSupervisorFactor(key)) return false;
        return !supervisorComments[key] || supervisorComments[key].trim() === '';
      });
      if (missingComment) {
        setToast({ message: `Comment required for ${PE_CRITERIA[missingComment].label}`, type: 'error' });
        setSubmitting(false);
        return;
      }

      const requiredSectionLabels = {
        strengths: 'Section C — Job Strengths and Superior Performance',
        progress: 'Section B — Progress Achieved',
        mistakes: 'Section D — Areas for Improvement',
        corrections: 'Section E — Plan Moving Forward',
        overallComment: "Direct Supervisor's Notes",
      };
      const missingSection = Object.keys(requiredSectionLabels).find(
        (key) => !String(supervisorSections?.[key] ?? '').trim()
      );
      if (missingSection) {
        setToast({ message: `${requiredSectionLabels[missingSection]} is required`, type: 'error' });
        setSubmitting(false);
        return;
      }

      const scores = FACTOR_KEYS.reduce((acc, key) => {
        if (!canEditSupervisorFactor(key)) return acc;
        if (supervisorScores[key] !== undefined && supervisorScores[key] !== '') {
          acc[key] = supervisorScores[key];
        }
        return acc;
      }, {});

      await api.patch(`/performance/${selectedPE._id}/supervisor-rating`, {
        scores,
        sections: supervisorSections,
        supervisorFactorComments: supervisorComments,
      });
      setIsFormDirty(false);

      // Re-fetch the PE to get the latest status
      try {
        const peRes = await api.get(`/performance/${selectedPE._id}`);
        const fresh = peRes.data?.data ?? peRes.data;
        setSelectedPE(fresh);
      } catch (err) {
        // Ignore fetch error, keep current state
      }

      // Refresh assigned list
      try {
        const res = await api.get('/performance/assigned');
        setAssignedPes(res.data?.data ?? []);
      } catch (refreshErr) {
        // Refresh failed but submission succeeded — don't show error
        console.warn('PE list refresh failed after supervisor rating:', refreshErr);
      }

      // Show success and close modal after refresh
      setToast({ message: 'Supervisor rating submitted successfully', type: 'success' });
      setShowDetailModal(false);
      setEditingSupervisorRating(false);
      setSupervisorRatingConfirm(null);
    } catch (err) {
      // Only fires if the PATCH itself failed
      setToast({ message: err.response?.data?.error || 'Failed to submit supervisor rating', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEvaluator2Override = () => {
    setEvaluator2OverrideConfirm({
      title: 'Confirm Score Override',
      message: 'Are you sure you want to override the Evaluator 1 scores? This will replace their ratings with your submission. Once submitted, this action cannot be undone.',
      onConfirm: () => {
        setEvaluator2OverrideConfirm(null);
        // First enter edit mode, then submit
        if (evaluator2Ref.current?.enterEditMode) {
          evaluator2Ref.current.enterEditMode();
        }
      },
      onCancel: () => setEvaluator2OverrideConfirm(null),
    });
  };

  const handleEvaluator2Agree = () => {
    setEvaluator2AgreeConfirm({
      title: 'Confirm Agreement with Scores',
      message: 'Are you sure you want to agree with the Evaluator 1 scores? This will proceed to the next evaluation stage and cannot be undone.',
      onConfirm: () => {
        setEvaluator2AgreeConfirm(null);
        if (evaluator2Ref.current?.submitAgree) {
          evaluator2Ref.current.submitAgree();
        }
      },
      onCancel: () => setEvaluator2AgreeConfirm(null),
    });
  };

  const handleEvaluator3Override = () => {
    setEvaluator3OverrideConfirm({
      title: 'Confirm Score Override',
      message: 'Are you sure you want to override the Evaluator 1 & 2 scores? This will replace their ratings with your submission. Once submitted, this action cannot be undone.',
      onConfirm: () => {
        setEvaluator3OverrideConfirm(null);
        // Enter edit mode only; submission happens when the evaluator clicks Submit Override
        if (evaluator3Ref.current?.enterEditMode) {
          evaluator3Ref.current.enterEditMode();
        }
      },
      onCancel: () => setEvaluator3OverrideConfirm(null),
    });
  };

  const handleEvaluator3Agree = () => {
    setEvaluator3AgreeConfirm({
      title: 'Confirm Agreement with Scores',
      message: 'Are you sure you want to agree with the Evaluator 1 & 2 scores? This will proceed to the next evaluation stage and cannot be undone.',
      onConfirm: () => {
        setEvaluator3AgreeConfirm(null);
        if (evaluator3Ref.current?.submitAgree) {
          evaluator3Ref.current.submitAgree();
        }
      },
      onCancel: () => setEvaluator3AgreeConfirm(null),
    });
  };

  const handleRemindEmployee = async (pe) => {
    setReminderConfirm({
      evaluationId: pe._id,
      target: 'employee',
      lastReminderSentAt: pe.lastReminderSentAtEmployee || pe.lastReminderSentAt || null,
    });
  };

  const handleRemindSupervisor = async (pe) => {
    setReminderConfirm({
      evaluationId: pe._id,
      target: 'supervisor',
      lastReminderSentAt: pe.lastReminderSentAtSupervisor || null,
    });
  };

  const confirmReminderSend = async () => {
    if (!reminderConfirm) return;
    try {
      setSendingReminder(true);
      await api.post(`/performance/${reminderConfirm.evaluationId}/remind`, { target: reminderConfirm.target });
      setToast({ message: `Reminder sent to ${reminderConfirm.target}`, type: 'success' });
      setReminderConfirm(null);
      const r = await api.get('/performance/assigned');
      setAssignedPes(r.data?.data ?? []);
    } catch (err) {
      setToast({ message: err.response?.data?.error || 'Failed to send reminder', type: 'error' });
    } finally {
      setSendingReminder(false);
    }
  };

  const handleAcknowledge = async () => {
    try {
      setSubmitting(true);
      await api.patch(`/performance/${selectedPE._id}/acknowledge`, {
        acknowledgmentComment
      });

      // Refresh data (in try/catch separately so submission success isn't affected by refresh failure)
      try {
        const peRes = await api.get(`/performance/${selectedPE._id}`);
        setSelectedPE(peRes.data?.data ?? peRes.data ?? selectedPE);
        const listRes = await api.get('/performance/my');
        setPes(listRes.data?.data ?? []);
      } catch (refreshErr) {
        // Refresh failed but submission succeeded — don't show error, just log it
        console.warn('PE list refresh failed after acknowledge:', refreshErr);
      }

      // Show success and close modal after refresh
      setToast({ message: 'Performance evaluation acknowledged', type: 'success' });
      setShowDetailModal(false);
    } catch (err) {
      // Only fires if the PATCH itself failed
      setToast({ message: err.response?.data?.error || 'Failed to acknowledge', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcknowledgeDeliberation = async () => {
    try {
      setSubmitting(true);
      await api.patch(`/performance/${selectedPE._id}/deliberation/acknowledge`, {
        acknowledgmentComment
      });
      
      // Refresh the selected PE to update status and deliberationAcknowledgedAt BEFORE closing modal
      const peRes = await api.get(`/performance/${selectedPE._id}`);
      setSelectedPE(peRes.data?.data ?? peRes.data ?? selectedPE);
      
      // Also refresh my evaluations list
      const listRes = await api.get('/performance/my');
      setPes(listRes.data.data ?? []);
      
      // Only close modal after refresh succeeds
      setToast({ message: 'Deliberation override acknowledged', type: 'success' });
      setDeliberationAcknowledgmentConfirm(null);
      setAcknowledgmentComment('');
      setShowDetailModal(false);
    } catch (err) {
      setToast({ message: err.response?.data?.error || 'Failed to acknowledge deliberation', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestDiscussion = async () => {
    try {
      setRequestingDiscussion(true);
      await api.patch(`/performance/${selectedPE._id}/request-discussion`);

      // Refresh data (in try/catch separately so submission success isn't affected by refresh failure)
      try {
        const res = await api.get(`/performance/${selectedPE._id}`);
        setSelectedPE(res.data?.data ?? res.data ?? selectedPE);
        // Also refresh my evaluations list
        const listRes = await api.get('/performance/my');
        setPes(listRes.data?.data ?? []);
      } catch (refreshErr) {
        // Refresh failed but submission succeeded — don't show error, just log it
        console.warn('PE list refresh failed after discussion request:', refreshErr);
      }

      // Show success and close after refresh
      setToast({ message: 'Discussion request sent successfully', type: 'success' });
      setDiscussionConfirm(null);
    } catch (err) {
      // Only fires if the PATCH itself failed
      setToast({ message: err.response?.data?.error || 'Failed to request discussion', type: 'error' });
    } finally {
      setRequestingDiscussion(false);
    }
  };

  const handleRequestDeliberationDiscussion = async () => {
    try {
      setRequestingDeliberationDiscussion(true);
      await api.patch(`/performance/${selectedPE._id}/deliberation/request-discussion`);

      // Refresh data (in try/catch separately so submission success isn't affected by refresh failure)
      try {
        const res = await api.get(`/performance/${selectedPE._id}`);
        setSelectedPE(res.data?.data ?? res.data ?? selectedPE);
        // Also refresh my evaluations list
        const listRes = await api.get('/performance/my');
        setPes(listRes.data?.data ?? []);
      } catch (refreshErr) {
        // Refresh failed but submission succeeded — don't show error, just log it
        console.warn('PE list refresh failed after deliberation discussion request:', refreshErr);
      }

      // Show success and close after refresh
      setToast({ message: 'Deliberation discussion request sent successfully', type: 'success' });
      setDeliberationDiscussionConfirm(null);
    } catch (err) {
      // Only fires if the PATCH itself failed
      setToast({ message: err.response?.data?.error || 'Failed to request deliberation discussion', type: 'error' });
    } finally {
      setRequestingDeliberationDiscussion(false);
    }
  };

  const handleMarkDiscussionDone = async () => {
    try {
      setSubmitting(true);
      await api.patch(`/performance/${selectedPE._id}/discussion-done`);

      // Refresh data (in try/catch separately so submission success isn't affected by refresh failure)
      try {
        const res = await api.get(`/performance/${selectedPE._id}`);
        setSelectedPE(res.data?.data ?? res.data ?? selectedPE);
        const assignedRes = await api.get('/performance/assigned');
        setAssignedPes(assignedRes.data?.data ?? []);
      } catch (refreshErr) {
        // Refresh failed but submission succeeded — don't show error, just log it
        console.warn('PE list refresh failed after marking discussion done:', refreshErr);
      }

      // Show success after refresh
      setToast({ message: 'Discussion marked as completed', type: 'success' });
    } catch (err) {
      // Only fires if the PATCH itself failed
      setToast({
        message: err.response?.data?.message || err.response?.data?.error || 'Failed to mark discussion done',
        type: 'error'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAcknowledgment = async () => {
    try {
      setSubmitting(true);
      await api.patch(`/performance/${selectedPE._id}/acknowledge`, {
        acknowledgmentComment
      });

      // Refresh data (in try/catch separately so submission success isn't affected by refresh failure)
      try {
        const peRes = await api.get(`/performance/${selectedPE._id}`);
        setSelectedPE(peRes.data?.data ?? peRes.data ?? selectedPE);
        const listRes = await api.get('/performance/my');
        setPes(listRes.data?.data ?? []);
      } catch (refreshErr) {
        // Refresh failed but submission succeeded — don't show error, just log it
        console.warn('PE list refresh failed after acknowledgment:', refreshErr);
      }

      // Show success and close modal after refresh
      setToast({ message: 'Performance evaluation acknowledged', type: 'success' });
      setAcknowledgmentConfirm(null);
      setAcknowledgmentComment('');
      setShowDetailModal(false);
    } catch (err) {
      // Only fires if the PATCH itself failed
      setToast({ message: err.response?.data?.error || 'Failed to acknowledge', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPDF = async (peId) => {
    try {
      const res = await api.get(`/performance/${peId}/export`, { responseType: 'blob' });
      const evaluation = pes.find((item) => item._id === peId) || selectedPE;
      const emp = evaluation?.employeeId || {};
      const nameSource = EMPLOYEE_FIELDS.fullName(emp) || emp?.name || 'Employee';
      const cleanName = nameSource.replace(/\s+/g, '_');
      const cleanType = evaluation?.evaluationType?.replace(/-/g, '_') || 'Evaluation';
      const filename = `PE_${cleanName}_${cleanType}_${new Date().getFullYear()}.pdf`;
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setToast({ message: 'Failed to download PDF', type: 'error' });
    }
  };


  // ── derived state for modal ──
  const selectedStatus = selectedPE?.status;
  const hasHRRemarks = Boolean(String(selectedPE?.remarks ?? '').trim());
  const scoresLocked = ['completed', 'acknowledged'].includes(selectedStatus);
  const isRegular = selectedPE?.evaluationType === '1st-half' || selectedPE?.evaluationType === '2nd-half';

  // Evaluator always sees scores once they've submitted (evaluator2-review, evaluator3-review, under-review, completed, acknowledged)
  // Employee sees scores only after discussion is done, OR when deliberationScore is set (override case), OR after deliberation acknowledgment
  // Non-regular employees can see scores when under-review and HR has rated adherenceCRR
  const scoresVisible = isAssignedEvaluator
    ? ['evaluator2-review', 'evaluator3-review', 'under-review', 'completed', 'acknowledged', 'deliberation'].includes(selectedStatus)
    : (['completed', 'acknowledged'].includes(selectedStatus) && Boolean(selectedPE?.discussionDoneAt)) ||
      (selectedStatus === 'deliberation' && selectedPE?.deliberationScore != null) ||
      (selectedStatus === 'acknowledged' && selectedPE?.deliberationScore != null) ||
      (selectedStatus === 'completed' && selectedPE?.deliberationAcknowledgedAt) ||
      (selectedStatus === 'under-review' && !isRegular && selectedPE?.scores?.adherenceCRR?.hr != null);

  // Evaluator sees a different pending message than the employee
  // Exclude deliberation-acknowledged PEs (they don't need discussionDoneAt)
  // Exclude Regular employees (1st-half or 2nd-half evaluation types) during under-review (they use deliberation flow, not old discussion flow)
  // For Non-Regular: only show discussion pending message if discussion was requested, otherwise let Acknowledge button show
  const discussionPendingMessage = !isAssignedEvaluator && !selectedPE?.deliberationAcknowledgedAt && !isRegular && selectedPE?.scores?.adherenceCRR?.hr != null && (
    (selectedStatus === 'under-review' && selectedPE?.discussionRequestedAt)
  );

  const discussionBlocksAcknowledge =
    Boolean(selectedPE?.discussionRequestedAt) && !selectedPE?.discussionDoneAt;

  const canAcknowledge =
    selectedStatus === 'under-review' &&
    !discussionBlocksAcknowledge &&
    !selectedPE?.acknowledgedAt &&
    !selectedIsEvaluator &&
    selectedPE?.scores?.adherenceCRR?.hr != null &&
    !isRegular; // Regular/Rank & File employees use deliberation flow, not direct acknowledgment

  // PART 3: Employee acknowledgment of deliberation (mandatory after deliberation confirmed and discussion done)
  const priorResolvedScore = selectedPE ? getOriginalResolvedTotalScore(selectedPE) : null;
  const scoreChanged = selectedPE?.deliberationScore != null && priorResolvedScore != null && selectedPE.deliberationScore !== priorResolvedScore;
  const canAcknowledgeDeliberation =
    selectedStatus === 'acknowledged' && // Only show in acknowledged status (after discussion is marked done)
    selectedPE?.deliberationScore != null &&
    selectedPE?.deliberationConfirmedAt != null &&
    selectedPE?.deliberationDiscussionDoneAt != null &&
    !selectedPE?.deliberationAcknowledgedAt &&
    !selectedIsEvaluator;

  const acknowledgementDate = selectedPE?.acknowledgedAt
    ? new Date(selectedPE.acknowledgedAt).toLocaleDateString('en-PH')
    : new Date().toLocaleDateString('en-PH');

  // Evaluator can always view scores they submitted; employee needs discussionDoneAt OR deliberationAcknowledgedAt
  // Non-regular employees can view scores during under-review when HR has rated adherenceCRR
  const canViewScore = Boolean(selectedPE)
    && (isAssignedEvaluator
      ? ['evaluator2-review', 'evaluator3-review', 'under-review', 'completed', 'acknowledged'].includes(selectedStatus)
      : (['completed', 'acknowledged'].includes(selectedStatus) && Boolean(selectedPE?.discussionDoneAt)) ||
        (selectedStatus === 'completed' && selectedPE?.deliberationAcknowledgedAt) ||
        (selectedStatus === 'deliberation' && selectedPE?.deliberationScore != null) ||
        (selectedStatus === 'under-review' && !isRegular && selectedPE?.scores?.adherenceCRR?.hr != null));

  // Supervisor rating editor: shows when supervisor-rating, OR under-review + editing mode (not locked)
  const showSupervisorEditor = selectedIsEvaluator1 && (
    selectedStatus === 'supervisor-rating' ||
    (selectedStatus === 'under-review' && editingSupervisorRating && !scoresLocked)
  );

  // Keep the wide modal reserved for active rating workspaces. Read-only/status
  // views should use the standard width so their content remains proportionate.
  const usesWideEvaluationModal = selectedPE?.status === 'self-rating'
    || showSupervisorEditor
    || evaluatorWorkspaceMode;

  // ── live self-rating grand total ──
  // Include both employee-rateable and supervisor-only factors in computation
  // (Quality factors are supervisor-only but still count toward employee total)
  const employeeRateableKeys = selectedPE?.isLeadershipRole 
    ? EMPLOYEE_RATEABLE_KEYS 
    : EMPLOYEE_RATEABLE_KEYS.filter(key => key !== 'leadership');
  
  const supervisorOnlyKeys = ['qualityOfWork', 'accuracy', 'customerSatisfaction'];
  const allRateableKeys = [...employeeRateableKeys, ...supervisorOnlyKeys];
  
  const selfGrandTotal = allRateableKeys.reduce((s, k) => {
    return s + (Number(selfScores[k]) || 0);
  }, 0);
  
  // Add HR-rated factors to total when HR has rated them (only the real HR score,
  // never the supervisor's provisional score)
  const hrRatedTotal = FACTOR_KEYS.filter(k => PE_CRITERIA[k]?.hrOnly).reduce((s, k) => {
    const hrScore = selectedPE?.scores?.[k]?.hr;
    return s + (Number(hrScore) || 0);
  }, 0);
  
  const displayTotal = selfGrandTotal + hrRatedTotal;
  const selfGrade = gradeLabel(displayTotal);
  // Keep progress counts limited to the factors the employee must actually rate.
  // HR-only factors (adherenceCRR) are locked and never part of self-rating, and
  // leadership is not applicable to rank-and-file roles.
  const currentSelfFactorKeys = getSelfRateableKeys(selectedPE?.isLeadershipRole);
  const ratedSelfFactorCount = currentSelfFactorKeys.filter(
    (key) => selfScores[key] !== null && selfScores[key] !== '' && selfScores[key] !== undefined
  ).length;
  const selectedComputedTotal = selectedPE ? computeEmployeeTotal(selectedPE) : null;
  const selectedDisplayTotal = selectedComputedTotal ?? selectedPE?.totalScore ?? null;
  const selectedEquivalentRank = selectedDisplayTotal != null ? gradeLabel(selectedDisplayTotal) : '—';
  const sectionALabel = selectedIsEvaluator1 ? 'Section A — Supervisor Rating' : 'Section A — Your Self-Rating';
  const selectedEvaluatorCount = Math.min(
    3,
    Math.max(1, Number(selectedPE?.evaluatorCount) || 1)
  );

  // Status-based column visibility - show columns based on PE status progression
  // Updated for Regular flow: deliberation comes before acknowledged
  const PE_STATUSES_ORDERED = [
    'draft', 'self-rating', 'supervisor-rating',
    'evaluator2-review', 'evaluator3-review',
    'under-review', 'deliberation', 'acknowledged',
    'completed'
  ];
  const currentStatusIndex = PE_STATUSES_ORDERED.indexOf(selectedStatus);

  const selectedHasEvaluator2 =
    selectedEvaluatorCount >= 2 &&
    currentStatusIndex > PE_STATUSES_ORDERED.indexOf('evaluator2-review');

  const selectedHasEvaluator3 =
    selectedEvaluatorCount >= 3 &&
    currentStatusIndex > PE_STATUSES_ORDERED.indexOf('evaluator3-review');

  // Filter assigned PEs based on search, status, and type
  const assignedEvaluatorPes = React.useMemo(
    () => assignedPes.filter((pe) => isEvaluatorForOtherEmployee(pe)),
    [assignedPes, myUserId]
  );

  const filteredAssignedPes = React.useMemo(() => {
    let filtered = assignedEvaluatorPes;
    
    if (assignedSearch) {
      const q = assignedSearch.toLowerCase().trim();
      filtered = filtered.filter((pe) => {
        const empName = EMPLOYEE_FIELDS.fullName(pe.employeeId).toLowerCase();
        const empEmail = (pe.employeeId?.email || '').toLowerCase();
        return empName.includes(q) || empEmail.includes(q);
      });
    }
    
    if (assignedStatusFilter) {
      filtered = filtered.filter((pe) => pe.status === assignedStatusFilter);
    }
    
    if (assignedTypeFilter) {
      filtered = filtered.filter((pe) => pe.evaluationType === assignedTypeFilter);
    }
    
    return filtered;
  }, [assignedEvaluatorPes, assignedSearch, assignedStatusFilter, assignedTypeFilter]);

  if (loading) return <PageSkeleton variant="performance" />;

  return (
    <div className="employee-performance-page w-full px-4 py-4 sm:px-6 sm:py-5 flex flex-col gap-4">
      {/* Page header */}
      <div>
        <PageHeader
          title="My Performance Evaluations"
          subtitle="View your evaluation history and submit ratings."
        />

        <div className="flex flex-wrap items-center gap-3 mt-2">
          <div className="flex items-center bg-gray-50 rounded-md shadow-sm p-1">
            <button
              className={`px-3 py-2 rounded text-sm ${activeTab === 'evaluations' ? 'bg-white border' : 'text-gray-600'}`}
              onClick={() => setActiveTab('evaluations')}
            >
              Evaluations
            </button>
            <button
              className={`px-3 py-2 rounded text-sm ${activeTab === 'all' ? 'bg-white border' : 'text-gray-600'}`}
              onClick={() => setActiveTab('all')}
            >
              To Evaluate
            </button>
          </div>

          {adminRoles.includes(user?.role) && !isInEmployeeMode && (
            <Button onClick={() => navigate('/admin/performance')}>+ New Evaluation</Button>
          )}
        </div>

        {/* Admin banners / metrics */}
        {adminRoles.includes(user?.role) && !isInEmployeeMode && needsCreateData && (
          <div className="mt-3 space-y-2">
            <div className="bg-amber-50 border border-amber-100 rounded p-3 text-sm text-amber-900">
              {needsCreateData.summary.actionableTotal || 0} evaluations need your attention — Review the evaluations below, complete required steps, and send reminders as needed.
            </div>
            <div className="bg-amber-50 border border-amber-100 rounded p-3 text-sm text-amber-900">
              {needsCreateData.summary.total || 0} employee(s) needs a new Performance Evaluation — Probationary: {needsCreateData.summary.byClassification?.Probationary || 0}
            </div>
          </div>
        )}
      </div>

      {/* All Employees / To Evaluate tab */}
      {activeTab === 'all' && (
        <div className="mb-4">
          {assignedLoading ? (
            <LoadingSpinner />
          ) : (
            <>
              {/* Summary metrics */}
              {assignedEvaluatorPes.length > 0 && (
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 mb-3">
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Total</div>
                    <div className="text-2xl font-bold text-gray-900 mt-2">{assignedEvaluatorPes.length}</div>
                    <div className="text-xs text-blue-600 mt-1">All evaluations</div>
                  </div>
                  
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Pending</div>
                    <div className="text-2xl font-bold text-gray-900 mt-2">
                      {assignedEvaluatorPes.filter(p => ['self-rating'].includes(p.status)).length}
                    </div>
                    <div className="text-xs text-blue-600 mt-1">Awaiting submission</div>
                  </div>
                  
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Under Review</div>
                    <div className="text-2xl font-bold text-gray-900 mt-2">
                      {assignedEvaluatorPes.filter(p => ['supervisor-rating', 'under-review'].includes(p.status)).length}
                    </div>
                    <div className="text-xs text-blue-600 mt-1">Being evaluated</div>
                  </div>
                  
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Completed</div>
                    <div className="text-2xl font-bold text-gray-900 mt-2">
                      {assignedEvaluatorPes.filter(p => ['completed'].includes(p.status)).length}
                    </div>
                    <div className="text-xs text-blue-600 mt-1">Finished</div>
                  </div>
                  
                  <div className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Passed</div>
                    <div className="text-2xl font-bold text-gray-900 mt-2">
                      {assignedEvaluatorPes.filter(p => ['acknowledged'].includes(p.status)).length}
                    </div>
                    <div className="text-xs text-blue-600 mt-1">Approved</div>
                  </div>
                </div>
              )}

              {/* Filters Bar */}
              {assignedEvaluatorPes.length > 0 && (
                <FiltersBar className='mb-3'
                  onReset={() => {
                    setAssignedSearch('');
                    setAssignedStatusFilter('');
                    setAssignedTypeFilter('');
                  }}
                  onRefresh={() => {
                    // Refresh assigned evaluations
                    setAssignedLoading(true);
                    api.get('/performance/assigned')
                      .then((r) => setAssignedPes(r.data?.data ?? []))
                      .catch(() => setAssignedPes([]))
                      .finally(() => setAssignedLoading(false));
                  }}
                  isLoading={assignedLoading}
                >
                  {/* Search */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-500 flex-shrink-0">Search</span>
                    <div className="relative w-full sm:w-auto">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
                        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                          <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.5" />
                          <path d="m13 13 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                      </div>
                      <input
                        type="text"
                        placeholder="Search employee or evaluator..."
                        value={assignedSearch}
                        onChange={(e) => setAssignedSearch(e.target.value)}
                        className="w-full sm:w-72 pl-10 pr-3 py-1.5 text-sm border border-gray-200 rounded-md bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {/* Status Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-500">Status</span>
                    <Select
                      label=""
                      name="assignedStatus"
                      value={assignedStatusFilter}
                      onChange={(e) => setAssignedStatusFilter(e.target.value)}
                      options={[
                        { value: '', label: 'All Statuses' },
                        { value: 'self-rating', label: 'Self Rating' },
                        { value: 'supervisor-rating', label: 'Supervisor Rating' },
                        { value: 'under-review', label: 'Under Review' },
                        { value: 'completed', label: 'Completed' },
                        { value: 'acknowledged', label: 'Acknowledged' },
                      ]}
                    />
                  </div>

                  {/* Type Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-500">Type</span>
                    <Select
                      label=""
                      name="assignedType"
                      value={assignedTypeFilter}
                      onChange={(e) => setAssignedTypeFilter(e.target.value)}
                      options={[
                        { value: '', label: 'All Types' },
                        { value: '1st-month', label: '1st Month' },
                        { value: '2nd-month', label: '2nd Month' },
                        { value: '3rd-month', label: '3rd Month' },
                        { value: '4th-month', label: '4th Month' },
                        { value: '5th-month', label: '5th Month' },
                        { value: '1st-half', label: '1st Half (Jan-Jun)' },
                        { value: '2nd-half', label: '2nd Half (Jul-Dec)' },
                        { value: 'annual', label: 'Annual' },
                      ]}
                    />
                  </div>
                </FiltersBar>
              )}

              {/* Evaluations table */}
              {assignedEvaluatorPes.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-lg p-8 text-center">
                  <p className="text-[13px] text-gray-500">No evaluations currently assigned to you.</p>
                </div>
              ) : filteredAssignedPes.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-lg p-8 text-center">
                  <p className="text-[13px] text-gray-500">No evaluations match your filters.</p>
                </div>
              ) : (
                <div className="bg-white border border-gray-200 rounded-lg overflow-x-auto">
                  {/* Table header */}
                  <div className="grid min-w-[1000px] grid-cols-12 gap-4 px-4 py-3 bg-gray-50 border-b border-gray-200 font-semibold text-xs text-gray-700 uppercase tracking-wide">
                    <div className="col-span-3">Employee</div>
                    <div className="col-span-2">Type</div>
                    <div className="col-span-2">Status</div>
                    <div className="col-span-1">Discussion</div>
                    <div className="col-span-1">Score</div>
                    <div className="col-span-1">Disposition</div>
                    <div className="col-span-2">Actions</div>
                  </div>

                  {/* Table body */}
                  {filteredAssignedPes.map((ape) => {
                    const empName = EMPLOYEE_FIELDS.fullName(ape.employeeId) || ape.employeeId?.email || 'Employee';
                    const empEmail = ape.employeeId?.email || '—';
                    const evalType = ape.evaluationType ?? '—';
                    const status = ape.status || 'pending';
                    const totalScore = computeEmployeeTotal(ape);
                    const isOverdue = ape.status === 'self-rating' && new Date(ape.dueDate) < new Date();
                    
                    return (
                      <div key={ape._id} className="grid min-w-[1000px] grid-cols-12 gap-4 px-4 py-4 border-b border-gray-100 items-center text-sm hover:bg-gray-50 transition">
                        {/* Employee name + email */}
                        <div className="col-span-3">
                          <div className="font-semibold text-gray-900">{empName}</div>
                          <div className="text-xs text-gray-500">{empEmail}</div>
                        </div>

                        {/* Evaluation type */}
                        <div className="col-span-2 text-sm text-gray-700">{evalType}</div>

                        {/* Status badges + status message */}
                        <div className="col-span-2 flex flex-col gap-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <StatusBadge status={status} size="sm" />
                            {isOverdue && (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">
                                Overdue
                              </span>
                            )}
                          </div>
                          {status === 'self-rating' && (
                            <div className="text-xs text-gray-600">Waiting for employee self-rating</div>
                          )}
                          {status === 'supervisor-rating' && (
                            <div className="text-xs text-gray-600">Waiting for supervisor rating</div>
                          )}
                          {status === 'evaluator2-review' && (
                            <div className="text-xs text-gray-600">Waiting for Evaluator 2</div>
                          )}
                          {status === 'evaluator3-review' && (
                            <div className="text-xs text-gray-600">Waiting for Evaluator 3</div>
                          )}
                          {status === 'under-review' && ape?.scores?.adherenceCRR?.hr == null && (
                            <div className="text-xs text-gray-600">Waiting for HR rating</div>
                          )}
                          {status === 'under-review' && ape?.scores?.adherenceCRR?.hr != null && (ape?.evaluationType === '1st-half' || ape?.evaluationType === '2nd-half') && (
                            <div className="text-xs text-gray-600">Waiting for Management Deliberation</div>
                          )}
                          {status === 'under-review' && ape?.scores?.adherenceCRR?.hr != null && !(ape?.evaluationType === '1st-half' || ape?.evaluationType === '2nd-half') && !ape?.discussionDoneAt && (
                            <div className="text-xs text-gray-600">Waiting for discussion</div>
                          )}
                          {status === 'deliberation' && !ape?.deliberationDiscussionRequestedAt && (
                            <div className="text-xs text-gray-600">Waiting for employee to request discussion</div>
                          )}
                          {status === 'deliberation' && ape?.deliberationDiscussionRequestedAt && !ape?.deliberationDiscussionDoneAt && (
                            <div className="text-xs text-gray-600">Waiting for discussion completion</div>
                          )}
                          {status === 'acknowledged' && !ape?.deliberationAcknowledgedAt && (ape?.evaluationType === '1st-half' || ape?.evaluationType === '2nd-half') && (
                            <div className="text-xs text-gray-600">Waiting for employee acknowledgment</div>
                          )}
                          {status === 'acknowledged' && !(ape?.evaluationType === '1st-half' || ape?.evaluationType === '2nd-half') && !ape?.acknowledgedAt && (
                            <div className="text-xs text-gray-600">Waiting for employee acknowledgment</div>
                          )}
                          {status === 'completed' && (
                            <div className="text-xs text-green-600">Completed</div>
                          )}
                        </div>

                        {/* Discussion */}
                        <div className="col-span-1">
                          {ape.discussionDoneAt ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-gray-600">{new Date(ape.discussionDoneAt).toLocaleDateString('en-PH')}</span>
                              <span className="bg-green-100 text-green-700 text-[10px] px-2 py-0.5 rounded-full font-medium">
                                Completed
                              </span>
                            </div>
                          ) : ape.discussionScheduledAt ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-gray-600">{new Date(ape.discussionScheduledAt).toLocaleDateString('en-PH')}</span>
                              <span className="bg-blue-100 text-blue-700 text-[10px] px-2 py-0.5 rounded-full font-medium">
                                Scheduled
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </div>

                        {/* Score */}
                        <div className="col-span-1">
                          {['completed', 'acknowledged', 'deliberation'].includes(status) && totalScore != null ? (
                            <div className="flex items-center gap-1">
                              <span className="font-bold text-gray-900">{totalScore}</span>
                              <span className="text-xs text-gray-500">({gradeLabel(totalScore)})</span>
                            </div>
                          ) : (
                            <span className="text-gray-500">—</span>
                          )}
                        </div>

                        {/* Disposition */}
                        <div className="col-span-1">
                          {status === 'completed' && ape.disposition ? (
                            <StatusBadge status={ape.disposition} />
                          ) : status === 'completed' ? (
                            <span className="text-gray-500">—</span>
                          ) : status === 'deliberation' && !ape.disposition ? (
                            <span className="text-gray-500 text-xs">Pending Deliberation</span>
                          ) : (
                            <span className="text-gray-500">—</span>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="col-span-2 flex items-center gap-2">
                          {status === 'self-rating' && (
                            <button
                              onClick={() => handleRemindEmployee(ape)}
                              className="px-3 py-1.5 bg-yellow-50 text-yellow-700 border border-yellow-200 text-xs font-semibold rounded hover:bg-yellow-100 transition"
                            >
                              Remind Employee
                            </button>
                          )}
                          {status === 'supervisor-rating' && !isEvaluatorForOtherEmployee(ape) && (
                            <button
                              onClick={() => handleRemindSupervisor(ape)}
                              className="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold rounded hover:bg-blue-100 transition"
                            >
                              Remind Supervisor
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenAssigned(ape)}
                            className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded hover:bg-blue-700 transition"
                          >
                            View
                          </button>
                          {(
                            (status === 'under-review' && ape?.scores?.adherenceCRR?.hr != null && !(ape?.evaluationType === '1st-half' || ape?.evaluationType === '2nd-half'))
                            || (status === 'deliberation' && ape?.deliberationScore != null)
                            || ['completed', 'acknowledged'].includes(status)
                          ) && (
                            <button
                              onClick={() => handleDownloadPDF(ape._id)}
                              className="px-3 py-1.5 bg-gray-100 text-gray-700 border border-gray-200 text-xs font-semibold rounded hover:bg-gray-200 transition flex items-center gap-1"
                            >
                              <Download size={12} /> PDF
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Evaluations tab */}
      {activeTab === 'evaluations' && (
        <>
          {/* Empty state */}
          {pes.length === 0 && (
            <div className="bg-white border border-gray-200 rounded-lg p-8 text-center">
              <p className="text-[13px] text-gray-500 max-w-sm mx-auto">
                No performance evaluations yet. Your HR team will create one when your evaluation period begins.
              </p>
            </div>
          )}

          {/* PE list cards */}
          <div className="space-y-4">
            {pes.map((pe) => {
              const canViewScoreInList = (['completed', 'acknowledged'].includes(pe.status) && Boolean(pe.discussionDoneAt)) ||
                (pe.status === 'completed' && pe.deliberationAcknowledgedAt);
              const liveTotal =
                canViewScoreInList
                  ? computeEmployeeTotal(pe)
              : pe.totalScore ?? null;
              const liveRank = liveTotal !== null ? gradeLabel(liveTotal) : '—';

              return (
                <div key={pe._id} className="bg-white border border-gray-200 rounded-lg p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-[14px] font-semibold text-brand-primary">
                          {pe.evaluationType
                            ? pe.evaluationType.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
                            : '—'}
                        </h3>
                        <StatusBadge status={pe.status} />
                      </div>
                      <div className="text-[12px] text-gray-500 mb-3">
                        {pe.periodFrom && pe.periodTo
                          ? `${new Date(pe.periodFrom).toLocaleDateString('en-PH')} — ${new Date(pe.periodTo).toLocaleDateString('en-PH')}`
                          : '—'}
                      </div>
                      {pe.status === 'acknowledged' && pe.acknowledgedAt && (
                        <div className="text-[11px] text-gray-500 mb-3">
                          Acknowledged on {new Date(pe.acknowledgedAt).toLocaleDateString('en-PH')}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-4">
                        {liveTotal !== null && (
                          <span className="text-[13px] font-medium text-brand-primary">
                            {canViewScoreInList
                              ? <>
                                  {liveTotal}{' '}
                                  <span className="text-[11px] text-gray-400 font-normal">({liveRank})</span>
                                </>
                              : pe.status === 'deliberation'
                              ? <span className="text-[12px] font-normal text-gray-500">Pending deliberation outcome</span>
                              : null}
                          </span>
                        )}
                        {pe.status === 'completed' && pe.disposition ? (
                          <StatusBadge status={pe.disposition} />
                        ) : pe.status === 'completed' ? (
                          <span className="text-gray-500 text-xs">—</span>
                        ) : pe.status === 'deliberation' && !pe.disposition ? (
                          <span className="text-gray-500 text-xs">Pending Deliberation</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 ml-4">
                      <button
                        onClick={() => handleOpenDetail(pe)}
                        className="text-[12px] text-brand-accent border border-gray-200 rounded-md px-3 h-[28px] bg-white hover:bg-gray-50 font-medium"
                      >
                        {pe.status === 'self-rating' ? 'Rate' : pe.status === 'completed' ? 'Review' : 'View'}
                      </button>
                      {(
                        (pe.status === 'under-review' && pe?.scores?.adherenceCRR?.hr != null && !(pe?.evaluationType === '1st-half' || pe?.evaluationType === '2nd-half'))
                        || (pe.status === 'deliberation' && pe?.deliberationScore != null)
                        || ['completed', 'acknowledged'].includes(pe.status)
                      ) && (
                        <button
                          onClick={() => handleDownloadPDF(pe._id)}
                          className="text-[12px] text-gray-500 border border-gray-200 rounded-md px-3 h-[28px] bg-white hover:bg-gray-50 flex items-center justify-center gap-1"
                        >
                          <Download size={12} /> PDF
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
      </div>
        </>
      )}

      {/* ─── Detail Modal ─────────────────────────────────────────────── */}
      <Modal
        isOpen={showDetailModal}
        onClose={() => { setShowDetailModal(false); setEditingSupervisorRating(false); setEvaluatorWorkspaceMode(false); }}
        onCloseRequest={handleDetailCloseRequest}
        title={`Performance Evaluation — ${EMPLOYEE_FIELDS.fullName(selectedPE?.employeeId) || selectedPE?.employeeId?.email || ''}${selectedPE?.evaluationType ? ` — ${selectedPE.evaluationType.replace(/-/g, ' ')}` : ''}`}
        size={usesWideEvaluationModal ? '4xl' : '3xl'}
        bodyClassName={`${usesWideEvaluationModal ? ` evaluation-modal-body${evaluatorWorkspaceMode ? ' evaluation-modal-workspace' : ''}` : ''}`}
        closeOnBackdropClick={false}
        closing={isClosingModal}
        headerRight={
          (selectedPE?.status === 'self-rating' || selectedPE?.status === 'supervisor-rating' || selectedPE?.status === 'evaluator2-review' || selectedPE?.status === 'evaluator3-review') && !isClosingModal ? (
            // Hidden while the modal is closing: the close-button spinner is the
            // single loading indicator during the final draft flush.
            <div className="block">
              {autoSaveStatus === 'saving' && (
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <LoadingSpinner size="sm" />
                  <span>Saving...</span>
                </div>
              )}
              {autoSaveStatus === 'saved' && lastAutoSaveAt && (
                <div className="flex items-center gap-2 text-sm text-green-600">
                  <CheckCircle size={16} />
                  <span>Saved {formatDateTime(lastAutoSaveAt)}</span>
                </div>
              )}
              {autoSaveStatus === 'error' && (
                <div className="flex items-center gap-2 text-sm text-red-500">
                  <AlertCircle size={16} />
                  <span>Save failed</span>
                </div>
              )}
            </div>
          ) : null
        }
      >
        {fetchingDetail ? (
          <EvaluationDetailSkeleton />
        ) : selectedPE ? (
          <div className={`evaluation-content-root performance-detail-mobile space-y-4 text-[14px] leading-relaxed text-gray-700 ${usesWideEvaluationModal ? 'evaluation-density-responsive sm:space-y-2' : 'sm:space-y-5'}`}>

            {/* ── Compact header strip ── */}
            <EvaluationHeaderStrip
              key={selectedPE?._id}
              steps={buildPESteps(selectedPE)}
              status={selectedPE.status}
              periodText={selectedPE.periodFrom && selectedPE.periodTo
                ? `${new Date(selectedPE.periodFrom).toLocaleDateString('en-PH')} — ${new Date(selectedPE.periodTo).toLocaleDateString('en-PH')}`
                : '—'}
              sla={slaChip}
              dense={usesWideEvaluationModal}
            />

            {/* status hints */}
            {selectedPE.status === 'supervisor-rating' && !selectedIsEvaluator && (
              <p className="text-[12px] text-gray-500">Your supervisor is completing their rating</p>
            )}
            {selectedPE.status === 'acknowledged' && !selectedPE?.acknowledgedAt && !isRegular && !selectedIsEvaluator && (
              <p className="text-[12px] text-gray-500">Waiting for your acknowledgment</p>
            )}
            {selectedPE.status === 'acknowledged' && !selectedPE?.deliberationAcknowledgedAt && isRegular && !selectedIsEvaluator && (
              <p className="text-[12px] text-gray-500">Waiting for your acknowledgment</p>
            )}

            {/* ── Acknowledgement & Discussion Info ── */}
            {(selectedPE.acknowledgedAt || selectedPE.discussionDoneAt) && (
              <div className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 space-y-0.5 text-[12px] text-purple-800">
                {selectedPE.acknowledgedAt && (
                  <p><strong>Acknowledged on:</strong> {formatDateTime(selectedPE.acknowledgedAt)}</p>
                )}
                {selectedPE.discussionDoneAt && (
                  <>
                    <p><strong>Discussion held:</strong> {formatDateTime(selectedPE.discussionDoneAt)}</p>
                    <p><strong>Location:</strong> {selectedPE.discussionLocation || '—'}</p>
                  </>
                )}
                {selectedPE.deliberationDiscussionDoneAt && (
                  <>
                    <p><strong>Deliberation Discussion held:</strong> {formatDateTime(selectedPE.deliberationDiscussionDoneAt)}</p>
                  </>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════════════
                EVALUATOR WAITING / SUPERVISOR RATING / EMPLOYEE SELF-RATING
            ══════════════════════════════════════════════════════════ */}
            {selectedIsEvaluator1 && selectedPE.status === 'self-rating' ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-[13px] text-blue-800">
                  This evaluation is in <strong>self-rating</strong> status. Waiting for the employee to submit their self-rating before you can complete your supervisor rating.
                </p>
              </div>
            ) : (selectedIsEvaluator2 || selectedIsEvaluator3) && selectedPE.status === 'self-rating' ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-[13px] text-blue-800">
                  This evaluation is in <strong>self-rating</strong> status. Waiting for the employee and supervisor to submit their rating before you can review it.
                </p>
              </div>
            ) : selectedIsEvaluator2 && selectedPE.status === 'supervisor-rating' ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-[13px] text-blue-800">
                  Evaluator 2 review is not open yet. Waiting for Evaluator 1 to complete Supervisor Rating.
                </p>
              </div>
            ) : selectedIsEvaluator3 && ['supervisor-rating', 'evaluator2-review'].includes(selectedPE.status) ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-[13px] text-blue-800">
                  Evaluator 3 review is not open yet. Waiting for the earlier evaluator step to be completed.
                </p>
              </div>
            ) : selectedIsEvaluator2 && selectedPE.status === 'evaluator2-review' ? (
              <Evaluator2RatingPanel
                ref={evaluator2Ref}
                pe={selectedPE}
                onUpdate={(updated) => {
                  setSelectedPE(updated);
                  setAssignedPes((prev) => prev.map((row) => (row._id === updated._id ? updated : row)));
                }}
                onError={(message) => setToast({ message, type: 'error' })}
                onSuccess={async (message) => {
                  setToast({ message, type: 'success' });
                  // Re-fetch the PE to get the latest status
                  try {
                    const peRes = await api.get(`/performance/${selectedPE._id}`);
                    setSelectedPE(peRes.data?.data ?? peRes.data ?? selectedPE);
                  } catch (err) {
                    // Ignore fetch error, keep current state
                  }
                  // Refresh assigned list
                  api.get('/performance/assigned')
                    .then((r) => setAssignedPes(r.data?.data ?? []))
                    .catch(() => {});
                }}
                onDirtyChange={setIsFormDirty}
                onActionTaken={() => setEvaluatorActionTaken(true)}
                onAutoSaveStatusChange={(status, timestamp, draft) => {
                  setAutoSaveStatus(status);
                  setLastAutoSaveAt(timestamp);
                  if (status === 'saved' && draft?.data) {
                    setSelectedPE((current) => current ? {
                      ...current,
                      draftEvaluator2Scores: draft.data.scores || {},
                      draftEvaluator2Comments: draft.data.comments || {},
                      draftEvaluator2OverallComment: draft.data.overallComment || '',
                      draftEvaluator2SavedAt: timestamp,
                    } : current);
                  }
                }}
                onRequestOverrideConfirm={handleEvaluator2Override}
                onRequestAgreeConfirm={handleEvaluator2Agree}
                onModeChange={setEvaluatorWorkspaceMode}
              />
            ) : selectedIsEvaluator3 && selectedPE.status === 'evaluator3-review' ? (
              <Evaluator3RatingPanel
                ref={evaluator3Ref}
                pe={selectedPE}
                onUpdate={(updated) => {
                  setSelectedPE(updated);
                  setAssignedPes((prev) => prev.map((row) => (row._id === updated._id ? updated : row)));
                }}
                onError={(message) => setToast({ message, type: 'error' })}
                onSuccess={async (message) => {
                  setToast({ message, type: 'success' });
                  // Re-fetch the PE to get the latest status
                  try {
                    const peRes = await api.get(`/performance/${selectedPE._id}`);
                    setSelectedPE(peRes.data?.data ?? peRes.data ?? selectedPE);
                  } catch (err) {
                    // Ignore fetch error, keep current state
                  }
                  // Refresh assigned list
                  api.get('/performance/assigned')
                    .then((r) => setAssignedPes(r.data?.data ?? []))
                    .catch(() => {});
                }}
                onDirtyChange={setIsFormDirty}
                onActionTaken={() => setEvaluatorActionTaken(true)}
                onAutoSaveStatusChange={(status, timestamp, draft) => {
                  setAutoSaveStatus(status);
                  setLastAutoSaveAt(timestamp);
                  if (status === 'saved' && draft?.data) {
                    setSelectedPE((current) => current ? {
                      ...current,
                      draftEvaluator3Scores: draft.data.scores || {},
                      draftEvaluator3Comments: draft.data.comments || {},
                      draftEvaluator3OverallComment: draft.data.overallComment || '',
                      draftEvaluator3SavedAt: timestamp,
                    } : current);
                  }
                }}
                onRequestOverrideConfirm={handleEvaluator3Override}
                onRequestAgreeConfirm={handleEvaluator3Agree}
                onModeChange={setEvaluatorWorkspaceMode}
              />
            ) : selectedIsEvaluator && ['under-review', 'completed', 'acknowledged'].includes(selectedPE.status) ? (
              <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3">
                <p className="text-[13px] text-green-800">
                  {selectedPE.status === 'acknowledged' || selectedPE.status === 'completed' || selectedPE?.deliberationAcknowledgedAt
                    ? '✅ Evaluation acknowledged by employee.'
                    : selectedPE?.discussionRequestedAt && !selectedPE?.discussionDoneAt
                    ? 'Discussion requested - awaiting scheduling/completion'
                    : selectedPE?.discussionDoneAt && selectedPE.status === 'under-review'
                    ? 'Your discussion has been completed — you can now acknowledge your results'
                    : selectedPE?.scores?.adherenceCRR?.hr == null
                    ? '✅ All evaluator ratings submitted. Waiting for HR to complete their review before this evaluation can proceed.'
                    : isRegular
                    ? '✅ All evaluator ratings submitted. Waiting for Management Deliberation before this evaluation can proceed.'
                    : '✅ All evaluator ratings submitted. Waiting for discussion and employee acknowledgment.'}
                </p>
              </div>
            ) : showSupervisorEditor ? (
              <SideBySideEvaluationLayout
                summaryTitle="Employee Self-Rating Summary"
                formTitle="Supervisor Rating Form"
                showTitles={false}
                resetKey={`${selectedPE?._id}-${selectedPE?.status}`}
                summaryPanel={
                  <EvaluationReferencePanel
                    pe={selectedPE}
                    mode="self"
                    title="Employee Self-Rating Review"
                    description="Review the employee's self-rating and comments below as you complete your evaluation."
                    compactSummary
                  />
                }
                formPanel={
                  <div className="evaluation-rating-form space-y-4">
                    <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 text-[14px] text-amber-800">
                      <p className="text-[16px] font-semibold mb-1">Supervisor Rating Guidelines</p>
                      <p className="text-[14px] leading-relaxed">Rate the applicable supervisor factors below and add comments for each selected score. Be objective and specific in your assessments.</p>
                    </div>

                    <p className="text-[19px] font-bold text-brand-primary px-1">{sectionALabel}</p>

                    {/* ── Grouped sections ── */}
                    {getSectionGroups(selectedPE?.isLeadershipRole).map((group) => {
                      const groupFactorKeys = group.factors;
                      const subtotal = groupFactorKeys.reduce((s, fk) => {
                        const factor = PE_CRITERIA[fk];
                        if (!factor || factor.futureOnly) return s;
                        const value = Number(supervisorScores[fk]) || Number(selectedPE?.scores?.[fk]?.supervisor) || 0;
                        return s + value;
                      }, 0);
                      const maxForGroup = groupFactorKeys.reduce((s, fk) => {
                        const factor = PE_CRITERIA[fk];
                        if (!factor || factor.futureOnly) return s;
                        // Use dynamic max for kpi1 based on leadership role
                        const max = fk === 'kpi1' && selectedPE?.isLeadershipRole 
                          ? 10 
                          : (factor.max || 0);
                        return s + max;
                      }, 0);

                      return (
                        <SectionGroup
                          key={group.id}
                          group={group}
                          subtotalCurrent={subtotal}
                          subtotalMax={maxForGroup}
                          compactHeader
                        >
                          {groupFactorKeys.map((fk) => {
                            // Use dynamic max and options for kpi1 based on leadership role
                            const factor = { ...PE_CRITERIA[fk] };
                            if (fk === 'kpi1' && selectedPE?.isLeadershipRole) {
                              factor.max = 10;
                              factor.options = factor.getOptionsForRole?.(true) || factor.options;
                            }
                            return (
                            <SupervisorFactorCard
                              key={fk}
                              factorKey={fk}
                              factor={factor}
                              selfScore={selectedPE?.scores?.[fk]?.self ?? selectedPE?.scores?.[fk]?.self}
                              score={supervisorScores[fk]}
                              evaluator1Score={selectedPE?.scores?.[fk]?.supervisor}
                              evaluator2Score={selectedPE?.evaluator2Scores?.[fk] ?? selectedPE?.scores?.[fk]?.evaluator2}
                              evaluator3Score={selectedPE?.evaluator3Scores?.[fk] ?? selectedPE?.scores?.[fk]?.evaluator3}
                              hrScore={selectedPE?.scores?.[fk]?.hr ?? selectedPE?.scores?.[fk]?.hr}
                              comment={supervisorComments[fk]}
                              onScoreChange={(val) => {
                                const updatedScores = { ...supervisorScores, [fk]: val };
                                setSupervisorScores(updatedScores);
                                setIsFormDirty(true);
                                setHasUserInput(true);
                                triggerAutoSave('supervisor-rating', { scores: updatedScores, factorComments: supervisorComments, sections: supervisorSections });
                              }}
                              onCommentChange={(val) => {
                                const updatedComments = { ...supervisorComments, [fk]: val };
                                setSupervisorComments(updatedComments);
                                setIsFormDirty(true);
                                setHasUserInput(true);
                                triggerAutoSave('supervisor-rating', { scores: supervisorScores, factorComments: updatedComments, sections: supervisorSections });
                              }}
                              editable={canEditSupervisorFactor(fk)}
                              isLeadershipRole={selectedPE?.isLeadershipRole}
                            />
                            );
                          })}
                        </SectionGroup>
                      );
                    })}

                    {/* ── Live Supervisor Total Display ── */}
                    {(() => {
                      const supervisorRateableKeys = selectedPE?.isLeadershipRole
                        ? SCORING_FACTOR_KEYS
                        : SCORING_FACTOR_KEYS.filter(key => key !== 'leadership');

                      const supervisorGrandTotal = supervisorRateableKeys.reduce((s, k) => {
                        return s + (Number(supervisorScores[k]) || 0);
                      }, 0);

                      // Add HR-rated factors to total when HR has rated them
                      const hrRatedTotal = FACTOR_KEYS.filter(k => PE_CRITERIA[k]?.hrOnly).reduce((s, k) => {
                        const hrScore = selectedPE?.scores?.[k]?.hr ?? selectedPE?.scores?.[k]?.supervisor;
                        return s + (Number(hrScore) || 0);
                      }, 0);

                      const supervisorDisplayTotal = supervisorGrandTotal + hrRatedTotal;
                      const supervisorGrade = gradeLabel(supervisorDisplayTotal);

                      return (
                        <div className="mt-4 rounded-xl bg-[#1a3a5c] px-4 sm:px-5 py-5 flex flex-col items-stretch gap-4 sm:flex-row sm:items-center sm:justify-between shadow-md">
                          <div>
                            <p className="text-[16px] font-bold text-white">Supervisor Rating Total</p>
                            <p className="text-[13px] text-blue-300 mt-0.5">
                              {(() => {
                                const totalScoring = supervisorRateableKeys.length;
                                const supervisorCount = supervisorRateableKeys.filter((k) => !PE_CRITERIA[k].hrOnly).length;
                                const hrKeys = supervisorRateableKeys.filter((k) => PE_CRITERIA[k].hrOnly);
                                const supKeys = supervisorRateableKeys.filter((k) => PE_CRITERIA[k].supervisorOnly);
                                const parts = [];
                                if (hrKeys.length) parts.push(`HR: ${hrKeys.map((k) => PE_CRITERIA[k].label).join(', ')}`);
                                if (supKeys.length) parts.push(`You rate: ${supKeys.map((k) => PE_CRITERIA[k].label).join(', ')}`);
                                return `Supervisor-rated ${supervisorCount} of ${totalScoring} factors${parts.length ? ' · ' + parts.join(' · ') : ''}`;
                              })()}
                            </p>
                            {/* mini progress bar */}
                            <div className="mt-2 w-full sm:w-48 h-2 bg-white/20 rounded-full overflow-hidden">
                              <div
                                className="h-2 bg-white rounded-full transition-all duration-300"
                                style={{ width: `${Math.min(100, Math.round((supervisorDisplayTotal / 100) * 100))}%` }}
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[34px] font-bold text-white leading-none">{supervisorDisplayTotal}</span>
                            <span
                              className="text-[17px] font-bold px-2.5 py-1 rounded-lg"
                              style={{
                                background: (GRADE_COLORS_8[supervisorGrade] || GRADE_COLORS[supervisorGrade])?.bg,
                                color: (GRADE_COLORS_8[supervisorGrade] || GRADE_COLORS[supervisorGrade])?.text,
                              }}
                            >
                              {supervisorGrade}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="supervisor-sections rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-4">
                      <div>
                        <p className="text-[15px] font-bold text-brand-primary mb-2">Section B — Progress Achieved <span className="text-red-500">*</span></p>
                        <textarea
                          value={supervisorSections.progress}
                          onChange={(e) => {
                            const updatedSections = { ...supervisorSections, progress: e.target.value };
                            setSupervisorSections(updatedSections);
                            setIsFormDirty(true);
                            setHasUserInput(true);
                            triggerAutoSave('supervisor-rating', { scores: supervisorScores, factorComments: supervisorComments, sections: updatedSections });
                          }}
                          placeholder="Describe progress achieved..."
                          rows={3}
                          className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${supervisorSections.progress?.trim() ? 'border-gray-200 bg-white focus:ring-1 focus:ring-brand-accent' : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'}`}
                        />
                        {!supervisorSections.progress?.trim() ? (
                          <p className="text-[12px] text-red-500 mt-1 flex items-center gap-1">
                            <span>⚠</span> Comment is required
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <p className="text-[15px] font-bold text-brand-primary mb-2">Section C — Job Strengths and Superior Performance <span className="text-red-500">*</span></p>
                        <textarea
                          value={supervisorSections.strengths}
                          onChange={(e) => {
                            const updatedSections = { ...supervisorSections, strengths: e.target.value };
                            setSupervisorSections(updatedSections);
                            setIsFormDirty(true);
                            setHasUserInput(true);
                            triggerAutoSave('supervisor-rating', { scores: supervisorScores, factorComments: supervisorComments, sections: updatedSections });
                          }}
                          placeholder="Describe job strengths and superior performance..."
                          rows={3}
                          className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${supervisorSections.strengths?.trim() ? 'border-gray-200 bg-white focus:ring-1 focus:ring-brand-accent' : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'}`}
                        />
                        {!supervisorSections.strengths?.trim() ? (
                          <p className="text-[12px] text-red-500 mt-1 flex items-center gap-1">
                            <span>⚠</span> Comment is required
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <p className="text-[15px] font-bold text-brand-primary mb-2">Section D — Areas for Improvement <span className="text-red-500">*</span></p>
                        <textarea
                          value={supervisorSections.mistakes}
                          onChange={(e) => {
                            const updatedSections = { ...supervisorSections, mistakes: e.target.value };
                            setSupervisorSections(updatedSections);
                            setIsFormDirty(true);
                            setHasUserInput(true);
                            triggerAutoSave('supervisor-rating', { scores: supervisorScores, factorComments: supervisorComments, sections: updatedSections });
                          }}
                          placeholder="Describe areas for improvement..."
                          rows={3}
                          className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${supervisorSections.mistakes?.trim() ? 'border-gray-200 bg-white focus:ring-1 focus:ring-brand-accent' : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'}`}
                        />
                        {!supervisorSections.mistakes?.trim() ? (
                          <p className="text-[12px] text-red-500 mt-1 flex items-center gap-1">
                            <span>⚠</span> Comment is required
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <p className="text-[15px] font-bold text-brand-primary mb-2">Section E — Plan Moving Forward <span className="text-red-500">*</span></p>
                        <textarea
                          value={supervisorSections.corrections}
                          onChange={(e) => {
                            const updatedSections = { ...supervisorSections, corrections: e.target.value };
                            setSupervisorSections(updatedSections);
                            setIsFormDirty(true);
                            setHasUserInput(true);
                            triggerAutoSave('supervisor-rating', { scores: supervisorScores, factorComments: supervisorComments, sections: updatedSections });
                          }}
                          placeholder="Describe plan for moving forward..."
                          rows={3}
                          className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${supervisorSections.corrections?.trim() ? 'border-gray-200 bg-white focus:ring-1 focus:ring-brand-accent' : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'}`}
                        />
                        {!supervisorSections.corrections?.trim() ? (
                          <p className="text-[12px] text-red-500 mt-1 flex items-center gap-1">
                            <span>⚠</span> Comment is required
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <p className="text-[15px] font-bold text-brand-primary mb-2">Direct Supervisor's Notes <span className="text-red-500">*</span></p>
                        <textarea
                          value={supervisorSections.overallComment}
                          onChange={(e) => {
                            const updatedSections = { ...supervisorSections, overallComment: e.target.value };
                            setSupervisorSections(updatedSections);
                            setIsFormDirty(true);
                            setHasUserInput(true);
                            triggerAutoSave('supervisor-rating', { scores: supervisorScores, factorComments: supervisorComments, sections: updatedSections });
                          }}
                          placeholder="Overall performance summary and career development guidance for the employee..."
                          rows={4}
                          className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${supervisorSections.overallComment?.trim() ? 'border-gray-200 bg-white focus:ring-1 focus:ring-brand-accent' : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'}`}
                        />
                        {!supervisorSections.overallComment?.trim() ? (
                          <p className="text-[12px] text-red-500 mt-1 flex items-center gap-1">
                            <span>⚠</span> Comment is required
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-3 pt-1 pb-2">
                      <div className="flex items-center justify-end gap-3">
                        <div className="flex gap-2 justify-end">
                          <button
                            onClick={() => setShowDetailModal(false)}
                            className="h-[34px] px-4 border border-gray-200 rounded-md text-[13px] bg-white hover:bg-gray-50"
                          >
                            Cancel
                          </button>
                          <Button onClick={() => setSupervisorRatingConfirm(true)} isLoading={submitting} isDisabled={submitting}>
                            Submit Supervisor Rating
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                }
              />
            ) : selectedPE.status === 'self-rating' ? (
              <SideBySideEvaluationLayout
                summaryTitle="Evaluation Guidelines & Criteria"
                formTitle="Your Self-Rating"
                resetKey={`${selectedPE?._id}-${selectedPE?.status}`}
                summaryPanel={
                  <div className="space-y-4">
                    {/* instruction banner */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3.5 text-[15px] text-slate-700">
                      <p className="text-[17px] font-semibold text-brand-primary mb-1">Self-Rating Guidelines</p>
                      <p>Read each description carefully and select the one that best describes your performance. Be honest — your supervisor will also rate you independently.</p>
                    </div>

                    {/* Overall score reference */}
                    <details className="group rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
                      <summary className="flex cursor-pointer list-none items-center justify-between rounded-md text-[17px] font-semibold text-blue-900">
                        <span className="mr-2 inline-flex transition-transform group-open:rotate-90" aria-hidden="true"><ChevronRight size={18} strokeWidth={2.25} /></span>
                        <span>Overall Score Guide</span>
                        <span className="ml-auto text-[13px] font-medium text-blue-700 underline underline-offset-2 group-open:hidden">Click to expand</span>
                        <span className="ml-auto hidden text-[13px] font-medium text-blue-700 underline underline-offset-2 group-open:inline">Click to collapse</span>
                      </summary>
                      <p className="mt-2 text-[14px] leading-relaxed text-blue-700">
                        The final grade is based on the combined 100-point evaluation total.
                      </p>
                      <div className="mt-3 overflow-hidden rounded-lg border border-blue-200/70 bg-white/40">
                        <div className="grid grid-cols-[42px_72px_minmax(0,1fr)] gap-3 bg-white/70 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-blue-700">
                          <span>Grade</span>
                          <span>Range</span>
                          <span>Meaning</span>
                        </div>
                        <div className="divide-y divide-blue-200/70 text-[14px] text-blue-800">
                          {OVERALL_GRADE_SCALE.map(({ grade, range, description }) => (
                            <div key={grade} className="grid grid-cols-[42px_72px_minmax(0,1fr)] items-start gap-3 px-3 py-2.5">
                              <span className="inline-flex w-fit min-w-[30px] justify-center rounded-md bg-white/80 px-1.5 py-0.5 font-bold">{grade}</span>
                              <span className="font-semibold tabular-nums">{range}</span>
                              <span className="leading-snug">{description}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <p className="mt-3 border-t border-blue-200 pt-2 text-[14px] leading-relaxed text-blue-700">
                        Individual factors use S–E choices. Their point values vary according to each factor's weight.
                      </p>
                    </details>

                    {/* Tips for effective self-rating */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3.5">
                      <p className="text-[17px] font-semibold text-brand-primary mb-2">Tips for Effective Self-Rating</p>
                      <ul className="space-y-1.5 pl-5 text-[14px] text-slate-700 list-disc">
                        <li>Be objective and honest in your assessment</li>
                        <li>Use specific examples to support your ratings</li>
                        <li>Consider your achievements and areas for growth</li>
                        <li>Align your ratings with actual performance, not perceptions</li>
                        <li>Provide meaningful comments for each rating</li>
                      </ul>
                      <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-[13px] text-slate-600">
                        <p className="flex items-start gap-2">
                          <CheckCircle size={16} className="mt-0.5 flex-shrink-0 text-green-600" />
                          <span><strong className="text-slate-800">Drafts save automatically.</strong> If you leave and return later, your draft is restored while this evaluation is still in Self Rating—even after the due date.</span>
                        </p>
                        <p className="flex items-start gap-2">
                          <AlertCircle size={16} className="mt-0.5 flex-shrink-0 text-amber-600" />
                          <span><strong className="text-slate-800">Submission is final.</strong> After you submit, your self-rating cannot be edited or undone.</span>
                        </p>
                      </div>
                    </div>

                    {/* Current progress indicator */}
                    <div className="bg-white border border-gray-200 rounded-xl px-4 py-3.5 shadow-sm">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[17px] font-semibold text-brand-primary">Your Progress</p>
                        <span className="rounded-full bg-brand-primary/10 px-2.5 py-1 text-[13px] font-bold text-brand-primary">{selfGrade}</span>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full rounded-full bg-brand-primary transition-all" style={{ width: `${Math.min(100, Math.max(0, displayTotal))}%` }} />
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-[14px] text-gray-600">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Current Total</p>
                          <p className="mt-0.5 text-[18px] font-bold text-brand-primary">{displayTotal}<span className="ml-1 text-[13px] font-medium text-gray-500">/ {computeSelfRatingMax(selectedPE)} pts</span></p>
                        </div>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Factors Rated</p>
                          <p className="mt-0.5 text-[18px] font-bold text-gray-800">{ratedSelfFactorCount}<span className="ml-1 text-[13px] font-medium text-gray-500">of {currentSelfFactorKeys.length}</span></p>
                        </div>
                      </div>
                    </div>
                  </div>
                }
                formPanel={
                  <div className="space-y-4">
                    {/* instruction banner (compact) */}
                    <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-[14px] text-amber-800">
                      Select the rating that best describes your performance for each factor below.
                    </div>

                    <p className="text-[17px] font-bold text-brand-primary px-1">Section A — Your Self-Rating</p>

                    {/* ── Grouped sections ── */}
                    {getSectionGroups(selectedPE?.isLeadershipRole).map((group) => {
                      // compute subtotal for this group's rateable factors
                      const employeeRateableKeys = selectedPE?.isLeadershipRole
                        ? EMPLOYEE_RATEABLE_KEYS
                        : EMPLOYEE_RATEABLE_KEYS.filter(key => key !== 'leadership');

                      const supervisorOnlyKeys = ['qualityOfWork', 'accuracy', 'customerSatisfaction'];
                      const allRateableKeys = [...employeeRateableKeys, ...supervisorOnlyKeys];

                      const subtotal = group.factors.reduce((s, fk) => {
                        if (!allRateableKeys.includes(fk)) return s;
                        return s + (Number(selfScores[fk]) || 0);
                      }, 0);
                      const maxForGroup = group.factors.reduce((s, fk) => {
                        const f = PE_CRITERIA[fk];
                        if (f?.futureOnly) return s;
                        // Use dynamic max for kpi1 based on leadership role
                        const max = fk === 'kpi1' && selectedPE?.isLeadershipRole
                          ? 10
                          : (f?.max || 0);
                        return s + max;
                      }, 0);

                      return (
                        <SectionGroup
                          key={group.id}
                          group={group}
                          subtotalCurrent={subtotal}
                          subtotalMax={maxForGroup}
                        >
                          {group.factors.map((fk) => {
                            // Use dynamic max and options for kpi1 based on leadership role
                            const factor = { ...PE_CRITERIA[fk] };
                            if (fk === 'kpi1' && selectedPE?.isLeadershipRole) {
                              factor.max = 10;
                              factor.options = factor.getOptionsForRole?.(true) || factor.options;
                            }
                            return (
                            <FactorCard
                              key={fk}
                              factorKey={fk}
                              factor={factor}
                              selfScore={selfScores[fk]}
                              selfComment={selfComments[fk]}
                              selectedPE={selectedPE}
                              onScoreChange={(val) => {
                                const updatedScores = { ...selfScores, [fk]: val };
                                setSelfScores(updatedScores);
                                setIsFormDirty(true);
                                setHasUserInput(true);
                                triggerAutoSave('self-rating', { scores: updatedScores, comments: selfComments, overallComment: comment });
                              }}
                              onCommentChange={(val) => {
                                const updatedComments = { ...selfComments, [fk]: val };
                                setSelfComments(updatedComments);
                                setIsFormDirty(true);
                                setHasUserInput(true);
                                triggerAutoSave('self-rating', { scores: selfScores, comments: updatedComments, overallComment: comment });
                              }}
                              palette={GROUP_PALETTE[group.color]}
                            />
                            );
                          })}
                        </SectionGroup>
                      );
                    })}

                    {/* ── Grand total bar ── */}
                    <div className="rounded-xl bg-[#1a3a5c] px-4 sm:px-5 py-5 flex flex-col items-stretch gap-4 sm:flex-row sm:items-center sm:justify-between shadow-md">
                      <div>
                        <p className="text-[16px] font-bold text-white">Your Total Score</p>                            <p className="text-[13px] text-blue-300 mt-0.5">
                              {(() => {
                                const totalScoring = currentSelfFactorKeys.length;
                                const selfCount = ratedSelfFactorCount;
                                // The HR/supervisor notes span all scoring factors (including
                                // HR-only adherenceCRR) even though they are not rateable here.
                                const hrKeys = SCORING_FACTOR_KEYS.filter((k) => PE_CRITERIA[k].hrOnly);
                                const supKeys = SCORING_FACTOR_KEYS.filter((k) => PE_CRITERIA[k].supervisorOnly);
                                const parts = [];
                                if (hrKeys.length) parts.push(`HR: ${hrKeys.map((k) => PE_CRITERIA[k].label).join(', ')}`);
                                if (supKeys.length) parts.push(`Your supervisor will also rate: ${supKeys.map((k) => PE_CRITERIA[k].label).join(', ')}`);
                                return `Self-rated ${selfCount} of ${totalScoring} factors${parts.length ? ' · ' + parts.join(' · ') : ''}`;
                              })()}
                            </p>
                        {/* mini progress bar */}
                        <div className="mt-2 w-full sm:w-48 h-2 bg-white/20 rounded-full overflow-hidden">
                          <div
                            className="h-2 bg-white rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.round((displayTotal / 100) * 100))}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[34px] font-bold text-white leading-none">{displayTotal}</span>
                        <span
                          className="text-[17px] font-bold px-2.5 py-1 rounded-lg"
                          style={{
                            background: (GRADE_COLORS_8[selfGrade] || GRADE_COLORS[selfGrade])?.bg,
                            color: (GRADE_COLORS_8[selfGrade] || GRADE_COLORS[selfGrade])?.text,
                          }}
                        >
                          {selfGrade}
                        </span>
                      </div>
                    </div>

                    {/* ── Employee Overall comment ── */}
                    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                      <p className="text-[15px] font-bold text-brand-primary mb-2">Overall Comment <span className="text-red-500">*</span></p>
                      <textarea
                        value={comment}
                        onChange={(e) => {
                          setComment(e.target.value);
                          setIsFormDirty(true);
                          setHasUserInput(true);
                          triggerAutoSave('self-rating', { scores: selfScores, comments: selfComments, overallComment: e.target.value });
                        }}
                        placeholder="Share your thoughts about your overall performance during this period…"
                        rows={5}
                        className={`w-full px-3 py-2.5 border rounded-lg text-[15px] resize-none focus:outline-none transition-colors ${comment?.trim() ? 'border-gray-200 bg-white focus:ring-1 focus:ring-brand-accent' : 'border-red-200 bg-red-50 focus:border-red-400 focus:ring-red-300'}`}
                      />
                      {!comment?.trim() ? (
                        <p className="text-[13px] text-red-500 mt-1 flex items-center gap-1">
                          <span>⚠</span> Comment is required
                        </p>
                      ) : null}
                    </div>

                    {/* ── Actions ── */}
                    <div className="space-y-3 pt-1 pb-2">
                      <div className="flex items-center justify-end gap-3">
                        <div className="flex gap-2 justify-end">
                          <button
                            onClick={() => setShowDetailModal(false)}
                            className="h-[34px] px-4 border border-gray-200 rounded-md text-[13px] bg-white hover:bg-gray-50"
                          >
                            Cancel
                          </button>
                          <Button onClick={() => setSelfRatingConfirm(true)} isLoading={submitting} isDisabled={submitting}>
                            Submit Self-Rating
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                }
              />
            ) : null}

            {/* ── Self-Rating Summary (shown after submission and when employee views their own PE in later stages) ── */}
            {!selectedIsEvaluator && isOwnEvaluation(selectedPE) && selectedPE && !(selectedPE.status === 'under-review' && !isRegular) && (showSelfRatingSummary || ['supervisor-rating', 'evaluator2-review', 'evaluator3-review', 'under-review'].includes(selectedPE?.status)) && (
              <div className="space-y-4">
                <div className="bg-green-50 border border-green-200 rounded-xl px-5 py-4 text-[14px] text-green-800">
                  <p className="text-[16px] font-semibold">Self-Rating Submitted Successfully</p>
                  <p className="text-[14px] mt-1">Your self-rating has been recorded. Below is a summary of your submission.</p>
                </div>

                <p className="text-[19px] font-bold text-brand-primary px-1">Section A — Your Self-Rating Summary</p>

                {/* ── Grouped sections showing only employee ratings ── */}
                <div className="space-y-4">
                  {getSectionGroups(selectedPE?.isLeadershipRole).map((group) => {
                    const groupFactorKeys = group.factors;
                    if (!groupFactorKeys.length) return null;

                    // Quality uses three columns; Productivity and Core Values use two.
                    // The HR-only Adherence card spans both columns so it never sits as a cramped orphan card.
                    const isThreeColumnGroup = group.id === 'quality';

                    return (
                      <div key={group.id} className="rounded-xl border border-gray-200 overflow-hidden">
                        <div className={`bg-gradient-to-r ${GROUP_PALETTE[group.color].header} px-4 py-3.5`}>
                          <p className="text-[18px] font-bold text-white">{group.label}</p>
                          <p className="text-[14px] text-white/80">{group.subtitle}</p>
                        </div>
                        <div className={`grid grid-cols-1 gap-4 p-4 bg-gray-50 ${isThreeColumnGroup ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                          {groupFactorKeys.map((key) => {
                            const factor = { ...PE_CRITERIA[key] };
                            // Use dynamic max and options for kpi1 based on leadership role
                            if (key === 'kpi1' && selectedPE?.isLeadershipRole) {
                              factor.max = 10;
                              factor.options = factor.getOptionsForRole?.(true) || factor.options;
                            }
                            const scores = selectedPE.scores?.[key];
                            const selfScore = scores?.self;
                            const selfComment = selectedPE?.factorComments && selectedPE.factorComments[key];
                            const hrScore = factor.hrOnly ? (scores?.hr ?? scores?.supervisor) : null;
                            const hrComment = selectedPE?.hrFactorComments?.[key] ?? '';
                            const factorOptions = factor.getOptionsForRole ? factor.getOptionsForRole(selectedPE?.isLeadershipRole) : factor.options;
                            const selfOption = factorOptions?.find((o) => o.score === selfScore);
                            const selfGc = selfOption ? (GRADE_COLORS[selfOption.grade] || GRADE_COLORS_8[selfOption.grade]) : null;
                            const hrOption = hrScore != null ? factorOptions?.find((o) => o.score === hrScore) : null;
                            const hrGc = hrOption ? (GRADE_COLORS[hrOption.grade] || GRADE_COLORS_8[hrOption.grade]) : null;

                            // Use role-adjusted max for KPI 1
                            const adjustedMax = key === 'kpi1' && selectedPE?.isLeadershipRole ? 10 : factor.max;

                            const shouldSpanSummaryCard = group.id === 'values' && key === 'adherenceCRR';

                            return (
                              <div key={key} className={`p-4 bg-white border border-gray-200 rounded-lg ${shouldSpanSummaryCard ? 'sm:col-span-2' : ''}`}>
                                <div className="flex items-start justify-between gap-2 mb-2">
                                  <p className="text-[16px] font-semibold text-gray-800 leading-tight">
                                    {factor.label}
                                    {factor.hrOnly && (
                                        <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-[12px] font-medium bg-gray-200 text-gray-700">
                                        HR
                                      </span>
                                    )}
                                    {factor.supervisorOnly && (
                                        <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-[12px] font-medium bg-gray-200 text-gray-700">
                                        Sup
                                      </span>
                                    )}
                                  </p>
                                  <span className="text-[14px] text-gray-500">{adjustedMax} pts</span>
                                </div>

                                {/* Self Rating */}
                                {!factor.hrOnly && (
                                  <div className="space-y-1">
                                    <p className="text-[12px] font-bold text-gray-500 uppercase tracking-wider">Your Rating</p>
                                    {selfScore != null ? (
                                      <>
                                        <div className="flex items-baseline gap-1">
                                          <span className="text-[28px] font-bold text-brand-primary">{selfScore}</span>
                                          <span className="text-[14px] text-gray-500">pts</span>
                                        </div>
                                        {selfOption && (
                                          <>
                                            <div className="flex items-center gap-1">
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold border" style={{ background: selfGc.bg, color: selfGc.text, borderColor: selfGc.border }}>
                                                {selfOption.grade}
                                              </span>
                                            </div>
                                            <p className="text-[15px] text-gray-700 bg-white border border-gray-200 rounded px-2.5 py-2 line-clamp-2">
                                              {selfOption.text}
                                            </p>
                                          </>
                                        )}
                                        {selfComment && selfComment.trim() && (
                                          <p className="rounded-md border border-gray-200 bg-gray-50 px-2.5 py-2 text-[14px] text-gray-700 italic line-clamp-2">"{selfComment}"</p>
                                        )}
                                      </>
                                    ) : (
                                      <p className="text-[11px] text-gray-400">Not rated</p>
                                    )}
                                  </div>
                                )}

                                {/* HR Rating (only for HR-rated factors) */}
                                {factor.hrOnly && (
                                  <div className="space-y-1">
                                    <p className="text-[12px] font-bold text-gray-500 uppercase tracking-wider">HR Rating</p>
                                    {hrScore != null ? (
                                      <>
                                        <div className="flex items-baseline gap-1">
                                          <span className="text-[28px] font-bold text-brand-primary">{hrScore}</span>
                                          <span className="text-[14px] text-gray-500">pts</span>
                                        </div>
                                        {hrOption && (
                                          <>
                                            <div className="flex items-center gap-1">
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] font-bold border" style={{ background: hrGc.bg, color: hrGc.text, borderColor: hrGc.border }}>
                                                {hrOption.grade}
                                              </span>
                                            </div>
                                            <p className="text-[14px] text-gray-700 bg-white border border-gray-200 rounded px-2.5 py-2 line-clamp-2">
                                              {hrOption.text}
                                            </p>
                                          </>
                                        )}
                                        {hrComment && hrComment.trim() && (
                                          <p className="rounded-md border border-gray-200 bg-gray-50 px-2.5 py-2 text-[14px] text-gray-700 italic line-clamp-2">"{hrComment}"</p>
                                        )}
                                      </>
                                    ) : (
                                      <p className="text-[11px] text-gray-400">Pending</p>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* ── Overall Comment ── */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(220px,0.35fr)_minmax(0,1fr)]">
                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 shadow-sm">
                    <p className="mb-2 text-[15px] font-bold text-brand-primary">
                      Self-rating total
                    </p>
                    <p className="text-[32px] font-bold leading-none text-brand-primary">
                      {computeSelfRatingTotal(selectedPE)}
                      <span className="text-[16px] font-medium text-gray-500"> / {computeSelfRatingMax(selectedPE)} pts</span>
                    </p>
                    <p className="mt-2 text-[12px] leading-relaxed text-gray-500">
                      {(() => {
                        const hrScore = Number(selectedPE?.scores?.adherenceCRR?.hr);
                        return Number.isFinite(hrScore) && hrScore > 0
                          ? `Includes HR-rated Adherence (${hrScore}/${PE_CRITERIA.adherenceCRR.max} pts)`
                          : 'HR-rated Adherence not yet available';
                      })()}
                    </p>
                  </div>
                  {selectedPE?.employeeComment && (
                    <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 shadow-sm">
                      <p className="mb-2 text-[15px] font-bold text-brand-primary">Your Overall Comment</p>
                      <p className="whitespace-pre-wrap break-words text-[16px] leading-relaxed text-gray-800">{selectedPE.employeeComment}</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── Waiting for HR banner (for under-review status) ── */}
            {selectedStatus === 'under-review' && selectedPE?.scores?.adherenceCRR?.hr == null && !selectedIsEvaluator && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="text-[13px] text-amber-800 leading-relaxed">
                  Waiting for HR to complete the Adherence to Employee Handbook / CR&R rating before this evaluation can proceed to discussion.
                </p>
              </div>
            )}

            {/* ── Waiting for Management Deliberation banner (Regular/Rank & File) ── */}
            {selectedStatus === 'under-review' && selectedPE?.scores?.adherenceCRR?.hr != null && isRegular && !selectedIsEvaluator && (
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <p className="text-[13px] text-blue-800 leading-relaxed">
                  All evaluator ratings submitted. Waiting for Management Deliberation before this evaluation can proceed.
                </p>
              </div>
            )}

            {/* ── Waiting for discussion banner (Non-Regular) ── */}
            {selectedStatus === 'under-review' && selectedPE?.scores?.adherenceCRR?.hr != null && !isRegular && !selectedPE?.discussionRequestedAt && !selectedIsEvaluator && (
              <div className="p-5 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="text-[15px] text-amber-900 leading-relaxed">
                  All evaluator and HR ratings have been completed. You may now request a discussion meeting with your evaluator first, or acknowledge your evaluation to proceed.
                </p>
              </div>
            )}

            {/* ── Waiting for employee to request deliberation discussion banner ── */}
            {selectedStatus === 'deliberation' && !selectedPE?.deliberationDiscussionRequestedAt && !selectedIsEvaluator && (
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <p className="text-[13px] text-blue-800 leading-relaxed">
                  Management has completed deliberation. Please request a discussion to review the results.
                </p>
              </div>
            )}

            {/* ── Waiting for deliberation discussion completion banner ── */}
            {selectedStatus === 'deliberation' && selectedPE?.deliberationDiscussionRequestedAt && !selectedPE?.deliberationDiscussionDoneAt && !selectedIsEvaluator && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="text-[13px] text-amber-800 leading-relaxed">
                  Discussion request sent. Waiting for HR/Admin to mark the discussion as completed.
                </p>
              </div>
            )}

            {/* ── Waiting for employee acknowledgment banner (Regular/Rank & File) ── */}
            {selectedStatus === 'acknowledged' && !selectedPE?.deliberationAcknowledgedAt && isRegular && !selectedIsEvaluator && (
              <div className="p-4 bg-green-50 border border-green-200 rounded-xl">
                <p className="text-[13px] text-green-800 leading-relaxed">
                  Discussion completed. Please acknowledge your evaluation results to complete the process.
                </p>
              </div>
            )}

            {/* ── Waiting for employee acknowledgment banner (Non-Regular) ── */}
            {selectedStatus === 'acknowledged' && !selectedPE?.acknowledgedAt && !isRegular && !selectedIsEvaluator && (
              <div className="p-4 bg-green-50 border border-green-200 rounded-xl">
                <p className="text-[13px] text-green-800 leading-relaxed">
                  Discussion completed. Please acknowledge your evaluation results to complete the process.
                </p>
              </div>
            )}

            {/* ── Discussion pending ── */}
            {discussionPendingMessage ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="text-[13px] text-amber-800 leading-relaxed">
                  {selectedStatus === 'under-review' && selectedPE?.discussionRequestedAt && !selectedPE?.discussionDoneAt
                    ? 'Discussion requested - awaiting scheduling/completion'
                    : selectedStatus === 'under-review' && selectedPE?.discussionDoneAt
                    ? 'Your discussion has been completed — you can now acknowledge your results'
                    : (selectedIsEvaluator
                    ? "This evaluation has completed all evaluator and HR ratings and is now under review for discussion."
                    : 'Your performance evaluation has completed evaluator and HR review and is now under review. You will be notified once you can acknowledge your results.')}
                </p>
              </div>
            ) : null}

            {/* ── Discussion Request & Acknowledgment Controls (under-review status) ── */}
            {/* Only for Non-Regular employees - Regular employees use deliberation flow instead */}
            {selectedStatus === 'under-review' && !selectedIsEvaluator && !(selectedPE?.evaluationType === '1st-half' || selectedPE?.evaluationType === '2nd-half') ? (
              <div className="space-y-4">
                {/* Discussion Requested Status & Button */}
                <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-4">
                      <div className="flex h-full flex-col justify-between gap-4">
                        <div>
                          <p className="text-[15px] font-bold text-brand-primary">Discussion Request</p>
                          <p className="mt-1 text-[13px] leading-relaxed text-gray-600">
                            {selectedPE?.discussionRequestedAt
                              ? `Discussion request sent on ${formatDateTime(selectedPE.discussionRequestedAt)}`
                              : 'Request a discussion meeting to review your evaluation results'}
                          </p>
                        </div>
                        <button
                          onClick={() => setDiscussionConfirm({ peId: selectedPE._id })}
                          disabled={Boolean(selectedPE?.discussionRequestedAt) || requestingDiscussion || selectedPE?.scores?.adherenceCRR?.hr == null}
                          title={selectedPE?.scores?.adherenceCRR?.hr == null ? 'HR must rate adherenceCRR first' : selectedPE?.discussionRequestedAt ? 'Discussion request already sent' : 'Request a discussion meeting'}
                          className={`min-h-[42px] w-full rounded-md border px-4 text-[13px] font-semibold transition ${
                            selectedPE?.discussionRequestedAt || requestingDiscussion || selectedPE?.scores?.adherenceCRR?.hr == null
                              ? 'cursor-not-allowed border-gray-300 bg-gray-100 text-gray-400'
                              : 'border-brand-accent bg-white text-brand-accent hover:bg-blue-50'
                          }`}
                        >
                          {requestingDiscussion ? 'Sending...' : 'Request Discussion'}
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-4">
                      <p className="text-[15px] font-bold text-brand-primary">Discussion Scheduled</p>
                      <div className="mt-3 flex min-h-[42px] items-center rounded-md border border-gray-200 bg-white px-3 py-2 text-[13px] text-gray-700">
                        {selectedPE?.discussionScheduledAt
                          ? formatDateTime(selectedPE.discussionScheduledAt)
                          : 'Not yet scheduled'}
                      </div>
                      <p className="mt-2 text-[12px] text-gray-500">
                        The evaluator or HR coordinator will add the meeting details here.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {selectedStatus === 'under-review' && selectedIsEvaluator1 && selectedPE?.discussionRequestedAt && !selectedPE?.discussionDoneAt ? (
              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="flex-1">
                    <p className="text-[13px] font-bold text-brand-primary mb-1">Discussion Requested</p>
                    <p className="text-[12px] text-gray-600 leading-relaxed">
                      The employee requested a discussion on {formatDateTime(selectedPE.discussionRequestedAt)}. Mark it completed after the discussion has taken place.
                    </p>
                  </div>
                  <button
                    onClick={handleMarkDiscussionDone}
                    disabled={submitting}
                    className="w-full sm:w-auto flex-shrink-0 min-h-[36px] px-4 border border-brand-accent rounded-md text-[12px] font-semibold bg-white text-brand-accent hover:bg-blue-50 transition disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-300 disabled:cursor-not-allowed"
                  >
                    {submitting ? 'Saving...' : 'Mark Discussion Done'}
                  </button>
                </div>
              </div>
            ) : null}

            {/* ── Deliberation Discussion Request (for employee at deliberation status) ── */}
            {selectedStatus === 'deliberation' && !selectedIsEvaluator && !selectedPE?.deliberationAcknowledgedAt && !selectedPE?.deliberationDiscussionRequestedAt && selectedPE?.deliberationScore != null ? (
              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="space-y-3">
                  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="flex-1">
                      <p className="text-[13px] font-bold text-brand-primary mb-1">Request Deliberation Discussion</p>
                      <p className="text-[12px] text-gray-600 leading-relaxed">
                        Request a discussion with HR/Admin regarding your deliberation score
                      </p>
                    </div>
                    <button
                      onClick={() => setDeliberationDiscussionConfirm({ peId: selectedPE._id })}
                      disabled={requestingDeliberationDiscussion}
                      className={`w-full sm:w-auto flex-shrink-0 min-h-[36px] px-4 border rounded-md text-[12px] font-semibold transition ${
                        requestingDeliberationDiscussion
                          ? 'bg-gray-100 text-gray-400 border-gray-300 cursor-not-allowed'
                          : 'bg-white text-brand-accent border-brand-accent hover:bg-blue-50'
                      }`}
                    >
                      {requestingDeliberationDiscussion ? 'Sending...' : 'Request Discussion'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* ── Deliberation Acknowledge panel (PART 3) ── */}
            {canAcknowledgeDeliberation ? (
              <div className="space-y-4 rounded-xl border border-orange-200 bg-orange-50 p-5 shadow-sm">
                <div className="p-4 bg-white border border-orange-200 rounded-lg">
                  <p className="text-[13px] text-orange-900 leading-relaxed">
                    <strong>Management has set a new score of {selectedPE.deliberationScore} based on deliberation.</strong><br />
                    Please review and acknowledge this change.
                  </p>
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    onClick={() => setShowDetailModal(false)}
                    className="w-full sm:w-auto min-h-[36px] px-4 border border-gray-200 rounded-md text-[13px] bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setDeliberationAcknowledgmentConfirm({ peId: selectedPE._id })}
                    disabled={submitting}
                    className="w-full sm:w-auto min-h-[36px] px-4 border border-orange-300 rounded-md text-[13px] bg-orange-600 text-white hover:bg-orange-700 disabled:bg-orange-300 disabled:cursor-not-allowed"
                  >
                    {submitting ? 'Acknowledging...' : 'Acknowledge'}
                  </button>
                </div>
              </div>
            ) : null}

            {/* ── Non-Regular: Acknowledged status - Acknowledge button to complete ── */}
            {selectedStatus === 'acknowledged' && !selectedIsEvaluator && !isRegular ? (
              <div className="rounded-xl border border-green-200 bg-green-50 p-5 shadow-sm">
                <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="flex-1">
                    <p className="text-[13px] font-bold text-brand-primary mb-1">Acknowledge Evaluation</p>
                    <p className="text-[12px] text-gray-600 leading-relaxed">
                      You may acknowledge your evaluation now, or request a discussion first if you want to meet with your evaluator.
                    </p>
                  </div>
                  <button
                    onClick={() => setAcknowledgmentConfirm({ peId: selectedPE._id })}
                    disabled={submitting}
                    className={`w-full sm:w-auto flex-shrink-0 min-h-[36px] px-4 border rounded-md text-[12px] font-semibold transition ${
                      submitting
                        ? 'bg-gray-100 text-gray-400 border-gray-300 cursor-not-allowed'
                        : 'bg-white text-green-600 border-green-300 hover:bg-green-50'
                    }`}
                  >
                    {submitting ? 'Sending...' : 'Acknowledge'}
                  </button>
                </div>
              </div>
            ) : null}

            {selectedPE.status === 'acknowledged' && selectedPE?.acknowledgedAt ? (
              <div className="space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-5 shadow-sm">
                <div className="p-4 bg-white border border-gray-200 rounded-lg">
                  <p className="text-[13px] text-gray-700 leading-relaxed">
                    I hereby certify that this performance evaluation has been discussed with me on{' '}
                    <strong>{acknowledgementDate}</strong>.
                  </p>
                </div>
              </div>
            ) : null}

            {/* ══════════════════════════════════════════════════════════
                READ-ONLY SCORES VIEW (completed / acknowledged / under-review)
            ══════════════════════════════════════════════════════════ */}
            {scoresVisible && !evaluatorWorkspaceMode ? (
              <div className="scores-readonly space-y-4 rounded-xl border border-gray-200 bg-white p-3 sm:p-5 shadow-sm">
                <p className="text-[14px] font-bold text-brand-primary">Section A — Evaluation Scores & Details</p>

                {/* Keep the evaluation result visible before the detailed factor list,
                    matching the Evaluator 2 review layout. */}
                {!((selectedIsEvaluator2 && selectedPE.status === 'evaluator2-review') ||
                  (selectedIsEvaluator3 && selectedPE.status === 'evaluator3-review')) && (
                  <EvaluationScoreSummaryCards
                    total={canViewScore ? (computeEmployeeTotal(selectedPE) || selectedPE.totalScore || '—') : '—'}
                    rank={selectedEquivalentRank}
                    standard={GRADE_DESCRIPTIONS[selectedEquivalentRank] || selectedEquivalentRank}
                  />
                )}

                {/* grouped read-only view */}
                {getSectionGroups(selectedPE?.isLeadershipRole).map((group) => {
                  const pal = GROUP_PALETTE[group.color];
                  const Icon = group.icon;
                  return (
                    <div key={group.id} className="rounded-xl border border-gray-200 overflow-hidden">
                      {/* group header */}
                      <div className="bg-gradient-to-r from-gray-600 to-gray-800 px-4 py-2.5 flex items-center gap-3">
                        <Icon size={14} className="text-white/70 flex-shrink-0" />
                        <div>
                          <p className="text-[13px] font-bold text-white">{group.label}</p>
                          <p className="text-[11px] text-white/50">{group.subtitle}</p>
                        </div>
                      </div>

                      <div className="divide-y divide-gray-100">
                        {group.factors.map((key) => {
                          const factor = PE_CRITERIA[key];
                          const scores = selectedPE.scores?.[key];
                          const selfScore = scores?.self;
                          const supervisorScore = factor.hrOnly
                            ? (scores?.hr ?? scores?.supervisor)
                            : scores?.supervisor;
                          const evaluator2Score = selectedPE?.evaluator2Scores?.[key];
                          const evaluator3Score = selectedPE?.evaluator3Scores?.[key];
                          // Fallback to supervisor score for display when E2/E3 didn't explicitly rate
                          const displayEvaluator2Score = evaluator2Score != null ? evaluator2Score : supervisorScore;
                          const displayEvaluator3Score = evaluator3Score != null ? evaluator3Score : (evaluator2Score != null ? evaluator2Score : supervisorScore);
                          const isEvaluator2Inherited = evaluator2Score == null;
                          const isEvaluator3Inherited = evaluator3Score == null;
                          const factorOptions = factor.getOptionsForRole ? factor.getOptionsForRole(selectedPE?.isLeadershipRole) : factor.options;
                          const selfOption = factorOptions?.find((o) => o.score === selfScore);
                          const supOption = factorOptions?.find((o) => o.score === supervisorScore);
                          const evaluator2Option = factorOptions?.find((o) => o.score === displayEvaluator2Score);
                          const evaluator3Option = factorOptions?.find((o) => o.score === displayEvaluator3Score);
                          const selfGc = selfOption ? (GRADE_COLORS[selfOption.grade] || GRADE_COLORS_8[selfOption.grade]) : null;
                          const supGc = supOption ? (GRADE_COLORS[supOption.grade] || GRADE_COLORS_8[supOption.grade]) : null;
                          const evaluator2Gc = evaluator2Option ? (GRADE_COLORS[evaluator2Option.grade] || GRADE_COLORS_8[evaluator2Option.grade]) : null;
                          const evaluator3Gc = evaluator3Option ? (GRADE_COLORS[evaluator3Option.grade] || GRADE_COLORS_8[evaluator3Option.grade]) : null;

                          // Use role-adjusted max for KPI 1
                          const adjustedMax = key === 'kpi1' && selectedPE?.isLeadershipRole ? 10 : factor.max;

                          // New 2-column layout for all viewers in deliberation/completed/acknowledged/under-review status
                          const useNewLayout = (selectedStatus === 'deliberation' || selectedStatus === 'completed' || selectedStatus === 'acknowledged' || selectedStatus === 'under-review');

                          return (
                            <div key={key} className="border border-gray-200 rounded-lg overflow-hidden">
                              {/* factor label row */}
                              <div className="bg-brand-primary px-4 py-2">
                                <div className="flex items-start justify-between gap-3">
                                  <p className="text-[12px] font-semibold text-white">
                                    {factor.label}
                                    {factor.hrOnly && (
                                      <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                        HR-rated
                                      </span>
                                    )}
                                    {factor.supervisorOnly && (
                                      <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 text-gray-700">
                                        Supervisor-rated
                                      </span>
                                    )}
                                  </p>
                                  <span className="text-[11px] text-white/70">Max {adjustedMax} pts</span>
                                </div>
                                <p className="text-[10px] text-white/70 mt-0.5">{factor.description}</p>
                              </div>

                              {/* score columns */}
                              {useNewLayout ? (
                                // NEW 2-COLUMN LAYOUT: Self Rating | Deliberation Score
                                // For HR-rated factors, hide Employee Rating column (show only 1 column)
                                <div className="grid items-stretch gap-2 p-3 bg-gray-50" style={{ gridTemplateColumns: factor.hrOnly ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))' }}>
                                  {/* Column 1: Self Rating (hidden for HR-rated factors) */}
                                  {!factor.hrOnly && (
                                    <div className="flex min-w-0 h-full flex-col">
                                      <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                        {selectedIsEvaluator ? 'Employee Rating' : 'Your Rating'}
                                      </p>
                                      {selfScore != null ? (
                                        <>
                                          <div className="text-[24px] font-bold text-brand-primary mb-1">
                                            {selfScore}<span className="text-[14px] text-gray-500"> pts</span>
                                          </div>
                                          {selfOption && (
                                            <>
                                              <div className="flex items-center gap-1.5 mb-2">
                                                <span
                                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                                  style={{ background: selfGc.bg, color: selfGc.text, borderColor: selfGc.border }}
                                                >
                                                  {selfOption.grade}
                                                </span>
                                              </div>
                                               <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                                {selfOption.text}
                                              </p>
                                              {selectedPE?.factorComments?.[key] && (
                                                <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                    Employee Comment
                                                  </div>
                                                  <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">"{selectedPE.factorComments[key]}"</p>
                                                </div>
                                              )}
                                            </>
                                          )}
                                        </>
                                      ) : (
                                        <p className="text-[12px] text-gray-500">—</p>
                                      )}
                                    </div>
                                  )}

                                  {/* Column 2: Final Score / Deliberation Score */}
                                  <div className="flex min-w-0 h-full flex-col">
                                    {(() => {
                                      const deliberationScore = selectedPE?.deliberationScores?.[key];
                                      const finalScore = getResolvedFactorScore(selectedPE, key);
                                      // Use deliberation score if set, otherwise fall back to final score
                                      const displayScore = deliberationScore != null ? deliberationScore : finalScore;
                                      const displayOption = factorOptions?.find((o) => o.score === displayScore);
                                      const displayGc = displayOption ? (GRADE_COLORS[displayOption.grade] || GRADE_COLORS_8[displayOption.grade]) : null;
                                      const displayComment = selectedPE?.deliberationComments?.[key] || getResolvedFactorComment(selectedPE, key);

                                      return displayScore != null && displayScore !== 0 ? (
                                        <>
                                          <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                            {(isRegular && deliberationScore != null) ? 'Deliberation Score' : 'Final Score'}
                                          </p>
                                          <div className="text-[24px] font-bold text-brand-primary mb-1">
                                            {displayScore}<span className="text-[14px] text-gray-500"> pts</span>
                                          </div>
                                          {displayOption && (
                                            <>
                                              <div className="flex items-center gap-1.5 mb-2">
                                                <span
                                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                                  style={{ background: displayGc.bg, color: displayGc.text, borderColor: displayGc.border }}
                                                >
                                                  {displayOption.grade}
                                                </span>
                                              </div>
                                              <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                                {displayOption.text}
                                              </p>
                                              {displayComment && (
                                                <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                    {selectedPE?.deliberationComments?.[key] ? 'HR Comment' : 'Evaluator Comment'}
                                                  </div>
                                                   <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">"{displayComment}"</p>
                                                </div>
                                              )}
                                            </>
                                          )}
                                        </>
                                      ) : (
                                        <p className="text-[12px] text-gray-500">—</p>
                                      );
                                    })()}
                                  </div>
                                </div>
                              ) : (
                                // ORIGINAL MULTI-COLUMN LAYOUT (for other statuses or evaluator view)
                                <div
                                  className="grid items-stretch gap-2 p-3 bg-gray-50"
                                  style={{ gridTemplateColumns: `repeat(${(factor.hrOnly ? 1 : 2) + ((!factor.hrOnly && selectedHasEvaluator2) ? 1 : 0) + ((!factor.hrOnly && selectedHasEvaluator3) ? 1 : 0)}, minmax(0, 1fr))` }}
                                >
                                  {!factor.hrOnly ? (
                                  /* self */
                                   <div className="flex min-w-0 h-full flex-col">
                                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                      {selectedIsEvaluator ? 'Employee Rating' : 'Your Rating'}
                                    </p>
                                    {selfScore != null ? (
                                      <>
                                        <div className="text-[24px] font-bold text-brand-primary mb-1">
                                          {selfScore}<span className="text-[14px] text-gray-500"> pts</span>
                                        </div>
                                        {selfOption && (
                                          <>
                                            <div className="flex items-center gap-1.5 mb-2">
                                              <span
                                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                                style={{ background: selfGc.bg, color: selfGc.text, borderColor: selfGc.border }}
                                              >
                                                {selfOption.grade}
                                              </span>
                                            </div>
                                            <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                              {selfOption.text}
                                            </p>
                                            {selectedPE?.factorComments?.[key] && (
                                              <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                  Employee Comment
                                                </div>
                                                <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">"{selectedPE.factorComments[key]}"</p>
                                              </div>
                                            )}
                                          </>
                                        )}
                                      </>
                                    ) : (
                                      <p className="text-[12px] text-gray-500">—</p>
                                    )}
                                  </div>
                                ) : null}

                                {/* supervisor */}
                                 <div className="flex min-w-0 h-full flex-col">
                                  <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                    {factor.hrOnly ? 'HR Rating' : 'Supervisor Rating'}
                                  </div>
                                  {supervisorScore != null ? (
                                    <>
                                      <div className="text-[24px] font-bold text-brand-primary mb-1">
                                        {supervisorScore}<span className="text-[14px] text-gray-500"> pts</span>
                                      </div>
                                      {supOption && (
                                        <>
                                          <div className="flex items-center gap-1.5 mb-2">
                                            <span
                                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border"
                                              style={{ background: supGc.bg, color: supGc.text, borderColor: supGc.border }}
                                            >
                                              {supOption.grade}
                                            </span>
                                          </div>
                                          <p className="text-[11px] text-gray-700 bg-white border border-gray-200 rounded px-2 py-1.5">
                                            {supOption.text}
                                          </p>
                                          {selectedPE?.supervisorFactorComments?.[key] && (
                                            <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                              <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                Supervisor Comment
                                              </div>
                                              <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">"{selectedPE.supervisorFactorComments[key]}"</p>
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </>
                                  ) : (
                                    <p className="text-[12px] text-gray-500">—</p>
                                  )}
                                </div>

                                {!factor.hrOnly && selectedHasEvaluator2 ? (
                                   <div className="flex min-w-0 h-full flex-col">
                                    <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                      Evaluator 2
                                      {isEvaluator2Inherited && <span className="ml-1 text-[9px] text-gray-400">(S)</span>}
                                    </div>
                                    {displayEvaluator2Score !== null && displayEvaluator2Score !== undefined && displayEvaluator2Score !== '' ? (
                                      <>
                                    <div className={`text-[24px] font-bold mb-1 ${isEvaluator2Inherited ? 'text-gray-400' : 'text-brand-primary'}`}>
                                          {displayEvaluator2Score}<span className="text-[14px] text-gray-500"> pts</span>
                                        </div>
                                        {evaluator2Option && (
                                          <>
                                            <div className="flex items-center gap-1.5 mb-2">
                                              <span
                                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${isEvaluator2Inherited ? 'opacity-50' : ''}`}
                                                style={{ background: evaluator2Gc.bg, color: evaluator2Gc.text, borderColor: evaluator2Gc.border }}
                                              >
                                                {evaluator2Option.grade}
                                              </span>
                                            </div>
                                            <p className={`text-[11px] bg-white border border-gray-200 rounded px-2 py-1.5 ${isEvaluator2Inherited ? 'text-gray-400' : 'text-gray-700'}`}>
                                              {evaluator2Option.text}
                                            </p>
                                            {selectedPE?.evaluator2FactorComments?.[key] && (
                                              <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                  Evaluator 2 Comment
                                                </div>
                                                <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">"{selectedPE.evaluator2FactorComments[key]}"</p>
                                              </div>
                                            )}
                                          </>
                                        )}
                                      </>
                                    ) : (
                                      <p className="text-[12px] text-gray-500">—</p>
                                    )}
                                  </div>
                                ) : null}

                                {!factor.hrOnly && selectedHasEvaluator3 ? (
                                   <div className="flex min-w-0 h-full flex-col">
                                    <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                      Evaluator 3
                                      {isEvaluator3Inherited && <span className="ml-1 text-[9px] text-gray-400">(S)</span>}
                                    </div>
                                    {displayEvaluator3Score !== null && displayEvaluator3Score !== undefined && displayEvaluator3Score !== '' ? (
                                      <>
                                        <div className={`text-[24px] font-bold mb-1 ${isEvaluator3Inherited ? 'text-gray-400' : 'text-brand-primary'}`}>
                                          {displayEvaluator3Score}<span className="text-[14px] text-gray-500"> pts</span>
                                        </div>
                                        {evaluator3Option && (
                                          <>
                                            <div className="flex items-center gap-1.5 mb-2">
                                              <span
                                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${isEvaluator3Inherited ? 'opacity-50' : ''}`}
                                                style={{ background: evaluator3Gc.bg, color: evaluator3Gc.text, borderColor: evaluator3Gc.border }}
                                              >
                                                {evaluator3Option.grade}
                                              </span>
                                            </div>
                                            <p className={`text-[11px] bg-white border border-gray-200 rounded px-2 py-1.5 ${isEvaluator3Inherited ? 'text-gray-400' : 'text-gray-700'}`}>
                                              {evaluator3Option.text}
                                            </p>
                                            {selectedPE?.evaluator3FactorComments?.[key] && (
                                            <div className="mt-2 flex-1 rounded-md border border-gray-200 bg-white px-2 py-1.5">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                                                  Evaluator 3 Comment
                                                </div>
                                              <p className="text-[11px] text-gray-700 italic break-words leading-relaxed text-justify">"{selectedPE.evaluator3FactorComments[key]}"</p>
                                              </div>
                                            )}
                                          </>
                                        )}
                                      </>
                                    ) : (
                                      <p className="text-[12px] text-gray-500">—</p>
                                    )}
                                  </div>
                                ) : null}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {selectedPE.disposition && selectedPE.status === 'acknowledged' && (
                  <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                    <span className="text-[11px] font-semibold text-amber-800">Disposition: </span>
                    <StatusBadge status={selectedPE.disposition} />
                  </div>
                )}

                {/* Sections B–E */}
                {[
                  { key: 'progress', label: 'SECTION B — Progress Achieved' },
                  { key: 'strengths', label: 'SECTION C — Job Strengths and Superior Performance' },
                  { key: 'mistakes',  label: 'SECTION D — Areas for Improvement' },
                  { key: 'corrections', label: 'SECTION E — Plan Moving Forward' },
                ].map(({ key, label }) =>
                  selectedPE[key] ? (
                    <div key={key} className="read-only-narrative rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                      <p className="text-[13px] font-bold text-brand-primary mb-1.5">{label}</p>
                      <p className="text-[13px] text-gray-700 whitespace-pre-wrap break-words leading-relaxed text-justify">{selectedPE[key]}</p>
                    </div>
                  ) : null
                )}

                {/* Overall Comment */}
                {selectedPE.overallComment ? (
                  <div className="read-only-narrative rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                    <p className="text-[13px] font-bold text-brand-primary mb-1.5">Supervisor Overall Comment</p>
                    <p className="text-[13px] text-gray-700 whitespace-pre-wrap break-words leading-relaxed text-justify">{selectedPE.overallComment}</p>
                  </div>
                ) : null}

                {/* Evaluator 2 Overall Comment */}
                {selectedPE.evaluator2OverallComment ? (
                  <div className="read-only-narrative rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                    <p className="text-[13px] font-bold text-brand-primary mb-1.5">Evaluator 2 Overall Comment</p>
                    <p className="text-[13px] text-gray-700 whitespace-pre-wrap break-words leading-relaxed text-justify">{selectedPE.evaluator2OverallComment}</p>
                  </div>
                ) : null}

                {/* Evaluator 3 Overall Comment */}
                {selectedPE.evaluator3OverallComment ? (
                  <div className="read-only-narrative rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                    <p className="text-[13px] font-bold text-brand-primary mb-1.5">Evaluator 3 Overall Comment</p>
                    <p className="text-[13px] text-gray-700 whitespace-pre-wrap break-words leading-relaxed text-justify">{selectedPE.evaluator3OverallComment}</p>
                  </div>
                ) : null}

                {/* Employee's Overall Comment */}
                {selectedPE.employeeComment ? (
                  <div className="read-only-narrative rounded-xl border border-gray-200 border-l-4 border-l-brand-accent bg-gray-50/70 p-5 shadow-sm">
                    <p className="text-[13px] font-bold text-brand-primary mb-1.5">Employee's Overall Comment</p>
                    <p className="text-[13px] text-gray-700 whitespace-pre-wrap break-words leading-relaxed text-justify">{selectedPE.employeeComment}</p>
                  </div>
                ) : null}

                {/* Acknowledge Comment */}
                {selectedPE.acknowledgmentComment ? (
                  <div>
                    <p className="text-[13px] font-bold text-brand-primary mb-1.5">Acknowledge Comment</p>
                    <p className="text-[13px] text-gray-700 whitespace-pre-wrap break-words leading-relaxed text-justify">{selectedPE.acknowledgmentComment}</p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Acknowledged banner */}
            {selectedPE.status === 'acknowledged' && (
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-1">
                <p className="text-[13px] text-gray-700">
                  <strong>Acknowledged on:</strong>{' '}
                  {formatDateTime(selectedPE.acknowledgedAt)}
                </p>
                {selectedPE.discussionDoneAt && (
                  <>
                    <p className="text-[13px] text-gray-700">
                      <strong>Discussion held:</strong>{' '}
                      {formatDateTime(selectedPE.discussionDoneAt)}
                    </p>
                    <p className="text-[13px] text-gray-700">
                      <strong>Location:</strong> {selectedPE.discussionLocation || '—'}
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Evaluator 2 Override Confirm */}
      {evaluator2OverrideConfirm ? (
        <ConfirmDialog
          isOpen
          onClose={() => setEvaluator2OverrideConfirm(null)}
          onConfirm={evaluator2OverrideConfirm.onConfirm}
          title={evaluator2OverrideConfirm.title}
          message={evaluator2OverrideConfirm.message}
          confirmLabel="Proceed"
          cancelLabel="Cancel"
          variant="primary"
          tone="warning"
        />
      ) : null}

      {/* Evaluator 2 Agree Confirm */}
      {evaluator2AgreeConfirm ? (
        <ConfirmDialog
          isOpen
          onClose={() => setEvaluator2AgreeConfirm(null)}
          onConfirm={evaluator2AgreeConfirm.onConfirm}
          title={evaluator2AgreeConfirm.title}
          message={evaluator2AgreeConfirm.message}
          confirmLabel="Agree"
          cancelLabel="Cancel"
          variant="primary"
          tone="success"
        />
      ) : null}

      {/* Evaluator 3 Override Confirm */}
      {evaluator3OverrideConfirm ? (
        <ConfirmDialog
          isOpen
          onClose={() => setEvaluator3OverrideConfirm(null)}
          onConfirm={evaluator3OverrideConfirm.onConfirm}
          title={evaluator3OverrideConfirm.title}
          message={evaluator3OverrideConfirm.message}
          confirmLabel="Proceed"
          cancelLabel="Cancel"
          variant="primary"
          tone="warning"
        />
      ) : null}

      {/* Evaluator 3 Agree Confirm */}
      {evaluator3AgreeConfirm ? (
        <ConfirmDialog
          isOpen
          onClose={() => setEvaluator3AgreeConfirm(null)}
          onConfirm={evaluator3AgreeConfirm.onConfirm}
          title={evaluator3AgreeConfirm.title}
          message={evaluator3AgreeConfirm.message}
          confirmLabel="Agree"
          cancelLabel="Cancel"
          variant="primary"
          tone="success"
        />
      ) : null}

      {/* Reminder confirm modal */}
      {reminderConfirm ? (() => {
        const isBlockedToday = reminderConfirm.lastReminderSentAt
          ? isSameDay(reminderConfirm.lastReminderSentAt, new Date())
          : false;
        const targetLabel = reminderConfirm.target === 'employee' ? 'employee' : 'supervisor';
        const messageSecondary = !reminderConfirm.lastReminderSentAt
          ? 'No reminder has been sent yet.'
          : isBlockedToday
            ? `⚠ A reminder was already sent today at ${new Date(reminderConfirm.lastReminderSentAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. You cannot send another until tomorrow.`
            : `Last reminder sent: ${formatReminderDateTime(reminderConfirm.lastReminderSentAt)}`;

        return (
          <Modal
            isOpen
            onClose={() => setReminderConfirm(null)}
            title="Send Reminder?"
            size="sm"
            footer={
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" onClick={() => setReminderConfirm(null)} isDisabled={sendingReminder}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={confirmReminderSend}
                  isLoading={sendingReminder}
                  isDisabled={isBlockedToday || sendingReminder}
                >
                  Yes, Send Reminder
                </Button>
              </div>
            }
          >
            <div className="py-1">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-brand-accent">
                  <Bell className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-primary">Send Reminder?</p>
                  <p className="mt-2 text-sm text-gray-700">
                    This will notify the {targetLabel} that their rating is pending.
                  </p>
                  <p className="text-sm text-gray-700">Only 1 reminder can be sent per day.</p>
                  <p className={`mt-2 text-xs ${isBlockedToday ? 'text-amber-700' : 'text-gray-500'}`}>
                    {messageSecondary}
                  </p>
                </div>
              </div>
            </div>
          </Modal>
        );
      })() : null}

      {/* ── Discussion Request Confirmation Dialog ── */}
      {discussionConfirm ? (() => {
        return (
          <Modal
            isOpen
            onClose={() => setDiscussionConfirm(null)}
            title="Request Discussion?"
            size="sm"
            footer={
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" onClick={() => setDiscussionConfirm(null)} isDisabled={requestingDiscussion}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={handleRequestDiscussion}
                  isLoading={requestingDiscussion}
                  isDisabled={requestingDiscussion}
                >
                  Yes, Request Discussion
                </Button>
              </div>
            }
          >
            <div className="py-1">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-brand-accent">
                  <Bell className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-primary">Request a Discussion Meeting?</p>
                  <p className="mt-2 text-sm text-gray-700">
                    This will notify your evaluator to complete the discussion meeting.
                  </p>
                  <p className="mt-2 text-sm text-gray-600 italic">
                    After requesting a discussion, you must wait until it is marked completed before you can acknowledge.
                  </p>
                </div>
              </div>
            </div>
          </Modal>
        );
      })() : null}

      {/* ── Deliberation Discussion Request Confirmation Dialog ── */}
      {deliberationDiscussionConfirm ? (() => {
        return (
          <Modal
            isOpen
            onClose={() => setDeliberationDiscussionConfirm(null)}
            title="Request Deliberation Discussion?"
            size="sm"
            footer={
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" onClick={() => setDeliberationDiscussionConfirm(null)} isDisabled={requestingDeliberationDiscussion}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={handleRequestDeliberationDiscussion}
                  isLoading={requestingDeliberationDiscussion}
                  isDisabled={requestingDeliberationDiscussion}
                >
                  Yes, Request Discussion
                </Button>
              </div>
            }
          >
            <div className="py-1">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-50 text-orange-600">
                  <Bell className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-primary">Request a Deliberation Discussion?</p>
                  <p className="mt-2 text-sm text-gray-700">
                    This will notify HR/Admin to discuss your deliberation score.
                  </p>
                </div>
              </div>
            </div>
          </Modal>
        );
      })() : null}

      {/* ── Self-Rating Confirmation Dialog ── */}
      {selfRatingConfirm ? (
        <Modal
          isOpen
          onClose={() => setSelfRatingConfirm(null)}
          title="Submit Self-Rating?"
          size="sm"
          footer={
            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => setSelfRatingConfirm(null)} isDisabled={submitting}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSubmitSelfRating} isLoading={submitting} isDisabled={submitting}>
                Submit
              </Button>
            </div>
          }
        >
          <p className="text-sm text-gray-700">
            You are about to submit your self-rating. This will notify your supervisor to complete their evaluation.
          </p>
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
            This submission is final and cannot be undone. Please check your ratings and comments before submitting.
          </div>
        </Modal>
      ) : null}

      {/* ── Supervisor Rating Confirmation Dialog ── */}
      {supervisorRatingConfirm ? (
        <Modal
          isOpen
          onClose={() => setSupervisorRatingConfirm(null)}
          title="Submit Supervisor Rating?"
          size="sm"
          footer={
            <div className="flex gap-2 justify-end">
              <Button variant="secondary" onClick={() => setSupervisorRatingConfirm(null)} isDisabled={submitting}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSubmitSupervisorRating} isLoading={submitting} isDisabled={submitting}>
                Submit
              </Button>
            </div>
          }
        >
          <p className="text-sm text-gray-700">
            You are about to submit your supervisor rating. This will notify the employee and other evaluators (if applicable).
          </p>
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
            This submission is final and cannot be undone. Please check all scores, comments, and required sections before submitting.
          </div>
        </Modal>
      ) : null}

      {/* ── Acknowledgment Confirmation Dialog ── */}
      {acknowledgmentConfirm ? (() => {
        return (
          <Modal
            isOpen
            onClose={() => {
              setAcknowledgmentConfirm(null);
              setAcknowledgmentComment('');
            }}
            title="Acknowledge Evaluation?"
            size="md"
            footer={
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" onClick={() => {
                  setAcknowledgmentConfirm(null);
                  setAcknowledgmentComment('');
                }} isDisabled={submitting}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={handleConfirmAcknowledgment}
                  isLoading={submitting}
                  isDisabled={submitting || !acknowledgmentComment.trim()}
                >
                  Yes, Acknowledge
                </Button>
              </div>
            }
          >
            <div className="py-1">
              <div className="flex items-start gap-3 mb-4">
                <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-green-50 text-green-600">
                  <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-primary">Acknowledge Your Evaluation?</p>
                  <p className="mt-2 text-sm text-gray-700">
                    I hereby certify that this performance evaluation has been discussed with me on{' '}
                    <strong>{acknowledgementDate}</strong>.
                  </p>
                  <p className="mt-2 text-sm text-gray-700">
                    This acknowledgment does not signify my agreement with the scores and comments made.
                  </p>
                  {discussionBlocksAcknowledge ? (
                    <p className="mt-2 text-sm text-gray-600 italic">
                      Complete your requested discussion before acknowledging.
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Your Comments <span className="text-red-500">*</span>
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  Please share your thoughts about the scoring and overall evaluation process.
                </p>
                <textarea
                  value={acknowledgmentComment}
                  onChange={(e) => setAcknowledgmentComment(e.target.value)}
                  placeholder="Share your feedback on the evaluation process and results..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-brand-primary focus:border-brand-primary"
                  rows={4}
                  disabled={submitting}
                />
              </div>
            </div>
          </Modal>
        );
      })() : null}

      {/* ── Deliberation Acknowledgment Confirmation Dialog ── */}
      {deliberationAcknowledgmentConfirm ? (() => {
        return (
          <Modal
            isOpen
            onClose={() => {
              setDeliberationAcknowledgmentConfirm(null);
              setAcknowledgmentComment('');
            }}
            title="Acknowledge Deliberation Results?"
            size="md"
            footer={
              <div className="flex gap-2 justify-end">
                <Button variant="secondary" onClick={() => {
                  setDeliberationAcknowledgmentConfirm(null);
                  setAcknowledgmentComment('');
                }} isDisabled={submitting}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={handleAcknowledgeDeliberation}
                  isLoading={submitting}
                  isDisabled={submitting || !acknowledgmentComment.trim()}
                >
                  Yes, Acknowledge
                </Button>
              </div>
            }
          >
            <div className="py-1">
              <div className="flex items-start gap-3 mb-4">
                <span className="mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-50 text-orange-600">
                  <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </span>
                <div>
                  <p className="text-sm font-semibold text-brand-primary">Acknowledge Your Deliberation Results?</p>
                  <p className="mt-2 text-sm text-gray-700">
                    Management has set a new score of <strong>{selectedPE?.deliberationScore}</strong> based on deliberation.
                  </p>
                  <p className="mt-2 text-sm text-gray-700">
                    This acknowledgment does not signify your agreement with the deliberation score.
                  </p>
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Your Comments <span className="text-red-500">*</span>
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  Please share your thoughts about the scoring and overall evaluation process.
                </p>
                <textarea
                  value={acknowledgmentComment}
                  onChange={(e) => setAcknowledgmentComment(e.target.value)}
                  placeholder="Share your feedback on the evaluation process and results..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-brand-primary focus:border-brand-primary"
                  rows={4}
                  disabled={submitting}
                />
              </div>
            </div>
          </Modal>
        );
      })() : null}
    </div>
  );
}
