import { useEffect, useRef, useCallback } from 'react';
import { useUiStore } from '../store/uiStore';

const INACTIVE_MS = 10 * 60 * 1000;   // 10 minutes total
const WARN_BEFORE_MS = 60 * 1000;      // show warning 60s before logout
const WARN_AT_MS = INACTIVE_MS - WARN_BEFORE_MS; // warn at 9 minutes

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];

/**
 * Tracks user inactivity.
 * - Pauses completely when isFormDirty (user is mid-form) or !enabled (logged out)
 * - Activity resets the timer only when the warning is NOT visible
 * - stayActive() is called by the "Stay logged in" button to reset manually
 */
export function useInactivityTimer({ enabled, onWarn, onLogout, onReset }) {
  const isFormDirty = useUiStore((s) => s.isFormDirty);

  // Keep latest callbacks in refs so timers never capture stale closures
  const onWarnRef = useRef(onWarn);
  const onLogoutRef = useRef(onLogout);
  const onResetRef = useRef(onReset);
  useEffect(() => { onWarnRef.current = onWarn; }, [onWarn]);
  useEffect(() => { onLogoutRef.current = onLogout; }, [onLogout]);
  useEffect(() => { onResetRef.current = onReset; }, [onReset]);

  const warnTimer = useRef(null);
  const logoutTimer = useRef(null);
  // Track whether warning is currently showing — if so, activity should NOT reset
  const warningActive = useRef(false);

  const clearTimers = useCallback(() => {
    clearTimeout(warnTimer.current);
    clearTimeout(logoutTimer.current);
  }, []);

  const startTimers = useCallback(() => {
    clearTimers();
    warningActive.current = false;

    warnTimer.current = setTimeout(() => {
      warningActive.current = true;
      onWarnRef.current?.();
    }, WARN_AT_MS);

    logoutTimer.current = setTimeout(() => {
      onLogoutRef.current?.();
    }, INACTIVE_MS);
  }, [clearTimers]);

  // Called by activity events — only resets when warning is not showing
  const handleActivity = useCallback(() => {
    if (warningActive.current) return;
    startTimers();
  }, [startTimers]);

  // Called by "Stay logged in" button — always resets
  const stayActive = useCallback(() => {
    onResetRef.current?.();
    startTimers();
  }, [startTimers]);

  const active = enabled && !isFormDirty;

  useEffect(() => {
    if (!active) {
      clearTimers();
      warningActive.current = false;
      return;
    }

    ACTIVITY_EVENTS.forEach((e) =>
      window.addEventListener(e, handleActivity, { passive: true })
    );
    startTimers(); // kick off on enable

    return () => {
      ACTIVITY_EVENTS.forEach((e) =>
        window.removeEventListener(e, handleActivity)
      );
      clearTimers();
    };
  }, [active]); // only re-run when active flips — not on every callback change

  return { stayActive };
}
