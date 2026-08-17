import React, { useEffect, useRef } from 'react';
import LoadingSpinner from './LoadingSpinner';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

const sizes = {
  sm:   'max-w-sm',
  md:   'max-w-md',
  lg:   'max-w-lg',
  xl:   'max-w-2xl',
  '2xl':'max-w-4xl',
  '3xl':'max-w-6xl',
  '4xl':'max-w-[1440px]',
};

export default function Modal({
  isOpen,
  onClose,
  onCloseRequest = null, // if provided, intercepts X + Escape instead of onClose directly
  title,
  children,
  footer = null,
  size = 'md',
  zIndexClass = 'z-[60]',
  closeOnBackdropClick = true,
  headerRight = null, // custom content to display in header (right side)
  bodyClassName = '',
  closing = false, // when true, the close button becomes a spinner and Escape is ignored
}) {
  // resolves which handler to call when user attempts to close
  const handleCloseRequest = onCloseRequest ?? onClose;
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);

  // Store trigger element on open
  useEffect(() => {
    if (isOpen) {
      triggerRef.current = document.activeElement;
    }
  }, [isOpen]);

  // Escape key listener
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !closing) handleCloseRequest();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleCloseRequest, closing]);

  // Body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  // Focus first focusable element on open; restore on close
  useEffect(() => {
    if (isOpen) {
      const frame = requestAnimationFrame(() => {
        const el = dialogRef.current?.querySelector(FOCUSABLE);
        el?.focus();
      });
      return () => cancelAnimationFrame(frame);
    } else {
      triggerRef.current?.focus();
    }
  }, [isOpen]);

  // Focus trap — Tab / Shift+Tab cycle within modal
  const handleKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    const focusable = Array.from(dialogRef.current?.querySelectorAll(FOCUSABLE) ?? []);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center ${zIndexClass} p-0 sm:p-4`}
      onClick={closeOnBackdropClick ? handleCloseRequest : undefined}
    >
      <div
        ref={dialogRef}
        className={`bg-white rounded-xl shadow-modal ${sizes[size]} w-full max-h-[94vh] sm:max-h-[calc(100vh-2rem)] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 pt-5 pb-4 border-b border-gray-100">
          <h2 id="modal-title" className="min-w-0 break-words pr-2 text-base sm:text-lg font-semibold text-brand-primary">
            {title}
          </h2>
          <div className="flex flex-shrink-0 items-center gap-3">
            {headerRight}
            <button
              type="button"
              onClick={closing ? undefined : handleCloseRequest}
              disabled={closing}
              aria-label={closing ? 'Closing — saving changes' : 'Close'}
              aria-busy={closing || undefined}
              className="text-gray-400 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent rounded disabled:cursor-wait disabled:opacity-60"
            >
              {closing ? (
                <LoadingSpinner size="sm" />
              ) : (
                <svg className="w-5 h-5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Body — flex-1 min-h-0 makes the body fill whatever height remains after
            the header/footer inside the max-h-capped dialog, so the modal always
            fits the viewport without fixed vh values or internal overflow. */}
        <div className={`min-h-0 flex-1 overflow-y-auto px-4 sm:px-6 py-4 ${bodyClassName}`}>
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="px-4 sm:px-6 pb-5 pt-4 border-t border-gray-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
