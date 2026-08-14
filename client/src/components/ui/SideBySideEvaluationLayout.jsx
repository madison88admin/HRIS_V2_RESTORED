import React, { useEffect, useRef } from 'react';
import { FEATURE_FLAGS } from '../../constants/featureFlags';

/**
 * SideBySideEvaluationLayout Component
 * 
 * Provides a side-by-side layout for performance evaluation forms
 * Left panel: Summary view (existing scores/comments)
 * Right panel: Active evaluation form
 * 
 * Responsive design: Stacks vertically on mobile, side-by-side on desktop
 * 
 * @param {Object} props
 * @param {React.ReactNode} props.summaryPanel - Content for the left summary panel
 * @param {React.ReactNode} props.formPanel - Content for the right form panel
 * @param {string} props.summaryTitle - Title for the summary panel
 * @param {string} props.formTitle - Title for the form panel
 */
const SideBySideEvaluationLayout = ({
  summaryPanel,
  formPanel,
  summaryTitle = 'Summary',
  formTitle = 'Evaluation Form',
  enabled = true,
  resetKey = '',
  showTitles = true,
  nested = false,
}) => {
  const summaryScrollRef = useRef(null);

  useEffect(() => {
    if (summaryScrollRef.current) summaryScrollRef.current.scrollTop = 0;
  }, [resetKey]);
  // If feature flag is disabled, return form panel only (traditional layout)
  if (!FEATURE_FLAGS.ENABLE_SIDE_BY_SIDE_LAYOUT || !enabled) {
    return <div className="w-full">{formPanel}</div>;
  }

  return (
    <div className="evaluation-side-by-side flex h-full min-h-0 min-w-0 flex-1 flex-col">
      {/* Wide desktop: keep the reference compact and give the form priority. */}
      <div className={`evaluation-side-by-side__grid hidden min-h-0 h-full flex-1 lg:grid lg:h-full lg:grid-cols-[minmax(360px,0.95fr)_minmax(520px,1.25fr)] lg:items-stretch lg:gap-6 ${nested ? 'lg:h-[68vh]' : ''}`}>
        {/* Left Panel - Summary */}
        <div className="evaluation-side-by-side__panel flex min-w-0 min-h-0 flex-col">
          {showTitles ? <h3 className="mb-2 text-[17px] font-semibold text-gray-800">{summaryTitle}</h3> : null}
          <div ref={summaryScrollRef} className="evaluation-side-by-side__scroll min-h-0 h-full flex-1 overflow-y-scroll rounded-lg border border-gray-200 bg-gray-50 overscroll-contain">
            <div className="evaluation-side-by-side__content p-5">
              {summaryPanel}
            </div>
          </div>
        </div>

        {/* Right Panel - Form */}
        <div className="evaluation-side-by-side__panel flex min-w-0 min-h-0 flex-col">
          {showTitles ? <h3 className="mb-2 text-[17px] font-semibold text-brand-primary">{formTitle}</h3> : null}
          <div className="evaluation-side-by-side__scroll min-w-0 min-h-0 h-full flex-1 overflow-y-scroll rounded-lg border border-gray-200 bg-white">
            <div className="evaluation-side-by-side__content p-5">
              {formPanel}
            </div>
          </div>
        </div>
      </div>

      {/* Smaller screens: stack rather than compressing two complex panels. */}
      <div className="space-y-5 lg:hidden">
        {/* Summary Panel */}
        <div className="flex flex-col">
          {showTitles ? <h3 className="mb-2 text-[17px] font-semibold text-gray-800">{summaryTitle}</h3> : null}
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
            <div className="evaluation-side-by-side__content p-4">
              {summaryPanel}
            </div>
          </div>
        </div>

        {/* Form Panel */}
        <div className="flex flex-col">
          {showTitles ? <h3 className="mb-2 text-[17px] font-semibold text-brand-primary">{formTitle}</h3> : null}
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            <div className="evaluation-side-by-side__content p-4">
              {formPanel}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SideBySideEvaluationLayout;
