import React, { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import Button from './Button';

const COUNTDOWN_SECONDS = 60; // matches WARN_BEFORE_MS

/**
 * Modal shown when the user has been inactive for 14 minutes.
 * Counts down before auto-logout.
 *
 * Props:
 *  - isOpen    {boolean}   controls visibility
 *  - onStay    {function}  user clicked "Stay logged in"
 *  - onLogout  {function}  user clicked "Log out" or countdown hit 0
 */
export default function InactivityWarningModal({ isOpen, onStay, onLogout }) {
  const [seconds, setSeconds] = useState(COUNTDOWN_SECONDS);
  const intervalRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      clearInterval(intervalRef.current);
      setSeconds(COUNTDOWN_SECONDS);
      return;
    }

    setSeconds(COUNTDOWN_SECONDS);

    intervalRef.current = setInterval(() => {
      setSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearInterval(intervalRef.current);
  }, [isOpen]);

  // Trigger logout only after render, when seconds reaches 0
  useEffect(() => {
    if (isOpen && seconds === 0) {
      clearInterval(intervalRef.current);
      onLogout?.();
    }
  }, [isOpen, seconds, onLogout]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onStay}
      title="Session Timeout Warning"
      size="sm"
      zIndexClass="z-[9999]"
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onLogout}>
            Log out now
          </Button>
          <Button variant="primary" size="md" onClick={onStay}>
            Stay logged in
          </Button>
        </>
      }
    >
      {/* Warning icon + message */}
      <div className="flex flex-col items-center gap-4 py-2">
        <div className="flex items-center justify-center w-12 h-12 rounded-full bg-warning-bg border border-warning-border">
          <svg
            className="w-6 h-6 text-warning-text"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
        </div>

        <p className="text-center text-base text-gray-600">
          You've been inactive for a while. For your security, you'll be
          automatically logged out in:
        </p>

        {/* Countdown */}
        <div
          className={`text-3xl font-semibold tabular-nums ${
            seconds <= 10 ? 'text-danger-text' : 'text-brand-primary'
          }`}
        >
          {seconds}s
        </div>

        <p className="text-xs text-gray-400">
          Click "Stay logged in" to continue your session.
        </p>
      </div>
    </Modal>
  );
}
