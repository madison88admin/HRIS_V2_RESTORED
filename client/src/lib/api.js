import axios from 'axios';
import { useAuthStore } from '../store/authStore';

// Deployment dashboards are easy to misconfigure by pasting the full
// `VITE_API_URL=...` assignment into the value field, or by omitting `/api`.
// Normalize both cases once so every request (including draft saves) uses the
// same backend route.
const configuredApiUrl = String(import.meta.env.VITE_API_URL || '').trim();
const apiUrlWithoutAssignment = configuredApiUrl.includes('=')
  ? configuredApiUrl.slice(configuredApiUrl.lastIndexOf('=') + 1).trim()
  : configuredApiUrl;
const apiUrl = (apiUrlWithoutAssignment || 'http://localhost:5000/api')
  .replace(/^['"]|['"]$/g, '')
  .replace(/\/+$/, '');
const normalizedApiUrl = apiUrl.endsWith('/api') ? apiUrl : `${apiUrl}/api`;

const api = axios.create({
  baseURL: normalizedApiUrl,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT to every request automatically
api.interceptors.request.use((config) => {
  // Ensure token is synced from localStorage if missing in store
  useAuthStore.getState().syncTokenFromStorage();
  
  const token = localStorage.getItem('hris_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle 401 globally — redirect to login if token expired.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const token = localStorage.getItem('hris_token');
      // Only force logout if there's no token (truly unauthenticated)
      // or if the failed request was an auth endpoint itself
      const isAuthEndpoint = error.config?.url?.includes('/auth/');
      if (!token || isAuthEndpoint) {
        localStorage.removeItem('hris_token');
        localStorage.removeItem('hris_user');
        useAuthStore.getState().logout();
        window.location.href = '/login';
      }
      // Otherwise just reject the promise — let the component handle it
    }
    return Promise.reject(error);
  }
);

export default api;
