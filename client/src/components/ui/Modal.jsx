import React, { useEffect, useRef, useState } from 'react';

const SIZE_MAP = {
  sm:  'max-w-sm',   // 384px
  md:  'max-w-md',   // 448px
  lg:  'max-w-lg',   // 560px
  xl:  'max-w-xl',   // 672px
  '2xl': 'max-w-2xl', // 800px (tailwind max-w-2xl = 42rem = 672px, use max-w-3xl for 768 or custom)
  '3xl': 'max-w-4xl', // 1024px (tailwind max-w-4xl = 56rem = 896px; closest to 1024 is max-w-5xl=64rem, use max-w-4xl per spec)
};

// Selectors for focusable elements
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export default function Modal({ isOpen, onClose, title, children, size = 'md' }) {
  const [visible, setVisible] = useState(false);
  const panelRef = useRef(null);

  // Trigger entrance animation after mount
  useEffect(() => {
    if (isOpen) {
      // Small delay so the initial opacity-0/scale-95 classes are painted first
      const id = setTimeout(() => setVisible(true), 10);
      return () => clearTimeout(id);
    } else {
      setVisible(false);
    }
  }, [isOpen]);

  // Escape key → onClose
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Focus trap + move focus to first focusable element on open
  useEffect(() => {
    if (!isOpen || !panelRef.current) return;

    const focusable = Array.from(panelRef.current.querySelectorAll(FOCUSABLE));
    if (focusable.length > 0) focusable[0].focus();

    const handleTab = (e) => {
      if (e.key !== 'Tab' || !panelRef.current) return;
      const els = Array.from(panelRef.current.querySelectorAll(FOCUSABLE));
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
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

    document.addEventListener('keydown', handleTab);
    return () => document.removeEventListener('keydown', handleTab);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0'
      } bg-black/50`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? 'modal-title' : undefined}
        className={`bg-white rounded-lg shadow-modal w-full mx-4 ${SIZE_MAP[size] ?? SIZE_MAP.md} max-h-[90vh] overflow-y-auto transition-all duration-200 ${
          visible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-center px-6 pt-5 pb-3 border-b border-gray-200 mb-4">
          {title && (
            <h2
              id="modal-title"
              className="text-lg font-semibold text-brand-primary"
            >
              {title}
            </h2>
          )}
          <button
            onClick={onClose}
            className="ml-auto text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            {/* SVG × icon */}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="px-6 pb-6">
          {children}
        </div>
      </div>
    </div>
  );
}
