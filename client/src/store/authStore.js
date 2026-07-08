import { create } from 'zustand';
import api from '../lib/api';

const getFirstName = (user) => {
  if (!user) return '';

  const candidate =
    user?.personalInfo?.firstName ||
    user?.personalInfo?.givenName ||
    user?.firstName ||
    user?.name?.given_name ||
    (typeof user?.name === 'string' ? user.name.split(/\s+/).filter(Boolean)[0] : '');

  return String(candidate || '').trim();
};

const normalizeAuthUser = (user) => {
  if (!user || typeof user !== 'object') return user;

  const firstName = getFirstName(user);

  return {
    ...user,
    firstName: firstName || user.firstName || '',
    personalInfo: {
      ...(user.personalInfo || {}),
      firstName: firstName || user?.personalInfo?.firstName || '',
    },
  };
};

// Module-level guard that persists across StrictMode renders
let authInitialized = false;

export const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  isLoading: false,
  error: null,
  authReady: false,
  isRefreshing: false,
  lastRefresh: null,
  refreshFailureCount: 0,

  setUser: (user, token) => {
    set({ user: normalizeAuthUser(user), token, error: null });
  },

  setLoading: (isLoading) =>
    set({ isLoading }),

  setError: (error) =>
    set({ error }),

  login: async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      const { user, token } = response.data;
      const userToStore = normalizeAuthUser(user);

      // Save to localStorage
      localStorage.setItem('hris_token', token);
      localStorage.setItem('hris_user', JSON.stringify(userToStore));

      // Update store with lastRefresh set to avoid immediate re-fetch
      set({ user: userToStore, token, error: null, lastRefresh: Date.now(), refreshFailureCount: 0 });

      // Return the data so caller can use role/status
      return response.data;
    } catch (error) {
      const message = error.response?.data?.error || error.message || 'Login failed';
      set({ error: message });
      throw error;
    }
  },

  logout: () => {
    sessionStorage.removeItem('sessionMode');
    localStorage.removeItem('hris_token');
    localStorage.removeItem('hris_user');
    set({ user: null, token: null, error: null, lastRefresh: null, refreshFailureCount: 0 });
  },

  // Initialize auth state from localStorage on app load (runs only once)
  initAuth: () => {
    // Clear any old zustand persist key
    localStorage.removeItem('hris_auth');

    // Module-level guard persists across StrictMode double renders
    if (authInitialized) return;
    authInitialized = true;

    const token = localStorage.getItem('hris_token');
    const userJson = localStorage.getItem('hris_user');

    if (token && userJson) {
      try {
        const user = normalizeAuthUser(JSON.parse(userJson));
        set({ user, token });
      } catch (error) {
        localStorage.removeItem('hris_token');
        localStorage.removeItem('hris_user');
      }
    }

    set({ authReady: true });
  },

  // Sync token from localStorage if missing in store
  syncTokenFromStorage: () => {
    const storeToken = get().token;
    const localToken = localStorage.getItem('hris_token');
    
    if (localToken && !storeToken) {
      const userJson = localStorage.getItem('hris_user');
      try {
        const user = userJson ? normalizeAuthUser(JSON.parse(userJson)) : null;
        set({ user, token: localToken });
      } catch (error) {
        localStorage.removeItem('hris_token');
        localStorage.removeItem('hris_user');
      }
    }
  },

  refreshUser: async () => {
    const { isRefreshing, lastRefresh, refreshFailureCount } = get();
    
    // Throttle: don't refresh if already refreshing or refreshed within 5 minutes
    if (isRefreshing) return;
    if (lastRefresh && Date.now() - lastRefresh < 5 * 60 * 1000) return;
    
    // Give up after 3 consecutive failures
    if (refreshFailureCount >= 3) return;
    
    try {
      set({ isRefreshing: true });
      const response = await api.get('/auth/me');
      const payload = response?.data ?? {};
      const userPayload = payload.user ?? payload;
      const userToStore = normalizeAuthUser(userPayload);
      
      if (userToStore) {
        localStorage.setItem('hris_user', JSON.stringify(userToStore));
        set({ user: userToStore, error: null, lastRefresh: Date.now(), refreshFailureCount: 0 });
        return userToStore;
      }

      throw new Error('No authenticated user returned');
    } catch (error) {
      const status = error.response?.status;
      const message = error.response?.data?.error || error.message || 'Failed to refresh user';
      
      // On 401/403, clear auth state and force logout
      if (status === 401 || status === 403) {
        get().logout();
        // Don't set error after logout to avoid stale message on login screen
        throw error;
      }
      
      // On other errors, increment failure count and retry
      set({ error: message, refreshFailureCount: refreshFailureCount + 1 });
      throw error;
    } finally {
      set({ isRefreshing: false });
    }
  },
}));
