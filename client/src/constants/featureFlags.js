/**
 * Feature Flags Configuration
 * 
 * This file centralizes feature flag controls for the application.
 * Set flags to true to enable features, false to disable.
 * 
 * For production deployment, these can be overridden via environment variables:
 * - VITE_ENABLE_SIDE_BY_SIDE_LAYOUT=false (to disable)
 */

export const FEATURE_FLAGS = {
  // Enable side-by-side layout for performance evaluation forms
  // When true: Shows summary and evaluation form side-by-side
  // When false: Uses traditional sequential layout
  ENABLE_SIDE_BY_SIDE_LAYOUT: import.meta.env.VITE_ENABLE_SIDE_BY_SIDE_LAYOUT !== 'false',
  
  // Enable side-by-side layout specifically for override panels
  // When true: Shows prior scores side-by-side with override form
  // When false: Uses traditional override panel layout
  ENABLE_SIDE_BY_SIDE_OVERRIDE: import.meta.env.VITE_ENABLE_SIDE_BY_SIDE_OVERRIDE !== 'false',
  
  // Enable enhanced visual indicators for score changes
  // When true: Shows color-coded indicators for score increases/decreases
  // When false: Uses standard display without change indicators
  ENABLE_SCORE_CHANGE_INDICATORS: import.meta.env.VITE_ENABLE_SCORE_CHANGE_INDICATORS === 'true',
};

/**
 * Helper function to check if a feature flag is enabled
 * @param {string} flagName - The name of the feature flag to check
 * @returns {boolean} - Whether the feature is enabled
 */
export const isFeatureEnabled = (flagName) => {
  return FEATURE_FLAGS[flagName] || false;
};

/**
 * Helper function to enable/disable a feature flag programmatically
 * This is useful for A/B testing or admin-controlled feature toggles
 * @param {string} flagName - The name of the feature flag to set
 * @param {boolean} enabled - Whether to enable the feature
 */
export const setFeatureFlag = (flagName, enabled) => {
  if (Object.prototype.hasOwnProperty.call(FEATURE_FLAGS, flagName)) {
    FEATURE_FLAGS[flagName] = enabled;
  } else {
    console.warn(`Feature flag "${flagName}" does not exist`);
  }
};
