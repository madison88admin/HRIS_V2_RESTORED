import React, { useEffect, useState, useCallback } from 'react';
import AppRouter from './router/AppRouter';
import { useAuthStore } from './store/authStore';
import { useInactivityTimer } from './hooks/useInactivityTimer';
import InactivityWarningModal from './components/ui/InactivityWarningModal';
import { useAuth } from './hooks/useAuth';

function App() {
  const { initAuth } = useAuthStore();
  const { user } = useAuthStore();
  const { logout } = useAuth();

  const [showWarning, setShowWarning] = useState(false);

  // Initialize auth state from localStorage on app mount (run once)
  useEffect(() => {
    initAuth();
  }, []);

  const handleWarn = useCallback(() => {
    setShowWarning(true);
  }, []);

  const handleLogout = useCallback(async () => {
    setShowWarning(false);
    await logout();
  }, [logout]);

  const handleReset = useCallback(() => {
    setShowWarning(false);
  }, []);

  const { stayActive } = useInactivityTimer({
    enabled: !!user,
    onWarn: handleWarn,
    onLogout: handleLogout,
    onReset: handleReset,
  });

  const handleStay = useCallback(() => {
    stayActive();
  }, [stayActive]);

  return (
    <>
      <AppRouter />
      <InactivityWarningModal
        isOpen={showWarning}
        onStay={handleStay}
        onLogout={handleLogout}
      />
    </>
  );
}

export default App;
