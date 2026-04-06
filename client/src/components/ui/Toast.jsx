import React, { useEffect, useState } from 'react';

const CheckIcon = ({ className }) => (
  <svg className={className} viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
  </svg>
);

const XIcon = ({ className }) => (
  <svg className={className} viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
  </svg>
);

const WarnIcon = ({ className }) => (
  <svg className={className} viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
  </svg>
);

const InfoIcon = ({ className }) => (
  <svg className={className} viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
  </svg>
);

const typeStyles = {
  success: { bg: 'bg-white border-l-4 border-success-solid', icon: CheckIcon, iconColor: 'text-success-solid' },
  error:   { bg: 'bg-white border-l-4 border-danger-solid',  icon: XIcon,     iconColor: 'text-danger-solid' },
  warning: { bg: 'bg-white border-l-4 border-warning-solid', icon: WarnIcon,  iconColor: 'text-warning-solid' },
  info:    { bg: 'bg-white border-l-4 border-info-solid',    icon: InfoIcon,  iconColor: 'text-info-solid' },
};

export default function Toast({ id, message, type = 'success', duration = 3000, onClose, standalone = true }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Trigger enter animation
    const showTimer = setTimeout(() => setVisible(true), 10);
    // Auto-dismiss
    const dismissTimer = setTimeout(onClose, duration);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(dismissTimer);
    };
  }, [onClose, duration]);

  const style = typeStyles[type] || typeStyles.success;
  const Icon = style.icon;
  const role = type === 'error' || type === 'warning' ? 'alert' : 'status';
  const animationClasses = `transition-all duration-300 ${visible ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'}`;

  return (
    <div
      role={role}
      className={`${standalone ? 'fixed bottom-4 right-4 z-[9999]' : ''} ${style.bg} rounded-lg shadow-dropdown p-4 flex items-start gap-3 min-w-[280px] max-w-sm ${animationClasses}`}
    >
      <Icon className={`w-5 h-5 flex-shrink-0 mt-0.5 ${style.iconColor}`} />
      <p className="flex-1 text-sm text-gray-700">{message}</p>
      <button
        onClick={onClose}
        aria-label="Dismiss notification"
        className="text-gray-400 hover:text-gray-600 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent rounded"
      >
        <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  );
}
