import React, { useEffect } from 'react';
import AppRouter from './router/AppRouter';
import { useAuthStore } from './store/authStore';

function App() {
  const { initAuth } = useAuthStore();

  // Initialize auth state from localStorage on app mount (run once)
  useEffect(() => {
    initAuth();
  }, []);

  return <AppRouter />;
}

export default App;
