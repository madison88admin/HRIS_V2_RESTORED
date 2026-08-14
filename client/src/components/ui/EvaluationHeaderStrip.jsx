import React, { useState } from 'react';
import { Clock, AlertTriangle, XCircle, ChevronDown, ChevronUp } from 'lucide-react';
import StatusBadge from './StatusBadge';
import StepperProgress from './StepperProgress';

const SLA_CONFIG = {
  'on-track': { word: 'On Track', chip: 'bg-green-50 border-green-200 text-green-800', icon: Clock },
  warning: { word: 'Warning', chip: 'bg-orange-50 border-orange-200 text-orange-800', icon: AlertTriangle },
  breached: { word: 'Breached', chip: 'bg-red-50 border-red-200 text-red-800', icon: XCircle },
};

/**
 * EvaluationHeaderStrip — compact, sticky header for the PE detail modal.
 *
 * Merges the SLA status, stage progress, and period/status/type into a single
 * slim strip so the Summary / Rating Form panels get the modal height. The full
 * seven-stage timeline is available behind an expandable "Stages" control.
 *
 * @param {Object} props
 * @param {Array}  props.steps        - buildPESteps() output: [{key,label,status}]
 * @param {string} props.status       - PE status (for the StatusBadge)
 * @param {string} props.typeLabel    - evaluation type label (admin page)
 * @param {string} props.periodText   - formatted evaluation period
 * @param {boolean} props.dense       - dense spacing for the wide evaluation modal
 * @param {Object|null} props.sla     - { status, dueDate, remainingHours, overdueHours }
 */
export default function EvaluationHeaderStrip({ steps = [], status = '', typeLabel = '', periodText = '', dense = false, sla = null }) {
  const [showStages, setShowStages] = useState(false);

  const currentIdx = steps.length
    ? (() => {
        const c = steps.findIndex((s) => s.status === 'current');
        return c >= 0 ? c : steps.reduce((last, s, i) => (s.status === 'completed' ? i : last), 0);
      })()
    : 0;
  const currentStep = steps[currentIdx];
  const progress = steps.length ? Math.round(((currentIdx + 1) / steps.length) * 100) : 0;

  const slaCfg = sla?.status ? SLA_CONFIG[sla.status] : null;

  const slaTime = () => {
    if (!slaCfg || !sla) return null;
    if (sla.status === 'breached' && sla.overdueHours != null) {
      const hours = Math.round(sla.overdueHours);
      const days = Math.floor(hours / 24);
      return days > 0 ? `${days} day${days > 1 ? 's' : ''} overdue` : `${hours} hour${hours !== 1 ? 's' : ''} overdue`;
    }
    if (sla.remainingHours != null) {
      const hours = Math.round(sla.remainingHours);
      const days = Math.floor(hours / 24);
      return days > 0 ? `${days} day${days > 1 ? 's' : ''} remaining` : `${hours} hour${hours !== 1 ? 's' : ''} remaining`;
    }
    return 'Time remaining';
  };

  const slaDueText = sla?.dueDate
    ? `Due: ${new Date(sla.dueDate).toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })}`
    : null;

  const meta = [typeLabel, periodText].filter(Boolean).join(' · ');

  return (
    <div className={`rounded-xl border border-gray-200 bg-white shadow-sm ${dense ? 'px-3 py-2' : 'px-3 py-2.5 sm:px-4'} lg:sticky lg:top-0 lg:z-10`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {/* While the timeline is expanded the stepper is the indicator, so the
                status badge / stage / step text is hidden to avoid duplication. */}
            {!showStages && (
              <>
                <StatusBadge status={status} size="sm" />
                {/* Skip the stage label when it duplicates the status badge text. */}
                {currentStep &&
                currentStep.label.toLowerCase().replace(/[\s-]/g, '') !== status.toLowerCase().replace(/[\s-]/g, '') ? (
                  <span className="truncate text-[13px] font-semibold text-brand-primary">{currentStep.label}</span>
                ) : null}
                <span className="text-gray-400">·</span>
                <span className="text-[12px] text-gray-500">{steps.length ? `Step ${currentIdx + 1} of ${steps.length}` : '—'}</span>
              </>
            )}
          </div>
          {meta ? <p className="mt-0.5 truncate text-[12px] text-gray-500">{meta}</p> : null}
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {slaCfg && sla ? (
            <span
              title={slaDueText || undefined}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 ${slaCfg.chip}`}
            >
              <slaCfg.icon className="h-3.5 w-3.5 flex-shrink-0" />
              <span className="whitespace-nowrap text-[11px] font-semibold">
                {slaCfg.word}: {slaTime()}
              </span>
            </span>
          ) : null}
          {steps.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowStages((v) => !v)}
              aria-expanded={showStages}
              title={showStages ? 'Hide the full evaluation steps' : 'Show all evaluation steps'}
              className="inline-flex items-center gap-0.5 rounded text-[11px] font-medium text-brand-accent hover:underline"
            >
              {showStages ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              {showStages ? 'Hide steps' : 'View steps'}
            </button>
          ) : null}
        </div>
      </div>
      <div
        className="mt-1.5 h-1 overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <div className="h-full rounded-full bg-brand-accent transition-all" style={{ width: `${progress}%` }} />
      </div>
      {showStages ? (
        <div className="mt-2 rounded-lg border border-gray-100 bg-gray-50 p-2">
          {/* Full stage timeline only — never the summary card, which would
              duplicate the strip's status badge + 'Step X of Y'. */}
          <div className="xl:hidden">
            <StepperProgress steps={steps} orientation="vertical" dense />
          </div>
          <div className="hidden xl:block">
            <StepperProgress steps={steps} orientation="horizontal" dense />
          </div>
        </div>
      ) : null}
    </div>
  );
}
