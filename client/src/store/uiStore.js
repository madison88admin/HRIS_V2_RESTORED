import { create } from 'zustand';

/**
 * Lightweight UI-level store for cross-cutting concerns.
 * Currently tracks whether a critical form (e.g. performance eval) is dirty,
 * so the inactivity timer can pause and the browser unload guard can warn.
 */
export const useUiStore = create((set) => ({
  // Set to true when user has unsaved work that must not be silently lost
  isFormDirty: false,
  setFormDirty: (value) => set({ isFormDirty: value }),
}));
