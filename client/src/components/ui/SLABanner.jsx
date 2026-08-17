import React from 'react';
import { Clock, AlertTriangle, CheckCircle, XCircle } from 'lucide-react';

/**
 * SLA Banner Component
 * 
 * Displays SLA status and countdown for performance evaluation ratings.
 * Shows different colors based on SLA status:
 * - Green (on-track): SLA within normal timeframe
 * - Orange (warning): SLA at 75% of timeframe
 * - Red (breached): SLA exceeded
 * 
 * @param {Object} props
 * @param {string} props.status - SLA status: 'on-track', 'warning', 'breached', 'completed', 'pending'
 * @param {Date|null} props.dueDate - SLA due date
 * @param {string} props.stage - Rating stage: 'self-rating', 'supervisor-rating', 'evaluator2', 'evaluator3'
 * @param {number|null} props.remainingHours - Remaining hours until due date
 * @param {number|null} props.overdueHours - Overdue hours if breached
 */
export default function SLABanner({ status, dueDate, stage, remainingHours, overdueHours, dense = false }) {
  if (!status || status === 'pending' || status === 'completed') {
    return null;
  }

  const getBannerConfig = () => {
    switch (status) {
      case 'on-track':
        return {
          bgColor: 'bg-green-50',
          borderColor: 'border-green-200',
          textColor: 'text-green-800',
          icon: Clock,
          iconColor: 'text-green-600',
          title: 'SLA: On Track',
        };
      case 'warning':
        return {
          bgColor: 'bg-orange-50',
          borderColor: 'border-orange-200',
          textColor: 'text-orange-800',
          icon: AlertTriangle,
          iconColor: 'text-orange-600',
          title: 'SLA Warning',
        };
      case 'breached':
        return {
          bgColor: 'bg-red-50',
          borderColor: 'border-red-200',
          textColor: 'text-red-800',
          icon: XCircle,
          iconColor: 'text-red-600',
          title: 'SLA Breached',
        };
      default:
        return null;
    }
  };

  const config = getBannerConfig();
  if (!config) return null;

  const Icon = config.icon;
  const stageLabel = stage.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase());

  const getTimeDisplay = () => {
    if (status === 'breached' && overdueHours !== null) {
      const hours = Math.round(overdueHours);
      const days = Math.floor(hours / 24);
      if (days > 0) {
        return `${days} day${days > 1 ? 's' : ''} overdue`;
      }
      return `${hours} hour${hours !== 1 ? 's' : ''} overdue`;
    }
    
    if (remainingHours !== null) {
      const hours = Math.round(remainingHours);
      const days = Math.floor(hours / 24);
      if (days > 0) {
        return `${days} day${days > 1 ? 's' : ''} remaining`;
      }
      return `${hours} hour${hours !== 1 ? 's' : ''} remaining`;
    }

    return 'Time remaining';
  };

  const formattedDueDate = dueDate
    ? new Date(dueDate).toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
    : null;

  return (
    <div className={`${config.bgColor} ${config.borderColor} border rounded-lg ${dense ? 'p-2.5' : 'p-4 mb-4'}`}>
      <div className={`flex items-center ${dense ? 'gap-2' : 'gap-3'}`}>
        <Icon className={`${dense ? 'h-4 w-4' : 'h-5 w-5'} ${config.iconColor} flex-shrink-0`} />
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <h3 className={`${dense ? 'text-xs' : ''} font-semibold ${config.textColor}`}>
              {config.title} — {stageLabel}
            </h3>
            <span className={`${dense ? 'text-xs' : 'text-sm'} font-medium ${config.textColor}`}>
              {getTimeDisplay()}
            </span>
          </div>
          {dueDate && (
            <p className={`${dense ? 'mt-0.5 text-[11px]' : 'mt-1 text-sm'} ${config.textColor}`}>
              Due: {formattedDueDate}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
