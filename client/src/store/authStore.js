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

      // Update store
      set({ user: userToStore, token, error: null });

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
    set({ user: null, token: null, error: null });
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
}));
