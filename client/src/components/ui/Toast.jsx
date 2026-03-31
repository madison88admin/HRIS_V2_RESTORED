import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';

const ToastContext = createContext(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

const ICONS = {
  success: (
    <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 00-1.414 0L8 12.586 4.707 9.293a1 1 0 00-1.414 1.414l4 4a1 1 0 001.414 0l8-8a1 1 0 000-1.414z" clipRule="evenodd" />
    </svg>
  ),
  error: (
    <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
    </svg>
  ),
  warning: (
    <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
    </svg>
  ),
  info: (
    <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
    </svg>
  ),
};

const STYLES = {
  success: 'border-l-4 border-green-500 bg-green-50 text-green-800',
  error:   'border-l-4 border-red-500 bg-red-50 text-red-800',
  warning: 'border-l-4 border-amber-400 bg-amber-50 text-amber-800',
  info:    'border-l-4 border-blue-500 bg-blue-50 text-blue-800',
};

const PROGRESS_COLORS = {
  success: 'bg-green-500',
  error:   'bg-red-500',
  warning: 'bg-amber-400',
  info:    'bg-blue-500',
};

const ROLES = {
  success: 'status',
  info:    'status',
  error:   'alert',
  warning: 'alert',
};

const DURATION = 4000;

function ToastItem({ id, type = 'info', message, onDismiss }) {
  const [visible, setVisible] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [progressWidth, setProgressWidth] = useState(100);

  const dismiss = useCallback(() => {
    setExiting(true);
    setTimeout(() => onDismiss(id), 300);
  }, [id, onDismiss]);

  useEffect(() => {
    // Trigger entrance animation
    const enterTimer = setTimeout(() => setVisible(true), 16);

    // Start progress bar shrink
    const progressTimer = setTimeout(() => setProgressWidth(0), 32);

    // Auto-dismiss
    const dismissTimer = setTimeout(dismiss, DURATION);

    return () => {
      clearTimeout(enterTimer);
      clearTimeout(progressTimer);
      clearTimeout(dismissTimer);
    };
  }, [dismiss]);

  const baseTransition = 'transition-all duration-300 ease-in-out';
  const enterClass = visible && !exiting
    ? 'translate-y-0 opacity-100'
    : exiting
    ? 'opacity-0'
    : 'translate-y-2 opacity-0';

  return (
    <div
      role={ROLES[type] || 'status'}
      className={`relative w-80 rounded shadow-md overflow-hidden ${STYLES[type]} ${baseTransition} ${enterClass}`}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span className="mt-0.5">{ICONS[type]}</span>
        <p className="flex-1 text-sm font-medium">{message}</p>
        <button
          onClick={dismiss}
          aria-label="Dismiss notification"
          className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity"
        >
          <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        </button>
      </div>
      {/* Progress bar */}
      <div
        className={`h-1 ${PROGRESS_COLORS[type]} transition-all ease-linear`}
        style={{ width: `${progressWidth}%`, transitionDuration: `${DURATION}ms` }}
      />
    </div>
  );
}

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback(({ type = 'info', message }) => {
    const id = Date.now() + Math.random();
    setToasts(prev => [{ id, type, message }, ...prev]);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ toast: addToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 items-end"
      >
        {toasts.map(t => (
          <ToastItem key={t.id} {...t} onDismiss={removeToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
