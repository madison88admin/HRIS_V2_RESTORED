import { useEffect } from 'react';

/**
 * Shows the browser's native "Leave site?" dialog when the user
 * tries to refresh or close the tab while `isDirty` is true.
 */
export function useBeforeUnload(isDirty) {
  useEffect(() => {
    if (!isDirty) return;

    const handler = (e) => {
      e.preventDefault();
      e.returnValue = ''; // required for Chrome
    };

    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);
}
